import type { CanvasImage } from '../../types';

export type SeedanceDraftProvider = 'volcengine' | 'fal';

export type SeedanceFinalResolution = '1080p' | '4k';

export const SEEDANCE_FINAL_RESOLUTIONS: readonly SeedanceFinalResolution[] = ['1080p', '4k'];

export const SEEDANCE_DRAFT_TTL_MS = 14 * 86400000;

export type SeedanceFinalization = { kind: 'submitting'; restoredRequestId?: string }
  | { kind: 'rejected'; requestId?: string }
  | { kind: 'submitted'; requestId: string }
  | { kind: 'completed'; requestId: string };

export type SeedanceDraft = {
  provider: SeedanceDraftProvider;
  requestId: string;
  expiresAt: number;
  finalizations?: Partial<Record<SeedanceFinalResolution, SeedanceFinalization>>;
};

export type SeedanceFinal = {
  draftId: string;
  resolution: SeedanceFinalResolution;
};

export class SeedanceDraftSubmissionRejected extends Error {}

export class SeedanceDraftTaskUnavailable extends Error {
  constructor(message: string, readonly confirmedRequestId?: string) {
    super(message);
  }
}

export class SeedanceRemoteJobFailed extends Error {}

export const formatSeedanceFinalResolution = (resolution: SeedanceFinalResolution): string =>
  resolution === '4k' ? '4K' : resolution;

export const isSeedanceTaskId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,255}$/.test(value);

export const isSeedanceDraftProvider = (value: unknown): value is SeedanceDraftProvider =>
  value === 'volcengine' || value === 'fal';

export const isSeedanceFinalResolution = (value: unknown): value is SeedanceFinalResolution =>
  value === '1080p' || value === '4k';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const normalizeFinalization = (task: unknown): SeedanceFinalization | undefined => {
  if (!isRecord(task)) return undefined;
  if (task.kind === 'submitting') {
    return { kind: 'submitting', ...(isSeedanceTaskId(task.restoredRequestId) ? { restoredRequestId: task.restoredRequestId } : {}) };
  }
  if (task.kind === 'rejected') {
    return { kind: 'rejected', ...(isSeedanceTaskId(task.requestId) ? { requestId: task.requestId } : {}) };
  }
  if ((task.kind === 'submitted' || task.kind === 'completed') && typeof task.requestId === 'string' && task.requestId) {
    return { kind: task.kind, requestId: task.requestId };
  }
  return undefined;
};

export const normalizeSeedanceDraft = (value: unknown, provider: unknown): SeedanceDraft | undefined => {
  if (!isRecord(value) || !isSeedanceDraftProvider(provider)
    || typeof value.requestId !== 'string' || !value.requestId || !isPositiveSafeInteger(value.expiresAt)) return undefined;
  const draft: SeedanceDraft = { provider, requestId: value.requestId, expiresAt: value.expiresAt };
  if (isRecord(value.finalizations)) {
    const finalizations: NonNullable<SeedanceDraft['finalizations']> = {};
    for (const resolution of SEEDANCE_FINAL_RESOLUTIONS) {
      const task = normalizeFinalization(value.finalizations[resolution]);
      if (task) finalizations[resolution] = task;
    }
    if (Object.keys(finalizations).length) draft.finalizations = finalizations;
  }
  return draft;
};

export const normalizeSeedanceFinal = (value: unknown): SeedanceFinal | undefined =>
  isRecord(value) && typeof value.draftId === 'string' && value.draftId && isSeedanceFinalResolution(value.resolution)
    ? { draftId: value.draftId, resolution: value.resolution }
    : undefined;

export const createSeedanceDraft = (
  provider: SeedanceDraftProvider,
  draftId: string,
  submittedAt: number,
  expiresAt?: number,
): SeedanceDraft => ({
  provider,
  requestId: draftId,
  expiresAt: isPositiveSafeInteger(expiresAt) ? expiresAt : submittedAt + SEEDANCE_DRAFT_TTL_MS,
});

export const getVideoDraft = (image: CanvasImage | null | undefined): SeedanceDraft | undefined => {
  const generation = image?.mediaType === 'video' ? image.metadata?.generation : undefined;
  const draft = generation?.seedanceDraft;
  return draft && draft.provider === generation?.provider ? draft : undefined;
};
