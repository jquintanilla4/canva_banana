import { resolve } from 'node:path';

const targetLocks = new Map();

export const getFileTargetKey = (targetPath) => resolve(targetPath).toLowerCase();

export const withFileTargetLock = async (targetPath, task) => {
  const key = getFileTargetKey(targetPath);
  const previous = targetLocks.get(key) ?? Promise.resolve();
  const run = previous.then(task);
  const settled = run.then(() => {}, () => {});
  targetLocks.set(key, settled);
  try {
    return await run;
  } finally {
    if (targetLocks.get(key) === settled) {
      targetLocks.delete(key);
    }
  }
};
