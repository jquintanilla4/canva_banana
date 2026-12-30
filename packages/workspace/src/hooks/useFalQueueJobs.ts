import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { FalQueueJob } from '../types';
import { dismissJimengCanvasJob } from '../services/jimengCanvasService';
import { forgetJimengCanvasJob, getJimengCanvasRecoveryId, keepsJimengCanvasQueueRow, restoreJimengCanvasJobs } from '../services/jimengCanvasRecovery';

export const FAL_QUEUE_COMPLETED_AUTO_DISMISS_MS = 10_000; // Leave completed queue rows visible long enough to notice.

type UseFalQueueJobsResult = {
  falJobs: FalQueueJob[];
  setFalJobs: Dispatch<SetStateAction<FalQueueJob[]>>;
  dismissFalJob: (jobId: string) => Promise<boolean>;
};

export function useFalQueueJobs(): UseFalQueueJobsResult {
  const [falJobs, setFalJobs] = useState(restoreJimengCanvasJobs);
  const autoDismissTimeouts = useRef<Map<string, number>>(new Map());

  const dismissFalJob = useCallback(async (jobId: string) => {
    const job = falJobs.find(candidate => candidate.id === jobId);
    if (!job) return false;
    const resumeId = getJimengCanvasRecoveryId(job);
    if (resumeId) {
      try {
        await dismissJimengCanvasJob(resumeId);
      } catch (error) {
        setFalJobs(prev => prev.map(row => row.id === jobId ? { ...row, error: String(error) } : row));
        return false;
      }
      forgetJimengCanvasJob(resumeId);
    }
    const timeoutId = autoDismissTimeouts.current.get(jobId);
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
      autoDismissTimeouts.current.delete(jobId);
    }
    setFalJobs(prev => prev.filter(job => job.id !== jobId));
    return true;
  }, [falJobs]);

  useEffect(() => {
    const timeoutMap = autoDismissTimeouts.current;

    timeoutMap.forEach((timeoutId, jobId) => {
      const job = falJobs.find(j => j.id === jobId);
      if (!job || job.status !== 'COMPLETED') {
        window.clearTimeout(timeoutId);
        timeoutMap.delete(jobId);
      }
    });

    falJobs.forEach(job => {
      if (job.status !== 'COMPLETED' || keepsJimengCanvasQueueRow(job)) {
        return;
      }
      if (timeoutMap.has(job.id)) {
        return;
      }
      const timeoutId = window.setTimeout(() => {
        timeoutMap.delete(job.id);
        setFalJobs(prev => prev.filter(j => j.id !== job.id));
      }, FAL_QUEUE_COMPLETED_AUTO_DISMISS_MS);
      timeoutMap.set(job.id, timeoutId);
    });
  }, [falJobs]);

  useEffect(() => {
    return () => {
      autoDismissTimeouts.current.forEach(timeoutId => {
        window.clearTimeout(timeoutId);
      });
      autoDismissTimeouts.current.clear();
    };
  }, []);

  return { falJobs, setFalJobs, dismissFalJob };
}
