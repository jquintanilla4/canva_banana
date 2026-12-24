import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../types';
import { getClipDuration, seekClip } from '../mediaPosition';
import * as mediaService from '../mediaService';
import { captureVideoFrame, placeFrameBeside, type FramePosition } from '../videoFrame';

const createClip = ({ duration = 10, ready = true, kind = 'video' }: { duration?: number; ready?: boolean; kind?: 'video' | 'audio' } = {}) => {
  const media = document.createElement(kind);
  const playhead = { time: 0, readyState: ready ? 4 : 0 };
  Object.defineProperties(media, {
    duration: { get: () => duration },
    readyState: { get: () => playhead.readyState },
    seeking: { get: () => false },
    currentTime: {
      get: () => playhead.time,
      set: (time: number) => {
        playhead.time = time;
        queueMicrotask(() => media.dispatchEvent(new Event('seeked')));
      },
    },
  });
  media.load = vi.fn(() => {
    playhead.readyState = 4;
    queueMicrotask(() => media.dispatchEvent(new Event('loadeddata')));
  });
  return media;
};

afterEach(() => { vi.restoreAllMocks(); });

describe('seekClip', () => {
  it('stays inside the clip, just before its end', async () => {
    const media = createClip();
    expect(await seekClip(media, 4)).toBe(4);
    expect(await seekClip(media, -3)).toBe(0);
    expect(await seekClip(media, Infinity)).toBeCloseTo(9.99);
  });

  it('can seek more precisely than the normal clip-position tolerance', async () => {
    const media = createClip();
    expect(await seekClip(media, 2)).toBe(2);
    expect(await seekClip(media, 2.0005)).toBe(2);
    expect(await seekClip(media, 2.0005, { sameTimeToleranceSeconds: 0.000001 })).toBe(2.0005);
  });

  it('clears the event timeout when assigning a seek position throws', async () => {
    const media = document.createElement('video');
    Object.defineProperties(media, {
      duration: { value: 10 },
      readyState: { value: 2 },
      currentTime: { get: () => 0, set: () => { throw new Error('Cannot seek'); } },
    });
    vi.useFakeTimers();
    try {
      await expect(seekClip(media, 3)).rejects.toThrow('Cannot seek');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('loads a clip that was never played', async () => {
    const media = createClip({ ready: false, kind: 'audio' });
    expect(await seekClip(media, 2)).toBe(2);
    expect(media.load).toHaveBeenCalledOnce();
  });

  it('does not seek after the caller cancels while media is loading', async () => {
    const media = createClip({ ready: false });
    const controller = new AbortController();
    const pending = seekClip(media, 2, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(media.currentTime).toBe(0);
  });

  it('explains that a clip of unknown length has no known end', async () => {
    const media = createClip({ duration: Infinity });
    await expect(seekClip(media, Infinity)).rejects.toThrow('length of this clip is unknown');
    expect(await seekClip(media, 3)).toBe(3);
  });

  it('reports a clip that cannot load', async () => {
    const media = createClip({ ready: false });
    media.load = vi.fn(() => { queueMicrotask(() => media.dispatchEvent(new Event('error'))); });
    await expect(seekClip(media, 2)).rejects.toThrow('could not be loaded');
  });
});

describe('captureVideoFrame', () => {
  const createShownVideo = (time: number) => {
    const element = createClip() as HTMLVideoElement;
    Object.defineProperties(element, { played: { value: { length: 0 } }, videoWidth: { value: 64 }, videoHeight: { value: 36 } });
    element.currentTime = time;
    element.src = 'http://localhost/clip.mp4';
    element.crossOrigin = 'anonymous';
    return element;
  };
  const captureFrom = async (element: HTMLVideoElement, position: FramePosition) => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob(['x'])));
    vi.spyOn(mediaService, 'loadImageFromBlob').mockResolvedValue(document.createElement('img'));
    const source = createShownVideo(0);
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => tag === 'video' ? source : create(tag)) as never);
    const { atSeconds } = await captureVideoFrame({ id: 'clip', mediaType: 'video', element, x: 0, y: 0, width: 64, height: 36 } as unknown as CanvasImage, position);
    return { atSeconds, source, drawn: drawImage.mock.calls[0][0] };
  };

  it('reads the frame on screen directly', async () => {
    const element = createShownVideo(4);
    expect(await captureFrom(element, 'current')).toMatchObject({ atSeconds: 4, drawn: element });
  });

  it('reads other frames from a second copy, so the video does not move', async () => {
    const element = createShownVideo(4);
    const { atSeconds, drawn, source } = await captureFrom(element, 'last');
    expect(atSeconds).toBeCloseTo(9.99);
    expect(drawn).toBe(source);
    expect(source.crossOrigin).toBe('anonymous');
    expect(source.hasAttribute('src')).toBe(false);
    expect(element.currentTime).toBe(4);
  });

  it('does not trust a video that never showed a frame', async () => {
    const { drawn, source } = await captureFrom(createShownVideo(0), 'current');
    expect(drawn).toBe(source);
  });

  it('refuses pictures and finds a free place beside the video', async () => {
    const item = (id: string, x: number) => ({ id, mediaType: 'image', x, y: 0, width: 100, height: 50, rotation: 0, element: document.createElement('img') }) as CanvasImage;
    const video = item('video', 0);
    await expect(captureVideoFrame(video, 'last')).rejects.toThrow('Only a video');
    expect(placeFrameBeside(item('frame', 0), video, [video])).toMatchObject({ x: 120, y: 0 });
    expect(placeFrameBeside(item('frame', 0), video, [video, item('other', 120)])).toMatchObject({ x: 240, y: 0 });
  });

  it('prefers the length of the loaded clip', () => {
    const element = createClip({ duration: 8 });
    expect(getClipDuration({ mediaType: 'video', element, videoDuration: 5 } as unknown as CanvasImage)).toBe(8);
    expect(getClipDuration({ mediaType: 'video', element: createClip({ duration: NaN }), videoDuration: 5 } as unknown as CanvasImage)).toBe(5);
  });
});
