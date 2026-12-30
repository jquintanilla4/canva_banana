import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../types';
import { useSoundItems } from '../useSoundItems';

const item = (id: string, mediaType: CanvasImage['mediaType'], hasAudio?: boolean) => ({
  id, mediaType, hasAudio, file: new File([new Uint8Array(4)], `${id}.bin`),
}) as unknown as CanvasImage;

describe('useSoundItems', () => {
  it('returns nothing and probes nothing while the setting is off', () => {
    const decode = vi.fn();
    const { result } = renderHook(() => useSoundItems(false, [item('v', 'video')], decode));
    expect(result.current).toBeNull();
    expect(decode).not.toHaveBeenCalled();
  });

  it('marks audio items, videos known to have sound, and videos a probe finds sound in', async () => {
    const decode = vi.fn(async () => ({ numberOfChannels: 2, length: 10 }));
    const images = [item('a', 'audio'), item('known', 'video', true), item('probed', 'video', false), item('still', 'image')];
    const { result } = renderHook(() => useSoundItems(true, images, decode));
    expect(result.current).toEqual(new Set(['a', 'known']));
    await waitFor(() => expect(result.current).toEqual(new Set(['a', 'known', 'probed'])));
    expect(decode).toHaveBeenCalledTimes(1);
  });

  it('probes one file at a time even while the canvas keeps changing', async () => {
    const resolvers: Array<() => void> = [];
    const decode = vi.fn(() => new Promise<{ numberOfChannels: number; length: number }>(resolve => {
      resolvers.push(() => resolve({ numberOfChannels: 1, length: 1 }));
    }));
    const first = [item('one', 'video'), item('two', 'video'), item('three', 'video')];
    const { result, rerender } = renderHook(({ images }) => useSoundItems(true, images, decode), { initialProps: { images: first } });
    await waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
    rerender({ images: [...first] });
    rerender({ images: [...first].reverse() });
    await act(async () => { await Promise.resolve(); });
    expect(decode).toHaveBeenCalledTimes(1);
    for (let index = 0; index < 3; index += 1) {
      await waitFor(() => expect(decode).toHaveBeenCalledTimes(index + 1));
      await act(async () => { resolvers[index](); });
    }
    expect(result.current).toEqual(new Set(['one', 'two', 'three']));
  });

  it('leaves silent videos unmarked', async () => {
    const decode = vi.fn(async () => { throw new Error('no audio'); });
    const images = [item('silent', 'video')];
    const { result } = renderHook(() => useSoundItems(true, images, decode));
    await waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
    expect(result.current).toEqual(new Set());
  });
});
