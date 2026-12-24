import { open, rm, stat } from 'node:fs/promises';
import { retryWhileFileIsShared } from './file-sharing-retry.mjs';
import { removeFileAndStaleCopies, replaceFile } from './replace-file.mjs';
import { getBackupPendingMetaPath, getBackupRollbackPath, removeBackupLeftovers } from './snapshot-backup-files.mjs';

const defaultCommitFiles = Object.freeze({ replaceFile, removeFile: removeFileAndStaleCopies });

const backupDataExists = async (dataPath) => {
  try {
    await retryWhileFileIsShared(() => stat(dataPath));
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
};

const stageBackupMeta = async (pendingMetaPath, meta) => {
  let handle;
  try {
    handle = await open(pendingMetaPath, 'wx', 0o600);
    await handle.writeFile(JSON.stringify(meta), 'utf8');
    await handle.sync();
    await handle.close();
  } catch (error) {
    await handle?.close().catch(() => {});
    await rm(pendingMetaPath, { force: true }).catch(() => {});
    throw error;
  }
};

const logCleanupError = error => console.error('Backup cleanup will finish at the next start.', error);

const restorePreviousBackup = async ({ dataPath, pendingMetaPath, rollbackPath }, files) => {
  await files.removeFile(pendingMetaPath).catch(logCleanupError);
  await files.replaceFile(rollbackPath, dataPath).catch(logCleanupError);
};

const discardNewBackup = async ({ dataPath, pendingMetaPath }, files) => {
  try {
    await retryWhileFileIsShared(() => files.removeFile(dataPath));
    await retryWhileFileIsShared(() => files.removeFile(pendingMetaPath));
  } catch (error) {
    logCleanupError(error);
  }
};

export const commitSnapshotBackup = async ({ tempPath, dataPath, metaPath, summary, writeId }, fileOverrides = {}) => {
  const files = { ...defaultCommitFiles, ...fileOverrides };
  const pendingMetaPath = getBackupPendingMetaPath(metaPath, writeId);
  const rollbackPath = getBackupRollbackPath(dataPath, writeId);
  const replacesExisting = await backupDataExists(dataPath);
  await stageBackupMeta(pendingMetaPath, { ...summary, commitId: writeId, replacesExisting });
  let previousMoved = false;
  let dataCommitted = false;
  try {
    if (replacesExisting) {
      await files.replaceFile(dataPath, rollbackPath);
      previousMoved = true;
    }
    await files.replaceFile(tempPath, dataPath);
    dataCommitted = true;
    await files.replaceFile(pendingMetaPath, metaPath);
  } catch (error) {
    if (previousMoved) {
      await restorePreviousBackup({ dataPath, pendingMetaPath, rollbackPath }, files);
    } else if (dataCommitted) {
      await discardNewBackup({ dataPath, pendingMetaPath }, files);
    } else {
      await files.removeFile(pendingMetaPath).catch(logCleanupError);
    }
    throw error;
  }
  await removeBackupLeftovers({ dataPath, metaPath }, files).catch(logCleanupError);
};
