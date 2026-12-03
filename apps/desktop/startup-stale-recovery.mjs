import { isWindows } from './platform.mjs';
import { withFileTargetLock } from './file-target-lock.mjs';
import { settleTargetUnderLock } from './replace-file.mjs';
import {
  incrementReplaceJournalAttempts,
  listReplaceJournalDiscards,
  listReplaceJournalTargets,
  removeReplaceJournalEntry,
} from './replace-journal.mjs';
import { discardStaleCopies, loadDiscardedStalePathPredicate } from './stale-discards.mjs';
import { defaultStaleFileSystem, settleStaleReplacedFilesInDirectory } from './stale-replaced-files.mjs';

export const MAX_STARTUPS_WITH_MISSING_TARGET_DIRECTORY = 10;

const toUnscopedFailure = (error, directoryPath = null) => ({ targetPath: null, stalePath: null, directoryPath, error });

const ageOutMissingDirectoryTarget = async (targetPath) => {
  const attempts = await incrementReplaceJournalAttempts(targetPath).catch(() => 0);
  if (attempts < MAX_STARTUPS_WITH_MISSING_TARGET_DIRECTORY) {
    return [];
  }
  await removeReplaceJournalEntry(targetPath).catch(() => {});
  return [{
    targetPath,
    stalePath: null,
    error: new Error(`Stopped tracking ${targetPath} after ${attempts} startups without its folder.`),
  }];
};

const settleJournaledTarget = async (targetPath, fsImpl) => {
  const failures = await withFileTargetLock(targetPath, () => settleTargetUnderLock(targetPath, fsImpl));
  if (!failures.some(failure => failure.directoryMissing)) {
    return failures;
  }
  return [...failures, ...await ageOutMissingDirectoryTarget(targetPath)];
};

export const settleJournaledTargets = async ({
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
} = {}) => {
  if (!isWindows(platform)) {
    return [];
  }
  let targetPaths;
  try {
    targetPaths = await listReplaceJournalTargets();
  } catch (error) {
    return [toUnscopedFailure(error)];
  }
  const failures = [];
  for (const targetPath of targetPaths) {
    failures.push(...await settleJournaledTarget(targetPath, fsImpl));
  }
  return failures;
};

const settleRecordedDiscards = async (fsImpl) => {
  try {
    await discardStaleCopies(await listReplaceJournalDiscards(), fsImpl);
    return [];
  } catch (error) {
    return [toUnscopedFailure(error)];
  }
};

export const sweepStaleReplacedFiles = async (directoryPath, {
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
} = {}) => {
  if (!isWindows(platform)) {
    return [];
  }
  let isDiscarded;
  try {
    isDiscarded = await loadDiscardedStalePathPredicate();
  } catch (error) {
    return [toUnscopedFailure(error, directoryPath)];
  }
  return settleStaleReplacedFilesInDirectory(directoryPath, {
    platform,
    fsImpl,
    isDiscarded,
    discardStaleFiles: stalePaths => discardStaleCopies(stalePaths, fsImpl),
  });
};

export const settleStartupStaleFiles = async (directoryPaths, {
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
} = {}) => {
  if (!isWindows(platform)) {
    return [];
  }
  const failures = [...await settleRecordedDiscards(fsImpl), ...await settleJournaledTargets({ platform, fsImpl })];
  for (const directoryPath of directoryPaths) {
    failures.push(...await sweepStaleReplacedFiles(directoryPath, { platform, fsImpl }));
  }
  return failures;
};
