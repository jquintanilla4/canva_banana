import { deleteSelectedBackups, listBackupSessions } from '../services/backupService';
import type { AgentFiles } from '../services/canvasAgent/types';
import { prepareSnapshotSource } from '../services/snapshotSourcePreparation';
import { openBackupSource } from './useBackupsManager';
import { isCanvasContentEmpty, type CanvasContent } from './useCanvasContent';
import type { useSnapshotIO } from './useSnapshotIO';

type SnapshotActions = Pick<ReturnType<typeof useSnapshotIO>,
  'activeSnapshotFileName' | 'hasSnapshotFileTarget' | 'exportSnapshot' | 'saveSafetyBackup' | 'isSnapshotImporting'
  | 'snapshotPickerNeedsClick' | 'importSnapshotWithPicker' | 'importSnapshotFromFile' | 'closeSnapshot'>;

type AgentFilesArgs = SnapshotActions & {
  autosaveEnabled: boolean;
  setAutosaveEnabled: (enabled: boolean) => void;
  getCanvasContent: () => CanvasContent;
  saveNow: AgentFiles['saveNow'];
};

export const useAgentFiles = ({
  activeSnapshotFileName, hasSnapshotFileTarget, autosaveEnabled, setAutosaveEnabled, saveNow, exportSnapshot, saveSafetyBackup,
  isSnapshotImporting, getCanvasContent, snapshotPickerNeedsClick, importSnapshotWithPicker, importSnapshotFromFile, closeSnapshot,
}: AgentFilesArgs): AgentFiles => ({
  state: { fileName: activeSnapshotFileName, savesToFile: hasSnapshotFileTarget(), autosave: autosaveEnabled },
  saveNow,
  exportSnapshot: () => exportSnapshot({ allowPicker: false }),
  setAutosave: setAutosaveEnabled,
  listBackups: () => listBackupSessions(),
  deleteBackups: backups => deleteSelectedBackups(backups),
  saveSafetyBackup,
  isImporting: isSnapshotImporting,
  getContentToken: getCanvasContent,
  isCanvasEmpty: () => isCanvasContentEmpty(getCanvasContent()),
  pickerNeedsClick: snapshotPickerNeedsClick,
  replaceCanvas: async (request, beforeReplace, assertUnchanged) => {
    if (request.source === 'empty') {
      const outcome = await closeSnapshot({
        beforeActivate: async () => {
          await beforeReplace(activeSnapshotFileName ?? '');
          assertUnchanged();
        },
      });
      if (outcome.status === 'superseded') throw new Error('Another file operation took over, so the canvas was not closed.');
      return outcome;
    }
    if (request.source === 'file') {
      const outcome = await importSnapshotWithPicker(() => {}, { beforeImport: beforeReplace, beforeActivate: assertUnchanged, forAgent: true });
      if (outcome.status === 'imported') return { status: 'replaced', fileName: outcome.fileName };
      if (outcome.status === 'failed') throw new Error('Another file operation took over, so this file was not opened.');
      if (outcome.status === 'fallback') return { status: 'unavailable' };
      return { status: outcome.status };
    }
    const backup = (await listBackupSessions()).find(session => session.id === request.backupId);
    if (!backup) return { status: 'not_found' };
    const opened = await openBackupSource(backup.id);
    if (!opened) return { status: 'not_found' };
    await prepareSnapshotSource(opened.source, () => beforeReplace(backup.fileName));
    await importSnapshotFromFile(opened.source, { backup: opened.backup, throwOnError: true, beforeActivate: assertUnchanged });
    return { status: 'replaced', fileName: backup.fileName };
  },
});
