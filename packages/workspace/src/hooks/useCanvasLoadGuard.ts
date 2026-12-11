import { useCallback, useLayoutEffect, useRef } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import type { UiMessage } from '../localization/uiMessage';
import type { CanvasContent } from './useCanvasContent';
import type { SafetyBackupOutcome } from './useSnapshotIO';

const MAX_COPY_ATTEMPTS = 2;
const PROGRESS_DELAY_MS = 400;
const CANCELLED_NOTICE_MS = 4000;

type CanvasLoadGuardArgs = {
  getCanvasContent: () => CanvasContent;
  saveSafetyBackup: (keepIds?: readonly string[]) => Promise<SafetyBackupOutcome>;
  setToastMessage: (message: UiMessage | null) => void;
};

export function useCanvasLoadGuard({ getCanvasContent, saveSafetyBackup, setToastMessage }: CanvasLoadGuardArgs) {
  const { t } = useLocale();
  const latestSave = useRef(saveSafetyBackup);
  useLayoutEffect(() => { latestSave.current = saveSafetyBackup; }, [saveSafetyBackup]);

  const copyCurrentCanvas = useCallback(async (isCurrent: () => boolean, keepIds: readonly string[]) => {
    for (let attempt = 0; attempt < MAX_COPY_ATTEMPTS && isCurrent(); attempt += 1) {
      const captured = getCanvasContent();
      await latestSave.current(keepIds);
      if (getCanvasContent() === captured) return;
    }
    if (isCurrent()) throw new Error('The canvas kept changing while its safety copy was being saved.');
  }, [getCanvasContent]);

  return useCallback(async (isCurrent: () => boolean, keepIds: readonly string[] = []): Promise<boolean> => {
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
      await copyCurrentCanvas(isCurrent, keepIds);
      stopProgress();
      return isCurrent();
    } catch (error) {
      stopProgress();
      if (!isCurrent()) return false;
      console.error(error);
      if (window.confirm(t('snapshot.safetyCopyFailed'))) return true;
      setToastMessage({ key: 'snapshot.loadCancelled' });
      setTimeout(() => setToastMessage(null), CANCELLED_NOTICE_MS);
      return false;
    }
  }, [copyCurrentCanvas, setToastMessage, t]);
}
