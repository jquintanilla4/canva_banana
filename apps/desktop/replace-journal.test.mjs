import * as realFs from 'node:fs/promises';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addReplaceJournalDiscards,
  addReplaceJournalEntry,
  configureReplaceJournal,
  listReplaceJournalDiscards,
  listReplaceJournalEntries,
  parseReplaceJournal,
  removeReplaceJournalEntry,
} from './replace-journal.mjs';

const fsError = (code) => Object.assign(new Error(code), { code });
const noDelay = vi.fn(async () => {});

let directory;
let journalPath;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'canva-banana-replace-journal-'));
  journalPath = join(directory, 'replace-journal.json');
});

afterEach(async () => {
  configureReplaceJournal(null);
  await rm(directory, { recursive: true, force: true });
});

describe('replace journal format', () => {
  it('reads the original version 1 format and a plain target array', () => {
    expect([...parseReplaceJournal({ version: 1, targets: ['C:\\a.bcsnap'] }).targets.values()])
      .toEqual([{ path: 'C:\\a.bcsnap', attempts: 0 }]);
    expect([...parseReplaceJournal(['C:\\b.bcsnap']).targets.values()])
      .toEqual([{ path: 'C:\\b.bcsnap', attempts: 0 }]);
  });

  it('round-trips targets, attempts, and discard tombstones', async () => {
    configureReplaceJournal(journalPath);
    await addReplaceJournalEntry('C:\\a.bcsnap');
    await addReplaceJournalDiscards(['C:\\.a.bcsnap.0123456789abcdef.stale']);

    configureReplaceJournal(journalPath);

    expect(await listReplaceJournalEntries()).toEqual([{ path: 'C:\\a.bcsnap', attempts: 0 }]);
    expect(await listReplaceJournalDiscards()).toEqual(['C:\\.a.bcsnap.0123456789abcdef.stale']);
    expect(JSON.parse(await readFile(journalPath, 'utf8')).version).toBe(2);
  });
});

describe('replace journal durability', () => {
  it('fails the mutation and never overwrites the journal when it cannot be read', async () => {
    await writeFile(journalPath, JSON.stringify({ version: 1, targets: ['C:\\existing.bcsnap'] }));
    let readFailures = 1;
    const fsImpl = {
      ...realFs,
      readFile: vi.fn(async (...args) => {
        if (readFailures > 0) {
          readFailures -= 1;
          throw fsError('EACCES');
        }
        return realFs.readFile(...args);
      }),
      writeFile: vi.fn(realFs.writeFile),
    };
    configureReplaceJournal(journalPath, { fsImpl, delayImpl: noDelay });

    await expect(addReplaceJournalEntry('C:\\new.bcsnap')).rejects.toThrow('EACCES');
    expect(fsImpl.writeFile).not.toHaveBeenCalled();

    await addReplaceJournalEntry('C:\\new.bcsnap');

    expect((await listReplaceJournalEntries()).map(entry => entry.path)).toEqual(['C:\\existing.bcsnap', 'C:\\new.bcsnap']);
  });

  it('retries the temp-to-journal rename on sharing errors', async () => {
    const renameOutcomes = [fsError('EPERM'), fsError('EBUSY')];
    const delayImpl = vi.fn(async () => {});
    const fsImpl = {
      ...realFs,
      rename: vi.fn(async (...args) => {
        const outcome = renameOutcomes.shift();
        if (outcome) throw outcome;
        return realFs.rename(...args);
      }),
    };
    configureReplaceJournal(journalPath, { fsImpl, delayImpl });

    await addReplaceJournalEntry('C:\\a.bcsnap');

    expect(fsImpl.rename).toHaveBeenCalledTimes(3);
    expect(delayImpl).toHaveBeenCalledTimes(2);
    expect(JSON.parse(await readFile(journalPath, 'utf8')).targets).toEqual([{ path: 'C:\\a.bcsnap', attempts: 0 }]);
    expect((await readdir(directory)).filter(name => name.endsWith('.tmp'))).toEqual([]);
  });

  it('keeps the previous state when a write fails', async () => {
    const fsImpl = { ...realFs, writeFile: vi.fn(async () => { throw fsError('EIO'); }) };
    configureReplaceJournal(journalPath, { fsImpl, delayImpl: noDelay });

    await expect(addReplaceJournalEntry('C:\\a.bcsnap')).rejects.toThrow('EIO');

    expect(await listReplaceJournalEntries()).toEqual([]);
  });

  it('sets a corrupt journal aside instead of wiping it', async () => {
    await writeFile(journalPath, '{not json');
    configureReplaceJournal(journalPath);

    await addReplaceJournalEntry('C:\\a.bcsnap');

    const names = await readdir(directory);
    expect(names).toContain('replace-journal.json');
    expect(names.some(name => name.startsWith('replace-journal.json.corrupt-'))).toBe(true);
  });

  it('does not write when a mutation changes nothing', async () => {
    const fsImpl = { ...realFs, writeFile: vi.fn(realFs.writeFile), rm: vi.fn(realFs.rm) };
    configureReplaceJournal(journalPath, { fsImpl, delayImpl: noDelay });

    await removeReplaceJournalEntry('C:\\absent.bcsnap');

    expect(fsImpl.writeFile).not.toHaveBeenCalled();
    expect(fsImpl.rm).not.toHaveBeenCalled();
  });
});
