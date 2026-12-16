import { useCallback, useLayoutEffect, useRef } from 'react';

export function useSingleFlight(action: () => Promise<void>): () => Promise<void> {
  const latestAction = useRef(action);
  useLayoutEffect(() => { latestAction.current = action; });
  const isRunning = useRef(false);
  return useCallback(async () => {
    if (isRunning.current) return;
    isRunning.current = true;
    try {
      await latestAction.current();
    } finally {
      isRunning.current = false;
    }
  }, []);
}
