import { useCallback, useLayoutEffect, useRef, useState } from 'react';

export const MIN_SAVING_MS = 600;
export const SAVED_MS = 900;

export type SaveProgress = { phase: 'saving' | 'saved'; runId: number };

const wait = (ms: number): Promise<void> => new Promise(resolve => { setTimeout(resolve, ms); });

export function useSaveProgress(documentVersion: number) {
  const [progress, setProgress] = useState<SaveProgress | null>(null);
  const latestRun = useRef(0);
  useLayoutEffect(() => {
    setProgress(null);
    return () => { latestRun.current += 1; };
  }, [documentVersion]);

  const trackSave = useCallback(async <Outcome extends { status: string }>(save: () => Promise<Outcome>): Promise<Outcome> => {
    const runId = latestRun.current + 1;
    latestRun.current = runId;
    const isLatest = () => latestRun.current === runId;
    setProgress(current => (current?.phase === 'saving' ? current : { phase: 'saving', runId }));

    const showResult = async (succeeded: boolean, minimum: Promise<void>) => {
      if (succeeded) await minimum;
      if (!isLatest()) return;
      setProgress(current => (succeeded && current ? { ...current, phase: 'saved' } : null));
      if (!succeeded) return;
      await wait(SAVED_MS);
      if (isLatest()) setProgress(null);
    };

    const minimum = wait(MIN_SAVING_MS);
    let succeeded = false;
    try {
      const outcome = await save();
      succeeded = outcome.status === 'saved';
      return outcome;
    } finally {
      void showResult(succeeded, minimum);
    }
  }, []);

  return { progress, trackSave };
}
