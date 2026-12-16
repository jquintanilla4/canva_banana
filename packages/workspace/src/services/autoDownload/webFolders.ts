import type { SaveFolder } from '../nodeGraph/types';
import { workspaceStorageKey } from '../runtimeConfig';

type WritePermission = { mode: 'readwrite' };
export type WebFolderHandle = FileSystemDirectoryHandle & {
  queryPermission?: (descriptor: WritePermission) => Promise<PermissionState>;
  requestPermission?: (descriptor: WritePermission) => Promise<PermissionState>;
};
type FolderPickerWindow = Window & { showDirectoryPicker?: (options: WritePermission & { id: string }) => Promise<WebFolderHandle> };

const DB_NAME = 'banana-canvas-auto-download';
const STORE_NAME = 'folders';
const MAX_NAME_ATTEMPTS = 10_000;
const WRITE: WritePermission = { mode: 'readwrite' };

const getErrorName = (error: unknown): string => (error instanceof Error || error instanceof DOMException ? error.name : '');

export const isMissingError = (error: unknown): boolean => getErrorName(error) === 'NotFoundError';

const settle = <Value>(request: IDBRequest<Value>): Promise<Value> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error ?? new Error('The folder list could not be read.'));
});

const withFolderStore = async <Value>(mode: IDBTransactionMode, makeRequest: (store: IDBObjectStore) => IDBRequest<Value>): Promise<Value> => {
  const opening = indexedDB.open(workspaceStorageKey(DB_NAME), 1);
  opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE_NAME); };
  const database = await settle(opening);
  try {
    return await settle(makeRequest(database.transaction(STORE_NAME, mode).objectStore(STORE_NAME)));
  } finally {
    database.close();
  }
};

export const canPickWebFolder = (): boolean => typeof (window as FolderPickerWindow).showDirectoryPicker === 'function' && typeof indexedDB !== 'undefined';

type WebFolderChoice = { status: 'chosen'; folder: SaveFolder } | { status: 'cancelled' | 'needs_user_click' };

export const pickWebFolder = async (): Promise<WebFolderChoice> => {
  try {
    const handle = await (window as FolderPickerWindow).showDirectoryPicker?.({ id: 'auto-download', ...WRITE });
    if (!handle) return { status: 'cancelled' };
    const id = crypto.randomUUID();
    await withFolderStore('readwrite', store => store.put(handle, id));
    return { status: 'chosen', folder: { id, name: handle.name } };
  } catch (error) {
    const name = getErrorName(error);
    if (name === 'AbortError') return { status: 'cancelled' };
    if (name === 'SecurityError' || name === 'NotAllowedError') return { status: 'needs_user_click' };
    throw error;
  }
};

export type WebFolderAccess = { status: 'unknown' } | { status: 'needs_permission' | 'ready'; handle: WebFolderHandle };

export const openWebFolder = async (folderId: string, asksForPermission = false): Promise<WebFolderAccess> => {
  const handle = await withFolderStore<WebFolderHandle | undefined>('readonly', store => store.get(folderId) as IDBRequest<WebFolderHandle | undefined>);
  if (!handle) return { status: 'unknown' };
  const permission = asksForPermission ? await handle.requestPermission?.(WRITE) : await handle.queryPermission?.(WRITE);
  return { status: permission === undefined || permission === 'granted' ? 'ready' : 'needs_permission', handle };
};

const isNameFree = async (folder: FileSystemDirectoryHandle, name: string): Promise<boolean> => {
  try {
    await folder.getFileHandle(name);
    return false;
  } catch (error) {
    if (isMissingError(error)) return true;
    if (getErrorName(error) === 'TypeMismatchError') return false;
    throw error;
  }
};

const findFreeName = async (folder: FileSystemDirectoryHandle, name: string): Promise<string> => {
  const dot = name.lastIndexOf('.');
  for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt += 1) {
    const candidate = attempt === 1 ? name : `${name.slice(0, dot)} (${attempt})${name.slice(dot)}`;
    if (await isNameFree(folder, candidate)) return candidate;
  }
  throw new Error('There are too many files with this name in the folder.');
};

export const writeWebFile = async (folder: FileSystemDirectoryHandle, name: string, readable: ReadableStream<Uint8Array>): Promise<string> => {
  const fileName = await findFreeName(folder, name);
  const file = await folder.getFileHandle(fileName, { create: true });
  try {
    await readable.pipeTo(await file.createWritable() as unknown as WritableStream<Uint8Array>);
    return fileName;
  } catch (error) {
    await folder.removeEntry(fileName).catch(() => undefined);
    throw error;
  }
};
