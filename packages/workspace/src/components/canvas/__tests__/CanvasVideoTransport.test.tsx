import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasVideoTransport } from '../CanvasVideoTransport';
import { CANVAS_INTERACTION_BOUNDARY_ATTRIBUTE } from '../../../utils/canvasInteractionBoundary';
import { cancelVideoScrub, getVideoScrubTime } from '../render/videoScrub';

function buildVideo(duration = 10) {
  const video = document.createElement('video');
  Object.defineProperties(video, {
    duration: { value: duration, configurable: true },
    readyState: { value: duration ? 2 : 0, configurable: true },
    paused: { value: true, configurable: true },
  });
  return video;
}

function setup(video = buildVideo(), savedDuration?: number) {
  const onDraw = vi.fn();
  const onTogglePlayback = vi.fn();
  const props = { video, savedDuration, isPlaying: false, visible: true, compact: false, onDraw, onTogglePlayback, onScrubbingChange: vi.fn() };
  const result = render(<CanvasVideoTransport {...props} />);
  return { ...result, ...props };
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('in-clip video transport', () => {
  it('keeps Play usable before lazy metadata is available', () => {
    const { onTogglePlayback } = setup(buildVideo(0));
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play.hasAttribute('disabled')).toBe(false);
    expect(screen.getByRole('slider').hasAttribute('disabled')).toBe(true);
    fireEvent.click(play);
    expect(onTogglePlayback).toHaveBeenCalledOnce();
  });

  it('loads and seeks a dormant snapshot clip using its saved duration without playing it', async () => {
    const video = buildVideo(0);
    const load = vi.spyOn(video, 'load').mockImplementation(() => {
      Object.defineProperties(video, { duration: { value: 10, configurable: true }, readyState: { value: 2, configurable: true } });
      fireEvent.loadedData(video);
    });
    const { onTogglePlayback } = setup(video, 10);
    const slider = screen.getByRole('slider', { name: 'Video playhead' });
    expect(slider.hasAttribute('disabled')).toBe(false);
    await act(async () => { fireEvent.change(slider, { target: { value: '4' } }); });
    expect(load).toHaveBeenCalledOnce();
    expect(video.currentTime).toBe(4);
    await act(async () => { fireEvent.seeked(video); });
    expect(onTogglePlayback).not.toHaveBeenCalled();
  });

  it('keeps the displayed playhead responsive while decoding the latest seek', async () => {
    const { video, onDraw } = setup();
    const slider = screen.getByRole('slider', { name: 'Video playhead' });
    await act(async () => { fireEvent.change(slider, { target: { value: '4.25' } }); });
    expect(video.currentTime).toBe(4.25);
    expect(onDraw).not.toHaveBeenCalled();

    fireEvent.change(slider, { target: { value: '5.75' } });
    fireEvent.change(slider, { target: { value: '6.5' } });
    expect(slider.getAttribute('aria-valuetext')).toBe('0:06 / 0:10');
    expect(video.currentTime).toBe(4.25);

    await act(async () => { fireEvent.seeked(video); });
    expect(video.currentTime).toBe(6.5);
    expect(onDraw).toHaveBeenCalledOnce();
    await act(async () => { fireEvent.seeked(video); });

    await act(async () => { fireEvent.keyDown(slider, { key: 'End' }); });
    expect(video.currentTime).toBeLessThan(10);
    expect(video.currentTime).toBeCloseTo(10, 5);
    await act(async () => { fireEvent.seeked(video); });
    await act(async () => { fireEvent.keyDown(slider, { key: 'Home' }); });
    expect(video.currentTime).toBe(0);
    await act(async () => { fireEvent.seeked(video); });
  });

  it('tracks actual playback and refreshes its position on animation frames', () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.push(callback); return callbacks.length; });
    const { video } = setup();
    Object.defineProperty(video, 'paused', { value: false, configurable: true });
    fireEvent.play(video);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    act(() => { video.currentTime = 3.5; callbacks.shift()?.(1); });
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('0:03 / 0:10');
    Object.defineProperty(video, 'paused', { value: true });
    fireEvent.pause(video);
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('abandons queued in-clip seeks when the timeline takes over', async () => {
    const { video, onDraw } = setup();
    const slider = screen.getByRole('slider', { name: 'Video playhead' });
    await act(async () => { fireEvent.change(slider, { target: { value: '2' } }); });
    fireEvent.change(slider, { target: { value: '7' } });
    expect(getVideoScrubTime(video)).toBe(7);
    await act(async () => {
      cancelVideoScrub(video);
      video.currentTime = 4;
      fireEvent.seeked(video);
    });
    expect(video.currentTime).toBe(4);
    expect(getVideoScrubTime(video)).toBeUndefined();
    expect(onDraw).not.toHaveBeenCalled();
  });

  it('releases the previous clip listeners when the transport switches videos', () => {
    const { video, onDraw, onTogglePlayback, onScrubbingChange, rerender } = setup();
    const nextVideo = buildVideo(5);
    rerender(<CanvasVideoTransport video={nextVideo} isPlaying={false} visible compact={false} onScrubbingChange={onScrubbingChange} onDraw={onDraw} onTogglePlayback={onTogglePlayback} />);
    fireEvent.loadedData(video);
    expect(onDraw).not.toHaveBeenCalled();
    fireEvent.loadedData(nextVideo);
    expect(onDraw).toHaveBeenCalledOnce();
    expect(screen.getByRole('slider').getAttribute('max')).toBe('5');
  });

  it('isolates its controls from canvas gestures', () => {
    const parentClick = vi.fn();
    const { container } = render(<div onClick={parentClick}><CanvasVideoTransport video={buildVideo()} isPlaying={false} visible compact={false} onScrubbingChange={vi.fn()} onDraw={vi.fn()} onTogglePlayback={vi.fn()} /></div>);
    expect(container.querySelector(`[${CANVAS_INTERACTION_BOUNDARY_ATTRIBUTE}="true"]`)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(parentClick).not.toHaveBeenCalled();
  });

  it('scrubs audio clips responsively, coalesces drags, and reports the settled position', async () => {
    const audio = document.createElement('audio');
    Object.defineProperties(audio, {
      duration: { value: 10, configurable: true },
      readyState: { value: 4, configurable: true },
      paused: { value: true, configurable: true },
    });
    const onDraw = vi.fn();
    const onSeekSettled = vi.fn();
    render(
      <CanvasVideoTransport
        video={audio}
        savedDuration={10}
        isPlaying={false}
        visible
        compact={false}
        onDraw={onDraw}
        onTogglePlayback={vi.fn()}
        onScrubbingChange={vi.fn()}
        onSeekSettled={onSeekSettled}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Position in clip' });
    await act(async () => { fireEvent.change(slider, { target: { value: '3.25' } }); });
    expect(audio.currentTime).toBe(3.25);
    expect(onDraw).toHaveBeenCalledTimes(1);
    expect(onSeekSettled).not.toHaveBeenCalled();

    fireEvent.change(slider, { target: { value: '6.5' } });
    expect(slider.getAttribute('aria-valuetext')).toBe('0:06 / 0:10');
    expect(audio.currentTime).toBe(3.25);

    await act(async () => { fireEvent.seeked(audio); });
    expect(audio.currentTime).toBe(6.5);
    expect(onSeekSettled).not.toHaveBeenCalled();

    await act(async () => { fireEvent.seeked(audio); });
    expect(onSeekSettled).toHaveBeenCalledWith(6.5);
  });
});
