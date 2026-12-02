import { mkdtemp, open, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REPLACE_FILE_INITIAL_RETRY_DELAYS_MS,
  REPLACE_FILE_RETRY_DELAYS_MS,
  StaleReplacedFileError,
  getPendingStaleDeletions,
  replaceFile,
  retryPendingStaleDeletions,
} from './replace-file.mjs';
import { isStaleReplacedFileName } from './stale-replaced-files.mjs';

const fsError = (code) => Object.assign(new Error(code), { code });

const createFakeFs = ({ renameOutcomes = [], linkOutcomes = [], rmOutcomes = [] } = {}) => {
  const calls = [];
  const takeOutcome = async (outcomes) => {
    const outcome = outcomes.shift();
    if (outcome) {
      throw outcome;
    }
  };
  const fsImpl = {
    rename: vi.fn(async (sourcePath, targetPath) => {
      calls.push(['rename', sourcePath, targetPath]);
      await takeOutcome(renameOutcomes);
    }),
    link: vi.fn(async (sourcePath, targetPath) => {
      calls.push(['link', sourcePath, targetPath]);
      await takeOutcome(linkOutcomes);
    }),
    rm: vi.fn(async (path) => {
      calls.push(['rm', path]);
      await takeOutcome(rmOutcomes);
    }),
    readdir: vi.fn(async () => []),
    stat: vi.fn(async () => ({ mtimeMs: 1 })),
  };
  const renames = () => calls.filter(([kind]) => kind === 'rename').map(([, from, to]) => [from, to]);
  return { calls, fsImpl, renames };
};

const noDelay = vi.fn(async () => {});
const fastWindows = { platform: 'win32', delayImpl: noDelay, initialRetryDelaysMs: [1], retryDelaysMs: [1, 1] };

const createGate = () => {
  let open;
  const promise = new Promise(resolveGate => {
    open = resolveGate;
  });
  return { promise, open };
};

describe('replaceFile', () => {
  it('performs exactly one plain rename on darwin without retrying or sweeping', async () => {
    const { fsImpl, renames } = createFakeFs({ renameOutcomes: [fsError('EPERM')] });

    await expect(replaceFile('/data/next.tmp', '/data/scene.bcsnap', { platform: 'darwin', fsImpl, delayImpl: noDelay }))
      .rejects.toThrow('EPERM');

    expect(renames()).toEqual([['/data/next.tmp', '/data/scene.bcsnap']]);
    expect(fsImpl.readdir).not.toHaveBeenCalled();
    expect(fsImpl.stat).not.toHaveBeenCalled();
  });

  it('settles the target stale files before replacing on Windows', async () => {
    const { fsImpl } = createFakeFs();

    await replaceFile('dir/next.tmp', 'dir/scene.bcsnap', { ...fastWindows, fsImpl });

    expect(fsImpl.readdir).toHaveBeenCalledWith('dir');
  });

  it('retries a transient Windows sharing error before moving anything aside', async () => {
    const delayImpl = vi.fn(async () => {});
    const { fsImpl, renames } = createFakeFs({ renameOutcomes: [fsError('EBUSY')] });

    await replaceFile('next.tmp', 'scene.bcsnap', { platform: 'win32', fsImpl, delayImpl });

    expect(renames()).toEqual([['next.tmp', 'scene.bcsnap'], ['next.tmp', 'scene.bcsnap']]);
    expect(delayImpl.mock.calls.map(([ms]) => ms)).toEqual([REPLACE_FILE_INITIAL_RETRY_DELAYS_MS[0]]);
    expect(fsImpl.rm).not.toHaveBeenCalled();
  });

  it('does not retry non-sharing errors on Windows', async () => {
    const { fsImpl, renames } = createFakeFs({ renameOutcomes: [fsError('ENOENT')] });

    await expect(replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl })).rejects.toThrow('ENOENT');
    expect(renames()).toHaveLength(1);
  });

  it('moves a locked Windows target aside after a short initial retry and removes it after replacement', async () => {
    const { fsImpl, renames } = createFakeFs({ renameOutcomes: [fsError('EPERM'), fsError('EPERM')] });

    await replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl });

    const [, , [movedFrom, stalePath], replacement] = renames();
    expect(renames()).toHaveLength(4);
    expect(movedFrom).toBe('scene.bcsnap');
    expect(isStaleReplacedFileName(stalePath)).toBe(true);
    expect(replacement).toEqual(['next.tmp', 'scene.bcsnap']);
    expect(fsImpl.rm).toHaveBeenCalledWith(stalePath, { force: true });
  });

  it('retries the replacement rename after moving the target aside', async () => {
    const { fsImpl, renames } = createFakeFs({
      renameOutcomes: [fsError('EPERM'), fsError('EPERM'), undefined, fsError('EBUSY'), fsError('EACCES')],
    });

    await replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl });

    expect(renames().slice(3)).toEqual([
      ['next.tmp', 'scene.bcsnap'],
      ['next.tmp', 'scene.bcsnap'],
      ['next.tmp', 'scene.bcsnap'],
    ]);
  });

  it('restores the original target without renaming over it when every replacement rename fails', async () => {
    const replaceError = fsError('EBUSY');
    const { calls, fsImpl, renames } = createFakeFs({
      renameOutcomes: [fsError('EPERM'), fsError('EPERM'), undefined, fsError('EBUSY'), fsError('EBUSY'), replaceError],
    });

    await expect(replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl })).rejects.toBe(replaceError);

    const [, stalePath] = renames()[2];
    expect(renames()).toHaveLength(6);
    expect(calls).toContainEqual(['link', stalePath, 'scene.bcsnap']);
    expect(calls.at(-1)).toEqual(['rm', stalePath]);
  });

  it('retries the restore and keeps the stale copy when restore keeps failing', async () => {
    const replaceError = fsError('EBUSY');
    const { calls, fsImpl, renames } = createFakeFs({
      renameOutcomes: [fsError('EPERM'), fsError('EPERM'), undefined, fsError('EBUSY'), fsError('EBUSY'), replaceError],
      linkOutcomes: [fsError('EBUSY'), fsError('EBUSY'), fsError('EBUSY')],
    });

    const error = await replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl }).catch(caught => caught);

    const [, stalePath] = renames()[2];
    expect(error).toBeInstanceOf(StaleReplacedFileError);
    expect(error.message).toContain(stalePath);
    expect(error.stalePath).toBe(stalePath);
    expect(error.cause).toBe(replaceError);
    expect(calls.filter(([kind]) => kind === 'link')).toHaveLength(3);
    expect(calls.some(([kind, path]) => kind === 'rm' && path === stalePath)).toBe(false);
  });

  it('reports the initial sharing error when the Windows target cannot be moved aside', async () => {
    const initialError = fsError('EBUSY');
    const { fsImpl, renames } = createFakeFs({ renameOutcomes: [fsError('EPERM'), initialError, fsError('EINVAL')] });

    await expect(replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl })).rejects.toBe(initialError);
    expect(renames()).toHaveLength(3);
  });

  it('keeps retrying the source rename when there is no target to move aside', async () => {
    const { fsImpl, renames } = createFakeFs({ renameOutcomes: [fsError('EPERM'), fsError('EPERM'), fsError('ENOENT'), fsError('EBUSY')] });

    await replaceFile('next.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl });

    expect(renames().slice(3)).toEqual([['next.tmp', 'scene.bcsnap'], ['next.tmp', 'scene.bcsnap']]);
  });

  it('serialises concurrent Windows replacements of the same target so the last writer wins', async () => {
    const gate = createGate();
    const events = [];
    const fsImpl = {
      ...createFakeFs().fsImpl,
      readdir: vi.fn(async () => {
        events.push('settle');
        return [];
      }),
      rename: vi.fn(async (sourcePath) => {
        events.push(`rename:${sourcePath}`);
        if (sourcePath === 'first.tmp') {
          await gate.promise;
        }
      }),
    };

    const first = replaceFile('first.tmp', 'Scene.bcsnap', { ...fastWindows, fsImpl });
    const second = replaceFile('second.tmp', 'scene.bcsnap', { ...fastWindows, fsImpl });
    await new Promise(resolveTick => setTimeout(resolveTick, 10));

    expect(events).toEqual(['settle', 'rename:first.tmp']);
    gate.open();
    await Promise.all([first, second]);
    expect(events).toEqual(['settle', 'rename:first.tmp', 'settle', 'rename:second.tmp']);
  });

  it('keeps the move-aside retry window near two seconds and the initial retry short', () => {
    const sum = values => values.reduce((total, ms) => total + ms, 0);
    expect(sum(REPLACE_FILE_INITIAL_RETRY_DELAYS_MS)).toBeLessThanOrEqual(200);
    expect(sum(REPLACE_FILE_RETRY_DELAYS_MS)).toBeGreaterThanOrEqual(1500);
    expect(sum(REPLACE_FILE_RETRY_DELAYS_MS)).toBeLessThanOrEqual(2500);
  });
});

describe('pending stale deletions', () => {
  it('retries deleting a stale file that was still open once a read source closes', async () => {
    const { fsImpl, renames } = createFakeFs({
      renameOutcomes: [fsError('EPERM'), fsError('EPERM')],
      rmOutcomes: [fsError('EBUSY')],
    });

    await replaceFile('pending/next.tmp', 'pending/scene.bcsnap', { ...fastWindows, fsImpl });
    const [, stalePath] = renames()[2];
    expect(getPendingStaleDeletions()).toContain(stalePath);

    await retryPendingStaleDeletions({ fsImpl });

    expect(fsImpl.rm).toHaveBeenLastCalledWith(stalePath, { force: true });
    expect(getPendingStaleDeletions()).not.toContain(stalePath);
  });

  it('drops pending deletions without deleting when the target is missing', async () => {
    const { fsImpl, renames } = createFakeFs({
      renameOutcomes: [fsError('EPERM'), fsError('EPERM')],
      rmOutcomes: [fsError('EBUSY')],
    });
    await replaceFile('missing/next.tmp', 'missing/scene.bcsnap', { ...fastWindows, fsImpl });
    const [, stalePath] = renames()[2];
    const rmCallsBefore = fsImpl.rm.mock.calls.length;
    fsImpl.stat.mockImplementation(async () => { throw fsError('ENOENT'); });

    await retryPendingStaleDeletions({ fsImpl });

    expect(fsImpl.rm.mock.calls.length).toBe(rmCallsBefore);
    expect(getPendingStaleDeletions()).not.toContain(stalePath);
  });
});

describe('replaceFile on the host file system', () => {
  let directory;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'canva-banana-replace-file-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('replaces a target held open while keeping the old bytes readable through the handle', async () => {
    const sourcePath = join(directory, 'next.tmp');
    const targetPath = join(directory, 'scene.bcsnap');
    await writeFile(sourcePath, 'next version');
    await writeFile(targetPath, 'previous version');
    const handle = await open(targetPath, 'r');
    try {
      await replaceFile(sourcePath, targetPath, { platform: process.platform });

      expect(await readFile(targetPath, 'utf8')).toBe('next version');
      const buffer = Buffer.alloc('previous version'.length);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      expect(buffer.subarray(0, bytesRead).toString('utf8')).toBe('previous version');
    } finally {
      await handle.close();
    }

    await retryPendingStaleDeletions();

    expect((await readdir(directory)).filter(isStaleReplacedFileName)).toEqual([]);
    expect(await readFile(targetPath, 'utf8')).toBe('next version');
  });

  it('lets the last concurrent Windows-mode writer win on disk', async () => {
    const targetPath = join(directory, 'settings.env');
    await writeFile(join(directory, 'a.tmp'), 'first');
    await writeFile(join(directory, 'b.tmp'), 'second');

    await Promise.all([
      replaceFile(join(directory, 'a.tmp'), targetPath, { platform: 'win32' }),
      replaceFile(join(directory, 'b.tmp'), targetPath, { platform: 'win32' }),
    ]);

    expect(await readFile(targetPath, 'utf8')).toBe('second');
    expect(await readdir(directory)).toEqual(['settings.env']);
  });
});
