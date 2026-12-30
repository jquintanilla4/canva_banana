import { ApiError, fal } from '@fal-ai/client';
import { ensureFalClientConfigured } from './client';
import { describeFlaggedOutput, getFalApiErrorMessage, getFalContentPolicyViolation, type FalContentPolicyViolation } from './errors';
import { logFalEvent, logFalResult } from './logging';
import { normalizeQueueLogs } from './queue';
import {
  SeedanceDraftSubmissionRejected,
  SeedanceDraftTaskUnavailable,
  SeedanceRemoteJobFailed,
} from '../seedanceDraft/draft';

export type FalDraftQueueUpdate = {
  status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED';
  requestId: string;
  position?: number;
  logs: string[];
};

export type FalDraftOptions = {
  abortSignal?: AbortSignal;
  onBeforeSubmit?: () => void;
  onQueueUpdate?: (update: FalDraftQueueUpdate) => void;
};

export type FalDraftResult = { videoUrl: string; requestId: string };

export type FalDraftEndpointConfig = {
  endpointId: string;
  modelLabel: string;
  supportsAudioToggle?: boolean;
};

const SUBMISSION_REJECTED_STATUSES = new Set([400, 401, 403, 404, 410, 422, 429]);

const toQueueStatus = (status: unknown): FalDraftQueueUpdate['status'] =>
  status === 'IN_PROGRESS' || status === 'COMPLETED' ? status : 'IN_QUEUE';

const describeBlockedFinalRender = (violation: FalContentPolicyViolation, supportsAudioToggle: boolean): string => {
  const advice = violation.flaggedOutput === 'audio' && supportsAudioToggle
    ? 'Render again to get new audio, or make a new draft with Audio Off.'
    : 'Render again, or make a new draft with a different prompt.';
  return `The final render was blocked by the model provider's safety check: ${describeFlaggedOutput(violation)} ${advice}`;
};

const describeFailedFinalRender = (error: unknown, supportsAudioToggle: boolean): string => {
  const violation = getFalContentPolicyViolation(error);
  return violation
    ? describeBlockedFinalRender(violation, supportsAudioToggle)
    : `fal could not finish the final render: ${getFalApiErrorMessage(error)}`;
};

const readVideoUrl = (data: unknown): string | undefined => {
  const video = (data as { video?: unknown } | undefined)?.video;
  if (typeof video === 'string') return video;
  const url = (video as { url?: unknown } | undefined)?.url;
  return typeof url === 'string' && url ? url : undefined;
};

const submitDraftCompletion = async (
  endpointId: string,
  input: Record<string, unknown>,
  options: FalDraftOptions,
): Promise<string> => {
  logFalEvent('outbound', endpointId, 'Outbound request (fal.queue.submit)', { input });
  try {
    const { request_id: requestId } = await fal.queue.submit(endpointId, {
      input,
      ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
    });
    return requestId;
  } catch (error) {
    options.abortSignal?.throwIfAborted();
    logFalEvent('error', endpointId, 'Draft completion submit failed', { error: error instanceof Error ? error.message : String(error) });
    if (error instanceof ApiError && SUBMISSION_REJECTED_STATUSES.has(error.status)) {
      throw new SeedanceDraftSubmissionRejected(`fal rejected the final render: ${getFalApiErrorMessage(error)}`);
    }
    throw error;
  }
};

const awaitDraftCompletion = async (
  config: FalDraftEndpointConfig,
  requestId: string,
  options: FalDraftOptions,
): Promise<FalDraftResult> => {
  const abortSignal = options.abortSignal;
  try {
    await fal.queue.subscribeToStatus(config.endpointId, {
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
    const result = await fal.queue.result(config.endpointId, { requestId, ...(abortSignal ? { abortSignal } : {}) });
    const videoUrl = readVideoUrl(result.data);
    logFalResult({
      endpointId: config.endpointId,
      modelLabel: config.modelLabel,
      requestId,
      data: result.data,
      files: videoUrl ? [{ kind: 'video', url: videoUrl }] : [],
    });
    if (!videoUrl) throw new SeedanceRemoteJobFailed('fal did not return a final video.');
    return { videoUrl, requestId };
  } catch (error) {
    abortSignal?.throwIfAborted();
    logFalEvent('error', config.endpointId, 'Draft completion failed', { requestId, error: error instanceof Error ? error.message : String(error) });
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 404 || error.status === 410) {
      throw new SeedanceDraftTaskUnavailable(error.message);
    }
    throw new SeedanceRemoteJobFailed(describeFailedFinalRender(error, config.supportsAudioToggle === true));
  }
};

export const runFalDraftCompletion = async (
  config: FalDraftEndpointConfig,
  command: { kind: 'finalize'; input: Record<string, unknown> } | { kind: 'resume'; requestId: string },
  options: FalDraftOptions = {},
): Promise<FalDraftResult> => {
  options.abortSignal?.throwIfAborted();
  ensureFalClientConfigured();
  if (command.kind === 'resume') return awaitDraftCompletion(config, command.requestId, options);
  options.onBeforeSubmit?.();
  const requestId = await submitDraftCompletion(config.endpointId, command.input, options);
  options.onQueueUpdate?.({ status: 'IN_QUEUE', requestId, logs: [] });
  return awaitDraftCompletion(config, requestId, options);
};
