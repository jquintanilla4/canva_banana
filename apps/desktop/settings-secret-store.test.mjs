import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as realFs from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { replaceFile, settleTargetStaleFiles } from './replace-file.mjs';
import { REPLACE_JOURNAL_FILE_NAME, configureReplaceJournal } from './replace-journal.mjs';
import { getStaleReplacedFilePath } from './stale-replaced-files.mjs';
import { SecretStorageUnavailableError, createSecretCipher } from './secret-cipher.mjs';
import {
  DESKTOP_SECRETS_FILE_NAME,
  createSettingsSecretStore,
  parseSecretStoreContent,
  resolveDesktopSecretsPath,
} from './settings-secret-store.mjs';
import { createFakeSafeStorage } from './settings-secret-test-helpers.mjs';

let directory;
let storePath;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'canva-banana-secret-store-'));
  storePath = resolveDesktopSecretsPath(directory);
  configureReplaceJournal(join(directory, 'journal', REPLACE_JOURNAL_FILE_NAME));
});

const realStaleFs = { link: realFs.link, readdir: realFs.readdir, rename: realFs.rename, rm: realFs.rm, stat: realFs.stat };
const windowsStoreOptions = {
  replaceFileImpl: (source, target) => replaceFile(source, target, { platform: 'win32', fsImpl: realStaleFs }),
  settleStaleFilesImpl: target => settleTargetStaleFiles(target, { platform: 'win32', fsImpl: realStaleFs }),
};

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const createStore = (safeStorage = createFakeSafeStorage(), overrides = {}) => {
  const cipher = createSecretCipher({ safeStorage, platform: 'darwin' });
  return createSettingsSecretStore({ getStorePath: () => storePath, cipher, ...overrides });
};

describe('settings-secret-store', () => {
  it('stores the file next to user data', () => {
    expect(storePath).toBe(join(directory, DESKTOP_SECRETS_FILE_NAME));
  });

  it('round-trips secrets without writing plaintext', async () => {
    const store = createStore();
    await store.apply({ updates: { FAL_API_KEY: 'fal-secret-value', GEMINI_API_KEY: 'AIza-secret' } });
    const content = await readFile(storePath, 'utf8');
    expect(content).not.toContain('fal-secret-value');
    expect(content).not.toContain('AIza-secret');
    await expect(store.load()).resolves.toEqual({
      values: { FAL_API_KEY: 'fal-secret-value', GEMINI_API_KEY: 'AIza-secret' },
      unreadableKeys: [],
      lockedKeys: [],
    });
  });

  it.skipIf(process.platform === 'win32')('writes the store with owner-only permissions', async () => {
    await createStore().apply({ updates: { FAL_API_KEY: 'fal' } });
    expect((await stat(storePath)).mode & 0o777).toBe(0o600);
  });

  it('removes a cleared entry and deletes the file when empty', async () => {
    const store = createStore();
    await store.apply({ updates: { FAL_API_KEY: 'fal', ARK_API_KEY: 'ark' } });
    await store.apply({ clears: ['FAL_API_KEY'] });
    await expect(store.load()).resolves.toEqual({ values: { ARK_API_KEY: 'ark' }, unreadableKeys: [], lockedKeys: [] });
    await store.apply({ clears: ['ARK_API_KEY'] });
    expect(await readdir(directory)).toEqual([]);
  });

  it('refuses to save secrets when encryption is unavailable but still clears', async () => {
    const safeStorage = createFakeSafeStorage();
    const store = createStore(safeStorage);
    await store.apply({ updates: { FAL_API_KEY: 'fal' } });
    safeStorage.available = false;
    await expect(store.apply({ updates: { ARK_API_KEY: 'ark' } })).rejects.toBeInstanceOf(SecretStorageUnavailableError);
    expect(await readFile(storePath, 'utf8')).not.toContain('ark');
    await store.apply({ clears: ['FAL_API_KEY'] });
    expect(await readdir(directory)).toEqual([]);
  });

  it('reports every stored key as locked when encryption is unavailable', async () => {
    const safeStorage = createFakeSafeStorage();
    const store = createStore(safeStorage);
    await store.apply({ updates: { FAL_API_KEY: 'fal' } });
    safeStorage.available = false;
    await expect(store.load()).resolves.toEqual({ values: {}, unreadableKeys: [], lockedKeys: ['FAL_API_KEY'] });
  });

  it('isolates per-key decrypt failures and keeps their ciphertext', async () => {
    const safeStorage = createFakeSafeStorage();
    const store = createStore(safeStorage);
    await store.apply({ updates: { FAL_API_KEY: 'fal', ARK_API_KEY: 'ark' } });
    const falCipherText = parseSecretStoreContent(await readFile(storePath, 'utf8')).entries.FAL_API_KEY;
    safeStorage.failingCipherTexts.add(falCipherText);
    await expect(store.load()).resolves.toEqual({ values: { ARK_API_KEY: 'ark' }, unreadableKeys: ['FAL_API_KEY'], lockedKeys: [] });
    await store.apply({ updates: { GEMINI_API_KEY: 'gemini' } });
    expect(parseSecretStoreContent(await readFile(storePath, 'utf8')).entries.FAL_API_KEY).toBe(falCipherText);
  });

  it.each(['{broken', '{"version":2,"secrets":{}}', '{"version":1,"secrets":null}'])(
    'refuses to overwrite unreadable store content %s',
    async content => {
      await writeFile(storePath, content);
      const store = createStore();
      await expect(store.load()).rejects.toThrow(/secure key storage/i);
      await expect(store.apply({ updates: { FAL_API_KEY: 'fal' } })).rejects.toThrow(/secure key storage/i);
      expect(await readFile(storePath, 'utf8')).toBe(content);
    },
  );

  it('ignores invalid entries in a readable store', () => {
    expect(parseSecretStoreContent(JSON.stringify({ version: 1, secrets: { TOS_REGION: 'x', FAL_API_KEY: 3, ARK_API_KEY: 'c2VhbGVk' } })).entries)
      .toEqual({ ARK_API_KEY: 'c2VhbGVk' });
  });

  it('ignores non-secret keys in updates', async () => {
    const store = createStore();
    await store.apply({ updates: { TOS_REGION: 'cn-beijing', FAL_API_KEY: 'fal' } });
    expect(Object.keys(parseSecretStoreContent(await readFile(storePath, 'utf8')).entries)).toEqual(['FAL_API_KEY']);
  });

  it('re-encrypts entries when safeStorage asks for it', async () => {
    const safeStorage = createFakeSafeStorage();
    const store = createStore(safeStorage);
    await store.apply({ updates: { FAL_API_KEY: 'fal' } });
    await writeFile(storePath, JSON.stringify({ version: 1, secrets: { FAL_API_KEY: Buffer.from('sealed:laf').toString('base64') } }));
    safeStorage.reEncryptAll = true;
    let encryptCalls = 0;
    const encrypt = safeStorage.encryptStringAsync.bind(safeStorage);
    safeStorage.encryptStringAsync = async (value) => {
      encryptCalls += 1;
      return encrypt(value);
    };
    await expect(store.load()).resolves.toEqual({ values: { FAL_API_KEY: 'fal' }, unreadableKeys: [], lockedKeys: [] });
    expect(encryptCalls).toBe(1);
    expect(JSON.parse(await readFile(storePath, 'utf8')).version).toBe(1);
  });

  it('leaves no temp file behind when the replace fails', async () => {
    const store = createStore(createFakeSafeStorage(), {
      replaceFileImpl: async () => {
        throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      },
    });
    await expect(store.apply({ updates: { FAL_API_KEY: 'fal' } })).rejects.toThrow('EPERM');
    expect(await readdir(directory)).toEqual([]);
  });

  it('verifies stored values against expectations', async () => {
    const store = createStore();
    await store.apply({ updates: { FAL_API_KEY: 'fal' } });
    await expect(store.matches({ FAL_API_KEY: 'fal' })).resolves.toBe(true);
    await expect(store.matches({ FAL_API_KEY: 'other' })).resolves.toBe(false);
    await expect(store.matches({ ARK_API_KEY: 'ark' })).resolves.toBe(false);
  });

  it('treats a cipher that fails to encrypt as unavailable', async () => {
    const safeStorage = createFakeSafeStorage();
    safeStorage.encryptStringAsync = async () => {
      throw new Error('User denied keychain access');
    };
    await expect(createStore(safeStorage).apply({ updates: { FAL_API_KEY: 'fal' } })).rejects.toBeInstanceOf(SecretStorageUnavailableError);
    expect(await readdir(directory)).toEqual([]);
  });

  it('recovers a moved-aside store on Windows before changing it', async () => {
    const store = createStore(createFakeSafeStorage(), windowsStoreOptions);
    await store.apply({ updates: { FAL_API_KEY: 'fal', ARK_API_KEY: 'ark' } });
    await realFs.rename(storePath, getStaleReplacedFilePath(storePath));
    await expect(store.load()).resolves.toEqual({ values: { FAL_API_KEY: 'fal', ARK_API_KEY: 'ark' }, unreadableKeys: [], lockedKeys: [] });
    await realFs.rename(storePath, getStaleReplacedFilePath(storePath));
    await store.apply({ updates: { GEMINI_API_KEY: 'gemini' } });
    await expect(store.load()).resolves.toEqual({
      values: { FAL_API_KEY: 'fal', ARK_API_KEY: 'ark', GEMINI_API_KEY: 'gemini' },
      unreadableKeys: [],
      lockedKeys: [],
    });
  });

  it('refuses to change the store when an interrupted write cannot be settled', async () => {
    const store = createStore(createFakeSafeStorage(), {
      settleStaleFilesImpl: async target => [{ targetPath: target, stalePath: null, error: new Error('EBUSY') }],
    });
    await expect(store.apply({ updates: { FAL_API_KEY: 'fal' } })).rejects.toThrow('interrupted write');
    expect(await readdir(directory)).toEqual([]);
  });

  it('treats a missing store directory on Windows as empty', async () => {
    const store = createSettingsSecretStore({
      getStorePath: () => join(directory, 'missing', DESKTOP_SECRETS_FILE_NAME),
      cipher: createSecretCipher({ safeStorage: createFakeSafeStorage(), platform: 'win32' }),
      ...windowsStoreOptions,
    });
    await expect(store.load()).resolves.toEqual({ values: {}, unreadableKeys: [], lockedKeys: [] });
  });
});

it('encrypts inactive credentials with the active key and keeps them out of runtime values', async () => {
  const store = createStore();
  const updates = { FAL_API_KEY: 'active-key' };
  const profiles = { FAL_API_KEY: { activeId: 'work', entries: [
    { id: 'work', name: 'Studio', values: updates },
    { id: 'home', name: 'Personal', values: { FAL_API_KEY: 'inactive-key' } },
  ] } };
  await store.apply({ updates: { FAL_API_KEY: 'legacy-key' } });
  await store.apply({ profiles });
  const content = await readFile(storePath, 'utf8');
  expect(content).not.toMatch(/active-key|Studio|Personal/);
  expect(Object.keys(JSON.parse(content).secrets)).toEqual(['profiles:FAL_API_KEY']);
  await store.apply({ updates: { ARK_API_KEY: 'unrelated' } });
  await expect(createStore().load()).resolves.toMatchObject({ values: { ...updates, ARK_API_KEY: 'unrelated' }, profiles });
  await store.apply({ profiles: { FAL_API_KEY: null } });
  await expect(store.load()).resolves.toEqual({ values: { ARK_API_KEY: 'unrelated' }, unreadableKeys: [], lockedKeys: [] });
});

it('protects named keys when storage is locked and restores the list after unlock', async () => {
  const safeStorage = createFakeSafeStorage();
  const store = createStore(safeStorage);
  const updates = { VOLCENGINE_ACCESS_KEY: 'private-access' };
  const restored = { ...updates, ARK_API_KEY: '', VOLCENGINE_SECRET_KEY: '' };
  const profiles = { ARK_API_KEY: { activeId: 'work', entries: [{ id: 'work', name: 'Uploads', values: updates }] } };
  await store.apply({ profiles });
  safeStorage.available = false;
  expect(await store.load()).toMatchObject({ values: {}, lockedKeys: ['ARK_API_KEY'] });
  safeStorage.available = true;
  safeStorage.reEncryptAll = true;
  expect(await store.load()).toMatchObject({ values: restored, profiles });
  expect(await createStore().load()).toMatchObject({ values: restored, profiles });
});
