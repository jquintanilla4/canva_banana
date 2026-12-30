import { vi } from 'vitest';
import type { DesktopFolderStatus } from '../services/runtimeConfig';

type Folder = { id: string; name: string };

export const installFakeSaveFolders = (folder: Folder = { id: 'folder-1', name: 'Campaign' }) => {
  const saved: { folderId: string; fileName: string; text: string }[] = [];
  const writing = new Map<string, { folderId: string; fileName: string; text: string }>();
  const state: { status: DesktopFolderStatus; choice: Folder | null; failing: Set<string> } = { status: 'ready', choice: folder, failing: new Set() };
  const beginWrite = vi.fn(async ({ folderId, fileName }: { folderId: string; fileName: string }) => {
    if (state.status !== 'ready') return { status: state.status };
    const writeId = `write-${beginWrite.mock.calls.length}`;
    writing.set(writeId, { folderId, fileName, text: '' });
    return { status: 'ready' as const, writeId };
  });
  const abortMediaArchiveWrite = vi.fn(async ({ writeId }: { writeId: string }) => ({ aborted: writing.delete(writeId) }));
  const chooseFolder = vi.fn(async () => (state.choice ? { status: 'chosen' as const, folder: state.choice } : { status: 'cancelled' as const }));
  window.canvaBananaDesktop = {
    autoDownload: { chooseFolder, checkFolder: async () => ({ status: state.status }), beginWrite },
    fileMenu: {
      writeMediaArchiveChunk: async ({ writeId, data }: { writeId: string; data: ArrayBuffer }) => {
        const file = writing.get(writeId);
        if (!file || state.failing.has(file.fileName)) throw new Error('The disk is full.');
        file.text += new TextDecoder().decode(data);
        return { written: true };
      },
      finishMediaArchiveWrite: async ({ writeId }: { writeId: string }) => {
        const file = writing.get(writeId);
        if (!file) throw new Error('Unknown write');
        writing.delete(writeId);
        saved.push(file);
        return { saved: true, fileName: file.fileName };
      },
      abortMediaArchiveWrite,
    },
  } as unknown as typeof window.canvaBananaDesktop;
  return { state, saved, chooseFolder, beginWrite, abortMediaArchiveWrite, names: () => saved.map(({ fileName }) => fileName) };
};
