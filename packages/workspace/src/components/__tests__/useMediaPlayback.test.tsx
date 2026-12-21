import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../types';
import { useMediaPlayback } from '../canvas/hooks/useMediaPlayback';

const createSound = () => {
  const audioElement = document.createElement('audio');
  Object.defineProperties(audioElement, { duration: { value: 10 }, readyState: { value: 4 }, seeking: { value: false } });
  const playhead = { time: 0 };
  Object.defineProperty(audioElement, 'currentTime', {
    get: () => playhead.time,
    set: (time: number) => { playhead.time = time; queueMicrotask(() => audioElement.dispatchEvent(new Event('seeked'))); },
  });
  audioElement.play = vi.fn().mockResolvedValue(undefined);
  audioElement.pause = vi.fn();
  return audioElement;
};

const setup = (isPlaying = false) => {
  const audioElement = createSound();
  const sound = { id: 'sound', mediaType: 'audio', audioElement, isPlaying } as unknown as CanvasImage;
  const spies = { onImagesChange: vi.fn(), onCommit: vi.fn(), onMediaPlaybackRejected: vi.fn(), onMediaSeek: vi.fn(), scheduleDraw: vi.fn() };
  const audioPlaybackTimesRef = { current: {} as Record<string, number> };
  const { result } = renderHook(() => useMediaPlayback({ images: [sound], audioPlaybackTimesRef, ...spies }));
  return { audioElement, audioPlaybackTimesRef, result, ...spies };
};

afterEach(() => { vi.restoreAllMocks(); });

describe('useMediaPlayback', () => {
  it('starts and stops a clip and records it once', async () => {
    const playing = setup();
    await act(async () => { expect(await playing.result.current.setMediaPlaying('sound', true)).toBe(true); });
    expect(playing.audioElement.play).toHaveBeenCalledOnce();
    expect(playing.onCommit).toHaveBeenCalledWith({ images: [expect.objectContaining({ isPlaying: true })] });
    const stopping = setup(true);
    await act(async () => { expect(await stopping.result.current.setMediaPlaying('sound', false)).toBe(true); });
    expect(stopping.audioElement.pause).toHaveBeenCalledOnce();
    expect(await stopping.result.current.setMediaPlaying('sound', true)).toBe(true);
    expect(stopping.onCommit).toHaveBeenCalledOnce();
  });

  it('reports playback the browser refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { audioElement, result, onMediaPlaybackRejected } = setup();
    audioElement.play = vi.fn().mockRejectedValue(new Error('blocked'));
    await act(async () => { expect(await result.current.setMediaPlaying('sound', true)).toBe(false); });
    expect(onMediaPlaybackRejected).toHaveBeenCalledWith('sound');
    expect(await result.current.setMediaPlaying('ghost', true)).toBe(false);
  });

  it('moves the waveform position with the clip', async () => {
    const { audioPlaybackTimesRef, onMediaSeek, result, scheduleDraw } = setup();
    expect(await result.current.seekMedia('sound', 4)).toBe(4);
    expect(audioPlaybackTimesRef.current.sound).toBe(4);
    expect(onMediaSeek).toHaveBeenCalledWith('sound', 4);
    expect(scheduleDraw).toHaveBeenCalled();
    expect(await result.current.seekMedia('ghost', 4)).toBeNull();
  });

  it('commits a settled audio scrub position without re-seeking', () => {
    const { audioPlaybackTimesRef, onMediaSeek, result, scheduleDraw } = setup();
    result.current.commitAudioSeek('sound', 6.5);
    expect(audioPlaybackTimesRef.current.sound).toBe(6.5);
    expect(onMediaSeek).toHaveBeenCalledWith('sound', 6.5);
    expect(scheduleDraw).toHaveBeenCalledOnce();
    result.current.commitAudioSeek('ghost', 2);
    expect(onMediaSeek).toHaveBeenCalledOnce();
  });
});
