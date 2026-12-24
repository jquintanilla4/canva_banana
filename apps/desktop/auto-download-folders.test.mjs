import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { claimFreeFile, cleanAutoDownloadFileName, createAutoDownloadFolders, MAX_AUTO_DOWNLOAD_FOLDERS } from './auto-download-folders.mjs';
import { createMediaArchiveWriteController } from './media-archive-write-controller.mjs';

let roots = [];

const createRoot = async () => {
  const root = await mkdtemp(join(tmpdir(), 'auto-download-'));
  roots.push(root);
  return root;
};

const createFolders = async () => {
  const root = await createRoot();
  const storePath = join(root, 'settings', 'auto-download-folders.json');
  const picked = { path: undefined };
  const create = () => createAutoDownloadFolders({ getStorePath: () => storePath, pickFolder: async () => picked.path });
  return { root, storePath, picked, create, folders: create() };
};

const createWriter = () => createMediaArchiveWriteController({ isOwnerCurrent: () => true, isSameOwner: () => true });

const save = async (controller, targetPath, text) => {
  const { writeId } = await controller.begin({ targetPath, owner: 'renderer', claimTarget: claimFreeFile });
  await controller.write({ writeId, data: new TextEncoder().encode(text), owner: 'renderer' });
  return controller.finish(writeId, 'renderer');
};

afterEach(async () => {
  await Promise.all(roots.map(root => rm(root, { recursive: true, force: true })));
  roots = [];
});

describe('auto download folders', () => {
  it('remembers a chosen folder after a restart and never tells the page where it is', async () => {
    const { root, picked, folders, create } = await createFolders();
    picked.path = join(root, 'Fox shots');
    await mkdir(picked.path);
    const chosen = await folders.choose();
    expect(chosen).toEqual({ status: 'chosen', folder: { id: expect.any(String), name: 'Fox shots' } });
    expect(JSON.stringify(chosen)).not.toContain(root);
    expect(await create().check(chosen.folder.id)).toEqual({ status: 'ready' });
    expect(await create().locate(chosen.folder.id)).toEqual({ status: 'ready', path: picked.path });
  });

  it('gives the same folder the same id', async () => {
    const { root, picked, folders } = await createFolders();
    picked.path = root;
    const [first, second] = [await folders.choose(), await folders.choose()];
    expect(second.folder.id).toBe(first.folder.id);
  });

  it('keeps nothing when the person cancels', async () => {
    const { folders, storePath } = await createFolders();
    expect(await folders.choose()).toEqual({ status: 'cancelled' });
    await expect(stat(storePath)).rejects.toThrow('ENOENT');
  });

  it('tells a folder that is gone from one this computer never had', async () => {
    const { root, picked, folders } = await createFolders();
    picked.path = join(root, 'Drive');
    await mkdir(picked.path);
    const { folder } = await folders.choose();
    await rm(picked.path, { recursive: true });
    expect(await folders.check(folder.id)).toEqual({ status: 'missing' });
    expect(await folders.check('from-another-computer')).toEqual({ status: 'unknown' });
    expect(await folders.check(undefined)).toEqual({ status: 'unknown' });
  });

  it('keeps a damaged list aside and starts again', async () => {
    const { root, storePath, folders } = await createFolders();
    await mkdir(join(root, 'settings'));
    await writeFile(storePath, '{ not json');
    expect(await folders.check('a')).toEqual({ status: 'unknown' });
    expect(await readFile(`${storePath}.damaged`, 'utf8')).toBe('{ not json');
  });

  it('forgets the oldest folders past the limit', async () => {
    const { root, storePath, picked, folders } = await createFolders();
    await mkdir(join(root, 'settings'));
    await writeFile(storePath, JSON.stringify({ version: 1, folders: Array.from({ length: MAX_AUTO_DOWNLOAD_FOLDERS }, (_, index) => ({ id: `${index}`, path: root })) }));
    picked.path = join(root, 'new');
    await mkdir(picked.path);
    const { folder } = await folders.choose();
    expect(await folders.check('0')).toEqual({ status: 'unknown' });
    expect(await folders.check('1')).toEqual({ status: 'ready' });
    expect(await folders.check(folder.id)).toEqual({ status: 'ready' });
  });
});

describe('auto download file names', () => {
  it.each(['fox.png', 'fox.svg', 'fox.mp4', 'fox.wav', '狐狸.webp', 'a.b.JPG'])('accepts %s', name => {
    expect(cleanAutoDownloadFileName(name)).toBe(name);
  });

  it.each(['../fox.png', '/etc/fox.png', 'a\\fox.png', '.hidden.png', 'fox.app', 'fox.command', 'fox', '', undefined, 'fo\u0000x.png'])('refuses %s', name => {
    expect(() => cleanAutoDownloadFileName(name)).toThrow('Auto download');
  });

  it('keeps long names within the file system limit, with room for a number', () => {
    const name = cleanAutoDownloadFileName(`${'狐'.repeat(200)}.png`);
    expect(Buffer.byteLength(name)).toBeLessThan(242);
    expect(name.endsWith('.png')).toBe(true);
  });

  it('makes names safe on Windows', () => {
    expect(cleanAutoDownloadFileName('con.png', 'win32')).toBe('_con.png');
  });
});

describe('auto download saving', () => {
  it('never overwrites a file and leaves nothing else behind', async () => {
    const root = await createRoot();
    await writeFile(join(root, 'fox.png'), 'mine');
    const controller = createWriter();
    expect(await save(controller, join(root, 'fox.png'), 'second')).toEqual({ saved: true, fileName: 'fox (2).png' });
    expect(await save(controller, join(root, 'fox.png'), 'third')).toEqual({ saved: true, fileName: 'fox (3).png' });
    expect((await readdir(root)).sort()).toEqual(['fox (2).png', 'fox (3).png', 'fox.png']);
    expect(await readFile(join(root, 'fox.png'), 'utf8')).toBe('mine');
    expect(await readFile(join(root, 'fox (3).png'), 'utf8')).toBe('third');
  });

  it.skipIf(process.platform === 'win32')('gives saved files the usual permissions', async () => {
    const root = await createRoot();
    await writeFile(join(root, 'usual.png'), 'usual');
    await save(createWriter(), join(root, 'fox.png'), 'fox');
    expect((await stat(join(root, 'fox.png'))).mode).toBe((await stat(join(root, 'usual.png'))).mode);
  });

  it('gives two saves at once their own names', async () => {
    const root = await createRoot();
    const controller = createWriter();
    const saved = await Promise.all(['a', 'b', 'c'].map(text => save(controller, join(root, 'fox.png'), text)));
    expect(new Set(saved.map(({ fileName }) => fileName)).size).toBe(3);
  });

  it('removes a half-written file when a save is stopped', async () => {
    const root = await createRoot();
    const controller = createWriter();
    const { writeId } = await controller.begin({ targetPath: join(root, 'fox.png'), owner: 'renderer', claimTarget: claimFreeFile });
    await controller.write({ writeId, data: new TextEncoder().encode('half'), owner: 'renderer' });
    await controller.abort(writeId, 'renderer');
    expect(await readdir(root)).toEqual([]);
  });
});
