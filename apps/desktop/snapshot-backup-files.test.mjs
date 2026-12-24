import { access, mkdtemp, open, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeFileAndStaleCopies } from './replace-file.mjs';
import { deleteBackupFiles, matchesBackupVersion, settleAllBackupTasks } from './snapshot-backup-files.mjs';
import { reconcileSnapshotBackupDirectory } from './snapshot-backup-recovery.mjs';

const lockedError = () => Object.assign(new Error('locked'), { code: 'EBUSY' });

let directory;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'snapshot-backup-files-')); });
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

const pathsFor = id => ({ dataPath: join(directory, `${id}.bcsnap`), metaPath: join(directory, `${id}.json`) });
const writeSafetyBackup = async (id) => {
  const paths = pathsFor(id);
  await writeFile(paths.dataPath, 'snapshot');
  await writeFile(paths.metaPath, JSON.stringify({ id, createdAt: 1, updatedAt: 2, fileName: 'scene.bcsnap', size: 8, kind: 'safety' }));
  return paths;
};

describe('snapshot backup files', () => {
  it('keeps the whole backup, label included, when its data is locked', async () => {
    const paths = await writeSafetyBackup('locked');
    const removeFile = path => path === paths.dataPath
      ? Promise.reject(lockedError())
      : removeFileAndStaleCopies(path);
    await expect(deleteBackupFiles(paths, { removeFile })).rejects.toMatchObject({ code: 'EBUSY' });
    await expect(access(paths.metaPath)).resolves.toBeUndefined();

    await deleteBackupFiles(paths);
    expect(await readdir(directory)).toEqual([]);
  });

  it('keeps the staged label of a failed new backup until its data is gone', async () => {
    const paths = await writeSafetyBackup('staged');
    const pendingMetaPath = join(directory, 'staged.json.write-1.pending');
    await writeFile(pendingMetaPath, '{}');
    const removed = [];
    await deleteBackupFiles(paths, { removeFile: async path => { removed.push(path); } });
    expect(removed).toEqual([paths.dataPath, paths.metaPath, pendingMetaPath]);
  });

  it('never brings back a deleted backup that had an older copy left behind', async () => {
    const paths = await writeSafetyBackup('leftover');
    const other = await writeSafetyBackup('other');
    await writeFile(`${paths.dataPath}.write-1.rollback`, 'old');
    await deleteBackupFiles(paths);
    await reconcileSnapshotBackupDirectory(directory);
    expect((await readdir(directory)).sort()).toEqual([basename(other.dataPath), basename(other.metaPath)]);
  });

  it('keeps the backup when its older copy cannot be deleted', async () => {
    const paths = await writeSafetyBackup('leftover');
    const rollbackPath = `${paths.dataPath}.write-1.rollback`;
    await writeFile(rollbackPath, 'old');
    const removeFile = path => path === rollbackPath ? Promise.reject(lockedError()) : removeFileAndStaleCopies(path);
    await expect(deleteBackupFiles(paths, { removeFile })).rejects.toMatchObject({ code: 'EBUSY' });
    await expect(access(paths.dataPath)).resolves.toBeUndefined();
    await expect(access(paths.metaPath)).resolves.toBeUndefined();
  });

  it('deletes a backup that is still open and keeps the open copy readable', async () => {
    const paths = await writeSafetyBackup('open');
    const handle = await open(paths.dataPath, 'r');
    try {
      await deleteBackupFiles(paths);
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(8), 0, 8, 0);
      expect(buffer.toString('utf8', 0, bytesRead)).toBe('snapshot');
    } finally {
      await handle.close();
    }
    await reconcileSnapshotBackupDirectory(directory);
    expect(await readdir(directory)).toEqual([]);
  });

  it('finishes every deletion before reporting the one that failed', async () => {
    const slow = vi.fn();
    const failed = new Error('locked');
    await expect(settleAllBackupTasks([
      Promise.reject(failed),
      new Promise(resolve => { setTimeout(() => { slow(); resolve(); }, 10); }),
    ])).rejects.toBe(failed);
    expect(slow).toHaveBeenCalledTimes(1);
  });
});

it('rejects a missing or newer version of the same backup', () => {
  const expected = { id: 'same', fileName: 'scene.bcsnap', size: 30, updatedAt: 1, revision: 'desktop:a' };
  expect(matchesBackupVersion({ ...expected }, expected)).toBe(true);
  expect(matchesBackupVersion(undefined, expected)).toBe(false);
  expect(matchesBackupVersion({ ...expected, revision: 'desktop:b' }, expected)).toBe(false);
  expect(matchesBackupVersion({ ...expected, kind: 'safety' }, expected)).toBe(false);
});
