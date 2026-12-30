import { existsSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { withFileTargetLock } from './file-target-lock.mjs';
import { isWindows } from './platform.mjs';
import { settleTargetStaleFiles } from './replace-file.mjs';
import { extractPlaintextSecrets, readDesktopSettingsFile, writeDesktopSettingsFileAtomic } from './settings-env.mjs';
import { activeValues, readDevProfiles, services, writeDevProfiles } from './settings-key-profiles.mjs';
import { discardStaleCopies } from './stale-discards.mjs';
import { defaultStaleFileSystem, listStaleFilesForTarget, pathExists } from './stale-replaced-files.mjs';

const ORPHANED_TEMP_SUFFIX = /^\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp$/;

export const isOrphanedSettingsTempFileName = (envFileName, candidateFileName) => (
  candidateFileName.startsWith(envFileName)
  && ORPHANED_TEMP_SUFFIX.test(candidateFileName.slice(envFileName.length))
);

export const removeOrphanedSettingsTempFiles = async (envPath, { fsImpl = { readdir, rm } } = {}) => {
  let fileNames;
  try {
    fileNames = await fsImpl.readdir(dirname(envPath));
  } catch {
    return;
  }
  const envFileName = basename(envPath);
  for (const fileName of fileNames.filter(name => isOrphanedSettingsTempFileName(envFileName, name))) {
    await fsImpl.rm(join(dirname(envPath), fileName), { force: true }).catch(() => {});
  }
};

const listStaleSettingsCopies = async (envPath, fsImpl) => {
  try {
    return await listStaleFilesForTarget(envPath, fsImpl);
  } catch (error) {
    if (error?.directoryMissing) {
      return [];
    }
    throw error;
  }
};

export const discardStaleSettingsCopies = async (envPath, {
  platform = process.platform,
  fsImpl = defaultStaleFileSystem,
} = {}) => {
  if (!isWindows(platform)) {
    return [];
  }
  return withFileTargetLock(envPath, async () => {
    const stalePaths = await listStaleSettingsCopies(envPath, fsImpl);
    if (stalePaths.length === 0 || !await pathExists(fsImpl, envPath)) {
      return stalePaths;
    }
    return discardStaleCopies(stalePaths, fsImpl, { persistUndeletedFor: envPath });
  });
};

const defaultEnvFileAccess = Object.freeze({
  readEnvFile: readDesktopSettingsFile,
  writeEnvFile: writeDesktopSettingsFileAtomic,
});

const isSettledOrMissingDirectory = (failures) => failures.every(failure => failure.directoryMissing === true);

const settleEnvFileTarget = async (envPath, { platform, staleFsImpl }) => (
  isSettledOrMissingDirectory(await settleTargetStaleFiles(envPath, { platform, fsImpl: staleFsImpl }))
);

const readSecretSource = async (envPath, options) => {
  if (!await settleEnvFileTarget(envPath, options)) {
    return null;
  }
  const content = await options.envFileAccess.readEnvFile(envPath);
  const source = extractPlaintextSecrets(content);
  const profiles = readDevProfiles(content, source.secrets);
  if (Object.keys(profiles).length) {
    source.scrubbedContent = writeDevProfiles(source.scrubbedContent, {});
    source.hasSecretLines = true;
  }
  return { envPath, content, profiles, ...source };
};

const readLegacySources = async (legacyEnvPaths, options) => {
  const sources = [];
  let pending = false;
  for (const legacyPath of legacyEnvPaths) {
    try {
      const source = await readSecretSource(legacyPath, options);
      if (source) {
        sources.push(source);
      } else {
        pending = true;
      }
    } catch (error) {
      pending = true;
      options.onLegacyScrubError?.(legacyPath, error);
    }
  }
  return { sources, pending };
};

const scrubSecretSource = async (source, { platform, envFileAccess, staleFsImpl }) => {
  if (source.hasSecretLines) {
    await envFileAccess.writeEnvFile(source.envPath, source.scrubbedContent);
  }
  const undeleted = await discardStaleSettingsCopies(source.envPath, { platform, fsImpl: staleFsImpl });
  return undeleted.length > 0;
};

const scrubLegacySources = async (legacySources, options) => {
  let pending = false;
  for (const source of legacySources) {
    try {
      if (await scrubSecretSource(source, options)) {
        pending = true;
      }
    } catch (error) {
      pending = true;
      options.onLegacyScrubError?.(source.envPath, error);
    }
  }
  return pending;
};

const hasAnySecretValue = sources => sources.some(source => Object.keys(source.secrets).length || Object.keys(source.profiles).length);

const importSecrets = async (store, primary) => {
  const { values, profiles = {}, unreadableKeys, lockedKeys } = await store.load();
  const updates = {};
  const changedProfiles = {};
  for (const [service, fields] of services) {
    const imported = primary.profiles[service];
    const changed = fields.filter(key => primary.secrets[key] && primary.secrets[key] !== values[key]);
    if (!imported && !changed.length) continue;
    if (fields.some(key => unreadableKeys.includes(key) || lockedKeys.includes(key))) return false;
    if (imported) {
      if (profiles[service] && !isDeepStrictEqual(profiles[service], imported)) return false;
      if (!profiles[service] && fields.some(key => values[key] && values[key] !== primary.secrets[key])) return false;
      if (!profiles[service]) changedProfiles[service] = imported;
    } else if (profiles[service]) {
      const active = activeValues(profiles[service]);
      for (const key of changed) active[key] = primary.secrets[key];
      changedProfiles[service] = profiles[service];
    } else {
      for (const key of changed) updates[key] = primary.secrets[key];
    }
  }
  if (!Object.keys(updates).length && !Object.keys(changedProfiles).length) return true;
  await store.apply({ updates, profiles: changedProfiles });
  return store.matches(primary.secrets, changedProfiles);
};

export const migratePlaintextSecrets = async ({
  envPath,
  legacyEnvPaths = [],
  allowLegacyImport = true,
  store,
  cipher,
  platform = process.platform,
  envFileAccess = defaultEnvFileAccess,
  staleFsImpl = defaultStaleFileSystem,
  onLegacyScrubError,
}) => {
  const options = { platform, envFileAccess, staleFsImpl, onLegacyScrubError };
  let primary = await readSecretSource(envPath, options);
  if (!primary) {
    return { state: 'failed' };
  }
  const { sources: legacySources, pending: legacyReadPending } = await readLegacySources(legacyEnvPaths, options);
  const legacy = legacySources.find(source => source.content.length > 0);
  if (allowLegacyImport && !existsSync(envPath)) {
    if (legacyReadPending) {
      return { state: 'deferred' };
    }
    if (legacy) {
      try {
        await envFileAccess.writeEnvFile(envPath, legacy.content);
      } catch (error) {
        onLegacyScrubError?.(legacy.envPath, error);
        return { state: 'deferred' };
      }
      primary = { ...legacy, envPath };
    }
  }
  const sources = [primary, ...legacySources];
  if (hasAnySecretValue(sources)) {
    if (!await cipher.isAvailable()) {
      return { state: 'pending' };
    }
    if (sources.some(source => Object.values(source.profiles).includes(null))) return { state: 'pending' };
    if (!await importSecrets(store, primary)) return { state: 'failed' };
  }
  const primaryScrubPending = await scrubSecretSource(primary, options);
  const legacyScrubPending = await scrubLegacySources(legacySources, options);
  if (primaryScrubPending || legacyReadPending || legacyScrubPending) {
    return { state: 'pending' };
  }
  return { state: sources.some(source => source.hasSecretLines) ? 'migrated' : 'clean' };
};
