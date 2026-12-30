import { useCallback, useEffect, useState } from 'react';
import type { FluxImageBoundingBox, FluxImageLayoutAnchor, Point } from '../types';
import type { AppState, MentionEdit, useCanvasHistory } from './useCanvasHistory';

const EMPTY_FLUX_IMAGE_REGIONS: readonly FluxImageBoundingBox[] = [];

type FluxImageLayoutOptions = Pick<ReturnType<typeof useCanvasHistory>, 'fluxImageLayout' | 'setState' | 'replaceState'> & {
  canvasDocumentVersion: number;
  isToolActive: boolean;
  onDeleteLayout: () => void;
};

export function useFluxImageLayout({
  fluxImageLayout, setState, replaceState, canvasDocumentVersion, isToolActive, onDeleteLayout,
}: FluxImageLayoutOptions) {
  const [draftFluxImageLayoutAnchor, setDraftFluxImageLayoutAnchor] = useState<FluxImageLayoutAnchor>();
  const fluxImageBoundingBoxes = fluxImageLayout?.regions ?? EMPTY_FLUX_IMAGE_REGIONS;
  const fluxImageLayoutAnchor = fluxImageLayout?.anchor ?? draftFluxImageLayoutAnchor;
  const transferFluxImageLayout = useCallback((regions: readonly FluxImageBoundingBox[], transferredPrompt: string) => {
    setState(current => ({
      ...current,
      fluxImageLayout: regions.length ? { anchor: current.fluxImageLayout?.anchor ?? draftFluxImageLayoutAnchor, regions } : undefined,
    }), () => transferredPrompt);
  }, [draftFluxImageLayoutAnchor, setState]);
  const setFluxImageLayoutAnchor = useCallback((anchor: FluxImageLayoutAnchor) => {
    if (!fluxImageLayout?.regions.length) {
      setDraftFluxImageLayoutAnchor(anchor);
      return;
    }
    const update = (current: AppState) => ({
      ...current,
      fluxImageLayout: current.fluxImageLayout && { ...current.fluxImageLayout, anchor },
    });
    if (fluxImageLayout.anchor) setState(update);
    else replaceState(update);
  }, [fluxImageLayout, replaceState, setState]);
  const saveBoundingBox = useCallback((region: FluxImageBoundingBox, index: number | null) => {
    const previousLabel = index === null ? undefined : fluxImageBoundingBoxes[index]?.label;
    if (index !== null && !previousLabel) return;
    setState(current => ({
      ...current,
      fluxImageLayout: {
        anchor: current.fluxImageLayout?.anchor ?? draftFluxImageLayoutAnchor,
        regions: index === null ? [...(current.fluxImageLayout?.regions ?? []), region]
          : (current.fluxImageLayout?.regions ?? []).map((box, position) => position === index ? region : box),
      },
    }), previousLabel && region.label !== previousLabel
      ? { from: previousLabel, to: region.label } : undefined);
  }, [draftFluxImageLayoutAnchor, fluxImageBoundingBoxes, setState]);
  const deleteBoundingBox = useCallback((index: number) => {
    const label = fluxImageBoundingBoxes[index]?.label;
    if (!label) return;
    if (fluxImageBoundingBoxes.length === 1) setDraftFluxImageLayoutAnchor(fluxImageLayoutAnchor);
    setState(current => {
      const regions = current.fluxImageLayout?.regions.filter((_, position) => position !== index) ?? [];
      return { ...current, fluxImageLayout: regions.length ? { ...current.fluxImageLayout, regions } : undefined };
    }, { remove: [label] });
  }, [fluxImageBoundingBoxes, fluxImageLayoutAnchor, setState]);
  const changeBoundingBoxBounds = useCallback((label: string, box: FluxImageBoundingBox['box']) => {
    setState(current => ({
      ...current,
      fluxImageLayout: current.fluxImageLayout && {
        ...current.fluxImageLayout,
        regions: current.fluxImageLayout.regions.map(region => region.label === label ? { ...region, box } : region),
      },
    }));
  }, [setState]);
  const updateBoundingBoxes = useCallback((update: (regions: readonly FluxImageBoundingBox[]) => readonly FluxImageBoundingBox[], mentions?: MentionEdit) => {
    if (isToolActive && update(fluxImageBoundingBoxes).length === 0) setDraftFluxImageLayoutAnchor(fluxImageLayoutAnchor);
    setState(current => {
      const regions = update(current.fluxImageLayout?.regions ?? EMPTY_FLUX_IMAGE_REGIONS);
      return { ...current, fluxImageLayout: regions.length ? { anchor: current.fluxImageLayout?.anchor ?? draftFluxImageLayoutAnchor, regions } : undefined };
    }, mentions);
  }, [draftFluxImageLayoutAnchor, fluxImageBoundingBoxes, fluxImageLayoutAnchor, isToolActive, setState]);
  const moveBoundingBoxLayout = useCallback(({ x, y }: Point) => {
    if (fluxImageLayout?.anchor) {
      setState(current => ({
        ...current,
        fluxImageLayout: current.fluxImageLayout?.anchor
          ? { ...current.fluxImageLayout, anchor: { ...current.fluxImageLayout.anchor, x, y } } : current.fluxImageLayout,
      }));
    } else setDraftFluxImageLayoutAnchor(current => current && { ...current, x, y });
  }, [fluxImageLayout?.anchor, setState]);
  const deleteBoundingBoxLayout = useCallback(() => {
    setState(current => ({ ...current, fluxImageLayout: undefined }), { remove: fluxImageBoundingBoxes.map(({ label }) => label) });
    setDraftFluxImageLayoutAnchor(undefined);
    onDeleteLayout();
  }, [fluxImageBoundingBoxes, onDeleteLayout, setState]);
  useEffect(() => {
    setDraftFluxImageLayoutAnchor(undefined);
  }, [canvasDocumentVersion]);
  useEffect(() => {
    if (!isToolActive) setDraftFluxImageLayoutAnchor(undefined);
  }, [isToolActive]);

  return {
    fluxImageBoundingBoxes, fluxImageLayoutAnchor, transferFluxImageLayout, setFluxImageLayoutAnchor,
    saveBoundingBox, deleteBoundingBox, updateBoundingBoxes, changeBoundingBoxBounds, moveBoundingBoxLayout, deleteBoundingBoxLayout,
  };
}
