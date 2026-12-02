import { setTimeout as sleep } from 'node:timers/promises';
import { isWindows } from './platform.mjs';
import { withFileTargetLock } from './file-target-lock.mjs';
import { addReplaceJournalEntry, listReplaceJournalTargets, removeReplaceJournalEntry } from './replace-journal.mjs';
import {
  defaultStaleFileSystem,
  getStaleReplacedFilePath,
  listStaleFilesForTarget,
  pathExists,
  restoreStaleFileWithoutClobber,
  settleStaleGroup,
} from './stale-replaced-files.mjs';

export const REPLACE_FILE_INITIAL_RETRY_DELAYS_MS = Object.freeze([50, 100]);
export const REPLACE_FILE_RETRY_DELAYS_MS = Object.freeze([20, 40, 80, 120, 160, 200, 250, 300, 400, 450]);

const RETRYABLE_REPLACE_ERROR_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const pendingStaleDeletions = new Map();

const isRetryableReplaceError = (error) => RETRYABLE_REPLACE_ERROR_CODES.has(error?.code);

export class StaleReplacedFileError extends Error {
  constructor(targetPath, stalePath, cause) {
    super(`Could not restore ${targetPath}; its previous contents are kept at ${stalePath}.`, { cause });
    this.name = 'StaleReplacedFileError';
    this.targetPath = targetPath;
    this.stalePath = stalePath;
  }
}

const retryOnSharingErrors = async (operation, retryDelaysMs, delayImpl) => {
  const attemptDelaysMs = [0, ...retryDelaysMs];
  for (const [attemptIndex, retryDelayMs] of attemptDelaysMs.entries()) {
    if (retryDelayMs > 0) {
      await delayImpl(retryDelayMs);
    }
    try {
      return await operation();
    } catch (error) {
      if (!isRetryableReplaceError(error) || attemptIndex === attemptDelaysMs.length - 1) {
        throw error;
      }
    }
  }
};

const recordPendingStaleDeletions = (stalePaths, targetPath, { unconditional = false } = {}) => {
  for (const stalePath of stalePaths) {
    pendingStaleDeletions.set(stalePath, { targetPath, unconditional });
  }
};

const hasPendingStaleDeletionsFor = (targetPath) => (
  [...pendingStaleDeletions.values()].some(entry => entry.targetPath === targetPath)
);

const journalMovedAside = (targetPath) => addReplaceJournalEntry(targetPath).catch(() => {});

const releaseJournalEntryIfSettled = async (targetPath) => {
  if (!hasPendingStaleDeletionsFor(targetPath)) {
    await removeReplaceJournalEntry(targetPath).catch(() => {});
  }
};

const removeReplacedStaleFile = async (stalePath, targetPath, fsImpl) => {
  await fsImpl.rm(stalePath, { force: true }).catch(() => recordPendingStaleDeletions([stalePath], targetPath));
  await releaseJournalEntryIfSettled(targetPath);
};

const restoreAfterFailedReplacement = async (stalePath, targetPath, replaceError, options) => {
  let result;
  try {
    result = await retryOnSharingErrors(
      () => restoreStaleFileWithoutClobber(stalePath, targetPath, options.fsImpl),
      options.retryDelaysMs,
      options.delayImpl,
    );
  } catch {
    throw new StaleReplacedFileError(targetPath, stalePath, replaceError);
  }
  if (result.staleRemoved) {
    await releaseJournalEntryIfSettled(targetPath);
  } else {
    recordPendingStaleDeletions([stalePath], targetPath);
  }
  throw replaceError;
};

const renameRetrying = (sourcePath, targetPath, options) => retryOnSharingErrors(
  () => options.fsImpl.rename(sourcePath, targetPath),
  options.retryDelaysMs,
  options.delayImpl,
);

const replaceByMovingTargetAside = async (sourcePath, targetPath, initialError, options) => {
  const stalePath = getStaleReplacedFilePath(targetPath);
  await journalMovedAside(targetPath);
  try {
    await renameRetrying(targetPath, stalePath, options);
  } catch (moveError) {
    await releaseJournalEntryIfSettled(targetPath);
    if (moveError?.code !== 'ENOENT') {
      throw initialError;
    }
    await renameRetrying(sourcePath, targetPath, options);
    return;
  }
  try {
    await renameRetrying(sourcePath, targetPath, options);
  } catch (replaceError) {
    await restoreAfterFailedReplacement(stalePath, targetPath, replaceError, options);
  }
  await removeReplacedStaleFile(stalePath, targetPath, options.fsImpl);
};

const settleTargetUnderLock = async (targetPath, fsImpl) => {
  const stalePaths = await listStaleFilesForTarget(targetPath, fsImpl);
  const discardedStalePaths = stalePaths.filter(isPendingStaleDeletionUnconditional);
  for (const stalePath of discardedStalePaths) {
    await retryPendingStaleDeletion(stalePath, fsImpl);
  }
  const result = await settleStaleGroup(targetPath, stalePaths.filter(stalePath => !isPendingStaleDeletionUnconditional(stalePath)), fsImpl);
  recordPendingStaleDeletions(result.undeleted, targetPath);
  if (result.failures.length === 0) {
    await releaseJournalEntryIfSettled(targetPath);
  }
  return result.failures;
};

const replaceFileOnWindows = async (sourcePath, targetPath, options) => {
  await settleTargetUnderLock(targetPath, options.fsImpl);
  try {
    await retryOnSharingErrors(() => options.fsImpl.rename(sourcePath, targetPath), options.initialRetryDelaysMs, options.delayImpl);
  } catch (initialError) {
    if (!isRetryableReplaceError(initialError)) {
      throw initialError;
    }
    await replaceByMovingTargetAside(sourcePath, targetPath, initialError, options);
  }
};

export const replaceFile = async (sourcePath, targetPath, {
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
  delayImpl = sleep,
  initialRetryDelaysMs = REPLACE_FILE_INITIAL_RETRY_DELAYS_MS,
  retryDelaysMs = REPLACE_FILE_RETRY_DELAYS_MS,
} = {}) => {
  if (!isWindows(platform)) {
    await fsImpl.rename(sourcePath, targetPath);
    return;
  }
  const options = { fsImpl, delayImpl, initialRetryDelaysMs, retryDelaysMs };
  await withFileTargetLock(targetPath, () => replaceFileOnWindows(sourcePath, targetPath, options));
};

export const settleTargetStaleFiles = async (targetPath, {
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
} = {}) => {
  if (!isWindows(platform)) {
    return [];
  }
  return withFileTargetLock(targetPath, () => settleTargetUnderLock(targetPath, fsImpl));
};

export const settleJournaledTargets = async ({
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
} = {}) => {
  if (!isWindows(platform)) {
    return [];
  }
  const failures = [];
  for (const targetPath of await listReplaceJournalTargets()) {
    failures.push(...await settleTargetStaleFiles(targetPath, { platform, fsImpl }));
  }
  return failures;
};

const removeTargetAndStaleCopies = async (targetPath, fsImpl) => {
  await fsImpl.rm(targetPath, { force: true });
  for (const stalePath of await listStaleFilesForTarget(targetPath, fsImpl)) {
    await fsImpl.rm(stalePath, { force: true })
      .catch(() => recordPendingStaleDeletions([stalePath], targetPath, { unconditional: true }));
  }
  await removeReplaceJournalEntry(targetPath).catch(() => {});
};

export const removeFileAndStaleCopies = async (targetPath, {
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
} = {}) => {
  if (!isWindows(platform)) {
    await fsImpl.rm(targetPath, { force: true });
    return;
  }
  await withFileTargetLock(targetPath, () => removeTargetAndStaleCopies(targetPath, fsImpl));
};

const retryPendingStaleDeletion = async (stalePath, fsImpl) => {
  const entry = pendingStaleDeletions.get(stalePath);
  if (!entry) {
    return;
  }
  if (!entry.unconditional && !await pathExists(fsImpl, entry.targetPath).catch(() => false)) {
    pendingStaleDeletions.delete(stalePath);
    return;
  }
  const deleted = await fsImpl.rm(stalePath, { force: true }).then(() => true, () => false);
  if (deleted) {
    pendingStaleDeletions.delete(stalePath);
    await releaseJournalEntryIfSettled(entry.targetPath);
  }
};

export const getPendingStaleDeletions = () => [...pendingStaleDeletions.keys()];

export const isPendingStaleDeletionUnconditional = (stalePath) => pendingStaleDeletions.get(stalePath)?.unconditional === true;

export const retryPendingStaleDeletions = async ({ fsImpl = defaultStaleFileSystem } = {}) => {
  for (const [stalePath, { targetPath }] of [...pendingStaleDeletions.entries()]) {
    await withFileTargetLock(targetPath, () => retryPendingStaleDeletion(stalePath, fsImpl));
  }
};
