import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { removeFileAndStaleCopies, replaceFile } from './replace-file.mjs';
import { commitSnapshotBackup } from './snapshot-backup-commit.mjs';
import { reconcileSnapshotBackupDirectory } from './snapshot-backup-recovery.mjs';

const lockedError = () => Object.assign(new Error('locked'), { code: 'EBUSY' });

let directory;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'snapshot-backup-commit-'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

const pathTo = fileName => join(directory, fileName);
const readText = fileName => readFile(pathTo(fileName), 'utf8');
const readLabel = async () => JSON.parse(await readText('scene.json'));
const listFiles = async () => (await readdir(directory)).sort();

const commit = async (writeId, data, { files, ...extra } = {}) => {
  const tempPath = pathTo(`.scene.bcsnap.${writeId}.tmp`);
  await writeFile(tempPath, data);
  return commitSnapshotBackup({
    tempPath,
    dataPath: pathTo('scene.bcsnap'),
    metaPath: pathTo('scene.json'),
    summary: { id: 'scene', createdAt: 1, updatedAt: 2, fileName: 'My scene.bcsnap', size: data.length, ...extra },
    writeId,
  }, files);
};

const lockLabel = {
  replaceFile: (source, target) => target === pathTo('scene.json') ? Promise.reject(lockedError()) : replaceFile(source, target),
};

describe('commitSnapshotBackup', () => {
  it('replaces a backup and leaves only its data and label', async () => {
    await commit('write-1', 'first');
    await commit('write-2', 'second');
    expect(await readText('scene.bcsnap')).toBe('second');
    expect(await readLabel()).toMatchObject({ commitId: 'write-2', replacesExisting: true });
    expect(await listFiles()).toEqual(['scene.bcsnap', 'scene.json']);
  });

  it('puts the old backup back when its label is locked', async () => {
    await commit('write-1', 'first');
    await expect(commit('write-2', 'second', { files: lockLabel })).rejects.toMatchObject({ code: 'EBUSY' });
    expect(await readText('scene.bcsnap')).toBe('first');
    expect(await readLabel()).toMatchObject({ commitId: 'write-1' });
    await reconcileSnapshotBackupDirectory(directory);
    expect(await readText('scene.bcsnap')).toBe('first');
    expect(await listFiles()).toEqual(['scene.bcsnap', 'scene.json']);
  });

  it('keeps existing data even when the backup has no label', async () => {
    await writeFile(pathTo('scene.bcsnap'), 'first');
    await expect(commit('write-2', 'second', { files: lockLabel })).rejects.toMatchObject({ code: 'EBUSY' });
    expect(await readText('scene.bcsnap')).toBe('first');
  });

  it('clears an older copy that an earlier save could not delete', async () => {
    const lockRollback = { removeFile: path => path.endsWith('.rollback') ? Promise.reject(lockedError()) : removeFileAndStaleCopies(path) };
    await commit('write-1', 'first');
    await commit('write-2', 'second', { files: lockRollback });
    expect(await listFiles()).toContain('scene.bcsnap.write-2.rollback');
    await commit('write-3', 'third');
    expect(await listFiles()).toEqual(['scene.bcsnap', 'scene.json']);
  });

  it('removes a new backup whose label could not be saved', async () => {
    await expect(commit('write-1', 'first', { files: lockLabel })).rejects.toMatchObject({ code: 'EBUSY' });
    expect(await listFiles()).toEqual([]);
  });

  it('keeps the safety label when a failed new backup cannot be removed', async () => {
    const files = { ...lockLabel, removeFile: path => path === pathTo('scene.bcsnap') ? Promise.reject(lockedError()) : removeFileAndStaleCopies(path) };
    await expect(commit('write-1', 'first', { files, kind: 'safety' })).rejects.toMatchObject({ code: 'EBUSY' });
    await reconcileSnapshotBackupDirectory(directory);
    expect(await readLabel()).toMatchObject({ kind: 'safety', fileName: 'My scene.bcsnap' });
  });

  it('never deletes the only older copy when the new save fails', async () => {
    await writeFile(pathTo('scene.bcsnap.write-1.rollback'), 'first');
    await expect(commit('write-2', 'second', { files: lockLabel })).rejects.toMatchObject({ code: 'EBUSY' });
    await reconcileSnapshotBackupDirectory(directory);
    expect(await readText('scene.bcsnap')).toBe('first');
  });
});
