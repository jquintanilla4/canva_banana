import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { item } from '../../services/nodeGraph/__tests__/fixtures';
import { useCanvasItemActions } from '../useCanvasItemActions';

const createHandlers = () => ({
  onImageOrderChange: vi.fn(), onStartCrop: vi.fn(), onStartTransform: vi.fn(), onImagePromptCopy: vi.fn(), onMetadataToPromptBar: vi.fn(),
  onImageDuplicate: vi.fn(), onRerunGeneration: vi.fn(),
});

describe('item actions', () => {
  it('changes a favourite in one commit, for one item or several', () => {
    const images = [item('a'), item('b'), item('c')];
    const commit = vi.fn();
    const setLiveImages = vi.fn();
    const { result } = renderHook(() => useCanvasItemActions({ ...createHandlers(), images, setLiveImages, commit }));
    const favourites = () => commit.mock.calls.at(-1)?.[0].images.filter(({ isFavorite }: { isFavorite?: boolean }) => isFavorite).map(({ id }: { id: string }) => id);
    act(() => result.current.onToggleFavorite('b'));
    expect(favourites()).toEqual(['b']);
    act(() => result.current.onSetFavorites(['a', 'c'], true));
    expect(favourites()).toEqual(['a', 'c']);
    expect(commit).toHaveBeenCalledTimes(2);
  });

  it('hands the canvas handlers over unchanged', () => {
    const handlers = createHandlers();
    const { result } = renderHook(() => useCanvasItemActions({ ...handlers, images: [], setLiveImages: vi.fn(), commit: vi.fn() }));
    expect(result.current).toMatchObject(handlers);
  });
});
