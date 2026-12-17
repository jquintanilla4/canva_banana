import { getDesktopBridge } from '../services/runtimeConfig';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getBackupSession, listBackupSessions, type BackupSessionSummary } from '../services/backupService';
import { createDesktopSnapshotSource } from '../services/desktopSnapshotSource';
import type { SnapshotByteSource } from '../services/snapshotService';

type UseBackupsManagerArgs = {
  isBackupsOpen: boolean;
  setIsBackupsOpen: (open: boolean) => void;
  importSnapshotFromFile: (file: SnapshotByteSource, backupId: string) => Promise<boolean | void>;
  setError: (message: string | null) => void;
};

export const openBackupSource = async (sessionId: string): Promise<SnapshotByteSource | null> => {
  const fileMenu = getDesktopBridge()?.fileMenu;
  const session = await getBackupSession(sessionId);
  if (!session) return null;
  if (session.source) return createDesktopSnapshotSource(session.source, fileMenu);
  if (session.blob) return new File([session.blob], session.fileName, { type: session.blob.type || 'application/octet-stream' });
  return null;
};

// Backup session listing and restore flow behind the backups modal.
export function useBackupsManager({
  isBackupsOpen,
  setIsBackupsOpen,
  importSnapshotFromFile,
  setError,
}: UseBackupsManagerArgs) {
  const [backupSessions, setBackupSessions] = useState<BackupSessionSummary[]>([]);
  const [isBackupsLoading, setIsBackupsLoading] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const restoringRef = useRef(false);

  const closeBackupsModal = useCallback(() => {
    setIsBackupsOpen(false);
  }, [setIsBackupsOpen]);

  const refreshBackups = useCallback(async () => {
    setIsBackupsLoading(true);
    try {
      const sessions = await listBackupSessions();
      setBackupSessions(sessions);
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : 'Failed to load backups.';
      setError(message);
    } finally {
      setIsBackupsLoading(false);
    }
  }, [setError]);

  const handleRestoreBackup = useCallback(async (sessionId: string) => {
    if (restoringRef.current) return;
    restoringRef.current = true;
    setIsRestoringBackup(true);
    try {
      const source = await openBackupSource(sessionId);
      if (!source) {
        setError('Backup not found.');
        return;
      }
      if (await importSnapshotFromFile(source, sessionId) === false) return;
      setIsBackupsOpen(false);
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : 'Failed to restore backup.';
      setError(message);
    } finally {
      restoringRef.current = false;
      setIsRestoringBackup(false);
    }
  }, [importSnapshotFromFile, setError, setIsBackupsOpen]);

  useEffect(() => {
    if (!isBackupsOpen) {
      return;
    }
    refreshBackups();
  }, [isBackupsOpen, refreshBackups]);

  return {
    backupSessions,
    isBackupsLoading,
    isRestoringBackup,
    closeBackupsModal,
    handleRestoreBackup,
  };
}
