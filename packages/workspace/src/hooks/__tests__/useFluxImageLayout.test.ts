import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { FluxImageBoundingBox } from '../../types';
import { useCanvasHistory } from '../useCanvasHistory';
import { useFluxImageLayout } from '../useFluxImageLayout';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

it('keeps the pinned frame while replacing the only region', () => {
  const anchor = { x: -320, y: 525, width: 850 };
  const original: FluxImageBoundingBox = {
    label: 'fox', description: 'A fox', box: { xMin: 0.1, yMin: 0.1, xMax: 0.5, yMax: 0.5 },
  };
  const replacement = { ...original, label: 'owl', description: 'An owl' };
  const onDeleteLayout = vi.fn();
  const { result } = renderHook(() => {
    const history = useCanvasHistory({
      images: [], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH,
      fluxImageLayout: { anchor, regions: [original] },
    });
    const layout = useFluxImageLayout({
      ...history, canvasDocumentVersion: history.getCanvasDocument().version, isToolActive: true, onDeleteLayout,
    });
    return { ...layout, undo: history.undo, redo: history.redo };
  });

  act(() => result.current.deleteBoundingBox(0));
  expect(result.current.fluxImageBoundingBoxes).toEqual([]);
  expect(result.current.fluxImageLayoutAnchor).toEqual(anchor);
  act(() => result.current.undo());
  expect(result.current.fluxImageBoundingBoxes).toEqual([original]);
  act(() => result.current.redo());
  expect(result.current.fluxImageBoundingBoxes).toEqual([]);
  expect(result.current.fluxImageLayoutAnchor).toEqual(anchor);
  act(() => result.current.saveBoundingBox(replacement, null));
  expect(result.current.fluxImageBoundingBoxes).toEqual([replacement]);
  expect(result.current.fluxImageLayoutAnchor).toEqual(anchor);
  expect(onDeleteLayout).not.toHaveBeenCalled();
});
