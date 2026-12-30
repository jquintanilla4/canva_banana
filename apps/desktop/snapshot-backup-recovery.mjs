import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { replaceFile } from './replace-file.mjs';
import { retryWhileFileIsShared } from './file-sharing-retry.mjs';
import { settleAllBackupTasks } from './snapshot-backup-files.mjs';

const BACKUP_ID_PATTERN = '[A-Za-z0-9_-]+';
const DATA_FILE_PATTERN = new RegExp(`^(${BACKUP_ID_PATTERN})\\.bcsnap$`);
const META_FILE_PATTERN = new RegExp(`^(${BACKUP_ID_PATTERN})\\.json$`);
const DATA_TEMP_FILE_PATTERN = new RegExp(`^\\.(${BACKUP_ID_PATTERN})\\.bcsnap\\.(${BACKUP_ID_PATTERN})\\.tmp$`);
const META_TEMP_FILE_PATTERN = new RegExp(`^(${BACKUP_ID_PATTERN})\\.json\\.[A-Fa-f0-9]+\\.tmp$`);
const PENDING_META_FILE_PATTERN = new RegExp(`^(${BACKUP_ID_PATTERN})\\.json\\.(${BACKUP_ID_PATTERN})\\.pending$`);
const ROLLBACK_FILE_PATTERN = new RegExp(`^(${BACKUP_ID_PATTERN})\\.bcsnap\\.(${BACKUP_ID_PATTERN})\\.rollback$`);

export const isBackupTempFile = name => DATA_TEMP_FILE_PATTERN.test(name) || META_TEMP_FILE_PATTERN.test(name);

const defaultRecoveryFs = Object.freeze({ readFile, rm });

const removeFile = (filePath, fsImpl) => retryWhileFileIsShared(() => fsImpl.rm(filePath, { force: true }));

const readBackupMetaText = async (metaPath, fsImpl) => {
  try {
    return await retryWhileFileIsShared(() => fsImpl.readFile(metaPath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
};

const parseBackupMeta = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const readMatchingBackupMeta = async (metaPath, id, dataStats, fsImpl) => {
  const summary = parseBackupMeta(await readBackupMetaText(metaPath, fsImpl));
  const matchesData = summary
    && typeof summary === 'object'
    && summary.id === id
    && Number.isFinite(summary.createdAt)
    && Number.isFinite(summary.updatedAt)
    && typeof summary.fileName === 'string'
    && summary.fileName.length > 0
    && Number.isSafeInteger(summary.size)
    && summary.size === dataStats.size;
  return matchesData ? summary : null;
};

const writeRecoveredBackupMeta = async (backupDir, id, dataStats) => {
  const metaPath = join(backupDir, `${id}.json`);
  const tempPath = `${metaPath}.${randomBytes(8).toString('hex')}.tmp`;
  const updatedAt = Number.isFinite(dataStats.mtimeMs) ? dataStats.mtimeMs : Date.now();
  const createdAt = Number.isFinite(dataStats.birthtimeMs) && dataStats.birthtimeMs > 0 ? dataStats.birthtimeMs : updatedAt;
  const summary = {
    id,
    createdAt,
    updatedAt,
    fileName: `${id}.bcsnap`,
    size: dataStats.size,
  };
  try {
    await writeFile(tempPath, JSON.stringify(summary), { encoding: 'utf8', mode: 0o600 });
    await replaceFile(tempPath, metaPath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
};

const selectNewestFile = async (backupDir, files) => {
  const candidates = await Promise.all(files.map(async file => ({
    ...file,
    mtimeMs: (await stat(join(backupDir, file.fileName))).mtimeMs,
  })));
  return candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)[0];
};

const removeFiles = async (backupDir, files, fsImpl) => {
  await settleAllBackupTasks(files.map(file => removeFile(join(backupDir, file.fileName), fsImpl)));
};

const reconcileBackupRecord = async (backupDir, id, record, fsImpl) => {
  const dataPath = join(backupDir, `${id}.bcsnap`);
  const metaPath = join(backupDir, `${id}.json`);
  if (!record.dataFileName && record.rollbackFiles.length > 0) {
    const rollbackToRestore = await selectNewestFile(backupDir, record.rollbackFiles);
    if (rollbackToRestore) {
      await removeFiles(backupDir, record.rollbackFiles.filter(file => file.fileName !== rollbackToRestore.fileName), fsImpl);
      await replaceFile(join(backupDir, rollbackToRestore.fileName), dataPath);
      record.dataFileName = `${id}.bcsnap`;
      record.rollbackFiles = [];
    }
  }

  if (!record.dataFileName) {
    await removeFiles(backupDir, record.pendingMetaFiles, fsImpl);
    await removeFiles(backupDir, record.rollbackFiles, fsImpl);
    if (record.metaFileName) await removeFile(metaPath, fsImpl); // A sidecar without data cannot be restored.
    return;
  }

  let dataStats = await stat(dataPath);
  let summary = record.metaFileName ? await readMatchingBackupMeta(metaPath, id, dataStats, fsImpl) : null;

  if (record.rollbackFiles.length > 0) {
    const committedRollback = summary?.commitId
      ? record.rollbackFiles.find(file => file.writeId === summary.commitId)
      : null;
    const pendingCandidates = [];
    for (const pendingFile of record.pendingMetaFiles) {
      if (!record.rollbackFiles.some(file => file.writeId === pendingFile.writeId)) continue;
      const pendingSummary = await readMatchingBackupMeta(join(backupDir, pendingFile.fileName), id, dataStats, fsImpl);
      if (pendingSummary?.commitId === pendingFile.writeId && pendingSummary.replacesExisting === true) {
        pendingCandidates.push({ ...pendingFile, summary: pendingSummary });
      }
    }

    if (committedRollback) {
      await removeFiles(backupDir, record.rollbackFiles, fsImpl); // The sidecar commit completed before rollback cleanup.
      await removeFiles(backupDir, record.pendingMetaFiles, fsImpl);
    } else if (pendingCandidates.length > 0) {
      const pendingToCommit = await selectNewestFile(backupDir, pendingCandidates);
      await replaceFile(join(backupDir, pendingToCommit.fileName), metaPath);
      summary = pendingToCommit.summary;
      await removeFiles(backupDir, record.rollbackFiles, fsImpl);
      await removeFiles(backupDir, record.pendingMetaFiles, fsImpl);
    } else if (summary?.commitId) {
      await removeFiles(backupDir, record.rollbackFiles, fsImpl);
      await removeFiles(backupDir, record.pendingMetaFiles, fsImpl);
    } else {
      const rollbackToRestore = await selectNewestFile(backupDir, record.rollbackFiles);
      await removeFiles(backupDir, record.rollbackFiles.filter(file => file.fileName !== rollbackToRestore.fileName), fsImpl);
      await removeFile(dataPath, fsImpl);
      await replaceFile(join(backupDir, rollbackToRestore.fileName), dataPath);
      await removeFiles(backupDir, record.pendingMetaFiles, fsImpl);
      dataStats = await stat(dataPath);
      summary = record.metaFileName ? await readMatchingBackupMeta(metaPath, id, dataStats, fsImpl) : null;
    }
  } else if (record.pendingMetaFiles.length > 0) {
    const pendingCandidates = [];
    for (const pendingFile of record.pendingMetaFiles) {
      const pendingSummary = await readMatchingBackupMeta(join(backupDir, pendingFile.fileName), id, dataStats, fsImpl);
      if (pendingSummary?.commitId === pendingFile.writeId && pendingSummary.replacesExisting === false) {
        pendingCandidates.push({ ...pendingFile, summary: pendingSummary });
      }
    }
    if (pendingCandidates.length > 0) {
      const pendingToCommit = await selectNewestFile(backupDir, pendingCandidates);
      await replaceFile(join(backupDir, pendingToCommit.fileName), metaPath);
      summary = pendingToCommit.summary;
    }
    await removeFiles(backupDir, record.pendingMetaFiles, fsImpl);
  }

  if (!summary) {
    await writeRecoveredBackupMeta(backupDir, id, dataStats); // Complete a data rename interrupted before its sidecar commit.
  }
};

export const reconcileSnapshotBackupDirectory = async (backupDir, { fsImpl = defaultRecoveryFs } = {}) => {
  await mkdir(backupDir, { recursive: true });
  const entries = await readdir(backupDir, { withFileTypes: true });
  const records = new Map();
  const staleTempFiles = [];

  const getRecord = (id) => {
    const existing = records.get(id);
    if (existing) return existing;
    const record = { dataFileName: null, metaFileName: null, pendingMetaFiles: [], rollbackFiles: [] };
    records.set(id, record);
    return record;
  };

  entries.forEach(entry => {
    if (!entry.isFile()) return;
    const dataMatch = DATA_FILE_PATTERN.exec(entry.name);
    if (dataMatch) {
      getRecord(dataMatch[1]).dataFileName = entry.name;
      return;
    }
    const metaMatch = META_FILE_PATTERN.exec(entry.name);
    if (metaMatch) {
      getRecord(metaMatch[1]).metaFileName = entry.name;
      return;
    }
    const pendingMetaMatch = PENDING_META_FILE_PATTERN.exec(entry.name);
    if (pendingMetaMatch) {
      getRecord(pendingMetaMatch[1]).pendingMetaFiles.push({ fileName: entry.name, writeId: pendingMetaMatch[2] });
      return;
    }
    const rollbackMatch = ROLLBACK_FILE_PATTERN.exec(entry.name);
    if (rollbackMatch) {
      getRecord(rollbackMatch[1]).rollbackFiles.push({ fileName: entry.name, writeId: rollbackMatch[2] });
      return;
    }
    if (isBackupTempFile(entry.name)) {
      staleTempFiles.push(entry.name); // Startup has no active write sessions, so matching temp files are stale.
    }
  });

  await settleAllBackupTasks([
    ...staleTempFiles.map(fileName => removeFile(join(backupDir, fileName), fsImpl)),
    ...[...records].map(([id, record]) => reconcileBackupRecord(backupDir, id, record, fsImpl)),
  ]);
};
