import type { GenerationRunObserver } from '../../hooks/useGeneration';

const MAX_TRACKED_JOBS = 200;

export const createJobTracker = () => {
  const placements = new Map<string, string[]>();
  const started = new Set<string>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());

  const record = (jobId: string, mediaIds: readonly string[]) => {
    placements.set(jobId, [...(placements.get(jobId) ?? []), ...mediaIds]);
    while (placements.size > MAX_TRACKED_JOBS) {
      const oldest = placements.keys().next().value;
      if (oldest === undefined) break;
      placements.delete(oldest);
    }
    notify();
  };

  const wrap = (observer: GenerationRunObserver): GenerationRunObserver => {
    let currentJobId: string | undefined;
    return {
      onJobQueued: jobId => {
        currentJobId = jobId;
        started.add(jobId);
        observer.onJobQueued?.(jobId);
      },
      onPlaced: payload => {
        if (currentJobId) record(currentJobId, payload.mediaIds);
        observer.onPlaced?.(payload);
      },
      onError: message => observer.onError?.(message),
    };
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };

  const getPlacedMediaIds = (jobId: string) => placements.get(jobId) ?? [];
  const isAwaitingPlacement = (jobId: string) => started.has(jobId) && getPlacedMediaIds(jobId).length === 0;

  return { wrap, subscribe, notify, getPlacedMediaIds, isAwaitingPlacement };
};

export type JobTracker = ReturnType<typeof createJobTracker>;
