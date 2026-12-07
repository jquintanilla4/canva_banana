import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ApiProviderId, CanvasImage, FalQueueJob } from '../types';
import type { CanvasAgentHost, CanvasAgentSnapshot } from '../services/canvasAgent/types';
import type { useFalSettings } from './useFalSettings';
import type { useSelectionState } from './useSelectionState';

type AgentFalSettings = Pick<ReturnType<typeof useFalSettings>, 'falImageModelId' | 'falVideoModelId' | 'isVideoMode'>;
type AgentSelection = Pick<ReturnType<typeof useSelectionState>,
  'selectedImageIds' | 'primaryImageId' | 'referenceImageIds' | 'referenceVideoIds' | 'referenceAudioIds'
  | 'videoLastFrameImageId' | 'elementImageIds' | 'sourceVideoId' | 'sourceAudioId'>;

export type CanvasAgentHostInput = {
  getCanvasDocument: () => { version: number; images: readonly CanvasImage[] };
  prompt: string;
  apiProvider: ApiProviderId;
  fal: AgentFalSettings;
  selection: AgentSelection;
  falJobs: readonly FalQueueJob[];
};

export const buildCanvasAgentSnapshot = ({ getCanvasDocument, prompt, apiProvider, fal, selection, falJobs }: CanvasAgentHostInput): CanvasAgentSnapshot => {
  const document = getCanvasDocument();
  return {
    documentVersion: document.version,
    items: document.images,
    prompt,
    provider: apiProvider,
    mode: apiProvider === 'fal' && fal.isVideoMode ? 'video' : 'image',
    imageModelId: fal.falImageModelId,
    videoModelId: fal.falVideoModelId,
    selection: {
      selectedIds: [...selection.selectedImageIds],
      primaryId: selection.primaryImageId,
      referenceIds: [...selection.referenceImageIds, ...selection.referenceVideoIds, ...selection.referenceAudioIds],
      tailFrameId: selection.videoLastFrameImageId,
      elementIds: [...selection.elementImageIds],
      sourceVideoId: selection.sourceVideoId,
      sourceAudioId: selection.sourceAudioId,
    },
    jobs: falJobs,
  };
};

export const useCanvasAgentHost = (input: CanvasAgentHostInput): CanvasAgentHost => {
  const latest = useRef(input);
  useLayoutEffect(() => { latest.current = input; });
  return useMemo<CanvasAgentHost>(() => ({
    getSnapshot: () => buildCanvasAgentSnapshot(latest.current),
  }), []);
};
