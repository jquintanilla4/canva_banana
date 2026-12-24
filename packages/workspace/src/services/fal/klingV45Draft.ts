import { getFalModelLabel } from '../modelConfig';
import { KLING_V45_DRAFT_TO_VIDEO_MODEL_ID, KLING_V45_VIDEO_MODEL_ID } from '../klingV45Config';
import { runFalDraftCompletion, type FalDraftOptions, type FalDraftResult } from './falDraftComplete';

export type FalKlingV45DraftCommand =
  | { kind: 'finalize'; draftId: string }
  | { kind: 'resume'; requestId: string };

export const completeFalKlingV45Draft = (
  command: FalKlingV45DraftCommand,
  options: FalDraftOptions = {},
): Promise<FalDraftResult> => runFalDraftCompletion(
  {
    endpointId: KLING_V45_DRAFT_TO_VIDEO_MODEL_ID,
    modelLabel: getFalModelLabel(KLING_V45_VIDEO_MODEL_ID),
    supportsAudioToggle: false,
  },
  command.kind === 'finalize'
    ? { kind: 'finalize', input: { draft_id: command.draftId } }
    : command,
  options,
);
