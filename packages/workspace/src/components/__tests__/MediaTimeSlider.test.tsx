import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../types';
import { MediaTimeSlider } from '../canvas/MediaTimeSlider';

const createVideo = (videoDuration?: number) => {
  const element = document.createElement('video');
  element.load = vi.fn();
  return { element, item: { id: 'clip', mediaType: 'video', element, videoDuration } as unknown as CanvasImage };
};

afterEach(cleanup);

describe('MediaTimeSlider', () => {
  it('jumps to the chosen time and follows playback', () => {
    const { element, item } = createVideo(10);
    const onSeek = vi.fn().mockResolvedValue(4);
    render(<MediaTimeSlider item={item} onSeek={onSeek} />);
    const slider = screen.getByRole('slider', { name: 'Position in clip' });
    fireEvent.change(slider, { target: { value: '4' } });
    expect(onSeek).toHaveBeenCalledWith(4);
    expect(slider.getAttribute('aria-valuetext')).toBe('00:04 / 00:10');
    element.currentTime = 7;
    act(() => { element.dispatchEvent(new Event('timeupdate')); });
    expect(slider.getAttribute('aria-valuetext')).toBe('00:07 / 00:10');
  });

  it('keeps the spoken time still while a clip plays', () => {
    const { element, item } = createVideo(10);
    const paused = vi.spyOn(element, 'paused', 'get').mockReturnValue(false);
    render(<MediaTimeSlider item={item} onSeek={vi.fn()} />);
    element.currentTime = 3;
    act(() => { element.dispatchEvent(new Event('timeupdate')); });
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('00:00 / 00:10');
    expect(screen.getByText('00:03 / 00:10')).toBeTruthy();
    paused.mockReturnValue(true);
    act(() => { element.dispatchEvent(new Event('pause')); });
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('00:03 / 00:10');
  });

  it('waits for the length without loading a video that was only selected', () => {
    const { element, item } = createVideo();
    render(<MediaTimeSlider item={item} onSeek={vi.fn()} />);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(element.load).not.toHaveBeenCalled();
    Object.defineProperty(element, 'duration', { value: 5 });
    act(() => { element.dispatchEvent(new Event('loadedmetadata')); });
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('00:00 / 00:05');
  });
});
