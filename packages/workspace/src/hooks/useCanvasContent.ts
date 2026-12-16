import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { AppState } from './useCanvasHistory';

export type CanvasContent = AppState & { prompt: string };

export const isSameCanvasContent = (left: CanvasContent, right: CanvasContent): boolean => (
  left.images === right.images
  && left.paths === right.paths
  && left.notes === right.notes
  && left.nodeGraph === right.nodeGraph
  && left.fluxImageLayout === right.fluxImageLayout
  && left.prompt === right.prompt
);

export const isCanvasContentEmpty = ({ images, paths, notes, nodeGraph }: Omit<AppState, 'fluxImageLayout'>): boolean => (
  [images, paths, notes, nodeGraph.nodes, nodeGraph.edges].every(list => list.length === 0)
);

export function useCanvasContent({ images, paths, notes, nodeGraph, fluxImageLayout, prompt }: CanvasContent): () => CanvasContent {
  const content = useMemo(
    () => ({ images, paths, notes, nodeGraph, fluxImageLayout, prompt }),
    [images, paths, notes, nodeGraph, fluxImageLayout, prompt],
  );
  const latest = useRef(content);
  useLayoutEffect(() => { latest.current = content; }, [content]);
  return useCallback(() => latest.current, []);
}
