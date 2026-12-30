import { lstat, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { isBackupTempFile } from './snapshot-backup-recovery.mjs';

const cacheDirectories = new Map([
  ['Cache', 'http'],
  ['Code Cache', 'code'],
  ...['GPUCache', 'DawnCache', 'GraphiteDawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'GPUPersistentCache'].map(name => [name, 'gpu']),
]);

const preferenceTemp = /^(?:\.(?:locale|app-icon)|(?:chat-history|node-templates|auto-download-folders)\.json)\.[a-f0-9]{12}\.tmp$/;

const ifPresent = async operation => {
  try {
    return await operation();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
};

const visitFiles = async (directory, visit, include = () => true) => {
  const entries = await ifPresent(() => readdir(directory, { withFileTypes: true }));
  if (!entries) return;
  for (let index = 0; index < entries.length; index += 32) {
    await Promise.all(entries.slice(index, index + 32).filter(entry => entry.isFile() && include(entry.name)).map(async entry => {
      const file = join(directory, entry.name);
      const stats = await ifPresent(() => lstat(file));
      if (stats?.isFile()) await visit(entry.name, stats, file);
    }));
  }
  return entries.filter(entry => entry.isDirectory());
};

const directoryBytes = async directory => {
  let bytes = 0;
  const children = await visitFiles(directory, (_, stats) => { bytes += stats.size; });
  for (const child of children ?? []) bytes += await directoryBytes(join(directory, child.name));
  return bytes;
};

export const createDesktopStorage = ({ root, session: getSession, coordinator, backupDirectory, startedAt = Date.now() }) => {
  const isOldPreference = (name, stats) => preferenceTemp.test(name) && stats.mtimeMs < startedAt;
  const cleanAtStartup = async () => {
    await visitFiles(root, async (name, stats, file) => {
      if (isOldPreference(name, stats)) await ifPresent(() => unlink(file));
    }, name => preferenceTemp.test(name));
  };

  const scan = async clean => {
    const sizes = { code: 0, http: 0, gpu: 0, backups: 0, temporary: 0, other: 0 };
    let failed = false;
    const inspect = category => async (name, stats, file) => {
      const abandoned = category === 'backups' ? isBackupTempFile(name) : isOldPreference(name, stats);
      if (!abandoned) {
        sizes[category] += stats.size;
        return;
      }
      if (clean) {
        try {
          await ifPresent(() => unlink(file));
          return;
        } catch {
          failed = true;
        }
      }
      sizes.temporary += stats.size;
    };
    const children = await visitFiles(root, inspect('other'));
    for (const child of children ?? []) {
      const path = join(root, child.name);
      if (child.name === backupDirectory) {
        await coordinator.runExclusive(() => visitFiles(path, inspect('backups')));
      } else {
        sizes[cacheDirectories.get(child.name) ?? 'other'] += await directoryBytes(path);
      }
    }
    return { sizes, failed };
  };

  const manage = async action => {
    if (!['inspect', 'clear_cache', 'clean_temporary'].includes(action)) throw new Error('Unknown storage action');
    let cacheError = false;
    if (action === 'clear_cache') {
      const session = getSession();
      const results = await Promise.allSettled([
        session.clearCache(),
        session.clearCodeCaches({ urls: [] }),
        session.clearStorageData({ storages: ['shadercache'] }),
      ]);
      cacheError = results.some(result => result.status === 'rejected');
    }
    const { sizes, failed } = await scan(action === 'clean_temporary');
    return { sizes, failed: failed || cacheError };
  };

  return { manage, cleanAtStartup };
};
