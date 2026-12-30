import { readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { retryWhileFileIsShared } from './file-sharing-retry.mjs';
import { removeFileAndStaleCopies } from './replace-file.mjs';

export const matchesBackupVersion = (current, expected) => Boolean(current && expected
  && current.id === expected.id && current.revision === expected.revision
  && current.updatedAt === expected.updatedAt && current.size === expected.size
  && current.fileName === expected.fileName && current.kind === expected.kind);

export const getBackupRollbackPath = (dataPath, writeId) => `${dataPath}.${writeId}.rollback`;

export const getBackupPendingMetaPath = (metaPath, writeId) => `${metaPath}.${writeId}.pending`;

export const settleAllBackupTasks = async (tasks) => {
  const failures = (await Promise.allSettled(tasks)).flatMap(result => result.status === 'rejected' ? [result.reason] : []);
  if (failures.length > 0) {
    throw failures.length === 1 ? failures[0] : new AggregateError(failures, `${failures.length} backup file operations failed.`);
  }
};

const listBackupFileNames = async (directory) => {
  try {
    return await readdir(directory);
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
};

const listBackupLeftovers = async ({ dataPath, metaPath }) => {
  const directory = dirname(dataPath);
  const fileNames = await listBackupFileNames(directory);
  const selectPaths = (ownerPath, suffix) => fileNames
    .filter(fileName => fileName.startsWith(`${basename(ownerPath)}.`) && fileName.endsWith(suffix))
    .map(fileName => join(directory, fileName));
  return { rollbackPaths: selectPaths(dataPath, '.rollback'), pendingMetaPaths: selectPaths(metaPath, '.pending') };
};

const removeAll = (paths, removeFile) => settleAllBackupTasks(paths.map(path => retryWhileFileIsShared(() => removeFile(path))));

export const removeBackupLeftovers = async (paths, { removeFile = removeFileAndStaleCopies } = {}) => {
  const { rollbackPaths, pendingMetaPaths } = await listBackupLeftovers(paths);
  await removeAll([...rollbackPaths, ...pendingMetaPaths], removeFile);
};

export const deleteBackupFiles = async ({ dataPath, metaPath }, { removeFile = removeFileAndStaleCopies } = {}) => {
  const { rollbackPaths, pendingMetaPaths } = await listBackupLeftovers({ dataPath, metaPath });
  await removeAll(rollbackPaths, removeFile);
  await removeAll([dataPath], removeFile);
  await removeAll([metaPath, ...pendingMetaPaths], removeFile);
};
