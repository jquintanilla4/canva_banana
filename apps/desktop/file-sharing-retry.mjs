import { setTimeout as sleep } from 'node:timers/promises';
import { isWindows } from './platform.mjs';

export const FILE_SHARING_RETRY_DELAYS_MS = Object.freeze([50, 100, 200, 400]);

const SHARING_ERROR_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

export const isFileSharingError = (error) => SHARING_ERROR_CODES.has(error?.code);

export const retryWhileFileIsShared = async (operation, {
  platform = process.platform,
  retryDelaysMs = FILE_SHARING_RETRY_DELAYS_MS,
  delayImpl = sleep,
} = {}) => {
  for (const retryDelayMs of isWindows(platform) ? retryDelaysMs : []) {
    try {
      return await operation();
    } catch (error) {
      if (!isFileSharingError(error)) throw error;
    }
    await delayImpl(retryDelayMs);
  }
  return operation();
};
