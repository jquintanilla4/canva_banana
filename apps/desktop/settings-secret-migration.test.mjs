import * as realFs from 'node:fs/promises';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REPLACE_JOURNAL_FILE_NAME, configureReplaceJournal, listReplaceJournalDiscards } from './replace-journal.mjs';
import { createSecretCipher } from './secret-cipher.mjs';
import { createSettingsSecretStore, resolveDesktopSecretsPath } from './settings-secret-store.mjs';
import {
  discardStaleSettingsCopies,
  isOrphanedSettingsTempFileName,
  migratePlaintextSecrets,
  removeOrphanedSettingsTempFiles,
} from './settings-secret-migration.mjs';
import { writeDevProfiles } from './settings-key-profiles.mjs';
import { createFakeSafeStorage } from './settings-secret-test-helpers.mjs';
import { readDesktopSettingsFile, writeDesktopSettingsFileAtomic } from './settings-env.mjs';
import { settleStartupStaleFiles } from './startup-stale-recovery.mjs';
import { getStaleReplacedFilePath } from './stale-replaced-files.mjs';

const realStaleFs = { link: realFs.link, readdir: realFs.readdir, rename: realFs.rename, rm: realFs.rm, stat: realFs.stat };
const PLAINTEXT_ENV = [
  '# hand edited',
  'CUSTOM_FLAG="1"',
  'FAL_API_KEY="fal-plain-secret"',
  'TOS_REGION="cn-beijing"',
  'ARK_API_KEY="ark-plain-secret"',
  'MOONSHOT_API_KEY=""',
  '',
].join('\n');

let directory;
let envPath;
let safeStorage;
let cipher;
let store;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'canva-banana-secret-migration-'));
  envPath = join(directory, '.env.local');
  configureReplaceJournal(join(directory, REPLACE_JOURNAL_FILE_NAME));
  safeStorage = createFakeSafeStorage();
  cipher = createSecretCipher({ safeStorage, platform: 'darwin' });
  store = createSettingsSecretStore({ getStorePath: () => resolveDesktopSecretsPath(directory), cipher });
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const writeLegacyFile = async (content) => {
  const legacyDirectory = join(directory, 'legacy');
  await mkdir(legacyDirectory, { recursive: true });
  const legacyPath = join(legacyDirectory, '.env.local');
  await writeFile(legacyPath, content);
  return legacyPath;
};

const migrate = (overrides = {}) => migratePlaintextSecrets({ envPath, store, cipher, platform: 'darwin', ...overrides });

describe('migratePlaintextSecrets', () => {
  it('moves plaintext secrets into the store and scrubs the env file', async () => {
    await writeFile(envPath, PLAINTEXT_ENV);
    await expect(migrate()).resolves.toEqual({ state: 'migrated' });
    const scrubbed = await readFile(envPath, 'utf8');
    expect(scrubbed).not.toContain('plain-secret');
    expect(scrubbed).not.toContain('MOONSHOT_API_KEY');
    expect(scrubbed).toContain('# hand edited');
    expect(scrubbed).toContain('CUSTOM_FLAG="1"');
    expect(scrubbed).toContain('TOS_REGION="cn-beijing"');
    await expect(store.load()).resolves.toEqual({
      values: { FAL_API_KEY: 'fal-plain-secret', ARK_API_KEY: 'ark-plain-secret' },
      unreadableKeys: [],
      lockedKeys: [],
    });
    const storeContent = await readFile(resolveDesktopSecretsPath(directory), 'utf8');
    expect(storeContent).not.toContain('plain-secret');
  });

  it('rotates the selected profile without losing inactive credentials', async () => {
    const home = { id: 'home', name: 'Home', values: { FAL_API_KEY: 'spare' } };
    const work = { id: 'work', name: 'Work', values: { FAL_API_KEY: 'old' } };
    await store.apply({ profiles: { FAL_API_KEY: { activeId: 'work', entries: [home, work] } } });
    await writeFile(envPath, 'FAL_API_KEY="rotated"\n');
    await expect(migrate()).resolves.toEqual({ state: 'migrated' });
    await expect(store.load()).resolves.toMatchObject({
      values: { FAL_API_KEY: 'rotated' },
      profiles: { FAL_API_KEY: { entries: [home, { ...work, values: { FAL_API_KEY: 'rotated' } }] } },
    });
    expect(await readFile(envPath, 'utf8')).not.toContain('rotated');
  });

  it('encrypts and verifies inactive development credentials before scrubbing metadata', async () => {
    const profiles = { FAL_API_KEY: { activeId: 'work', entries: [
      { id: 'work', name: 'Work', values: { FAL_API_KEY: 'active' } },
      { id: 'home', name: 'Home', values: { FAL_API_KEY: 'backup' } },
    ] } };
    const content = writeDevProfiles('FAL_API_KEY="active"\nOTHER=keep\n', profiles);
    await writeFile(envPath, content);
    await expect(migrate()).resolves.toEqual({ state: 'migrated' });
    await expect(store.load()).resolves.toMatchObject({ profiles });
    expect(await readFile(envPath, 'utf8')).toBe('OTHER=keep\n');
  });

  it('leaves the stored group intact after a malformed plaintext edit', async () => {
    const profiles = { FAL_API_KEY: { activeId: 'work', entries: [
      { id: 'work', name: 'Work', values: { FAL_API_KEY: 'valid' } },
    ] } };
    await store.apply({ profiles });
    await writeFile(envPath, 'FAL_API_KEY="invalid\\nentry"\n');
    await expect(migrate()).rejects.toThrow();
    await expect(store.load()).resolves.toMatchObject({ profiles });
  });

  it('is clean on a second run', async () => {
    await writeFile(envPath, PLAINTEXT_ENV);
    await migrate();
    const before = await readFile(envPath, 'utf8');
    await expect(migrate()).resolves.toEqual({ state: 'clean' });
    expect(await readFile(envPath, 'utf8')).toBe(before);
  });

  it('is clean when no env file exists', async () => {
    await expect(migrate()).resolves.toEqual({ state: 'clean' });
    expect(await readdir(directory)).toEqual([]);
  });

  it('lets a hand-edited plaintext key replace a different stored value', async () => {
    await store.apply({ updates: { FAL_API_KEY: 'old-store-value', GEMINI_API_KEY: 'gemini' } });
    await writeFile(envPath, 'FAL_API_KEY="hand-edited"\n');
    await store.apply({ updates: { ARK_API_KEY: 'saved-after-the-edit' } });
    await expect(migrate()).resolves.toEqual({ state: 'migrated' });
    await expect(store.load()).resolves.toMatchObject({
      values: { FAL_API_KEY: 'hand-edited', GEMINI_API_KEY: 'gemini', ARK_API_KEY: 'saved-after-the-edit' },
    });
    expect(await readFile(envPath, 'utf8')).not.toContain('hand-edited');
  });

  it('preserves the first assignment when a later duplicate is blank', async () => {
    await writeFile(envPath, 'export FAL_API_KEY="working"\nFAL_API_KEY=""\n');
    await expect(migrate()).resolves.toEqual({ state: 'migrated' });
    expect((await store.load()).values).toEqual({ FAL_API_KEY: 'working' });
    expect(await readFile(envPath, 'utf8')).toBe('');
  });

  it('only scrubs plaintext that already matches the store', async () => {
    await store.apply({ updates: { FAL_API_KEY: 'same-value' } });
    const applySpy = vi.spyOn(store, 'apply');
    await writeFile(envPath, 'FAL_API_KEY="same-value"\n');
    await expect(migrate()).resolves.toEqual({ state: 'migrated' });
    expect(applySpy).not.toHaveBeenCalled();
    expect(await readFile(envPath, 'utf8')).toBe('');
  });

  it('keeps stored keys the plaintext file does not mention', async () => {
    await writeFile(envPath, 'ARK_API_KEY="ark-plain"\n');
    await store.apply({ updates: { FAL_API_KEY: 'fal-stored' } });
    await migrate();
    await expect(store.load()).resolves.toMatchObject({ values: { FAL_API_KEY: 'fal-stored', ARK_API_KEY: 'ark-plain' } });
  });

  it('treats a missing settings directory on Windows as clean', async () => {
    const missingEnvPath = join(directory, 'missing', '.env.local');
    await expect(migrate({ envPath: missingEnvPath, platform: 'win32', staleFsImpl: realStaleFs })).resolves.toEqual({ state: 'clean' });
  });

  it('leaves the env file untouched when encryption is unavailable', async () => {
    await writeFile(envPath, PLAINTEXT_ENV);
    safeStorage.available = false;
    await expect(migrate()).resolves.toEqual({ state: 'pending' });
    expect(await readFile(envPath, 'utf8')).toBe(PLAINTEXT_ENV);
    expect(await readdir(directory)).toEqual(['.env.local']);
  });

  it('keeps plaintext when the stored values cannot be verified', async () => {
    await writeFile(envPath, PLAINTEXT_ENV);
    const unverifiableStore = { ...store, matches: vi.fn(async () => false) };
    await expect(migrate({ store: unverifiableStore })).resolves.toMatchObject({ state: 'failed' });
    expect(await readFile(envPath, 'utf8')).toBe(PLAINTEXT_ENV);
  });

  it('completes on the next run after the scrub write fails', async () => {
    await writeFile(envPath, PLAINTEXT_ENV);
    const failingAccess = {
      readEnvFile: readDesktopSettingsFile,
      writeEnvFile: async () => {
        throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' });
      },
    };
    await expect(migrate({ envFileAccess: failingAccess })).rejects.toThrow('EBUSY');
    await expect(store.matches({ FAL_API_KEY: 'fal-plain-secret', ARK_API_KEY: 'ark-plain-secret' })).resolves.toBe(true);
    await expect(migrate()).resolves.toMatchObject({ state: 'migrated' });
    expect(await readFile(envPath, 'utf8')).not.toContain('plain-secret');
  });

  it('imports and scrubs the legacy file when there is no current settings file', async () => {
    const legacyPath = await writeLegacyFile('FAL_API_KEY="legacy-secret"\nTOS_REGION="cn-beijing"\n');
    await expect(migrate({ legacyEnvPaths: [legacyPath] })).resolves.toEqual({ state: 'migrated' });
    expect(await readFile(envPath, 'utf8')).toBe('TOS_REGION="cn-beijing"\n');
    const legacyContent = await readFile(legacyPath, 'utf8');
    expect(legacyContent).not.toContain('legacy-secret');
    expect(legacyContent).toContain('TOS_REGION');
    await expect(store.load()).resolves.toMatchObject({ values: { FAL_API_KEY: 'legacy-secret' } });
  });

  it('does not restore an archived key missing from an existing settings file', async () => {
    const legacyPath = await writeLegacyFile('FAL_API_KEY="previously-cleared"\n');
    await writeFile(envPath, '');
    await migrate({ legacyEnvPaths: [legacyPath] });
    expect((await store.load()).values).toEqual({});
    expect(await readFile(legacyPath, 'utf8')).toBe('');
  });

  it('does not let legacy keys override current ones', async () => {
    const legacyPath = await writeLegacyFile('FAL_API_KEY="legacy-secret"\nARK_API_KEY="legacy-ark"\n');
    await writeFile(envPath, 'FAL_API_KEY="current-fal"\n');
    await store.apply({ updates: { ARK_API_KEY: 'current-ark' } });
    await migrate({ legacyEnvPaths: [legacyPath] });
    await expect(store.load()).resolves.toMatchObject({ values: { FAL_API_KEY: 'current-fal', ARK_API_KEY: 'current-ark' } });
    expect(await readFile(legacyPath, 'utf8')).not.toContain('legacy');
  });

  it('leaves legacy keys in place when encryption is unavailable', async () => {
    const legacyPath = await writeLegacyFile('FAL_API_KEY="legacy-secret"\n');
    safeStorage.available = false;
    await expect(migrate({ legacyEnvPaths: [legacyPath] })).resolves.toEqual({ state: 'pending' });
    expect(await readFile(legacyPath, 'utf8')).toContain('legacy-secret');
    expect(await readFile(envPath, 'utf8')).toContain('legacy-secret');
  });

  it('recovers a moved-aside settings file on Windows instead of reporting clean', async () => {
    await writeFile(envPath, PLAINTEXT_ENV);
    await realFs.rename(envPath, getStaleReplacedFilePath(envPath));
    await expect(migrate({ platform: 'win32', staleFsImpl: realStaleFs })).resolves.toEqual({ state: 'migrated' });
    expect(await readFile(envPath, 'utf8')).not.toContain('plain-secret');
    expect((await readdir(directory)).filter(name => name.endsWith('.stale'))).toEqual([]);
    await expect(store.matches({ FAL_API_KEY: 'fal-plain-secret' })).resolves.toBe(true);
  });

  it('fails without touching anything when a moved-aside settings file cannot be recovered', async () => {
    await writeFile(getStaleReplacedFilePath(envPath), PLAINTEXT_ENV);
    const stuckFs = { ...realStaleFs, link: vi.fn(async () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }) };
    await expect(migrate({ platform: 'win32', staleFsImpl: stuckFs })).resolves.toEqual({ state: 'failed' });
    expect((await readdir(directory)).filter(name => name.startsWith('settings-secrets'))).toEqual([]);
  });

  it('keeps migration pending until stale plaintext can be deleted', async () => {
    await writeFile(envPath, 'TOS_REGION=cn-beijing\n');
    const stalePath = getStaleReplacedFilePath(envPath);
    await writeFile(stalePath, 'FAL_API_KEY="old-plaintext"\n');
    const lockedFs = { ...realStaleFs, rm: vi.fn(async () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }) };
    await expect(migrate({ platform: 'win32', staleFsImpl: lockedFs })).resolves.toEqual({ state: 'pending' });
    expect(await readFile(stalePath, 'utf8')).toContain('old-plaintext');
    await expect(migrate({ platform: 'win32', staleFsImpl: realStaleFs })).resolves.toEqual({ state: 'clean' });
    await expect(readFile(stalePath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('keeps cleanup pending after a failed legacy rewrite and retries it', async () => {
    const onLegacyScrubError = vi.fn();
    const legacyPath = await writeLegacyFile('FAL_API_KEY="legacy"\n');
    const access = {
      readEnvFile: readDesktopSettingsFile,
      writeEnvFile: async (path, content) => {
        if (path === legacyPath) {
          throw new Error('read-only');
        }
        await writeDesktopSettingsFileAtomic(path, content);
      },
    };
    await expect(migrate({ legacyEnvPaths: [legacyPath], envFileAccess: access, onLegacyScrubError })).resolves.toEqual({ state: 'pending' });
    await expect(store.matches({ FAL_API_KEY: 'legacy' })).resolves.toBe(true);
    expect(onLegacyScrubError).toHaveBeenCalledWith(legacyPath, expect.any(Error));
    await expect(migrate({ legacyEnvPaths: [legacyPath] })).resolves.toEqual({ state: 'migrated' });
    expect(await readFile(legacyPath, 'utf8')).toBe('');
  });

  it('keeps an unreadable legacy file pending while migrating the current file', async () => {
    const legacyPath = join(directory, 'invalid');
    await mkdir(legacyPath);
    await writeFile(envPath, 'FAL_API_KEY="current"\n');
    await expect(migrate({ legacyEnvPaths: [legacyPath] })).resolves.toEqual({ state: 'pending' });
    expect((await store.load()).values).toEqual({ FAL_API_KEY: 'current' });
  });

  it('defers claiming a first profile when the legacy file cannot be read', async () => {
    const legacyPath = join(directory, 'invalid');
    await mkdir(legacyPath);
    await expect(migrate({ legacyEnvPaths: [legacyPath] })).resolves.toEqual({ state: 'deferred' });
    await expect(readFile(envPath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('removeOrphanedSettingsTempFiles', () => {
  it('removes only settings temp files', async () => {
    const orphan = '.env.local.3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e.tmp';
    await writeFile(join(directory, orphan), 'FAL_API_KEY="leaked"');
    await writeFile(join(directory, 'chat-history.json.abcdef123456.tmp'), 'x');
    await writeFile(join(directory, '.env.local'), '');
    await removeOrphanedSettingsTempFiles(envPath);
    expect((await readdir(directory)).sort()).toEqual(['.env.local', 'chat-history.json.abcdef123456.tmp']);
  });

  it('matches the settings temp name pattern exactly', () => {
    expect(isOrphanedSettingsTempFileName('.env.local', '.env.local.3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e.tmp')).toBe(true);
    expect(isOrphanedSettingsTempFileName('.env.local', '.env.local.other.tmp')).toBe(false);
    expect(isOrphanedSettingsTempFileName('.env.local', '.env.localx.3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e.tmp')).toBe(false);
  });

  it('ignores a missing directory', async () => {
    await expect(removeOrphanedSettingsTempFiles(join(directory, 'missing', '.env.local'))).resolves.toBeUndefined();
  });
});

describe('discardStaleSettingsCopies', () => {
  it('never touches the filesystem off Windows', async () => {
    const fsImpl = { readdir: vi.fn(), rm: vi.fn(), stat: vi.fn() };
    await discardStaleSettingsCopies(envPath, { platform: 'darwin', fsImpl });
    expect(fsImpl.readdir).not.toHaveBeenCalled();
    expect(fsImpl.rm).not.toHaveBeenCalled();
    expect(fsImpl.stat).not.toHaveBeenCalled();
  });

  it('deletes stale plaintext copies on Windows', async () => {
    await writeFile(envPath, 'TOS_REGION="cn-beijing"\n');
    const stalePath = getStaleReplacedFilePath(envPath);
    await writeFile(stalePath, 'FAL_API_KEY="old-plaintext"\n');
    await discardStaleSettingsCopies(envPath, { platform: 'win32', fsImpl: realStaleFs });
    expect((await readdir(directory)).filter(name => name.endsWith('.stale'))).toEqual([]);
  });

  it('keeps stale copies when the target is missing', async () => {
    const stalePath = getStaleReplacedFilePath(envPath);
    await writeFile(stalePath, 'FAL_API_KEY="only-copy"\n');
    await expect(discardStaleSettingsCopies(envPath, { platform: 'win32', fsImpl: realStaleFs })).resolves.toEqual([stalePath]);
    expect(await readFile(stalePath, 'utf8')).toContain('only-copy');
  });

  it('journals undeletable copies so startup never restores them', async () => {
    await writeFile(envPath, 'TOS_REGION="cn-beijing"\n');
    const stalePath = getStaleReplacedFilePath(envPath);
    await writeFile(stalePath, 'FAL_API_KEY="old-plaintext"\n');
    const lockedFs = { ...realStaleFs, rm: vi.fn(async () => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); }) };
    await discardStaleSettingsCopies(envPath, { platform: 'win32', fsImpl: lockedFs });
    expect(await listReplaceJournalDiscards()).toEqual([stalePath]);
    await rm(envPath);
    await settleStartupStaleFiles([directory], { platform: 'win32', fsImpl: realStaleFs });
    expect((await readdir(directory)).filter(name => name.startsWith('.env.local') || name.startsWith('..env.local'))).toEqual([]);
  });
});
