import { randomBytes } from 'node:crypto';
import { chmod, mkdir, open, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { removeFileAndStaleCopies, replaceFile, settleTargetStaleFiles } from './replace-file.mjs';
import { SecretStorageUnavailableError } from './secret-cipher.mjs';
import { parseProfile, profileValues, services } from './settings-key-profiles.mjs';
import { isSecretDesktopSettingKey } from './settings-env.mjs';

export const DESKTOP_SECRETS_FILE_NAME = 'settings-secrets.json';
const SECRET_STORE_VERSION = 1;
const profilePrefix = 'profiles:';
const isProfile = key => key.startsWith(profilePrefix) && services.has(key.slice(profilePrefix.length));
const settingKey = key => isProfile(key) ? key.slice(profilePrefix.length) : key;
const settingKeys = keys => [...new Set(keys.map(settingKey))];

export const resolveDesktopSecretsPath = (userDataPath) => join(userDataPath, DESKTOP_SECRETS_FILE_NAME);

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export class SecretStoreReadError extends Error {}

export const parseSecretStoreContent = (content) => {
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new SecretStoreReadError('Secure key storage contains invalid JSON.');
  }
  if (!isPlainObject(parsed) || parsed.version !== SECRET_STORE_VERSION || !isPlainObject(parsed.secrets)) {
    throw new SecretStoreReadError('Secure key storage has an unsupported format.');
  }
  const entries = Object.fromEntries(Object.entries(parsed.secrets).filter(([key, value]) => (
    (isSecretDesktopSettingKey(key) || isProfile(key)) && typeof value === 'string' && value.length > 0
  )));
  return { entries };
};

export const serializeSecretStoreContent = (entries) => (
  `${JSON.stringify({ version: SECRET_STORE_VERSION, secrets: entries }, null, 2)}\n`
);

const readStoreContent = async (storePath) => {
  try {
    return await readFile(storePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null;
    }
    throw new SecretStoreReadError('Could not read secure key storage.', { cause: error });
  }
};

const writePrivateFileDurably = async (filePath, content) => {
  const handle = await open(filePath, 'wx', 0o600);
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
};

const createStoreFileWriter = ({ replaceFileImpl, removeFileImpl }) => async (storePath, entries) => {
  if (Object.keys(entries).length === 0) {
    await removeFileImpl(storePath);
    return;
  }
  await mkdir(dirname(storePath), { recursive: true });
  const tempPath = `${storePath}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writePrivateFileDurably(tempPath, serializeSecretStoreContent(entries));
    await replaceFileImpl(tempPath, storePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
  await chmod(storePath, 0o600).catch(() => {});
};

const decryptEntries = async (entries, cipher) => {
  const values = {};
  const unreadableKeys = [];
  const reEncryptKeys = [];
  for (const [key, cipherText] of Object.entries(entries)) {
    try {
      const { value, shouldReEncrypt } = await cipher.decrypt(cipherText);
      values[key] = value;
      if (shouldReEncrypt) {
        reEncryptKeys.push(key);
      }
    } catch {
      unreadableKeys.push(key);
    }
  }
  return { values, unreadableKeys, reEncryptKeys };
};

const encryptValues = async (values, cipher) => {
  const entries = {};
  for (const [key, value] of Object.entries(values)) {
    entries[key] = await cipher.encrypt(value);
  }
  return entries;
};

export class SecretStoreUnsettledError extends SecretStoreReadError {
  constructor(storePath, failures) {
    super(`Could not recover an interrupted write of ${storePath}.`, { cause: failures[0]?.error });
    this.name = 'SecretStoreUnsettledError';
  }
}

const encryptOrThrowUnavailable = async (values, cipher) => {
  try {
    return await encryptValues(values, cipher);
  } catch (error) {
    throw new SecretStorageUnavailableError({ cause: error });
  }
};

export const createSettingsSecretStore = ({
  getStorePath,
  cipher,
  replaceFileImpl = replaceFile,
  removeFileImpl = removeFileAndStaleCopies,
  settleStaleFilesImpl = settleTargetStaleFiles,
}) => {
  const writeStoreFile = createStoreFileWriter({ replaceFileImpl, removeFileImpl });

  const readEntries = async () => {
    const storePath = getStorePath();
    const failures = await settleStaleFilesImpl(storePath);
    if (!failures.every(failure => failure.directoryMissing === true)) {
      throw new SecretStoreUnsettledError(storePath, failures);
    }
    const content = await readStoreContent(storePath);
    return content === null ? {} : parseSecretStoreContent(content).entries;
  };

  const reEncrypt = async (entries, values, reEncryptKeys) => {
    const refreshed = await encryptValues(Object.fromEntries(reEncryptKeys.map(key => [key, values[key]])), cipher);
    await writeStoreFile(getStorePath(), { ...entries, ...refreshed });
  };

  const load = async () => {
    const entries = await readEntries();
    if (!await cipher.isAvailable()) {
      const keys = Object.keys(entries);
      return { values: {}, unreadableKeys: [], lockedKeys: settingKeys(keys) };
    }
    const { values, unreadableKeys, reEncryptKeys } = await decryptEntries(entries, cipher);
    if (reEncryptKeys.length > 0) {
      await reEncrypt(entries, values, reEncryptKeys).catch(() => {});
    }
    const profiles = {};
    for (const key of Object.keys(values)) {
      if (!isProfile(key)) continue;
      const service = settingKey(key);
      try {
        profiles[service] = parseProfile(service, JSON.parse(values[key]));
      } catch {
        unreadableKeys.push(service);
      }
      delete values[key];
    }
    return {
      values: { ...values, ...profileValues(profiles) },
      ...(Object.keys(profiles).length ? { profiles } : {}),
      unreadableKeys: settingKeys(unreadableKeys),
      lockedKeys: [],
    };
  };

  const apply = async ({ updates = {}, clears = [], profiles = {} } = {}) => {
    const pending = Object.fromEntries(Object.entries(updates).filter(([key]) => isSecretDesktopSettingKey(key)));
    const removals = clears.filter(isSecretDesktopSettingKey);
    for (const [service, value] of Object.entries(profiles)) {
      if (!services.has(service)) continue;
      removals.push(...services.get(service));
      if (value === null) removals.push(profilePrefix + service);
      else pending[profilePrefix + service] = JSON.stringify(parseProfile(service, value));
    }
    const hasUpdates = Object.keys(pending).length > 0;
    if (hasUpdates && !await cipher.isAvailable()) {
      throw new SecretStorageUnavailableError();
    }
    const entries = await readEntries();
    const nextEntries = { ...entries };
    for (const key of removals) {
      delete nextEntries[key];
    }
    Object.assign(nextEntries, await encryptOrThrowUnavailable(pending, cipher));
    if (!hasUpdates && Object.keys(nextEntries).length === Object.keys(entries).length) {
      return;
    }
    await writeStoreFile(getStorePath(), nextEntries);
  };

  const matches = async (expectedValues, expectedProfiles = {}) => {
    const { values, profiles } = await load();
    return Object.entries(expectedValues).every(([key, value]) => values[key] === value)
      && Object.entries(expectedProfiles).every(([key, value]) => isDeepStrictEqual(profiles?.[key], value));
  };

  return { load, apply, matches };
};
