const CIPHER_PREFIX = 'sealed:';

export const createFakeSafeStorage = ({
  available = true,
  availabilityThrows = false,
  backend = 'gnome_libsecret',
  failingCipherTexts = new Set(),
  reEncryptAll = false,
} = {}) => ({
  available,
  availabilityThrows,
  backend,
  failingCipherTexts,
  reEncryptAll,
  isAsyncEncryptionAvailable() {
    if (this.availabilityThrows) {
      return Promise.reject(new Error('keychain locked'));
    }
    return Promise.resolve(this.available);
  },
  getSelectedStorageBackend() {
    return this.backend;
  },
  async encryptStringAsync(plainText) {
    return Buffer.from(`${CIPHER_PREFIX}${[...plainText].reverse().join('')}`, 'utf8');
  },
  async decryptStringAsync(buffer) {
    const text = buffer.toString('utf8');
    if (!text.startsWith(CIPHER_PREFIX) || this.failingCipherTexts.has(buffer.toString('base64'))) {
      throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.');
    }
    return { result: [...text.slice(CIPHER_PREFIX.length)].reverse().join(''), shouldReEncrypt: this.reEncryptAll };
  },
});
