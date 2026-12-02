import { existsSync } from 'node:fs';
import * as realFs from 'node:fs/promises';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StaleReplacedFileError,
  getPendingStaleDeletions,
  isPendingStaleDeletionUnconditional,
  removeFileAndStaleCopies,
  replaceFile,
  retryPendingStaleDeletions,
  settleTargetStaleFiles,
} from './replace-file.mjs';
import {
  REPLACE_JOURNAL_FILE_NAME,
  addReplaceJournalEntry,
  configureReplaceJournal,
  listReplaceJournalDiscards,
  listReplaceJournalEntries,
  listReplaceJournalTargets,
} from './replace-journal.mjs';
import {
  MAX_STARTUPS_WITH_MISSING_TARGET_DIRECTORY,
  settleJournaledTargets,
  settleStartupStaleFiles,
  sweepStaleReplacedFiles,
} from './startup-stale-recovery.mjs';
import { getStaleReplacedFilePath, isStaleReplacedFileName } from './stale-replaced-files.mjs';

const fsError = (code) => Object.assign(new Error(code), { code });
const noDelay = async () => {};
const fastWindows = { platform: 'win32', delayImpl: noDelay, initialRetryDelaysMs: [1], retryDelaysMs: [1, 1] };
const realStaleFs = { link: realFs.link, readdir: realFs.readdir, rename: realFs.rename, rm: realFs.rm, stat: realFs.stat };

const createFakeFs = ({ renameOutcomes = [], linkOutcomes = [], rmOutcomes = [], staleNames = [] } = {}) => {
  const take = async (outcomes) => {
    const outcome = outcomes.shift();
    if (outcome) {
      throw outcome;
    }
  };
  return {
    rename: vi.fn(async () => take(renameOutcomes)),
    link: vi.fn(async () => take(linkOutcomes)),
    rm: vi.fn(async () => take(rmOutcomes)),
    readdir: vi.fn(async () => staleNames),
    stat: vi.fn(async () => ({ mtimeMs: 1 })),
  };
};

let directory;
let journalPath;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'canva-banana-replace-recovery-'));
  journalPath = join(directory, 'user-data', REPLACE_JOURNAL_FILE_NAME);
  configureReplaceJournal(journalPath);
});

afterEach(async () => {
  configureReplaceJournal(null);
  vi.resetModules();
  await rm(directory, { recursive: true, force: true });
});

describe('replace journal during replacement', () => {
  it('records the target while it is moved aside and clears it after the stale copy is deleted', async () => {
    const targetsDuringReplacement = [];
    const renameOutcomes = [fsError('EPERM'), fsError('EPERM')];
    const fsImpl = {
      ...createFakeFs(),
      rename: vi.fn(async (sourcePath) => {
        const outcome = renameOutcomes.shift();
        if (outcome) throw outcome;
        if (sourcePath === 'next.tmp') {
          targetsDuringReplacement.push(...await listReplaceJournalTargets());
        }
      }),
    };

    await replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl });

    expect(targetsDuringReplacement).toEqual(['scene.bcsnap']);
    expect(await listReplaceJournalTargets()).toEqual([]);
  });

  it('keeps the journal entry when the restore fails so startup can recover the target', async () => {
    const fsImpl = createFakeFs({
      renameOutcomes: [fsError('EPERM'), fsError('EPERM'), undefined, fsError('EBUSY'), fsError('EBUSY'), fsError('EBUSY')],
      linkOutcomes: [fsError('EBUSY'), fsError('EBUSY'), fsError('EBUSY')],
    });

    await expect(replaceFile('next.tmp', join(directory, 'scene.bcsnap'), { ...fastWindows, fsImpl }))
      .rejects.toBeInstanceOf(StaleReplacedFileError);

    expect(await listReplaceJournalTargets()).toEqual([join(directory, 'scene.bcsnap')]);
  });

  it('keeps the journal entry while a stale copy is pending deletion', async () => {
    const fsImpl = createFakeFs({ renameOutcomes: [fsError('EPERM'), fsError('EPERM')], rmOutcomes: [fsError('EBUSY')] });

    await replaceFile('next.tmp', join(directory, 'pending.bcsnap'), { ...fastWindows, fsImpl });
    expect(await listReplaceJournalTargets()).toEqual([join(directory, 'pending.bcsnap')]);

    await retryPendingStaleDeletions({ fsImpl });
    expect(await listReplaceJournalTargets()).toEqual([]);
  });

  it('refuses to move the target aside when the journal entry cannot be recorded', async () => {
    const journalError = fsError('EIO');
    configureReplaceJournal(journalPath, {
      fsImpl: { ...realFs, writeFile: async () => { throw journalError; } },
      delayImpl: noDelay,
    });
    const initialError = fsError('EBUSY');
    const fsImpl = createFakeFs({ renameOutcomes: [fsError('EPERM'), initialError] });

    const error = await replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl }).catch(caught => caught);

    expect(error).toBe(initialError);
    expect(error.replaceJournalError).toBe(journalError);
    expect(fsImpl.rename).toHaveBeenCalledTimes(2);
    expect(fsImpl.rename.mock.calls.every(([sourcePath]) => sourcePath === 'next.tmp')).toBe(true);
  });

  it('keeps an earlier journal entry when the pre-replace settle failed and the target vanished', async () => {
    const targetPath = join(directory, 'scene.bcsnap');
    await addReplaceJournalEntry(targetPath);
    const fsImpl = createFakeFs({ renameOutcomes: [fsError('EPERM'), fsError('EPERM'), fsError('ENOENT')] });
    fsImpl.readdir.mockRejectedValueOnce(fsError('EACCES'));

    await replaceFile('next.tmp', targetPath, { ...fastWindows, fsImpl });

    expect(await listReplaceJournalTargets()).toEqual([targetPath]);
  });

  it('releases the journal entry when the target vanished after a clean settle', async () => {
    const targetPath = join(directory, 'scene.bcsnap');
    await addReplaceJournalEntry(targetPath);
    const fsImpl = createFakeFs({ renameOutcomes: [fsError('EPERM'), fsError('EPERM'), fsError('ENOENT')] });
    fsImpl.stat.mockRejectedValue(fsError('ENOENT'));

    await replaceFile('next.tmp', targetPath, { ...fastWindows, fsImpl });

    expect(await listReplaceJournalTargets()).toEqual([]);
  });

  it('does not touch the journal off Windows', async () => {
    const fsImpl = createFakeFs();

    await replaceFile('next.tmp', 'scene.bcsnap', { platform: 'darwin', fsImpl });
    await removeFileAndStaleCopies('scene.bcsnap', { platform: 'darwin', fsImpl });

    expect(await settleStartupStaleFiles([directory], { platform: 'darwin' })).toEqual([]);
    expect(existsSync(journalPath)).toBe(false);
    expect(fsImpl.readdir).not.toHaveBeenCalled();
    expect(fsImpl.stat).not.toHaveBeenCalled();
  });
});

describe('startup recovery', () => {
  it('restores journaled targets outside the swept directories and drops their entries', async () => {
    const exportDir = join(directory, 'exports');
    const targetPath = join(exportDir, 'Scene.bcsnap');
    await mkdir(exportDir, { recursive: true });
    await writeFile(getStaleReplacedFilePath(targetPath), 'committed');
    await addReplaceJournalEntry(targetPath);

    const failures = await settleJournaledTargets({ platform: 'win32' });

    expect(failures).toEqual([]);
    expect(await readFile(targetPath, 'utf8')).toBe('committed');
    expect(await readdir(exportDir)).toEqual(['Scene.bcsnap']);
    expect(existsSync(journalPath)).toBe(false);
  });

  it('keeps and reports a journaled target whose folder cannot be read', async () => {
    const targetPath = join(directory, 'locked', 'scene.bcsnap');
    await addReplaceJournalEntry(targetPath);
    const fsImpl = createFakeFs();
    fsImpl.readdir.mockRejectedValue(fsError('EACCES'));

    const failures = await settleJournaledTargets({ platform: 'win32', fsImpl });

    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ targetPath, directoryMissing: false });
    expect(await listReplaceJournalEntries()).toEqual([{ path: targetPath, attempts: 0 }]);
  });

  it('ages out a journaled target whose folder stays missing for ten startups', async () => {
    const targetPath = join(directory, 'unplugged-drive', 'scene.bcsnap');
    await addReplaceJournalEntry(targetPath);

    for (let startup = 1; startup < MAX_STARTUPS_WITH_MISSING_TARGET_DIRECTORY; startup += 1) {
      const failures = await settleJournaledTargets({ platform: 'win32' });
      expect(failures).toEqual([expect.objectContaining({ targetPath, directoryMissing: true })]);
      expect(await listReplaceJournalEntries()).toEqual([{ path: targetPath, attempts: startup }]);
    }

    const finalFailures = await settleJournaledTargets({ platform: 'win32' });

    expect(finalFailures.at(-1).error.message).toContain('Stopped tracking');
    expect(await listReplaceJournalTargets()).toEqual([]);
  });

  it('reports an unreadable swept directory instead of returning nothing', async () => {
    const fsImpl = createFakeFs();
    fsImpl.readdir.mockRejectedValue(fsError('EACCES'));

    const failures = await sweepStaleReplacedFiles(directory, { platform: 'win32', fsImpl });

    expect(failures).toEqual([expect.objectContaining({ targetPath: null, directoryPath: directory })]);
  });

  it('treats a missing swept directory as having nothing to settle', async () => {
    await expect(sweepStaleReplacedFiles(join(directory, 'never-created'), { platform: 'win32' })).resolves.toEqual([]);
  });
});

describe('removeFileAndStaleCopies', () => {
  it('is a single forced rm off Windows', async () => {
    const fsImpl = createFakeFs();

    await removeFileAndStaleCopies('/data/chat-history.json', { platform: 'darwin', fsImpl });

    expect(fsImpl.rm.mock.calls).toEqual([['/data/chat-history.json', { force: true }]]);
  });

  it('deletes stale copies before the target', async () => {
    const targetPath = join(directory, 'backup.bcsnap');
    const staleName = '.backup.bcsnap.0123456789abcdef.stale';
    const fsImpl = createFakeFs({ staleNames: [staleName] });

    await removeFileAndStaleCopies(targetPath, { platform: 'win32', fsImpl });

    expect(fsImpl.rm.mock.calls.map(([path]) => path)).toEqual([join(directory, staleName), targetPath]);
  });

  it('removes the target and every stale copy so a deleted file cannot come back', async () => {
    const targetPath = join(directory, 'chat-history.json');
    await writeFile(targetPath, 'current');
    await writeFile(getStaleReplacedFilePath(targetPath), 'older');
    await writeFile(getStaleReplacedFilePath(join(directory, 'other.json')), 'unrelated');
    await addReplaceJournalEntry(targetPath);

    await removeFileAndStaleCopies(targetPath, { platform: 'win32' });
    const failures = await settleTargetStaleFiles(targetPath, { platform: 'win32' });

    expect(failures).toEqual([]);
    expect(existsSync(targetPath)).toBe(false);
    expect((await readdir(directory)).filter(isStaleReplacedFileName)).toEqual([
      expect.stringMatching(/^\.other\.json\./),
    ]);
    expect(await listReplaceJournalTargets()).toEqual([]);
  });

  it('keeps the target when the discard tombstone cannot be recorded', async () => {
    configureReplaceJournal(journalPath, { fsImpl: { ...realFs, writeFile: async () => { throw fsError('EIO'); } }, delayImpl: noDelay });
    const targetPath = join(directory, 'backup.bcsnap');
    const fsImpl = createFakeFs({ staleNames: ['.backup.bcsnap.0123456789abcdef.stale'], rmOutcomes: [fsError('EBUSY')] });

    await expect(removeFileAndStaleCopies(targetPath, { platform: 'win32', fsImpl })).rejects.toThrow('EIO');

    expect(fsImpl.rm).toHaveBeenCalledTimes(1);
  });

  it('persists a tombstone for an undeletable stale copy so a restart never restores it', async () => {
    const targetPath = join(directory, 'chat-history.json');
    const stalePath = getStaleReplacedFilePath(targetPath);
    await writeFile(targetPath, 'current');
    await writeFile(stalePath, 'cleared history');
    let staleDeleteFailures = 1;
    const flakyFs = {
      ...realStaleFs,
      rm: async (path, options) => {
        if (path === stalePath && staleDeleteFailures > 0) {
          staleDeleteFailures -= 1;
          throw fsError('EBUSY');
        }
        return realFs.rm(path, options);
      },
    };

    await removeFileAndStaleCopies(targetPath, { platform: 'win32', fsImpl: flakyFs });
    expect(isPendingStaleDeletionUnconditional(stalePath)).toBe(true);
    expect(await listReplaceJournalDiscards()).toEqual([stalePath]);
    expect(existsSync(targetPath)).toBe(false);

    vi.resetModules();
    const restartedJournal = await import('./replace-journal.mjs');
    const restartedRecovery = await import('./startup-stale-recovery.mjs');
    restartedJournal.configureReplaceJournal(journalPath);
    staleDeleteFailures = 1;

    const failures = await restartedRecovery.settleStartupStaleFiles([directory], { platform: 'win32', fsImpl: flakyFs });

    expect(failures).toEqual([]);
    expect(existsSync(targetPath)).toBe(false);
    expect(existsSync(stalePath)).toBe(false);
    expect(await restartedJournal.listReplaceJournalDiscards()).toEqual([]);
    restartedJournal.configureReplaceJournal(null);
  });

  it('marks undeletable stale copies for unconditional deletion and never restores them', async () => {
    const targetPath = join(directory, 'backup.bcsnap');
    const staleName = '.backup.bcsnap.0123456789abcdef.stale';
    const stalePath = join(directory, staleName);
    const fsImpl = createFakeFs({ staleNames: [staleName], rmOutcomes: [fsError('EBUSY'), undefined, fsError('EBUSY')] });
    fsImpl.stat.mockImplementation(async path => {
      if (path === targetPath) throw fsError('ENOENT');
      return { mtimeMs: 1 };
    });

    await removeFileAndStaleCopies(targetPath, { platform: 'win32', fsImpl });
    expect(isPendingStaleDeletionUnconditional(stalePath)).toBe(true);

    await settleTargetStaleFiles(targetPath, { platform: 'win32', fsImpl });
    expect(fsImpl.link).not.toHaveBeenCalled();
    expect(getPendingStaleDeletions()).toContain(stalePath);

    await retryPendingStaleDeletions({ fsImpl });
    expect(fsImpl.rm).toHaveBeenLastCalledWith(stalePath, { force: true });
    expect(getPendingStaleDeletions()).not.toContain(stalePath);
    expect(await listReplaceJournalDiscards()).toEqual([]);
  });
});
