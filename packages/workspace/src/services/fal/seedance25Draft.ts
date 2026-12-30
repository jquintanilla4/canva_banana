import { FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID, FAL_SEEDANCE_25_VIDEO_MODEL_ID } from './modelIds';
import { getFalModelLabel } from '../modelConfig';
import type { SeedanceFinalResolution } from '../seedanceDraft/draft';
import {
  runFalDraftCompletion,
  type FalDraftOptions,
  type FalDraftQueueUpdate,
  type FalDraftResult,
} from './falDraftComplete';

export type FalSeedanceDraftCommand =
  | { kind: 'finalize'; draftId: string; resolution: SeedanceFinalResolution }
  | { kind: 'resume'; requestId: string };

export type FalSeedanceDraftQueueUpdate = FalDraftQueueUpdate;
export type FalSeedanceDraftOptions = FalDraftOptions;
export type FalSeedanceDraftResult = FalDraftResult;

export const completeFalSeedanceDraft = (
  command: FalSeedanceDraftCommand,
  options: FalSeedanceDraftOptions = {},
): Promise<FalSeedanceDraftResult> => runFalDraftCompletion(
  {
    endpointId: FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID,
    modelLabel: getFalModelLabel(FAL_SEEDANCE_25_VIDEO_MODEL_ID),
    supportsAudioToggle: true,
  },
  command.kind === 'finalize'
    ? { kind: 'finalize', input: { draft_id: command.draftId, resolution: command.resolution } }
    : command,
  options,
);
