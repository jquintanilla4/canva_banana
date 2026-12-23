import { useCallback, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useSaveProgress } from './useSaveProgress';
import type { SnapshotExportOptions, SnapshotExportOutcome, SnapshotSaveNowOutcome } from './useSnapshotIO';

type SaveSnapshotArgs = {
  saveSnapshotNow: () => Promise<SnapshotSaveNowOutcome>;
  isBlocked: boolean;
  documentVersion: number;
  getPendingExport: () => Promise<SnapshotExportOutcome> | null;
  exportSnapshot: (options?: SnapshotExportOptions) => Promise<SnapshotExportOutcome>;
  hasSnapshotFileTarget: () => boolean;
  isSnapshotImporting: () => boolean;
  flushEditors: () => void;
  closeFileMenu: () => void;
};

export function useSaveSnapshot(args: SaveSnapshotArgs) {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const { progress, trackSave } = useSaveProgress(args.documentVersion);

  const saveNow = useCallback(async (target: 'file' | 'file_or_backup' = 'file_or_backup'): Promise<SnapshotSaveNowOutcome> => {
    const { documentVersion, getPendingExport } = latest.current;
    const exporting = getPendingExport();
    if (exporting) {
      const outcome = await exporting;
      if (outcome.status !== 'exported' || latest.current.documentVersion !== documentVersion || latest.current.isSnapshotImporting()) {
        return { status: 'failed' };
      }
    }
    flushSync(latest.current.flushEditors);
    if (target === 'file' && !latest.current.hasSnapshotFileTarget()) return { status: 'no_target' };
    return trackSave(() => latest.current.saveSnapshotNow());
  }, [trackSave]);

  const handleExportSnapshot = useCallback(async (): Promise<void> => {
    flushSync(latest.current.flushEditors);
    await latest.current.exportSnapshot();
  }, []);

  const handleSaveSnapshot = useCallback(async (): Promise<void> => {
    if (latest.current.isBlocked || latest.current.isSnapshotImporting()) return;
    latest.current.closeFileMenu();
    const outcome = await saveNow('file');
    if (outcome.status === 'no_target') await latest.current.exportSnapshot({ intent: 'save' });
  }, [saveNow]);

  return { saveNow, handleSaveSnapshot, handleExportSnapshot, saveProgress: progress };
}
