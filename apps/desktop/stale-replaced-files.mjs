import { randomBytes } from 'node:crypto';
import { link, readdir, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { isWindows } from './platform.mjs';

export const defaultStaleFileSystem = Object.freeze({ link, readdir, rename, rm, stat });

const STALE_REPLACED_FILE_PATTERN = /^\.(.+)\.[0-9a-f]{16}\.stale$/;
const LINK_UNSUPPORTED_ERROR_CODES = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'ENOSYS']);

export const getStaleReplacedFilePath = (targetPath, id = randomBytes(8).toString('hex')) => (
  join(dirname(targetPath), `.${basename(targetPath)}.${id}.stale`)
);

export const isStaleReplacedFileName = (fileName) => STALE_REPLACED_FILE_PATTERN.test(fileName);

export const getReplacedTargetFileName = (staleFileName) => STALE_REPLACED_FILE_PATTERN.exec(staleFileName)?.[1] ?? null;

const getTargetGroupKey = (targetFileName) => targetFileName.toLowerCase();

export const pathExists = async (fsImpl, path) => {
  try {
    await fsImpl.stat(path);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
};

const NOT_RESTORED = Object.freeze({ restored: false, staleRemoved: false });

const restoreByRenamingIntoMissingTarget = async (stalePath, targetPath, fsImpl) => {
  if (await pathExists(fsImpl, targetPath)) {
    return NOT_RESTORED;
  }
  await fsImpl.rename(stalePath, targetPath);
  return { restored: true, staleRemoved: true };
};

export const restoreStaleFileWithoutClobber = async (stalePath, targetPath, fsImpl = defaultStaleFileSystem) => {
  try {
    await fsImpl.link(stalePath, targetPath);
  } catch (error) {
    if (error?.code === 'EEXIST') {
      return NOT_RESTORED;
    }
    if (!LINK_UNSUPPORTED_ERROR_CODES.has(error?.code)) {
      throw error;
    }
    return restoreByRenamingIntoMissingTarget(stalePath, targetPath, fsImpl);
  }
  const staleRemoved = await fsImpl.rm(stalePath, { force: true }).then(() => true, () => false);
  return { restored: true, staleRemoved };
};

const removeStaleFiles = async (stalePaths, fsImpl) => {
  const undeleted = [];
  for (const stalePath of stalePaths) {
    await fsImpl.rm(stalePath, { force: true }).catch(() => undeleted.push(stalePath));
  }
  return undeleted;
};

const readStaleModifiedTime = async (stalePath, fsImpl) => {
  try {
    return { stalePath, mtimeMs: (await fsImpl.stat(stalePath)).mtimeMs };
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw Object.assign(error, { stalePath });
  }
};

const sortNewestFirst = async (stalePaths, fsImpl) => {
  const entries = await Promise.all(stalePaths.map(stalePath => readStaleModifiedTime(stalePath, fsImpl)));
  return entries
    .filter(Boolean)
    .sort((left, right) => right.mtimeMs - left.mtimeMs)
    .map(entry => entry.stalePath);
};

const SETTLED_CLEANLY = Object.freeze({ failures: [], undeleted: [] });

const restoreNewestStaleCopy = async (targetPath, stalePaths, fsImpl) => {
  const [newestStalePath, ...olderStalePaths] = await sortNewestFirst(stalePaths, fsImpl);
  if (!newestStalePath) {
    return SETTLED_CLEANLY;
  }
  let restoreResult;
  try {
    restoreResult = await restoreStaleFileWithoutClobber(newestStalePath, targetPath, fsImpl);
  } catch (error) {
    return { failures: [{ targetPath, stalePath: newestStalePath, error }], undeleted: [] };
  }
  const leftoverStalePaths = restoreResult.staleRemoved ? olderStalePaths : [newestStalePath, ...olderStalePaths];
  return { failures: [], undeleted: await removeStaleFiles(leftoverStalePaths, fsImpl) };
};

const settleStaleGroupUnsafe = async (targetPath, stalePaths, fsImpl) => {
  if (await pathExists(fsImpl, targetPath)) {
    return { failures: [], undeleted: await removeStaleFiles(stalePaths, fsImpl) };
  }
  return restoreNewestStaleCopy(targetPath, stalePaths, fsImpl);
};

export const settleStaleGroup = async (targetPath, stalePaths, fsImpl = defaultStaleFileSystem) => {
  if (stalePaths.length === 0) {
    return SETTLED_CLEANLY;
  }
  try {
    return await settleStaleGroupUnsafe(targetPath, stalePaths, fsImpl);
  } catch (error) {
    return { failures: [{ targetPath, stalePath: error?.stalePath ?? null, error }], undeleted: [] };
  }
};

export class StaleDirectoryUnreadableError extends Error {
  constructor(directoryPath, cause) {
    super(`Could not read ${directoryPath} to check for stale replaced files.`, { cause });
    this.name = 'StaleDirectoryUnreadableError';
    this.directoryPath = directoryPath;
    this.directoryMissing = cause?.code === 'ENOENT';
  }
}

const listStaleFileNames = async (directoryPath, fsImpl) => {
  try {
    return (await fsImpl.readdir(directoryPath)).filter(isStaleReplacedFileName);
  } catch (error) {
    throw new StaleDirectoryUnreadableError(directoryPath, error);
  }
};

export const listStaleFilesForTarget = async (targetPath, fsImpl = defaultStaleFileSystem) => {
  const directoryPath = dirname(targetPath);
  const targetKey = getTargetGroupKey(basename(targetPath));
  return (await listStaleFileNames(directoryPath, fsImpl))
    .filter(fileName => getTargetGroupKey(getReplacedTargetFileName(fileName)) === targetKey)
    .map(fileName => join(directoryPath, fileName));
};

export const settleStaleFilesForTarget = async (targetPath, fsImpl = defaultStaleFileSystem) => (
  settleStaleGroup(targetPath, await listStaleFilesForTarget(targetPath, fsImpl), fsImpl)
);

const groupStaleFileNamesByTarget = (staleFileNames) => {
  const groups = new Map();
  for (const fileName of staleFileNames) {
    const targetFileName = getReplacedTargetFileName(fileName);
    const key = getTargetGroupKey(targetFileName);
    const group = groups.get(key) ?? { targetFileName, staleFileNames: [] };
    group.staleFileNames.push(fileName);
    groups.set(key, group);
  }
  return [...groups.values()];
};

const neverDiscarded = () => false;

const createDiscardedStaleFileRemover = (fsImpl) => async (stalePaths) => {
  for (const stalePath of stalePaths) {
    await fsImpl.rm(stalePath, { force: true }).catch(() => {});
  }
};

const settleDirectoryGroup = async (directoryPath, group, { isDiscarded, discardStaleFiles }, fsImpl) => {
  const stalePaths = group.staleFileNames.map(fileName => join(directoryPath, fileName));
  await discardStaleFiles(stalePaths.filter(isDiscarded));
  const result = await settleStaleGroup(
    join(directoryPath, group.targetFileName),
    stalePaths.filter(stalePath => !isDiscarded(stalePath)),
    fsImpl,
  );
  return result.failures;
};

const listDirectoryStaleFileNames = async (directoryPath, fsImpl) => {
  try {
    return { staleFileNames: await listStaleFileNames(directoryPath, fsImpl), failures: [] };
  } catch (error) {
    const failures = error.directoryMissing ? [] : [{ targetPath: null, stalePath: null, directoryPath, error }];
    return { staleFileNames: [], failures };
  }
};

export const settleStaleReplacedFilesInDirectory = async (directoryPath, {
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
  isDiscarded = neverDiscarded,
  discardStaleFiles = createDiscardedStaleFileRemover(fsImpl),
} = {}) => {
  if (!isWindows(platform)) {
    return [];
  }
  const { staleFileNames, failures } = await listDirectoryStaleFileNames(directoryPath, fsImpl);
  for (const group of groupStaleFileNamesByTarget(staleFileNames)) {
    failures.push(...await settleDirectoryGroup(directoryPath, group, { isDiscarded, discardStaleFiles }, fsImpl));
  }
  return failures;
};
