import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useImageResize } from '../useImageResize';
import type { AppState } from '../useCanvasHistory';
import type { CanvasImage } from '../../types';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

afterEach(() => vi.restoreAllMocks());
it.each(['svg', 'gif'] as const)('resizes a %s around its center without reading or replacing the source or element', async format => {
  const image: CanvasImage = { id: 'vector', element: document.createElement('img'), mediaType: 'image',
    file: new File(['source-bytes'], `vector.${format}`, { type: format === 'gif' ? 'image/gif' : 'image/svg+xml' }),
    x: 20, y: 30, width: 100, height: 80, naturalWidth: 100, naturalHeight: 80, rotation: 0.5 };
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob');
  const handleCommit = vi.fn();
  const { result } = renderHook(() => {
    const [state, setState] = useState<AppState>({ images: [image], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH });
    const resize = useImageResize({ images: state.images, selectedImageIds: ['vector'], setState, handleCommit, setError: vi.fn(), setToastMessage: vi.fn() });
    return { resize, state };
  });
  act(() => result.current.resize.open());
  act(() => result.current.resize.setKeepAspect(false));
  act(() => { result.current.resize.setWidth('400'); result.current.resize.setHeight('120'); });
  await act(async () => result.current.resize.confirm());
  expect(result.current.state.images[0]).toMatchObject({ width: 400, height: 120, x: -130, y: 10, rotation: 0.5 });
  expect(result.current.state.images[0].file).toBe(image.file);
  expect(result.current.state.images[0].element).toBe(image.element);
  expect(toBlob).not.toHaveBeenCalled();
  expect(handleCommit).toHaveBeenCalledOnce();
});

it('resizes the item it was opened for and leaves the selected one alone', async () => {
  const build = (id: string): CanvasImage => ({ id, element: document.createElement('img'), mediaType: 'image', file: new File(['x'], `${id}.svg`, { type: 'image/svg+xml' }),
    x: 0, y: 0, width: 100, height: 100, naturalWidth: 100, naturalHeight: 100, rotation: 0 });
  const { result } = renderHook(() => {
    const [state, setState] = useState<AppState>({ images: [build('selected'), build('wanted')], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH });
    const resize = useImageResize({ images: state.images, selectedImageIds: ['selected'], setState, handleCommit: vi.fn(), setError: vi.fn(), setToastMessage: vi.fn() });
    return { resize, state };
  });
  act(() => result.current.resize.open(['wanted']));
  act(() => result.current.resize.setWidth('200'));
  await act(async () => result.current.resize.confirm());
  expect(result.current.state.images.map(({ id, width, height }) => [id, width, height])).toEqual([['selected', 100, 100], ['wanted', 200, 200]]);
  act(() => result.current.resize.open());
  act(() => result.current.resize.setWidth('50'));
  await act(async () => result.current.resize.confirm());
  expect(result.current.state.images.map(({ width }) => width)).toEqual([50, 200]);
});
