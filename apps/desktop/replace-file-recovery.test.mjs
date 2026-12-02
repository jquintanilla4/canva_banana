import { existsSync } from 'node:fs';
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
  settleJournaledTargets,
  settleTargetStaleFiles,
} from './replace-file.mjs';
import {
  REPLACE_JOURNAL_FILE_NAME,
  addReplaceJournalEntry,
  configureReplaceJournal,
  listReplaceJournalTargets,
} from './replace-journal.mjs';
import { getStaleReplacedFilePath, isStaleReplacedFileName } from './stale-replaced-files.mjs';

const fsError = (code) => Object.assign(new Error(code), { code });
const noDelay = async () => {};
const fastWindows = { platform: 'win32', delayImpl: noDelay, initialRetryDelaysMs: [1], retryDelaysMs: [1, 1] };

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
  await rm(directory, { recursive: true, force: true });
});

describe('replace journal', () => {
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

  it('restores journaled targets outside the swept directories at startup and drops their entries', async () => {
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

  it('does not touch the journal off Windows', async () => {
    const fsImpl = createFakeFs();

    await replaceFile('next.tmp', 'scene.bcsnap', { platform: 'darwin', fsImpl });
    await removeFileAndStaleCopies('scene.bcsnap', { platform: 'darwin', fsImpl });

    expect(await settleJournaledTargets({ platform: 'darwin' })).toEqual([]);
    expect(existsSync(journalPath)).toBe(false);
    expect(fsImpl.readdir).not.toHaveBeenCalled();
  });
});

describe('removeFileAndStaleCopies', () => {
  it('is a single forced rm off Windows', async () => {
    const fsImpl = createFakeFs();

    await removeFileAndStaleCopies('/data/chat-history.json', { platform: 'darwin', fsImpl });

    expect(fsImpl.rm.mock.calls).toEqual([['/data/chat-history.json', { force: true }]]);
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

  it('marks undeletable stale copies for unconditional deletion and never restores them', async () => {
    const targetPath = join(directory, 'backup.bcsnap');
    const staleName = '.backup.bcsnap.0123456789abcdef.stale';
    const stalePath = join(directory, staleName);
    const fsImpl = createFakeFs({ staleNames: [staleName], rmOutcomes: [undefined, fsError('EBUSY'), fsError('EBUSY')] });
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
  });
});
