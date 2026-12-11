import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../../types';
import { VideoTimeline } from '../VideoTimeline';

vi.mock('../hooks/useVideoFilmstrip', () => ({
  useVideoFilmstrip: () => ({ frames: ['blob:frame-1', 'blob:frame-2'], status: 'ready' }),
}));
vi.mock('../../../services/videoTrimExport', () => ({ exportTrimmedVideo: vi.fn() }));
vi.mock('../../../services/canvasMediaDownloadService', () => ({ downloadCanvasMedia: vi.fn() }));

function setup(manualSeek = false) {
  const video = document.createElement('video');
  let time = 0;
  const seekWrites = vi.fn();
  const settleSeek = () => {
    Object.defineProperty(video, 'seeking', { value: false, writable: true, configurable: true });
    video.dispatchEvent(new Event('seeked'));
  };
  Object.defineProperties(video, {
    seeking: { value: false, writable: true, configurable: true },
    currentTime: {
      get: () => time,
      set: (next: number) => {
        time = next;
        seekWrites(next);
        Object.defineProperty(video, 'seeking', { value: true, writable: true, configurable: true });
        video.dispatchEvent(new Event('seeking'));
        if (!manualSeek) queueMicrotask(settleSeek);
      },
      configurable: true,
    },
    duration: { value: 10, configurable: true },
    readyState: { value: 2, configurable: true },
    videoWidth: { value: 320 },
    videoHeight: { value: 180 },
    paused: { value: true, writable: true, configurable: true },
  });
  video.pause = vi.fn(() => { Object.defineProperty(video, 'paused', { value: true, writable: true }); video.dispatchEvent(new Event('pause')); });
  video.play = vi.fn(async () => { Object.defineProperty(video, 'paused', { value: false, writable: true }); video.dispatchEvent(new Event('play')); });
  const image: CanvasImage = {
    id: 'video-1', element: video, mediaType: 'video', x: 0, y: 0, width: 320, height: 180,
    rotation: 0, naturalWidth: 320, naturalHeight: 180, file: new File(['clip'], 'clip.mp4', { type: 'video/mp4' }),
  };
  const onCapture = vi.fn(async () => true);
  const onClose = vi.fn();
  const props = { image, video, onCapture, onClose, isCapturing: false };
  const result = render(<VideoTimeline {...props} frameRoles={['start', 'end', 'reference']} />);
  return { ...result, ...props, seekWrites, settleSeek };
}

afterEach(cleanup);

describe('video filmstrip controls', () => {
  it('opens a modal, stops keyboard shortcuts, and closes only for a backdrop click or Escape', () => {
    const { onClose, video } = setup();
    const dialog = screen.getByRole('dialog', { name: 'Video timeline' });
    expect(dialog).toHaveProperty('open', true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    try {
      const slider = screen.getByRole('slider', { name: 'Video playhead' });
      fireEvent.keyDown(slider, { key: 'Delete' });
      expect(onWindowKey).not.toHaveBeenCalled();
      fireEvent.pointerDown(screen.getByRole('combobox'));
      fireEvent.click(dialog);
      expect(onClose).not.toHaveBeenCalled();
      fireEvent.pointerDown(dialog);
      fireEvent.click(dialog);
      expect(onClose).toHaveBeenCalledOnce();
      expect(video.pause).toHaveBeenCalled();
      fireEvent(dialog, new Event('cancel', { cancelable: true }));
      expect(onClose).toHaveBeenCalledTimes(2);
    } finally {
      window.removeEventListener('keydown', onWindowKey);
    }
  });

  it('routes a settled chosen frame to the selected model role and retains download access', async () => {
    const { video, onCapture } = setup();
    const slider = screen.getByRole('slider', { name: 'Video playhead' });
    await act(async () => { fireEvent.keyDown(slider, { key: 'ArrowRight', shiftKey: true }); });
    expect(video.currentTime).toBe(1);
    fireEvent.change(screen.getByRole('combobox', { name: 'Use frame as' }), { target: { value: 'end' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use as end frame' }));
    expect(onCapture).toHaveBeenLastCalledWith(1, 'end');
    fireEvent.click(screen.getByRole('button', { name: 'Save frame' }));
    expect(onCapture).toHaveBeenLastCalledWith(1, 'download');
  });

  it('blocks frame capture while seeking and restores it once the chosen frame settles', () => {
    const { video, onCapture } = setup();
    Object.defineProperty(video, 'seeking', { value: true, configurable: true });
    fireEvent.seeking(video);
    fireEvent.click(screen.getByRole('button', { name: 'Use as start frame' }));
    expect(onCapture).not.toHaveBeenCalled();
    Object.defineProperty(video, 'seeking', { value: false, configurable: true });
    fireEvent.seeked(video);
    fireEvent.click(screen.getByRole('button', { name: 'Use as start frame' }));
    expect(onCapture).toHaveBeenCalledWith(0, 'start');
  });

  it('shows frame actions, a live preview, and both trim handles together', async () => {
    const { video } = setup();
    expect(screen.getByRole('img', { name: 'Video preview' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Video playhead' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Use frame as' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use as start frame' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save frame' })).toBeTruthy();
    const start = screen.getByRole('slider', { name: 'Trim start' });
    const end = screen.getByRole('slider', { name: 'Trim end' });
    await act(async () => { fireEvent.keyDown(start, { key: 'End' }); });
    expect(Number(start.getAttribute('aria-valuenow'))).toBeCloseTo(9.999);
    expect(video.currentTime).toBeCloseTo(9.999);
    await act(async () => { fireEvent.keyDown(end, { key: 'Home' }); });
    expect(Number(end.getAttribute('aria-valuenow'))).toBe(10);
    expect(screen.getByRole('button', { name: 'Export trimmed copy' })).toBeTruthy();
  });

  it('clears the preview before drawing each new video frame', () => {
    const calls: string[] = [];
    const context = { clearRect: () => calls.push('clear'), drawImage: () => calls.push('draw') };
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    try {
      const { video } = setup();
      calls.length = 0;
      fireEvent.seeked(video);
      fireEvent.timeUpdate(video);
      expect(calls).toEqual(['clear', 'draw', 'clear', 'draw']);
    } finally {
      getContext.mockRestore();
    }
  });

  it('plays from the kept in point and stops at its out point', async () => {
    const { video } = setup();
    await act(async () => { fireEvent.keyDown(screen.getByRole('slider', { name: 'Trim start' }), { key: 'ArrowRight', shiftKey: true }); });
    await act(async () => { fireEvent.keyDown(screen.getByRole('slider', { name: 'Trim end' }), { key: 'ArrowLeft', shiftKey: true }); });
    await act(async () => { video.currentTime = 0; });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play' })); });
    expect(video.currentTime).toBe(1);
    expect(video.play).toHaveBeenCalledOnce();
    await act(async () => { video.currentTime = 9.01; video.dispatchEvent(new Event('timeupdate')); });
    expect(video.pause).toHaveBeenCalled();
    expect(video.paused).toBe(true);
    expect(video.currentTime).toBeCloseTo(9, 5);
  });

  it('picks a frame outside the kept range without moving either trim boundary', async () => {
    const { video, onCapture } = setup();
    const start = screen.getByRole('slider', { name: 'Trim start' });
    const end = screen.getByRole('slider', { name: 'Trim end' });
    await act(async () => { fireEvent.keyDown(start, { key: 'ArrowRight', shiftKey: true }); });
    await act(async () => { fireEvent.keyDown(end, { key: 'ArrowLeft', shiftKey: true }); });
    const playhead = screen.getByRole('slider', { name: 'Video playhead' });
    await act(async () => { fireEvent.keyDown(playhead, { key: 'Home' }); });
    expect(video.currentTime).toBe(0);
    await act(async () => { fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true }); });
    expect(video.currentTime).toBe(1);
    await act(async () => { fireEvent.keyDown(playhead, { key: 'End' }); });
    expect(video.currentTime).toBeCloseTo(10, 5);
    fireEvent.click(screen.getByRole('button', { name: 'Use as start frame' }));
    expect(onCapture).toHaveBeenCalledWith(video.currentTime, 'start');
    expect(start.getAttribute('aria-valuenow')).toBe('1');
    expect(end.getAttribute('aria-valuenow')).toBe('9');
  });

  it('decodes the active seek and the latest pending position without restarting intermediate seeks', async () => {
    const { video, seekWrites, settleSeek, onCapture } = setup(true);
    const playhead = screen.getByRole('slider', { name: 'Video playhead' });
    const capture = screen.getByRole('button', { name: 'Use as start frame' });
    await act(async () => { fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true }); });
    expect(video.currentTime).toBe(1);
    for (let index = 0; index < 3; index++) {
      fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true });
    }
    expect(playhead.getAttribute('aria-valuenow')).toBe('4');
    expect(seekWrites.mock.calls).toEqual([[1]]);
    fireEvent.click(capture);
    expect(onCapture).not.toHaveBeenCalled();
    await act(async () => { settleSeek(); });
    expect(seekWrites.mock.calls).toEqual([[1], [4]]);
    expect(playhead.getAttribute('aria-valuenow')).toBe('4');
    expect(capture).toHaveProperty('disabled', true);
    await act(async () => { settleSeek(); });
    expect(capture).toHaveProperty('disabled', false);
    fireEvent.click(capture);
    expect(onCapture).toHaveBeenCalledWith(4, 'start');
  });

  it('starts playback from the latest requested position even when decoding is pending', async () => {
    const { video, seekWrites, settleSeek } = setup(true);
    const playhead = screen.getByRole('slider', { name: 'Video playhead' });
    await act(async () => { fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true }); });
    fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play' })); });
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.currentTime).toBe(3);
    await act(async () => { settleSeek(); });
    expect(seekWrites.mock.calls).toEqual([[1], [3]]);
    expect(video.paused).toBe(false);
  });

  it('coalesces moves of the trim handles while keeping both boundaries accurate', async () => {
    const { video, seekWrites, settleSeek } = setup(true);
    const start = screen.getByRole('slider', { name: 'Trim start' });
    const end = screen.getByRole('slider', { name: 'Trim end' });
    await act(async () => { fireEvent.keyDown(start, { key: 'ArrowRight', shiftKey: true }); });
    fireEvent.keyDown(start, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(end, { key: 'ArrowLeft', shiftKey: true });
    fireEvent.keyDown(end, { key: 'ArrowLeft', shiftKey: true });
    expect(start.getAttribute('aria-valuenow')).toBe('2');
    expect(end.getAttribute('aria-valuenow')).toBe('8');
    expect(seekWrites.mock.calls).toEqual([[1]]);
    await act(async () => { settleSeek(); });
    expect(seekWrites.mock.calls).toEqual([[1], [7.999999]]);
    await act(async () => { settleSeek(); });
    expect(video.currentTime).toBeCloseTo(8, 5);
  });

  it('reports a failed seek and lets the user retry at another position', async () => {
    const { video } = setup();
    const seek = vi.spyOn(video, 'currentTime', 'set').mockImplementationOnce(() => { throw new Error('Cannot seek'); });
    const playhead = screen.getByRole('slider', { name: 'Video playhead' });
    await act(async () => { fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true }); });
    expect(screen.getByText('Could not seek to this position. Try another point.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use as start frame' })).toHaveProperty('disabled', true);
    seek.mockRestore();
    await act(async () => { fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true }); });
    expect(video.currentTime).toBe(1);
    expect(screen.queryByText('Could not seek to this position. Try another point.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Use as start frame' })).toHaveProperty('disabled', false);
  });

  it('cancels queued positions when the popup is dismissed', async () => {
    const { video, seekWrites, settleSeek, onClose } = setup(true);
    const playhead = screen.getByRole('slider', { name: 'Video playhead' });
    await act(async () => { fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true }); });
    fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Close video timeline' }));
    await act(async () => { settleSeek(); });
    expect(onClose).toHaveBeenCalledOnce();
    expect(seekWrites.mock.calls).toEqual([[1]]);
    expect(video.paused).toBe(true);
  });

  it('follows new model role defaults while preserving an explicit canvas destination', () => {
    const { video, image, rerender, onCapture, onClose } = setup();
    const props = { video, image, onCapture, onClose, isCapturing: false };
    rerender(<VideoTimeline {...props} frameRoles={[]} />);
    expect(screen.getByRole('button', { name: 'Add to canvas' })).toBeTruthy();
    rerender(<VideoTimeline {...props} frameRoles={['reference']} />);
    expect(screen.getByRole('button', { name: 'Use as reference' })).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'canvas' } });
    rerender(<VideoTimeline {...props} frameRoles={['start', 'end']} />);
    expect(screen.getByRole('button', { name: 'Add to canvas' })).toBeTruthy();
  });

  it('closes and resets role and range when switching clips', () => {
    const { video, image, rerender, onCapture, onClose } = setup();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'end' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close video timeline' }));
    expect(onClose).toHaveBeenCalledOnce();
    const nextVideo = video.cloneNode();
    if (!(nextVideo instanceof HTMLVideoElement)) throw new Error('Expected a video element.');
    Object.defineProperties(nextVideo, { duration: { value: 4 }, readyState: { value: 2 } });
    nextVideo.pause = vi.fn();
    rerender(<VideoTimeline image={{ ...image, id: 'video-2', element: nextVideo }} video={nextVideo} frameRoles={['reference']} onCapture={onCapture} onClose={onClose} isCapturing={false} />);
    expect(screen.getByRole('button', { name: 'Use as reference' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Video playhead' }).getAttribute('aria-valuemax')).toBe('4');
  });
});
