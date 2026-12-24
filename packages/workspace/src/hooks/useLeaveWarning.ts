import { useEffect } from 'react';
import { getDesktopBridge } from '../services/runtimeConfig';

const askBeforeLeaving = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  event.returnValue = '';
};

export function useLeaveWarning(isRunning: boolean): void {
  useEffect(() => {
    if (!isRunning) return undefined;
    const setRunning = getDesktopBridge()?.nodeRuns?.setRunning;
    setRunning?.(true);
    window.addEventListener('beforeunload', askBeforeLeaving);
    return () => {
      setRunning?.(false);
      window.removeEventListener('beforeunload', askBeforeLeaving);
    };
  }, [isRunning]);
}
