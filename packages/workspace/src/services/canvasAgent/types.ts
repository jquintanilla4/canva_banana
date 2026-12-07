import type { ApiProviderId, CanvasImage, FalQueueJob } from '../../types';

export type AgentSelectionRoles = {
  selectedIds: string[];
  primaryId: string | null;
  referenceIds: string[];
  tailFrameId: string | null;
  elementIds: string[];
  sourceVideoId: string | null;
  sourceAudioId: string | null;
};

export type CanvasAgentSnapshot = {
  documentVersion: number;
  items: readonly CanvasImage[];
  prompt: string;
  provider: ApiProviderId;
  mode: 'image' | 'video';
  imageModelId: string;
  videoModelId: string;
  selection: AgentSelectionRoles;
  jobs: readonly FalQueueJob[];
};

export type CanvasAgentHost = {
  getSnapshot: () => CanvasAgentSnapshot;
};
