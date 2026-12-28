import type { FalPhaseUpdate, FalQueueUpdate } from './falService';
import type { FalJobPhase, FalJobStatus, FalQueueJob } from '../types';
import { buildFalDisplayError, FAL_PROVIDER_DOWN_MESSAGE, formatFalLogMessage } from './falConstants';
import { addDebugLog } from './debugLog';

// Helpers to normalize Fal streaming updates into the UI-friendly queue model.
export const mapFalStatusToJobStatus = (status: FalQueueUpdate['status'] | undefined): FalJobStatus => {
  switch (status) {
    case 'IN_PROGRESS':
      return 'IN_PROGRESS';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'FAILED':
    case 'CANCELLED':
    case 'CANCELED':
      return 'FAILED';
    default:
      return 'IN_QUEUE';
  }
};

const mapFalStatusToJobPhase = (status: FalQueueUpdate['status'] | undefined): FalJobPhase => {
  switch (status) {
    case 'IN_PROGRESS':
      return 'processing';
    case 'COMPLETED':
      return 'completed';
    case 'FAILED':
    case 'CANCELLED':
    case 'CANCELED':
      return 'failed';
    default:
      return 'queued';
  }
}; // Convert provider status to the queue phase.

export const mergeFalLogMessages = (existing: string[], incoming?: string[] | string): string[] => {
  if (!incoming) {
    return existing;
  }
  const incomingMessages: string[] = Array.isArray(incoming) ? incoming : [incoming];
  const next = [...existing];
  incomingMessages.forEach(raw => {
    const rawMessage = raw.trim();
    if (!rawMessage) {
      return;
    }
    const { displayMessage, debugMessage } = formatFalLogMessage(rawMessage);
    if (debugMessage) {
      const title = displayMessage ? 'Queue log (sanitized)' : 'Queue log (suppressed)';
      addDebugLog({
        direction: 'info',
        source: 'fal',
        title,
        message: debugMessage,
      });
    }
    if (!displayMessage) {
      return;
    }
    if (!next.includes(displayMessage)) {
      next.push(displayMessage);
    }
  });
  return next;
};

const clampProgress = (value: number): number => Math.min(100, Math.max(0, Math.round(value)));

const mapPhaseToJobStatus = (phase: FalJobPhase, fallback: FalJobStatus): FalJobStatus => {
  switch (phase) {
    case 'processing':
    case 'downloading':
      return 'IN_PROGRESS';
    case 'completed':
      return 'COMPLETED';
    case 'failed':
      return 'FAILED';
    case 'uploading':
    case 'submitting':
    case 'queued':
      return 'IN_QUEUE';
    default:
      return fallback;
  }
};

export const applyFalPhaseUpdateToJob = (job: FalQueueJob, update: FalPhaseUpdate): FalQueueJob => {
  if (job.status === 'FAILED') {
    return job;
  }
  if (job.status === 'COMPLETED' && update.phase !== 'downloading' && update.phase !== 'completed') {
    return job;
  }
  const now = Date.now();
  const nextProgress = update.progress === null
    ? undefined
    : update.progress !== undefined
      ? clampProgress(update.progress)
      : job.phase === 'uploading' && update.phase !== 'uploading'
        ? undefined
        : job.progress;
  return {
    ...job,
    status: mapPhaseToJobStatus(update.phase, job.status),
    phase: update.phase,
    phaseMessage: update.message ?? job.phaseMessage,
    progress: nextProgress,
    requestId: update.requestId || job.requestId,
    phaseStartedAt: job.phase === update.phase ? job.phaseStartedAt : now,
    lastPhaseDurationMs: update.durationMs ?? (job.phase !== update.phase && job.phaseStartedAt ? now - job.phaseStartedAt : job.lastPhaseDurationMs),
    updatedAt: now,
  };
};

export const applyFalQueueUpdateToJob = (job: FalQueueJob, update: FalQueueUpdate): FalQueueJob => {
  const status = mapFalStatusToJobStatus(update.status);
  const phase = mapFalStatusToJobPhase(update.status);
  const now = Date.now();
  const normalizedLogs = (() => {
    const raw = update.logs;
    if (!raw) return undefined;
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) {
      const messages = raw
        .map(entry => typeof entry === 'string' ? entry : entry?.message ?? '')
        .filter(Boolean);
      return messages.length ? messages : undefined;
    }
    if (typeof raw === 'object') {
      const messages = Object.values(raw)
        .map(value => {
          if (typeof value === 'string') return value;
          if (value && typeof value === 'object' && 'message' in value && typeof (value as { message?: unknown }).message === 'string') {
            return (value as { message?: string }).message as string;
          }
          return '';
        })
        .filter(Boolean);
      return messages.length ? messages : undefined;
    }
    return undefined;
  })();
  const mergedLogs = mergeFalLogMessages(job.logs, normalizedLogs);
  const updateMessage = typeof (update as { message?: unknown }).message === 'string'
    ? (update as { message?: string }).message
    : undefined;
  const error = status === 'FAILED'
    ? buildFalDisplayError(updateMessage ?? job.error, mergedLogs)
    ?? job.error
    ?? FAL_PROVIDER_DOWN_MESSAGE
    : job.error;

  const nextProgress = (() => {
    if (status === 'COMPLETED') return job.progress === undefined ? undefined : 100;
    if (job.progress === undefined) return undefined;
    if (phase === 'processing') return Math.max(job.progress, 60);
    if (phase === 'queued') return Math.max(job.progress, 45);
    return job.progress;
  })();

  return {
    ...job,
    status,
    phase,
    phaseMessage: phase === 'processing' ? 'Processing on provider...' : phase === 'queued' ? 'Waiting in Fal queue...' : job.phaseMessage,
    progress: nextProgress,
    requestId: update.requestId || job.requestId,
    logs: mergedLogs,
    error,
    phaseStartedAt: job.phase === phase ? job.phaseStartedAt : now,
    lastPhaseDurationMs: job.phase !== phase && job.phaseStartedAt ? now - job.phaseStartedAt : job.lastPhaseDurationMs,
    updatedAt: now,
  };
};
