import type { FalJobPhase } from '../../types'; // Shared queue phase type.

type FalErrorDetailEntry = { msg?: unknown; type?: unknown };

export type FalFlaggedOutput = 'audio' | 'video' | 'image';

export type FalContentPolicyViolation = {
  flaggedOutput?: FalFlaggedOutput;
  detail: string;
};

const readErrorBody = (error: unknown): unknown =>
  typeof error === 'object' && error !== null && 'body' in error ? error.body : undefined;

const readDetailEntries = (error: unknown): FalErrorDetailEntry[] => {
  const body = readErrorBody(error);
  const detail = typeof body === 'object' && body !== null && 'detail' in body ? body.detail : undefined;
  if (typeof detail === 'string') return detail ? [{ msg: detail }] : [];
  return Array.isArray(detail) ? detail.filter((entry): entry is FalErrorDetailEntry => typeof entry === 'object' && entry !== null) : [];
};

const readMessage = (entry: FalErrorDetailEntry): string | undefined =>
  typeof entry.msg === 'string' && entry.msg.trim() ? entry.msg.trim() : undefined;

const readFlaggedOutput = (message: string): FalFlaggedOutput | undefined => {
  const match = /output (audio|video|image)/i.exec(message);
  return match ? match[1].toLowerCase() as FalFlaggedOutput : undefined;
};

export const getFalApiErrorMessage = (error: unknown): string => {
  const messages = readDetailEntries(error).flatMap(entry => readMessage(entry) ?? []);
  if (messages.length) return messages.join(' ');
  return error instanceof Error ? error.message : String(error);
};

export const getFalContentPolicyViolation = (error: unknown): FalContentPolicyViolation | undefined => {
  const entry = readDetailEntries(error).find(candidate => candidate.type === 'content_policy_violation');
  if (!entry) return undefined;
  const detail = readMessage(entry) ?? 'The content was flagged as sensitive.';
  const flaggedOutput = readFlaggedOutput(detail);
  return flaggedOutput ? { flaggedOutput, detail } : { detail };
};

export const describeFlaggedOutput = (violation: FalContentPolicyViolation): string => {
  if (violation.flaggedOutput === 'audio') {
    return 'the audio the model generated was flagged as sensitive. This is about the generated sound, not your prompt.';
  }
  if (violation.flaggedOutput) {
    return `the ${violation.flaggedOutput} the model generated was flagged as sensitive.`;
  }
  return violation.detail;
};

const describeBlockedGeneration = (violation: FalContentPolicyViolation): string => {
  const advice = violation.flaggedOutput === 'audio'
    ? 'Try again, or turn Audio off.'
    : 'Try again, or adjust the prompt or inputs.';
  return `Blocked by the model provider's safety check: ${describeFlaggedOutput(violation)} ${advice}`;
};

export class FalPhaseError extends Error {
  readonly phase: FalJobPhase; // Phase that failed.
  readonly originalMessage: string; // Raw provider/browser error text.
  readonly requestId?: string; // Request id if Fal accepted the job.

  constructor(phase: FalJobPhase, error: unknown, requestId?: string) {
    const message = error instanceof Error ? error.message : String(error); // Preserve the useful error text.
    const violation = getFalContentPolicyViolation(error);
    super(violation ? describeBlockedGeneration(violation) : getFalApiErrorMessage(error));
    this.name = 'FalPhaseError';
    this.phase = phase;
    this.originalMessage = message;
    this.requestId = requestId;
  }
}

export const getFalErrorPhase = (error: unknown): FalJobPhase | undefined => {
  return error instanceof FalPhaseError ? error.phase : undefined; // Expose phase without instanceof checks upstream.
};

export const getFalErrorRequestId = (error: unknown): string | undefined => {
  return error instanceof FalPhaseError ? error.requestId : undefined; // Expose request id without leaking class checks.
};


