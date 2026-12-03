import { describe, expect, it, vi } from 'vitest';
import { SecretStorageUnavailableError, createSecretCipher } from './secret-cipher.mjs';
import { createFakeSafeStorage } from './settings-secret-test-helpers.mjs';

describe('secret-cipher', () => {
  it('round-trips values through base64 ciphertext', async () => {
    const cipher = createSecretCipher({ safeStorage: createFakeSafeStorage(), platform: 'darwin' });
    const cipherText = await cipher.encrypt('fal-secret');
    expect(cipherText).not.toContain('fal-secret');
    expect(Buffer.from(cipherText, 'base64').toString('utf8')).not.toContain('fal-secret');
    await expect(cipher.decrypt(cipherText)).resolves.toEqual({ value: 'fal-secret', shouldReEncrypt: false });
  });

  it('reports unavailable when the async check resolves false or throws', async () => {
    await expect(createSecretCipher({ safeStorage: createFakeSafeStorage({ available: false }), platform: 'win32' }).isAvailable()).resolves.toBe(false);
    await expect(createSecretCipher({ safeStorage: createFakeSafeStorage({ availabilityThrows: true }), platform: 'win32' }).isAvailable()).resolves.toBe(false);
  });

  it('treats insecure Linux backends as unavailable', async () => {
    for (const backend of ['basic_text', 'unknown']) {
      await expect(createSecretCipher({ safeStorage: createFakeSafeStorage({ backend }), platform: 'linux' }).isAvailable()).resolves.toBe(false);
    }
    await expect(createSecretCipher({ safeStorage: createFakeSafeStorage({ backend: 'gnome_libsecret' }), platform: 'linux' }).isAvailable()).resolves.toBe(true);
  });

  it('does not consult the Linux backend on macOS or Windows', async () => {
    for (const platform of ['darwin', 'win32']) {
      const safeStorage = createFakeSafeStorage({ backend: 'basic_text' });
      const backendSpy = vi.spyOn(safeStorage, 'getSelectedStorageBackend');
      await expect(createSecretCipher({ safeStorage, platform }).isAvailable()).resolves.toBe(true);
      expect(backendSpy).not.toHaveBeenCalled();
    }
  });

  it('rejects fallback encryption even when Linux selected a secure backend', async () => {
    const safeStorage = createFakeSafeStorage({ backend: 'gnome_libsecret' });
    const cipher = createSecretCipher({ safeStorage, platform: 'linux' });
    vi.spyOn(safeStorage, 'encryptStringAsync').mockResolvedValueOnce(Buffer.from('v10fixture'));
    await expect(cipher.encrypt('fixture')).rejects.toBeInstanceOf(SecretStorageUnavailableError);
    vi.spyOn(safeStorage, 'encryptStringAsync').mockResolvedValueOnce(Buffer.from('v11fixture'));
    await expect(cipher.encrypt('fixture')).resolves.toBe(Buffer.from('v11fixture').toString('base64'));
  });

  it('exposes a typed unavailable error', () => {
    const error = new SecretStorageUnavailableError();
    expect(error.code).toBe('SECRET_STORAGE_UNAVAILABLE');
    expect(error).toBeInstanceOf(Error);
  });
});
