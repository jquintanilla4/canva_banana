import { isLinux } from './platform.mjs';

const INSECURE_LINUX_BACKENDS = new Set(['basic_text', 'unknown']);
const LINUX_FALLBACK_CIPHERTEXT_TAG = Buffer.from('v10');

export class SecretStorageUnavailableError extends Error {
  constructor(options) {
    super('Secure key storage is unavailable on this system, so API keys cannot be saved to disk.', options);
    this.name = 'SecretStorageUnavailableError';
    this.code = 'SECRET_STORAGE_UNAVAILABLE';
  }
}

const hasInsecureLinuxBackend = (safeStorage, platform) => (
  isLinux(platform) && INSECURE_LINUX_BACKENDS.has(safeStorage.getSelectedStorageBackend())
);

export const createSecretCipher = ({ safeStorage, platform = process.platform }) => {
  const isAvailable = async () => {
    try {
      if (hasInsecureLinuxBackend(safeStorage, platform)) {
        return false;
      }
      return (await safeStorage.isAsyncEncryptionAvailable()) === true;
    } catch {
      return false;
    }
  };

  const encrypt = async (plainText) => {
    const encrypted = await safeStorage.encryptStringAsync(plainText);
    if (isLinux(platform) && encrypted.subarray(0, LINUX_FALLBACK_CIPHERTEXT_TAG.length).equals(LINUX_FALLBACK_CIPHERTEXT_TAG)) {
      throw new SecretStorageUnavailableError();
    }
    return encrypted.toString('base64');
  };

  const decrypt = async (cipherText) => {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(cipherText, 'base64'));
    return { value: result, shouldReEncrypt: shouldReEncrypt === true };
  };

  return { isAvailable, encrypt, decrypt };
};
