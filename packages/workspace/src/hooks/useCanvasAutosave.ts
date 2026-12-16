import { useEffect, useLayoutEffect, useRef } from 'react';
import type { NodeGraphState } from '../services/nodeGraph/types';
import type { CanvasImage } from '../types';

export const NODE_GRAPH_AUTOSAVE_DELAY_MS = 5000;

type CanvasAutosaveArgs = {
  autosaveSnapshot: () => void;
  generationTick: number;
  images: readonly CanvasImage[];
  nodeGraph: NodeGraphState;
  documentVersion: number;
};

const hasLostItems = (previous: readonly CanvasImage[], current: readonly CanvasImage[]): boolean => {
  if (previous === current) return false;
  const currentIds = new Set(current.map(item => item.id));
  return previous.some(item => !currentIds.has(item.id));
};

export function useCanvasAutosave({ autosaveSnapshot, generationTick, images, nodeGraph, documentVersion }: CanvasAutosaveArgs): void {
  const latestAutosave = useRef(autosaveSnapshot);
  useLayoutEffect(() => { latestAutosave.current = autosaveSnapshot; }, [autosaveSnapshot]);

  const latestGraph = useRef({ nodeGraph, documentVersion });
  useLayoutEffect(() => { latestGraph.current = { nodeGraph, documentVersion }; }, [nodeGraph, documentVersion]);
  const settledGraph = useRef({ nodeGraph, documentVersion });

  useEffect(() => {
    if (generationTick === 0) return;
    settledGraph.current = latestGraph.current;
    latestAutosave.current();
  }, [generationTick]);

  const latestImages = useRef(images);
  useLayoutEffect(() => { latestImages.current = images; }, [images]);

  const previousImages = useRef(images);
  useEffect(() => {
    const settled = settledGraph.current;
    const isOpeningDocument = settled.documentVersion !== documentVersion;
    if (isOpeningDocument || hasLostItems(previousImages.current, latestImages.current)) {
      settledGraph.current = { nodeGraph, documentVersion };
      return undefined;
    }
    if (settled.nodeGraph === nodeGraph) return undefined;
    const scheduledImages = latestImages.current;
    const timer = setTimeout(() => {
      if (settledGraph.current.nodeGraph === nodeGraph) return;
      settledGraph.current = { nodeGraph, documentVersion };
      if (!hasLostItems(scheduledImages, latestImages.current)) latestAutosave.current();
    }, NODE_GRAPH_AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [nodeGraph, documentVersion]);

  useEffect(() => { previousImages.current = images; }, [images]);
}
