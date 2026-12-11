import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { AppState } from './useCanvasHistory';

export type CanvasContent = AppState & { prompt: string };

export const isSameCanvasContent = (left: CanvasContent, right: CanvasContent): boolean => (
  left.images === right.images
  && left.paths === right.paths
  && left.notes === right.notes
  && left.videoPromptAreas === right.videoPromptAreas
  && left.videoPromptBars === right.videoPromptBars
  && left.fluxImageLayout === right.fluxImageLayout
  && left.prompt === right.prompt
);

export const isCanvasContentEmpty = ({ images, paths, notes, videoPromptAreas, videoPromptBars }: Omit<AppState, 'fluxImageLayout'>): boolean => (
  [images, paths, notes, videoPromptAreas, videoPromptBars].every(list => list.length === 0)
);

export function useCanvasContent({ images, paths, notes, videoPromptAreas, videoPromptBars, fluxImageLayout, prompt }: CanvasContent): () => CanvasContent {
  const content = useMemo(
    () => ({ images, paths, notes, videoPromptAreas, videoPromptBars, fluxImageLayout, prompt }),
    [images, paths, notes, videoPromptAreas, videoPromptBars, fluxImageLayout, prompt],
  );
  const latest = useRef(content);
  useLayoutEffect(() => { latest.current = content; }, [content]);
  return useCallback(() => latest.current, []);
}
