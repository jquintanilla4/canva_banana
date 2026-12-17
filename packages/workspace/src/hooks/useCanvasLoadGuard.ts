import { useCallback, useLayoutEffect, useRef } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import type { UiMessage } from '../localization/uiMessage';
import type { CanvasContent } from './useCanvasContent';
import type { SafetyBackupOutcome } from './useSnapshotIO';

const MAX_COPY_ATTEMPTS = 2;
const PROGRESS_DELAY_MS = 400;
const CANCELLED_NOTICE_MS = 4000;

const GUARD_MESSAGES = {
  load: { nodesRunning: 'snapshot.nodesRunning', safetyCopyFailed: 'snapshot.safetyCopyFailed', cancelled: 'snapshot.loadCancelled' },
  close: { nodesRunning: 'snapshot.closeNodesRunning', safetyCopyFailed: 'snapshot.closeSafetyCopyFailed', cancelled: 'snapshot.closeCancelled' },
} as const;

export type CanvasGuardOptions = { intent?: keyof typeof GUARD_MESSAGES; onSafetyCopy?: (outcome: SafetyBackupOutcome) => void };

type CanvasLoadGuardArgs = {
  getCanvasContent: () => CanvasContent;
  saveSafetyBackup: (keepIds?: readonly string[]) => Promise<SafetyBackupOutcome>;
  setToastMessage: (message: UiMessage | null) => void;
  areNodesRunning: () => boolean;
};

export function useCanvasLoadGuard({ getCanvasContent, saveSafetyBackup, setToastMessage, areNodesRunning }: CanvasLoadGuardArgs) {
  const { t } = useLocale();
  const latestSave = useRef(saveSafetyBackup);
  useLayoutEffect(() => { latestSave.current = saveSafetyBackup; }, [saveSafetyBackup]);

  const copyCurrentCanvas = useCallback(async (isCurrent: () => boolean, keepIds: readonly string[]): Promise<SafetyBackupOutcome | undefined> => {
    let hasSavedCopy = false;
    for (let attempt = 0; attempt < MAX_COPY_ATTEMPTS && isCurrent(); attempt += 1) {
      const captured = getCanvasContent();
      const outcome = await latestSave.current(keepIds);
      hasSavedCopy ||= outcome === 'saved';
      if (getCanvasContent() === captured) return hasSavedCopy ? 'saved' : outcome;
    }
    if (isCurrent()) throw new Error('The canvas kept changing while its safety copy was being saved.');
    return undefined;
  }, [getCanvasContent]);

  return useCallback(async (isCurrent: () => boolean, keepIds: readonly string[] = [], { intent = 'load', onSafetyCopy }: CanvasGuardOptions = {}): Promise<boolean> => {
    const messages = GUARD_MESSAGES[intent];
    const cancelLoad = (): false => {
      setToastMessage({ key: messages.cancelled });
      setTimeout(() => setToastMessage(null), CANCELLED_NOTICE_MS);
      return false;
    };
    const hasAskedAboutRuns = areNodesRunning();
    if (hasAskedAboutRuns && !window.confirm(t(messages.nodesRunning))) return cancelLoad();
    let showedProgress = false;
    const progressTimer = setTimeout(() => {
      if (!isCurrent()) return;
      showedProgress = true;
      setToastMessage({ key: 'snapshot.savingSafetyCopy' });
    }, PROGRESS_DELAY_MS);
    const stopProgress = () => {
      clearTimeout(progressTimer);
      if (showedProgress && isCurrent()) setToastMessage(null);
    };
    try {
      const outcome = await copyCurrentCanvas(isCurrent, keepIds);
      if (outcome) onSafetyCopy?.(outcome);
      stopProgress();
    } catch (error) {
      stopProgress();
      if (!isCurrent()) return false;
      console.error(error);
      if (!window.confirm(t(messages.safetyCopyFailed))) return cancelLoad();
    }
    if (!isCurrent()) return false;
    return hasAskedAboutRuns || !areNodesRunning() || window.confirm(t(messages.nodesRunning)) || cancelLoad();
  }, [areNodesRunning, copyCurrentCanvas, setToastMessage, t]);
}
