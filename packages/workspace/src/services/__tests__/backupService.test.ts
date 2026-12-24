import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deleteBackupSession,
  deleteSelectedBackups,
  getBackupSession,
  listBackupSessions,
  pruneBackupSessions,
  pruneOriginalBackups,
  pruneSafetyBackups,
  saveBackupSessionBinary,
  saveBackupSessionSource,
} from '../backupService';
import { mountWorkspaceRuntime } from '../runtimeConfig';
import { SnapshotMediaReadError, type SnapshotBinary, type SnapshotImageManifest } from '../snapshotService';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.canvaBananaDesktop = undefined;
});

describe('backupService', () => {
  const installDesktopBackupBridge = (summaries: Array<{
    id: string;
    createdAt: number;
    updatedAt: number;
    fileName: string;
    size: number;
    kind?: 'safety' | 'original';
  }>) => {
    const deleteBackupSnapshot = vi.fn(async ({ id }: { id: string }) => {
      const index = summaries.findIndex(summary => summary.id === id);
      if (index >= 0) summaries.splice(index, 1);
      return { deleted: true };
    });
    const openBackupSnapshot = vi.fn(async ({ id }: { id: string }) => {
      const summary = summaries.find(item => item.id === id);
      if (!summary) throw new Error('Backup not found.');
      return {
        sourceId: `source-${id}`,
        fileName: summary.fileName,
        size: summary.size,
        type: 'application/octet-stream',
      };
    });
    window.canvaBananaDesktop = {
      fileMenu: {
        beginBackupSnapshot: vi.fn(async () => ({ writeId: 'backup-write-1', fileName: 'scene.bcsnap' })),
        writeSnapshotChunk: vi.fn(async ({ data }: { data: ArrayBuffer }) => ({ written: data.byteLength })),
        finishSnapshotWrite: vi.fn(async () => ({ saved: true })),
        abortSnapshotWrite: vi.fn(async () => ({ aborted: true })),
        listSnapshotBackups: vi.fn(async () => [...summaries]),
        openBackupSnapshot,
        deleteBackupSnapshot,
      },
    };
    return { deleteBackupSnapshot, openBackupSnapshot };
  };

  it('continues after failures and reports each selected copy only once', async () => {
    const selected = ['failed', 'changed', 'ok'].map(id => ({
      id, origin: 'desktop' as const, revision: 'desktop:' + id, createdAt: 1, updatedAt: 1, fileName: 'scene.bcsnap', size: 100,
    }));
    const { deleteBackupSnapshot } = installDesktopBackupBridge([...selected]);
    deleteBackupSnapshot.mockRejectedValueOnce(new Error('Disk busy')).mockResolvedValueOnce({ deleted: false });
    expect(await deleteSelectedBackups([...selected, selected[2]])).toEqual({
      deletedIds: ['ok'], changedIds: ['changed'], failedIds: ['failed'],
    });
    expect(deleteBackupSnapshot).toHaveBeenCalledTimes(3);
  });

  it.each(['desktop:123', 'host-version', undefined])('routes native revision %s to the bridge without touching a hidden browser copy', async revision => {
    const selected = { id: 'shared', revision, createdAt: 1, updatedAt: 1, fileName: 'scene.bcsnap', size: 100 };
    const { deleteBackupSnapshot } = installDesktopBackupBridge([selected]);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const listed = await listBackupSessions();
    const open = vi.fn();
    vi.stubGlobal('indexedDB', { open });
    expect(await deleteSelectedBackups(listed)).toMatchObject({ deletedIds: ['shared'] });
    expect(deleteBackupSnapshot).toHaveBeenCalledWith({ id: selected.id, expected: selected });
    expect(open).not.toHaveBeenCalled();
  });

  it('opens a pending backup through the bridge that listed it', async () => {
    const summaries = [{ id: 'shared-id', createdAt: 1, updatedAt: 1, fileName: 'project-a.bcsnap', size: 1 }];
    const projectA = installDesktopBackupBridge(summaries);
    let resume!: (value: typeof summaries) => void;
    window.canvaBananaDesktop!.fileMenu!.listSnapshotBackups = vi.fn(() => new Promise<typeof summaries>(resolve => { resume = resolve; }));
    const opening = getBackupSession('shared-id');
    const projectB = installDesktopBackupBridge([{ ...summaries[0], fileName: 'project-b.bcsnap' }]);
    resume(summaries);
    const backup = await opening;
    expect(backup?.fileName).toBe('project-a.bcsnap');
    expect(projectA.openBackupSnapshot).toHaveBeenCalledWith({ id: 'shared-id' });
    expect(projectB.openBackupSnapshot).not.toHaveBeenCalled();
  });

  it('prunes and cleans legacy backups in the original project after a remount', async () => {
    const summaries = [{ id: 'old-a', createdAt: 1, updatedAt: 1, fileName: 'project-a.bcsnap', size: 1 }];
    const projectA = installDesktopBackupBridge(summaries);
    let resume!: (value: typeof summaries) => void;
    window.canvaBananaDesktop!.fileMenu!.listSnapshotBackups = vi.fn(() => new Promise<typeof summaries>(resolve => { resume = resolve; }));
    const open = vi.fn(() => { throw new Error('IndexedDB unavailable'); });
    vi.stubGlobal('indexedDB', { open });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let release = mountWorkspaceRuntime({ desktopBridge: window.canvaBananaDesktop, storageNamespace: 'project-a' }, document.createElement('div'), document.createElement('div'));
    try {
      const pruning = pruneBackupSessions(0);
      release();
      const projectB = installDesktopBackupBridge([{ ...summaries[0], fileName: 'project-b.bcsnap' }]);
      release = mountWorkspaceRuntime({ desktopBridge: window.canvaBananaDesktop, storageNamespace: 'project-b' }, document.createElement('div'), document.createElement('div'));
      resume(summaries);
      await pruning;
      expect(projectA.deleteBackupSnapshot).toHaveBeenCalledWith({ id: 'old-a' });
      expect(projectB.deleteBackupSnapshot).not.toHaveBeenCalled();
      expect(open.mock.calls).toEqual([
        ['canva-banana:project-a:banana-canvas-backups', 2],
        ['canva-banana:project-a:banana-canvas-backups', 2],
      ]);
    } finally { release(); }
  });

  it('keeps safety copies out of the normal backup limit and prunes them separately', async () => {
    const summaries = [
      { id: 'safety-3', createdAt: 9, updatedAt: 9, fileName: 's3.bcsnap', size: 1, kind: 'safety' as const },
      { id: 'normal-2', createdAt: 8, updatedAt: 8, fileName: 'n2.bcsnap', size: 1 },
      { id: 'safety-2', createdAt: 7, updatedAt: 7, fileName: 's2.bcsnap', size: 1, kind: 'safety' as const },
      { id: 'normal-1', createdAt: 6, updatedAt: 6, fileName: 'n1.bcsnap', size: 1 },
      { id: 'safety-1', createdAt: 5, updatedAt: 5, fileName: 's1.bcsnap', size: 1, kind: 'safety' as const },
    ];
    const { deleteBackupSnapshot } = installDesktopBackupBridge(summaries);
    vi.stubGlobal('indexedDB', { open: vi.fn(() => { throw new Error('IndexedDB unavailable'); }) });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await pruneBackupSessions(1);
    expect(deleteBackupSnapshot.mock.calls).toEqual([[{ id: 'normal-1' }]]);

    await pruneSafetyBackups(1, ['safety-1']);
    expect(deleteBackupSnapshot.mock.calls.slice(1)).toEqual([[{ id: 'safety-2' }]]);
    expect(summaries.map(summary => summary.id)).toEqual(['safety-3', 'normal-2', 'safety-1']);
  });

  it('limits original copies on their own, without touching safety copies or normal backups', async () => {
    const kinds = { safety: { kind: 'safety' as const }, original: { kind: 'original' as const }, normal: {} };
    const summaries = [2, 1].flatMap(age => (['safety', 'original', 'normal'] as const).map(name => (
      { id: `${name}-${age}`, createdAt: age, updatedAt: age, fileName: 'scene.bcsnap', size: 1, ...kinds[name] }
    )));
    installDesktopBackupBridge(summaries);
    vi.stubGlobal('indexedDB', { open: vi.fn(() => { throw new Error('IndexedDB unavailable'); }) });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await pruneOriginalBackups(1);
    expect(summaries.map(({ id }) => id)).toEqual(['safety-2', 'original-2', 'normal-2', 'safety-1', 'normal-1']);
    await pruneSafetyBackups(0);
    await pruneBackupSessions(0);
    expect(summaries.map(({ id }) => id)).toEqual(['original-2']);
  });

  it('lists native backups when legacy IndexedDB is unavailable', async () => {
    const summaries = [{
      id: 'native-1',
      createdAt: 1,
      updatedAt: 2,
      fileName: 'large-scene.bcsnap',
      size: 700 * 1024 * 1024,
    }];
    installDesktopBackupBridge(summaries);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(listBackupSessions()).resolves.toEqual([{ ...summaries[0], origin: 'desktop' }]);
  });

  it('opens and deletes native backups without requiring legacy IndexedDB', async () => {
    const summaries = [{
      id: 'native-1',
      createdAt: 1,
      updatedAt: 2,
      fileName: 'large-scene.bcsnap',
      size: 700 * 1024 * 1024,
    }];
    const { deleteBackupSnapshot, openBackupSnapshot } = installDesktopBackupBridge(summaries);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(getBackupSession('native-1')).resolves.toEqual(expect.objectContaining({
      id: 'native-1',
      source: expect.objectContaining({ sourceId: 'source-native-1' }),
    }));
    await expect(deleteBackupSession('native-1')).resolves.toBeUndefined();

    expect(openBackupSnapshot).toHaveBeenCalledWith({ id: 'native-1' });
    expect(deleteBackupSnapshot).toHaveBeenCalledWith({ id: 'native-1' });
  });

  it('prunes native backups when legacy IndexedDB is unavailable', async () => {
    const summaries = [
      { id: 'native-3', createdAt: 3, updatedAt: 3, fileName: 'three.bcsnap', size: 3 },
      { id: 'native-2', createdAt: 2, updatedAt: 2, fileName: 'two.bcsnap', size: 2 },
      { id: 'native-1', createdAt: 1, updatedAt: 1, fileName: 'one.bcsnap', size: 1 },
    ];
    const { deleteBackupSnapshot } = installDesktopBackupBridge(summaries);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(pruneBackupSessions(2)).resolves.toBeUndefined();

    expect(deleteBackupSnapshot).toHaveBeenCalledWith({ id: 'native-1' });
  });

  it('preserves media read errors while writing desktop backup snapshots', async () => {
    const manifest: SnapshotImageManifest = {
      id: 'missing-image-1',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      fileName: 'missing.png',
      fileType: 'image/png',
      fileSize: 1,
      mediaType: 'image',
    };
    const missingBlob = new Blob(['missing'], { type: 'image/png' });
    vi.spyOn(missingBlob, 'slice').mockReturnValue({
      size: 1,
      arrayBuffer: () => Promise.reject(new DOMException('File missing.', 'NotFoundError')),
    } as Blob); // Simulates a deleted source file during lazy blob reads.
    const binary: SnapshotBinary = {
      manifest: {
        version: 2,
        createdAt: '2026-07-09T00:00:00.000Z',
        state: {
          images: [manifest],
          notes: [],
          paths: [],
        },
      },
      images: [{ manifest, blob: missingBlob }],
    };
    const abortSnapshotWrite = vi.fn(async () => ({ aborted: true }));
    window.canvaBananaDesktop = {
      fileMenu: {
        beginBackupSnapshot: vi.fn(async () => ({ writeId: 'backup-write-1', fileName: 'scene.bcsnap' })),
        writeSnapshotChunk: vi.fn(async () => ({ written: 1 })),
        finishSnapshotWrite: vi.fn(async () => ({ saved: true })),
        abortSnapshotWrite,
        listSnapshotBackups: vi.fn(async () => []),
        openBackupSnapshot: vi.fn(),
        deleteBackupSnapshot: vi.fn(),
      },
    };

    await expect(saveBackupSessionBinary({
      id: 'backup-1',
      createdAt: 1,
      updatedAt: 1,
      fileName: 'scene.bcsnap',
      size: 1,
    }, binary)).rejects.toBeInstanceOf(SnapshotMediaReadError);

    expect(abortSnapshotWrite).toHaveBeenCalledWith({ writeId: 'backup-write-1' });
  });

  it('copies the exact bytes of a project file, also from a desktop range source', async () => {
    const bytes = new Uint8Array(9 * 1024 * 1024).fill(7, 100, 8_500_000);
    const sources = [new File([bytes], 'old.bcsnap'), {
      fileName: 'old.bcsnap', size: bytes.length, type: '',
      readRange: async (offset: number, length: number) => bytes.slice(offset, offset + length).buffer,
    }];
    for (const source of sources) {
      installDesktopBackupBridge([]);
      const { beginBackupSnapshot, finishSnapshotWrite, writeSnapshotChunk } = window.canvaBananaDesktop!.fileMenu!;
      await saveBackupSessionSource({ id: 'original', createdAt: 1, updatedAt: 1, fileName: 'old.bcsnap', size: 0, kind: 'safety' }, source);
      expect(beginBackupSnapshot).toHaveBeenCalledWith({ id: 'original', createdAt: 1, updatedAt: 1, fileName: 'old.bcsnap', size: bytes.length, kind: 'safety' });
      const chunks = vi.mocked(writeSnapshotChunk!).mock.calls.map(([{ data }]) => new Uint8Array(data as ArrayBuffer));
      expect(chunks.length).toBeGreaterThan(1);
      expect(Buffer.concat(chunks).equals(Buffer.from(bytes))).toBe(true);
      expect(finishSnapshotWrite).toHaveBeenCalledOnce();
    }
  });

  it('composes real media Blobs zero-copy when materializing web backups', async () => {
    const manifest: SnapshotImageManifest = {
      id: 'image-1',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      fileName: 'image.png',
      fileType: 'image/png',
      fileSize: 7,
      mediaType: 'image',
    };
    const mediaBlob = new Blob(['payload'], { type: 'image/png' });
    const slice = vi.spyOn(mediaBlob, 'slice');
    const binary: SnapshotBinary = {
      manifest: {
        version: 2,
        createdAt: '2026-07-09T00:00:00.000Z',
        state: {
          images: [manifest],
          notes: [],
          paths: [],
        },
      },
      images: [{ manifest, blob: mediaBlob }],
    };

    // No desktop bridge: the web path materializes a Blob before IndexedDB (unavailable in jsdom)
    // rejects the save. Materialization must not chunk-read real Blobs into ArrayBuffers.
    await expect(saveBackupSessionBinary({
      id: 'backup-web-1',
      createdAt: 1,
      updatedAt: 1,
      fileName: 'scene.bcsnap',
      size: 7,
    }, binary)).rejects.toThrow('IndexedDB is not available');

    expect(slice).not.toHaveBeenCalled();
  });
});
