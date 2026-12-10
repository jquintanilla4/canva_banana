import { useCallback, useLayoutEffect, useRef } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import type { UiMessage } from '../localization/uiMessage';
import type { AppState } from './useCanvasHistory';

const MAX_COPY_ATTEMPTS = 2;
const PROGRESS_DELAY_MS = 400;

type CanvasLoadGuardArgs = {
  getCanvasDocument: () => { state: AppState };
  saveSafetyBackup: (keepIds?: readonly string[]) => Promise<'saved' | 'skipped_empty'>;
  setToastMessage: (message: UiMessage | null) => void;
};

const nextTask = () => new Promise<void>(resolve => { setTimeout(resolve, 0); });

export function useCanvasLoadGuard({ getCanvasDocument, saveSafetyBackup, setToastMessage }: CanvasLoadGuardArgs) {
  const { t } = useLocale();
  const latest = useRef({ saveSafetyBackup, state: getCanvasDocument().state });
  useLayoutEffect(() => {
    latest.current = { saveSafetyBackup, state: getCanvasDocument().state };
  });

  const copyCurrentCanvas = useCallback(async (keepIds: readonly string[]) => {
    for (let attempt = 0; attempt < MAX_COPY_ATTEMPTS; attempt += 1) {
      const captured = latest.current;
      await captured.saveSafetyBackup(keepIds);
      if (getCanvasDocument().state === captured.state) return;
      await nextTask();
    }
    throw new Error('The canvas kept changing while its safety copy was being saved.');
  }, [getCanvasDocument]);

  return useCallback(async (keepIds: readonly string[] = []): Promise<boolean> => {
    let showedProgress = false;
    const progressTimer = setTimeout(() => {
      showedProgress = true;
      setToastMessage({ key: 'snapshot.savingSafetyCopy' });
    }, PROGRESS_DELAY_MS);
    try {
      await copyCurrentCanvas(keepIds);
      return true;
    } catch (error) {
      console.error(error);
      return window.confirm(t('snapshot.safetyCopyFailed'));
    } finally {
      clearTimeout(progressTimer);
      if (showedProgress) setToastMessage(null);
    }
  }, [copyCurrentCanvas, setToastMessage, t]);
}
