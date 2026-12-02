import type { CanvasImage } from '../../types';
import {
  isSeedanceTaskId,
  normalizeSeedanceDraft,
  type SeedanceDraft,
  type SeedanceDraftProvider,
  type SeedanceFinalization,
  type SeedanceFinalResolution,
} from './draft';

const JOURNAL_PREFIX: Record<SeedanceDraftProvider, string> = {
  volcengine: 'canva-banana:ark-finalization',
  fal: 'canva-banana:fal-finalization',
};

const JOURNAL_RETENTION_AFTER_EXPIRY_MS = 7 * 86400000;

export const hasSeedanceFinalVideo = (
  images: readonly CanvasImage[],
  draftId: string,
  resolution: SeedanceFinalResolution,
) => images.some(image => {
  const final = image.mediaType === 'video' ? image.metadata?.generation?.seedanceFinal : undefined;
  return final?.draftId === draftId && final.resolution === resolution;
});

export const getVideoDraft = (image: CanvasImage | null | undefined): SeedanceDraft | undefined => {
  const generation = image?.mediaType === 'video' ? image.metadata?.generation : undefined;
  const draft = generation?.seedanceDraft;
  return draft && draft.provider === generation?.provider ? draft : undefined;
};

const keyFor = (draft: SeedanceDraft, resolution: SeedanceFinalResolution) =>
  `${JOURNAL_PREFIX[draft.provider]}:${draft.requestId}:${resolution}`;

const activeDraftOperations = new Set<string>();

export const withDraftFinalizationLock = async (
  draft: SeedanceDraft,
  resolution: SeedanceFinalResolution,
  operation: () => void | Promise<void>,
): Promise<boolean> => {
  const key = keyFor(draft, resolution);
  if (navigator.locks) {
    return navigator.locks.request(key, { ifAvailable: true }, async lock => {
      if (!lock) return false;
      await operation();
      return true;
    });
  }
  if (activeDraftOperations.has(key)) return false;
  activeDraftOperations.add(key);
  try {
    await operation();
    return true;
  } finally {
    activeDraftOperations.delete(key);
  }
};

type ActiveFinalization = Exclude<SeedanceFinalization, { kind: 'rejected' }>;
export type SeedanceDraftJournalUpdate = 'submission' | 'restore';

const readDraftJournal = (draft: SeedanceDraft, resolution: SeedanceFinalResolution) => {
  try {
    const raw = localStorage.getItem(keyFor(draft, resolution));
    if (!raw) return undefined;
    const entry: unknown = JSON.parse(raw);
    const journal = normalizeSeedanceDraft(entry, draft.provider);
    if (journal?.requestId !== draft.requestId || Date.now() >= journal.expiresAt + JOURNAL_RETENTION_AFTER_EXPIRY_MS) return undefined;

    const task = journal.finalizations?.[resolution];
    const unavailableRequestIds = entry && typeof entry === 'object' && 'unavailableRequestIds' in entry && Array.isArray(entry.unavailableRequestIds)
      ? entry.unavailableRequestIds.filter(isSeedanceTaskId)
      : [];
    if (task?.kind === 'rejected' && task.requestId) unavailableRequestIds.push(task.requestId);
    return { task, unavailableRequestIds };
  } catch {
    return undefined;
  }
};

export const getSavedDraftFinalization = (draft: SeedanceDraft, resolution: SeedanceFinalResolution): ActiveFinalization | undefined => {
  const inSnapshot = draft.finalizations?.[resolution];
  const journal = readDraftJournal(draft, resolution);
  const task = journal?.task;
  if (inSnapshot?.kind === 'completed' && !journal?.unavailableRequestIds.includes(inSnapshot.requestId)) return inSnapshot;
  if (task?.kind === 'rejected') return undefined;
  if (task) return task;
  return inSnapshot?.kind === 'rejected' ? undefined : inSnapshot;
};

export const wasDraftFinalizationUnavailable = (draft: SeedanceDraft, resolution: SeedanceFinalResolution, requestId: string): boolean => {
  const task = draft.finalizations?.[resolution];
  return (task?.kind === 'rejected' && task.requestId === requestId)
    || readDraftJournal(draft, resolution)?.unavailableRequestIds.includes(requestId) === true;
};

export const saveDraftFinalization = (
  draft: SeedanceDraft,
  resolution: SeedanceFinalResolution,
  task: SeedanceFinalization,
  update: SeedanceDraftJournalUpdate = 'submission',
) => {
  try {
    const journal = readDraftJournal(draft, resolution);
    const current = journal?.task;
    const unavailableRequestIds = new Set(journal?.unavailableRequestIds);
    if (task.kind === 'rejected' && task.requestId) unavailableRequestIds.add(task.requestId);
    if (task.kind === 'completed') unavailableRequestIds.delete(task.requestId);
    const preserveCurrent = (task.kind === 'rejected' || update === 'restore') && 'requestId' in task && task.requestId
      && current && current.kind !== 'rejected'
      && (current.kind === 'submitting' || current.requestId !== task.requestId);
    localStorage.setItem(keyFor(draft, resolution), JSON.stringify({
      requestId: draft.requestId, expiresAt: draft.expiresAt,
      finalizations: { [resolution]: preserveCurrent ? current : task },
      unavailableRequestIds: [...unavailableRequestIds],
    }));
  } catch {
    return;
  }
};
