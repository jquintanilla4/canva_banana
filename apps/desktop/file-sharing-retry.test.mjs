import { describe, expect, it, vi } from 'vitest';
import { FILE_SHARING_RETRY_DELAYS_MS, retryWhileFileIsShared } from './file-sharing-retry.mjs';

const fileError = code => Object.assign(new Error(code), { code });

describe('retryWhileFileIsShared', () => {
  it('waits out a brief lock on Windows', async () => {
    const delayImpl = vi.fn(async () => {});
    const operation = vi.fn().mockRejectedValueOnce(fileError('EBUSY')).mockRejectedValueOnce(fileError('EPERM')).mockResolvedValue('read');
    await expect(retryWhileFileIsShared(operation, { platform: 'win32', delayImpl })).resolves.toBe('read');
    expect(delayImpl.mock.calls).toEqual([[50], [100]]);
  });

  it('gives up with the real error when the lock stays', async () => {
    const operation = vi.fn().mockRejectedValue(fileError('EBUSY'));
    await expect(retryWhileFileIsShared(operation, { platform: 'win32', delayImpl: async () => {} })).rejects.toMatchObject({ code: 'EBUSY' });
    expect(operation).toHaveBeenCalledTimes(FILE_SHARING_RETRY_DELAYS_MS.length + 1);
  });

  it.each([['win32', 'ENOENT'], ['darwin', 'EPERM']])('fails at once on %s for %s', async (platform, code) => {
    const operation = vi.fn().mockRejectedValue(fileError(code));
    await expect(retryWhileFileIsShared(operation, { platform })).rejects.toMatchObject({ code });
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
