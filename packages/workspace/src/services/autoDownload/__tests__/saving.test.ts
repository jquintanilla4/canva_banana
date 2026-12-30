import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasMediaType } from '../../../types';
import { installFakeSaveFolders } from '../../../test/fakeSaveFolders';
import { item } from '../../nodeGraph/__tests__/fixtures';
import { canChooseSaveFolder, saveItem } from '../saveFolders';
import { getSaveName } from '../saveName';
import { writeWebFile } from '../webFolders';

const fileItem = (name: string, type: string, mediaType: CanvasMediaType = 'image', text = 'data') => ({ ...item('one', { mediaType }), file: new File([text], name, { type }) });
const FOLDER = { id: 'folder-1', name: 'Campaign' };
const readableOf = (text: string) => new ReadableStream<Uint8Array>({ start: controller => { controller.enqueue(new TextEncoder().encode(text)); controller.close(); } });

const createFolder = (files: Record<string, string>, fails = false) => ({
  getFileHandle: vi.fn(async (name: string, options?: { create?: boolean }) => {
    if (!(name in files) && !options?.create) throw new DOMException('Missing', 'NotFoundError');
    if (!(name in files)) files[name] = '';
    return {
      createWritable: async () => new WritableStream<Uint8Array>({
        write: chunk => {
          if (fails) throw new Error('The disk is full.');
          files[name] += new TextDecoder().decode(chunk);
        },
      }),
    };
  }),
  removeEntry: vi.fn(async (name: string) => { delete files[name]; }),
}) as unknown as FileSystemDirectoryHandle;

afterEach(() => {
  window.canvaBananaDesktop = undefined;
  vi.unstubAllGlobals();
});

describe('the name of a saved file', () => {
  it.each<[string, string, CanvasMediaType, string]>([
    ['fox.png', 'image/png', 'image', 'fox.png'],
    ['logo.svg', 'image/svg+xml', 'image', 'logo.svg'],
    ['logo', 'image/svg+xml', 'image', 'logo.svg'],
    ['Fox v1.2', 'image/jpeg', 'image', 'Fox v1.2.jpg'],
    ['song', 'audio/mpeg', 'audio', 'song.mp3'],
    ['clip', '', 'video', 'clip.mp4'],
    ['.hidden.png', 'image/png', 'image', 'hidden.png'],
    ['../up.png', 'image/png', 'image', 'up.png'],
    ['a:b?.png', 'image/png', 'image', 'a_b_.png'],
  ])('%s (%s) becomes the right file', (name, type, mediaType, expected) => {
    expect(getSaveName({ ...fileItem('x', type, mediaType), file: { name, type } as File })).toBe(expected);
  });
});

describe('saving in the desktop app', () => {
  it('writes the original bytes into the chosen folder', async () => {
    const folders = installFakeSaveFolders();
    expect(canChooseSaveFolder()).toBe(true);
    expect(await saveItem(fileItem('logo.svg', 'image/svg+xml', 'image', '<svg/>'), FOLDER)).toEqual({ status: 'saved', fileName: 'logo.svg' });
    expect(folders.saved).toEqual([{ folderId: 'folder-1', fileName: 'logo.svg', text: '<svg/>' }]);
  });

  it('cleans up after a failed write and reports a missing folder', async () => {
    const folders = installFakeSaveFolders();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    folders.state.failing.add('fox.png');
    expect(await saveItem(fileItem('fox.png', 'image/png'), FOLDER)).toEqual({ status: 'failed' });
    expect(folders.abortMediaArchiveWrite).toHaveBeenCalled();
    folders.state.status = 'missing';
    expect(await saveItem(fileItem('owl.png', 'image/png'), FOLDER)).toEqual({ status: 'missing' });
    expect(folders.saved).toEqual([]);
  });

  it('never saves without a folder', async () => {
    const { beginWrite } = installFakeSaveFolders();
    expect(await saveItem(fileItem('fox.png', 'image/png'), undefined)).toEqual({ status: 'unknown' });
    expect(beginWrite).not.toHaveBeenCalled();
  });
});

describe('saving in a browser folder', () => {
  it('never overwrites a file', async () => {
    const files: Record<string, string> = { 'fox.png': 'old', 'fox (2).png': 'old' };
    expect(await writeWebFile(createFolder(files), 'fox.png', readableOf('new'))).toBe('fox (3).png');
    expect(files).toEqual({ 'fox.png': 'old', 'fox (2).png': 'old', 'fox (3).png': 'new' });
  });

  it('removes only its own file when writing fails', async () => {
    const files: Record<string, string> = { 'fox.png': 'old' };
    await expect(writeWebFile(createFolder(files, true), 'fox.png', readableOf('new'))).rejects.toThrow();
    expect(files).toEqual({ 'fox.png': 'old' });
  });
});
