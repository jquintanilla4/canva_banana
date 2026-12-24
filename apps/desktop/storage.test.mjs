import { mkdtemp, mkdir, rm, symlink, writeFile, readFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDesktopStorage } from './storage.mjs';
import { createSnapshotBackupCoordinator } from './snapshot-backup-coordinator.mjs';

describe('desktop storage', () => {
  let root;
  let coordinator;
  let storage;
  const session = { clearCache: vi.fn(), clearCodeCaches: vi.fn(), clearStorageData: vi.fn() };
  const file = (...paths) => join(root, ...paths);
  const read = name => readFile(file(name), 'utf8');

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'app-storage-'));
    coordinator = createSnapshotBackupCoordinator({ maxPending: 4 });
    storage = createDesktopStorage({ root, coordinator, session: () => session, backupDirectory: 'snapshot-backups', startedAt: 10000 });
    await mkdir(file('snapshot-backups'));
    await writeFile(file('snapshot-backups/keep.bcsnap'), 'keep');
    await writeFile(file('snapshot-backups/.draft.bcsnap.abcdef.tmp'), 'temp');
    await writeFile(file('other.tmp'), 'other');
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  it('counts categories once and only asks Chromium to clear the three caches', async () => {
    for (const dir of ['Cache/Cache_Data', 'Code Cache/js', 'GPUCache', 'DawnWebGPUCache']) {
      await mkdir(file(dir), { recursive: true });
      await writeFile(file(dir, 'data'), '123');
    }
    await symlink(file('Cache'), file('extra'), 'junction');
    expect((await storage.manage('inspect')).sizes).toEqual({ http: 3, code: 3, gpu: 6, temporary: 4, backups: 4, other: 5 });
    expect(session.clearCache).not.toHaveBeenCalled();
    session.clearCodeCaches.mockRejectedValueOnce(new Error('busy'));
    expect((await storage.manage('clear_cache')).failed).toBe(true);
    expect(session.clearCache).toHaveBeenCalledOnce();
    expect(session.clearCodeCaches).toHaveBeenCalledWith({ urls: [] });
    expect(session.clearStorageData.mock.calls).toEqual([[{ storages: ['shadercache'] }]]);
    expect(await read('snapshot-backups/.draft.bcsnap.abcdef.tmp')).toBe('temp');
    await expect(storage.manage('delete')).rejects.toThrow();
  });

  it('removes only abandoned writes on startup and leaves recovery, unknown and live files alone', async () => {
    const old = '.locale.123456abcdef.tmp';
    const live = 'chat-history.json.123456abcdef.tmp';
    await writeFile(file(old), 'temp');
    await utimes(file(old), 1, 1);
    await writeFile(file(live), 'live');
    await writeFile(file('snapshot-backups/a.bcsnap.1.rollback'), 'recovery');
    await storage.cleanAtStartup();
    await expect(read(old)).rejects.toMatchObject({ code: 'ENOENT' });
    await storage.manage('clean_temporary');
    await expect(read('snapshot-backups/.draft.bcsnap.abcdef.tmp')).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await read('snapshot-backups/a.bcsnap.1.rollback')).toBe('recovery');
    expect(await read('snapshot-backups/keep.bcsnap')).toBe('keep');
    expect(await read(live)).toBe('live');
    expect(await read('other.tmp')).toBe('other');
  });

  it('waits for the streamed backup writer before manual cleanup', async () => {
    const release = await coordinator.acquire();
    const cleaning = storage.manage('clean_temporary');
    await vi.waitFor(() => expect(coordinator.getUsage().pending).toBe(1));
    expect(await read('snapshot-backups/.draft.bcsnap.abcdef.tmp')).toBe('temp');
    release();
    expect((await cleaning).sizes.temporary).toBe(0);
    expect(await read('snapshot-backups/keep.bcsnap')).toBe('keep');
  });

  it('leaves provider job locks, outputs and partial downloads to their runtimes', async () => {
    const job = '.jimeng-canvas/jobs/11111111-1111-1111-1111-111111111111';
    const images = 'flux-image-batches/images';
    await mkdir(file(job), { recursive: true });
    await mkdir(file(images), { recursive: true });
    const old = new Date(Date.now() - 8 * 86400_000);
    storage = createDesktopStorage({ root, coordinator, session: () => session, backupDirectory: 'snapshot-backups' });
    const entries = [
      [`${job}/job.json`, JSON.stringify({ phase: 'completed' })],
      [`${job}/job.lock`, 'locked'],
      [`${job}/asset-1`, 'video'],
      [`${images}/11111111-1111-4111-8111-111111111111.png.part`, 'partial'],
    ];
    for (const [name, content] of entries) {
      await writeFile(file(name), content);
      await utimes(file(name), old, old);
    }
    await storage.cleanAtStartup();
    const { sizes } = await storage.manage('clean_temporary');
    expect(sizes.other).toBe(5 + entries.reduce((total, [, content]) => total + content.length, 0));
    for (const [name, content] of entries) expect(await read(name)).toBe(content);
  });

  it('does not follow top-level symlinks during startup cleanup', async () => {
    const external = await mkdtemp(join(tmpdir(), 'external-storage-'));
    try {
      const targetImages = join(external, 'images');
      await mkdir(targetImages, { recursive: true });
      const externalPart = join(targetImages, 'outside.png.part');
      await writeFile(externalPart, 'keep-outside');
      await utimes(externalPart, 1, 1);
      await symlink(external, file('flux-image-batches'), 'junction');
      await storage.cleanAtStartup();
      expect(await readFile(externalPart, 'utf8')).toBe('keep-outside');
    } finally {
      await rm(external, { recursive: true, force: true });
    }
  });
});
