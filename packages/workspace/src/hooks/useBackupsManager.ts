import { getDesktopBridge } from '../services/runtimeConfig';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import { deleteSelectedBackups, getBackupSession, listBackupSessions, type BackupSessionSummary } from '../services/backupService';
import { createDesktopSnapshotSource } from '../services/desktopSnapshotSource';
import type { SnapshotByteSource } from '../services/snapshotService';

type UseBackupsManagerArgs = {
  isBackupsOpen: boolean;
  setIsBackupsOpen: (open: boolean) => void;
  importSnapshotFromFile: (file: SnapshotByteSource, backup: BackupSessionSummary) => Promise<boolean | void>;
};

export const openBackupSource = async (sessionId: string): Promise<{ source: SnapshotByteSource; backup: BackupSessionSummary } | null> => {
  const fileMenu = getDesktopBridge()?.fileMenu;
  const session = await getBackupSession(sessionId);
  if (!session) return null;
  const { source, blob, ...backup } = session;
  if (source) return { source: createDesktopSnapshotSource(source, fileMenu), backup: { ...backup, origin: 'desktop' } };
  if (blob) return { source: new File([blob], backup.fileName, { type: blob.type || 'application/octet-stream' }), backup };
  return null;
};

// Backup session listing and restore flow behind the backups modal.
export function useBackupsManager({
  isBackupsOpen,
  setIsBackupsOpen,
  importSnapshotFromFile,
}: UseBackupsManagerArgs) {
  const [backupSessions, setBackupSessions] = useState<BackupSessionSummary[]>([]);
  const [isBackupsLoading, setIsBackupsLoading] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const { t } = useLocale();
  const [isDeletingBackup, setIsDeletingBackup] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const loadId = useRef(0);

  const closeBackupsModal = useCallback(() => {
    setIsBackupsOpen(false);
  }, [setIsBackupsOpen]);

  const refreshBackups = useCallback(async () => {
    const id = ++loadId.current;
    setIsBackupsLoading(true);
    try {
      const sessions = await listBackupSessions();
      if (id === loadId.current) setBackupSessions(sessions);
    } catch (err) {
      console.error(err);
      if (id === loadId.current) setBackupError(t('backups.loadFailed'));
    } finally {
      if (id === loadId.current) setIsBackupsLoading(false);
    }
  }, [t]);

  const handleDeleteBackups = useCallback(async (backups: BackupSessionSummary[]) => {
    if (busyRef.current || !backups.length) return;
    busyRef.current = true;
    setIsDeletingBackup(true);
    setBackupError(null);
    try {
      const { deletedIds, changedIds, failedIds } = await deleteSelectedBackups(backups);
      setBackupSessions(current => current.filter(item => !deletedIds.includes(item.id)));
      if (changedIds.length || failedIds.length) {
        setBackupError(backups.length === 1
          ? t(failedIds.length ? 'backups.deleteFailed' : 'backups.changed')
          : t('backups.partialDelete', { deleted: deletedIds.length, count: backups.length, changed: changedIds.length, failed: failedIds.length }));
      }
    } finally {
      await refreshBackups();
      busyRef.current = false;
      setIsDeletingBackup(false);
    }
  }, [refreshBackups, t]);

  const handleRestoreBackup = useCallback(async (sessionId: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setIsRestoringBackup(true);
    setBackupError(null);
    try {
      const opened = await openBackupSource(sessionId);
      if (!opened) {
        setBackupError(t('backups.missing'));
        return;
      }
      if (await importSnapshotFromFile(opened.source, opened.backup) === false) return;
      setIsBackupsOpen(false);
    } catch (err) {
      console.error(err);
      setBackupError(err instanceof Error ? err.message : t('backups.restoreFailed'));
    } finally {
      busyRef.current = false;
      setIsRestoringBackup(false);
    }
  }, [importSnapshotFromFile, setIsBackupsOpen, t]);

  useEffect(() => {
    if (!isBackupsOpen) {
      return;
    }
    setBackupError(null);
    void refreshBackups();
  }, [isBackupsOpen, refreshBackups]);

  return {
    backupSessions,
    isBackupsLoading,
    isRestoringBackup,
    closeBackupsModal,
    handleRestoreBackup,
    handleDeleteBackups, isDeletingBackup, backupError,
  };
}
