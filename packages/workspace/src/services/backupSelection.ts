import type { BackupSessionSummary } from './backupService';

export type BackupSelection = Omit<BackupSessionSummary, 'createdAt'>;

export interface BackupDeletion {
  deletedIds: string[];
  changedIds: string[];
  failedIds: string[];
}

export const matchesBackupSelection = (current: BackupSelection | undefined, expected: BackupSelection) => Boolean(current
  && current.id === expected.id && current.origin === expected.origin && current.revision === expected.revision
  && current.updatedAt === expected.updatedAt && current.size === expected.size
  && current.fileName === expected.fileName && current.kind === expected.kind);

export const backupBytes = (backups: readonly BackupSelection[]) => backups.reduce((sum, backup) => sum + backup.size, 0);

export const deleteBackupSelection = async (
  backups: readonly BackupSelection[],
  remove: (backup: BackupSelection) => Promise<boolean>,
): Promise<BackupDeletion> => {
  const result: BackupDeletion = { deletedIds: [], changedIds: [], failedIds: [] };
  const seen = new Set<string>();
  for (const backup of backups) {
    if (seen.has(backup.id)) continue;
    seen.add(backup.id);
    try {
      const deleted = await remove(backup);
      (deleted ? result.deletedIds : result.changedIds).push(backup.id);
    } catch {
      result.failedIds.push(backup.id);
    }
  }
  return result;
};
