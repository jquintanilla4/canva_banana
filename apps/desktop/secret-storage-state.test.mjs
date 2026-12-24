import { describe, expect, it } from 'vitest';
import {
  createSecretStorageState,
  describeSecretStorageState,
  withClearedSecrets,
  withMigrationPending,
  withReloadedSecrets,
  withSavedSecrets,
} from './secret-storage-state.mjs';

describe('secret-storage-state', () => {
  it('describes unmanaged dev storage as a plaintext file', () => {
    expect(describeSecretStorageState(createSecretStorageState())).toEqual({
      state: 'plaintextFile',
      encryptionAvailable: false,
      sessionOnlyKeys: [],
      unreadableKeys: [],
      lockedKeys: [],
      migrationPending: false,
      storeReadFailed: false,
    });
  });

  it('is encrypted when the cipher is available and nothing is session-only', () => {
    expect(describeSecretStorageState(createSecretStorageState({ managed: true, encryptionAvailable: true })).state).toBe('encrypted');
    expect(describeSecretStorageState(createSecretStorageState({ managed: true, encryptionAvailable: false })).state).toBe('sessionOnly');
  });

  it('returns to encrypted once session-only keys are persisted or cleared', () => {
    const initial = createSecretStorageState({ managed: true, encryptionAvailable: true });
    const sessionOnly = withSavedSecrets(initial, ['FAL_API_KEY', 'ARK_API_KEY'], { persisted: false, encryptionAvailable: true });
    expect(describeSecretStorageState(sessionOnly).state).toBe('sessionOnly');
    const persisted = withSavedSecrets(sessionOnly, ['FAL_API_KEY'], { persisted: true, encryptionAvailable: true });
    expect(describeSecretStorageState(persisted).state).toBe('sessionOnly');
    expect(describeSecretStorageState(withClearedSecrets(persisted, ['ARK_API_KEY'])).state).toBe('encrypted');
  });

  it('becomes encrypted when a later save persists after the cipher was unavailable at launch', () => {
    const initial = createSecretStorageState({ managed: true, encryptionAvailable: false, lockedKeys: ['FAL_API_KEY'] });
    const saved = withSavedSecrets(initial, ['FAL_API_KEY'], { persisted: true, encryptionAvailable: true });
    expect(describeSecretStorageState(saved)).toMatchObject({ state: 'encrypted', lockedKeys: [] });
  });

  it('drops saved or cleared keys from unreadable and locked lists', () => {
    const initial = createSecretStorageState({
      managed: true,
      encryptionAvailable: false,
      unreadableKeys: ['FAL_API_KEY', 'ARK_API_KEY'],
      lockedKeys: ['GEMINI_API_KEY'],
    });
    const saved = withSavedSecrets(initial, ['FAL_API_KEY'], { persisted: false, encryptionAvailable: false });
    expect(describeSecretStorageState(saved)).toMatchObject({ unreadableKeys: ['ARK_API_KEY'], lockedKeys: ['GEMINI_API_KEY'] });
    const cleared = withClearedSecrets(saved, ['ARK_API_KEY', 'GEMINI_API_KEY']);
    expect(describeSecretStorageState(cleared)).toMatchObject({ unreadableKeys: [], lockedKeys: [] });
  });

  it('replaces locked keys after a reload and keeps earlier unreadable ones', () => {
    const initial = createSecretStorageState({ managed: true, unreadableKeys: ['ARK_API_KEY'], lockedKeys: ['FAL_API_KEY', 'GEMINI_API_KEY'] });
    const reloaded = withReloadedSecrets(initial, { unreadableKeys: ['GEMINI_API_KEY'], lockedKeys: [] });
    expect(describeSecretStorageState(reloaded)).toMatchObject({ unreadableKeys: ['ARK_API_KEY', 'GEMINI_API_KEY'], lockedKeys: [] });
  });

  it('does not offer reset for recovered keys', () => {
    const initial = createSecretStorageState({ managed: true, unreadableKeys: ['ARK_API_KEY'] });
    const reloaded = withReloadedSecrets(initial, { recoveredKeys: ['ARK_API_KEY'], unreadableKeys: [], lockedKeys: [] });
    expect(reloaded.unreadableKeys).toEqual([]);
  });

  it('tracks migration retries', () => {
    const pending = withMigrationPending(createSecretStorageState({ managed: true }), true);
    expect(describeSecretStorageState(pending).migrationPending).toBe(true);
    expect(describeSecretStorageState(withMigrationPending(pending, false)).migrationPending).toBe(false);
  });

  it('reports a store read failure and clears it after recovery', () => {
    const initial = createSecretStorageState({ managed: true, storeReadFailed: true });
    expect(describeSecretStorageState(initial).storeReadFailed).toBe(true);
    const recovered = withReloadedSecrets(initial, { unreadableKeys: [], lockedKeys: [] });
    expect(describeSecretStorageState(recovered).storeReadFailed).toBe(false);
  });
});
