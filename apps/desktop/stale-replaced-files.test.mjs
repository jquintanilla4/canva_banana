import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StaleDirectoryUnreadableError,
  getReplacedTargetFileName,
  getStaleReplacedFilePath,
  isStaleReplacedFileName,
  restoreStaleFileWithoutClobber,
  settleStaleFilesForTarget,
  settleStaleGroup,
  settleStaleReplacedFilesInDirectory,
} from './stale-replaced-files.mjs';

const fsError = (code) => Object.assign(new Error(code), { code });

const setMtime = (path, seconds) => utimes(path, seconds, seconds);

describe('stale replaced file names', () => {
  it('sit beside the target and encode its name', () => {
    const stalePath = getStaleReplacedFilePath(join('dir', 'scene.bcsnap'), '0123456789abcdef');
    expect(stalePath).toBe(join('dir', '.scene.bcsnap.0123456789abcdef.stale'));
    expect(isStaleReplacedFileName('.scene.bcsnap.0123456789abcdef.stale')).toBe(true);
    expect(getReplacedTargetFileName('.scene.bcsnap.0123456789abcdef.stale')).toBe('scene.bcsnap');
    expect(getReplacedTargetFileName('.env.local.0123456789abcdef.stale')).toBe('env.local');
    expect(getReplacedTargetFileName('..env.local.0123456789abcdef.stale')).toBe('.env.local');
    expect(isStaleReplacedFileName('scene.bcsnap')).toBe(false);
    expect(isStaleReplacedFileName('.scene.bcsnap.tmp')).toBe(false);
  });
});

describe('no-clobber stale restore', () => {
  it('falls back to renaming into a missing target when hard links are unsupported', async () => {
    const fsImpl = {
      link: vi.fn(async () => { throw fsError('EPERM'); }),
      stat: vi.fn(async () => { throw fsError('ENOENT'); }),
      rename: vi.fn(async () => {}),
      rm: vi.fn(),
    };

    await expect(restoreStaleFileWithoutClobber('stale', 'target', fsImpl)).resolves.toEqual({ restored: true, staleRemoved: true });
    expect(fsImpl.stat).toHaveBeenCalledWith('target');
    expect(fsImpl.rename).toHaveBeenCalledWith('stale', 'target');
    expect(fsImpl.rm).not.toHaveBeenCalled();
  });

  it('keeps an existing target when hard links are unsupported', async () => {
    const fsImpl = {
      link: vi.fn(async () => { throw fsError('EXDEV'); }),
      stat: vi.fn(async () => ({})),
      rename: vi.fn(),
      rm: vi.fn(),
    };

    await expect(restoreStaleFileWithoutClobber('stale', 'target', fsImpl)).resolves.toEqual({ restored: false, staleRemoved: false });
    expect(fsImpl.rename).not.toHaveBeenCalled();
  });

  it('keeps an existing target when the link reports EEXIST', async () => {
    const fsImpl = {
      link: vi.fn(async () => { throw fsError('EEXIST'); }),
      stat: vi.fn(),
      rename: vi.fn(),
      rm: vi.fn(),
    };

    await expect(restoreStaleFileWithoutClobber('stale', 'target', fsImpl)).resolves.toEqual({ restored: false, staleRemoved: false });
    expect(fsImpl.rename).not.toHaveBeenCalled();
    expect(fsImpl.rm).not.toHaveBeenCalled();
  });

  it('reports a failure and changes nothing when a stale copy cannot be dated', async () => {
    const statError = fsError('EACCES');
    const fsImpl = {
      stat: vi.fn(async path => {
        if (path === 'target') throw fsError('ENOENT');
        if (path === 'stale-b') throw statError;
        return { mtimeMs: 5 };
      }),
      link: vi.fn(),
      rename: vi.fn(),
      rm: vi.fn(),
    };

    const result = await settleStaleGroup('target', ['stale-a', 'stale-b'], fsImpl);

    expect(result).toEqual({ failures: [{ targetPath: 'target', stalePath: 'stale-b', error: statError }], undeleted: [] });
    expect(fsImpl.link).not.toHaveBeenCalled();
    expect(fsImpl.rm).not.toHaveBeenCalled();
  });

  it('reports a failure and changes nothing when the target cannot be checked', async () => {
    const statError = fsError('EACCES');
    const fsImpl = { stat: vi.fn(async () => { throw statError; }), link: vi.fn(), rename: vi.fn(), rm: vi.fn() };

    const result = await settleStaleGroup('target', ['stale'], fsImpl);

    expect(result.failures).toEqual([{ targetPath: 'target', stalePath: null, error: statError }]);
    expect(fsImpl.rm).not.toHaveBeenCalled();
  });

  it('never renames a stale file over its target while settling', async () => {
    const fsImpl = {
      stat: vi.fn(async path => {
        if (path === 'target') throw fsError('ENOENT');
        return { mtimeMs: 1 };
      }),
      link: vi.fn(async () => {}),
      rename: vi.fn(),
      rm: vi.fn(async () => {}),
    };

    await settleStaleGroup('target', ['stale'], fsImpl);

    expect(fsImpl.link).toHaveBeenCalledWith('stale', 'target');
    expect(fsImpl.rename).not.toHaveBeenCalled();
  });
});

describe('settling stale files on disk', () => {
  let directory;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'canva-banana-stale-files-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('restores a missing target from its stale copy and removes the stale name', async () => {
    const targetPath = join(directory, 'scene.bcsnap');
    const stalePath = getStaleReplacedFilePath(targetPath);
    await writeFile(stalePath, 'previous');

    await expect(restoreStaleFileWithoutClobber(stalePath, targetPath)).resolves.toEqual({ restored: true, staleRemoved: true });

    expect(await readdir(directory)).toEqual(['scene.bcsnap']);
    expect(await readFile(targetPath, 'utf8')).toBe('previous');
  });

  it('cannot clobber a newer target that appeared before the restore', async () => {
    const targetPath = join(directory, 'scene.bcsnap');
    const stalePath = getStaleReplacedFilePath(targetPath);
    await writeFile(stalePath, 'old');
    await writeFile(targetPath, 'newer');

    await expect(restoreStaleFileWithoutClobber(stalePath, targetPath)).resolves.toEqual({ restored: false, staleRemoved: false });

    expect(await readFile(targetPath, 'utf8')).toBe('newer');
  });

  it('restores the newest stale copy and deletes older ones when the target is missing', async () => {
    const targetPath = join(directory, 'scene.bcsnap');
    const olderStalePath = getStaleReplacedFilePath(targetPath, '1111111111111111');
    const newerStalePath = getStaleReplacedFilePath(targetPath, '0000000000000000');
    await writeFile(olderStalePath, 'older');
    await writeFile(newerStalePath, 'newer');
    await setMtime(olderStalePath, 1_000);
    await setMtime(newerStalePath, 2_000);

    const result = await settleStaleFilesForTarget(targetPath);

    expect(result).toEqual({ failures: [], undeleted: [] });
    expect(await readdir(directory)).toEqual(['scene.bcsnap']);
    expect(await readFile(targetPath, 'utf8')).toBe('newer');
  });

  it('deletes every stale copy when the target exists', async () => {
    const targetPath = join(directory, 'scene.bcsnap');
    await writeFile(targetPath, 'current');
    await writeFile(getStaleReplacedFilePath(targetPath), 'old');
    await writeFile(getStaleReplacedFilePath(join(directory, 'other.bcsnap')), 'unrelated');

    await settleStaleFilesForTarget(targetPath);

    expect((await readdir(directory)).sort()).toEqual([
      expect.stringMatching(/^\.other\.bcsnap\.[0-9a-f]{16}\.stale$/),
      'scene.bcsnap',
    ]);
    expect(await readFile(targetPath, 'utf8')).toBe('current');
  });

  it('settles a userData-like directory at startup on Windows', async () => {
    const settingsPath = join(directory, '.env.local');
    const chatHistoryPath = join(directory, 'chat-history.json');
    await writeFile(getStaleReplacedFilePath(settingsPath), 'FAL_API_KEY="fal"\n');
    await writeFile(chatHistoryPath, '{"conversations":[]}');
    await writeFile(getStaleReplacedFilePath(chatHistoryPath), '{"old":true}');

    const failures = await settleStaleReplacedFilesInDirectory(directory, { platform: 'win32' });

    expect(failures).toEqual([]);
    expect((await readdir(directory)).sort()).toEqual(['.env.local', 'chat-history.json']);
    expect(await readFile(settingsPath, 'utf8')).toBe('FAL_API_KEY="fal"\n');
    expect(await readFile(chatHistoryPath, 'utf8')).toBe('{"conversations":[]}');
  });

  it('reports startup restore failures instead of swallowing them', async () => {
    const settingsPath = join(directory, '.env.local');
    const stalePath = getStaleReplacedFilePath(settingsPath);
    const restoreError = fsError('EIO');
    const fsImpl = {
      readdir: async () => [stalePath.slice(directory.length + 1)],
      stat: async path => {
        if (path === settingsPath) throw fsError('ENOENT');
        return { mtimeMs: 1 };
      },
      link: async () => { throw restoreError; },
      rename: vi.fn(),
      rm: vi.fn(async () => {}),
    };

    const failures = await settleStaleReplacedFilesInDirectory(directory, { platform: 'win32', fsImpl });

    expect(failures).toEqual([{ targetPath: settingsPath, stalePath, error: restoreError }]);
    expect(fsImpl.rm).not.toHaveBeenCalled();
  });

  it('does not sweep directories off Windows', async () => {
    await writeFile(getStaleReplacedFilePath(join(directory, '.env.local')), 'kept');

    await expect(settleStaleReplacedFilesInDirectory(directory, { platform: 'darwin' })).resolves.toEqual([]);

    expect(await readdir(directory)).toHaveLength(1);
  });
});

describe('stale directory listing errors', () => {
  it('propagates unreadable directories when settling one target', async () => {
    const fsImpl = { readdir: vi.fn(async () => { throw fsError('EBUSY'); }) };

    const error = await settleStaleFilesForTarget(join('drive', 'scene.bcsnap'), fsImpl).catch(caught => caught);

    expect(error).toBeInstanceOf(StaleDirectoryUnreadableError);
    expect(error.directoryMissing).toBe(false);
    expect(error.directoryPath).toBe('drive');
  });

  it('flags a missing directory so callers can age out its entries', async () => {
    const fsImpl = { readdir: vi.fn(async () => { throw fsError('ENOENT'); }) };

    const error = await settleStaleFilesForTarget(join('gone', 'scene.bcsnap'), fsImpl).catch(caught => caught);

    expect(error.directoryMissing).toBe(true);
  });

  it('reports unreadable swept directories and ignores missing ones', async () => {
    const unreadable = { readdir: vi.fn(async () => { throw fsError('EACCES'); }) };
    const missing = { readdir: vi.fn(async () => { throw fsError('ENOENT'); }) };

    const failures = await settleStaleReplacedFilesInDirectory('userData', { platform: 'win32', fsImpl: unreadable });

    expect(failures).toEqual([expect.objectContaining({ targetPath: null, directoryPath: 'userData' })]);
    await expect(settleStaleReplacedFilesInDirectory('userData', { platform: 'win32', fsImpl: missing })).resolves.toEqual([]);
  });

  it('deletes discarded stale copies in a directory sweep instead of restoring them', async () => {
    const staleName = '.chat-history.json.0123456789abcdef.stale';
    const discardStaleFiles = vi.fn(async () => {});
    const fsImpl = {
      readdir: vi.fn(async () => [staleName]),
      stat: vi.fn(async () => { throw fsError('ENOENT'); }),
      link: vi.fn(),
      rename: vi.fn(),
      rm: vi.fn(),
    };

    const failures = await settleStaleReplacedFilesInDirectory('userData', {
      platform: 'win32',
      fsImpl,
      isDiscarded: () => true,
      discardStaleFiles,
    });

    expect(failures).toEqual([]);
    expect(discardStaleFiles).toHaveBeenCalledWith([join('userData', staleName)]);
    expect(fsImpl.link).not.toHaveBeenCalled();
    expect(fsImpl.rename).not.toHaveBeenCalled();
  });
});
