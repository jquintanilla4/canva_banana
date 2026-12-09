import { ApiError, fal } from '@fal-ai/client';
import { ensureFalClientConfigured } from './client';
import { describeFlaggedOutput, getFalApiErrorMessage, getFalContentPolicyViolation, type FalContentPolicyViolation } from './errors';
import { logFalEvent, logFalResult } from './logging';
import { FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID, FAL_SEEDANCE_25_VIDEO_MODEL_ID } from './modelIds';
import { getFalModelLabel } from '../modelConfig';
import { normalizeQueueLogs } from './queue';
import {
  SeedanceDraftSubmissionRejected,
  SeedanceDraftTaskUnavailable,
  SeedanceRemoteJobFailed,
  type SeedanceFinalResolution,
} from '../seedanceDraft/draft';

export type FalSeedanceDraftCommand =
  | { kind: 'finalize'; draftId: string; resolution: SeedanceFinalResolution }
  | { kind: 'resume'; requestId: string };

export type FalSeedanceDraftQueueUpdate = {
  status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED';
  requestId: string;
  position?: number;
  logs: string[];
};

export type FalSeedanceDraftOptions = {
  abortSignal?: AbortSignal;
  onBeforeSubmit?: () => void;
  onQueueUpdate?: (update: FalSeedanceDraftQueueUpdate) => void;
};

export type FalSeedanceDraftResult = { videoUrl: string; requestId: string };

const SUBMISSION_REJECTED_STATUSES = new Set([400, 401, 403, 404, 422, 429]);
const ENDPOINT = FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID;

const toQueueStatus = (status: unknown): FalSeedanceDraftQueueUpdate['status'] =>
  status === 'IN_PROGRESS' || status === 'COMPLETED' ? status : 'IN_QUEUE';

const describeBlockedFinalRender = (violation: FalContentPolicyViolation): string => {
  const advice = violation.flaggedOutput === 'audio'
    ? 'Render again to get new audio, or make a new draft with Audio Off.'
    : 'Render again, or make a new draft with a different prompt.';
  return `The final render was blocked by the model provider's safety check: ${describeFlaggedOutput(violation)} ${advice}`;
};

const describeFailedFinalRender = (error: unknown): string => {
  const violation = getFalContentPolicyViolation(error);
  return violation ? describeBlockedFinalRender(violation) : `fal could not finish the final render: ${getFalApiErrorMessage(error)}`;
};

const readVideoUrl = (data: unknown): string | undefined => {
  const video = (data as { video?: unknown } | undefined)?.video;
  if (typeof video === 'string') return video;
  const url = (video as { url?: unknown } | undefined)?.url;
  return typeof url === 'string' && url ? url : undefined;
};

const submitDraftCompletion = async (
  draftId: string,
  resolution: SeedanceFinalResolution,
  options: FalSeedanceDraftOptions,
): Promise<string> => {
  const input = { draft_id: draftId, resolution };
  logFalEvent('outbound', ENDPOINT, 'Outbound request (fal.queue.submit)', { input });
  try {
    const { request_id: requestId } = await fal.queue.submit(ENDPOINT, {
      input,
      ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
    });
    return requestId;
  } catch (error) {
    options.abortSignal?.throwIfAborted();
    logFalEvent('error', ENDPOINT, 'Draft completion submit failed', { error: error instanceof Error ? error.message : String(error) });
    if (error instanceof ApiError && SUBMISSION_REJECTED_STATUSES.has(error.status)) {
      throw new SeedanceDraftSubmissionRejected(`fal rejected the final render: ${getFalApiErrorMessage(error)}`);
    }
    throw error;
  }
};

const awaitDraftCompletion = async (
  requestId: string,
  options: FalSeedanceDraftOptions,
): Promise<FalSeedanceDraftResult> => {
  const abortSignal = options.abortSignal;
  try {
    await fal.queue.subscribeToStatus(ENDPOINT, {
      requestId,
      logs: true,
      ...(abortSignal ? { abortSignal } : {}),
      onQueueUpdate: status => {
        if (abortSignal?.aborted) return;
        const logs = 'logs' in status ? status.logs : undefined;
        const position = 'queue_position' in status ? status.queue_position : undefined;
        options.onQueueUpdate?.({
          status: toQueueStatus(status.status),
          requestId,
          ...(typeof position === 'number' ? { position } : {}),
          logs: normalizeQueueLogs(logs).flatMap(log => typeof log.message === 'string' ? [log.message] : []),
        });
      },
    });
    const result = await fal.queue.result(ENDPOINT, { requestId, ...(abortSignal ? { abortSignal } : {}) });
    const videoUrl = readVideoUrl(result.data);
    logFalResult({
      endpointId: ENDPOINT,
      modelLabel: getFalModelLabel(FAL_SEEDANCE_25_VIDEO_MODEL_ID),
      requestId,
      data: result.data,
      files: videoUrl ? [{ kind: 'video', url: videoUrl }] : [],
    });
    if (!videoUrl) throw new SeedanceRemoteJobFailed('fal did not return a final video.');
    return { videoUrl, requestId };
  } catch (error) {
    abortSignal?.throwIfAborted();
    logFalEvent('error', ENDPOINT, 'Draft completion failed', { requestId, error: error instanceof Error ? error.message : String(error) });
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 404 || error.status === 410) {
      throw new SeedanceDraftTaskUnavailable(error.message);
    }
    throw new SeedanceRemoteJobFailed(describeFailedFinalRender(error));
  }
};

export const completeFalSeedanceDraft = async (
  command: FalSeedanceDraftCommand,
  options: FalSeedanceDraftOptions = {},
): Promise<FalSeedanceDraftResult> => {
  options.abortSignal?.throwIfAborted();
  ensureFalClientConfigured();
  if (command.kind === 'resume') return awaitDraftCompletion(command.requestId, options);
  options.onBeforeSubmit?.();
  const requestId = await submitDraftCompletion(command.draftId, command.resolution, options);
  options.onQueueUpdate?.({ status: 'IN_QUEUE', requestId, logs: [] });
  return awaitDraftCompletion(requestId, options);
};
