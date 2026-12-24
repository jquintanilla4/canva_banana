import { deleteBackupSelection, matchesBackupSelection, type BackupSelection } from './backupSelection';
import { workspaceStorageKey } from '../services/runtimeConfig';
import { getDesktopBridge } from './runtimeConfig';
import type { DesktopSnapshotReadSource } from './runtimeConfig';
import {
  readSnapshotBlobPartAsArrayBuffer,
  isSnapshotMediaBlob,
  copySnapshotSource,
  materializeSnapshotBinary,
  readSnapshotSourceRange,
  writeSnapshotBinaryStreaming,
  type SnapshotBinary,
  type SnapshotByteSource,
  type SnapshotMediaBlob,
  type SnapshotStreamingWritableData,
} from './snapshotService';

export type BackupSessionRecord = {
  revision?: string;
  id: string;
  createdAt: number;
  updatedAt: number;
  fileName: string;
  size: number;
  kind?: 'safety' | 'original';
  blob?: Blob;
  source?: DesktopSnapshotReadSource;
};

export type BackupSessionSummary = Omit<BackupSessionRecord, 'blob' | 'source'> & { origin?: 'desktop' };

const DB_NAME = 'banana-canvas-backups';
const STORE_NAME = 'sessions';
const SUMMARY_STORE_NAME = 'sessionSummaries';
const DB_VERSION = 2;

const toBackupSummary = ({ blob: _blob, source: _source, ...summary }: BackupSessionRecord): BackupSessionSummary => summary;

const DESKTOP_BACKUP_CHUNK_BYTES = 8 * 1024 * 1024;
const backupTextEncoder = new TextEncoder();

const getDesktopFileMenu = () => (
  typeof window === 'undefined' ? undefined : getDesktopBridge()?.fileMenu
);

const hasDesktopBackupBridge = (fileMenu: ReturnType<typeof getDesktopFileMenu>) => {
  return typeof fileMenu?.beginBackupSnapshot === 'function'
    && typeof fileMenu.writeSnapshotChunk === 'function'
    && typeof fileMenu.finishSnapshotWrite === 'function'
    && typeof fileMenu.abortSnapshotWrite === 'function'
    && typeof fileMenu.listSnapshotBackups === 'function'
    && typeof fileMenu.openBackupSnapshot === 'function'
    && typeof fileMenu.deleteBackupSnapshot === 'function';
};

const writeDesktopSnapshotData = async (
  fileMenu: NonNullable<ReturnType<typeof getDesktopFileMenu>>,
  writeId: string,
  data: SnapshotStreamingWritableData,
): Promise<void> => {
  if (typeof data === 'string') {
    await writeDesktopSnapshotData(fileMenu, writeId, backupTextEncoder.encode(data));
    return;
  }
  if (isSnapshotMediaBlob(data)) {
    for (let offset = 0; offset < data.size; offset += DESKTOP_BACKUP_CHUNK_BYTES) {
      const chunk = data.slice(offset, offset + DESKTOP_BACKUP_CHUNK_BYTES);
      await fileMenu.writeSnapshotChunk!({ writeId, data: await readSnapshotBlobPartAsArrayBuffer(chunk, 0, chunk.size) }); // Keeps desktop backup IPC chunks bounded.
    }
    return;
  }
  for (let offset = 0; offset < data.byteLength; offset += DESKTOP_BACKUP_CHUNK_BYTES) {
    const chunk = data.subarray(offset, offset + DESKTOP_BACKUP_CHUNK_BYTES);
    await fileMenu.writeSnapshotChunk!({ writeId, data: chunk.slice().buffer }); // Sends only the selected typed-array bytes.
  }
};

type DesktopFileMenu = NonNullable<ReturnType<typeof getDesktopFileMenu>>;

const writeDesktopBackup = async (
  record: BackupSessionRecord,
  fileMenu: ReturnType<typeof getDesktopFileMenu>,
  writeData: (fileMenu: DesktopFileMenu, writeId: string) => Promise<void>,
): Promise<void> => {
  if (!fileMenu?.beginBackupSnapshot || !fileMenu.writeSnapshotChunk || !fileMenu.finishSnapshotWrite || !fileMenu.abortSnapshotWrite) {
    throw new Error('Desktop backup storage is unavailable.');
  }
  const { id, createdAt, updatedAt, fileName, size, kind } = record;
  const { writeId } = await fileMenu.beginBackupSnapshot({ id, createdAt, updatedAt, fileName, size, ...(kind ? { kind } : {}) });
  try {
    await writeData(fileMenu, writeId);
    await fileMenu.finishSnapshotWrite({ writeId });
  } catch (error) {
    await fileMenu.abortSnapshotWrite({ writeId }).catch(() => undefined);
    throw error;
  }
};

// Open (or create) the local backup database used for autosave sessions.
const openBackupDb = (databaseName: string): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  if (typeof indexedDB === 'undefined') {
    reject(new Error('IndexedDB is not available in this browser.'));
    return;
  }

  const request = indexedDB.open(databaseName, DB_VERSION);
  request.onerror = () => reject(request.error ?? new Error('Failed to open backup database.'));
  request.onupgradeneeded = () => {
    const db = request.result;
    const tx = request.transaction;
    let summaryStore: IDBObjectStore | null = null;
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      store.createIndex('updatedAt', 'updatedAt');
    }
    if (!db.objectStoreNames.contains(SUMMARY_STORE_NAME)) {
      summaryStore = db.createObjectStore(SUMMARY_STORE_NAME, { keyPath: 'id' });
      summaryStore.createIndex('updatedAt', 'updatedAt');
    }
    if (summaryStore && tx && tx.objectStoreNames.contains(STORE_NAME)) {
      const sessionStore = tx.objectStore(STORE_NAME);
      const cursorRequest = sessionStore.openCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) {
          return;
        }
        summaryStore?.put(toBackupSummary(cursor.value as BackupSessionRecord));
        cursor.continue();
      };
    }
  };
  request.onsuccess = () => resolve(request.result);
});

// Wrap common IndexedDB transaction boilerplate so callers can focus on the request.
const withStore = async <T>(
  storeName: string,
  mode: IDBTransactionMode,
  handler: (store: IDBObjectStore) => IDBRequest<T>,
  databaseName: string,
): Promise<T> => {
  const db = await openBackupDb(databaseName);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const request = handler(store);
    let settled = false;

    request.onsuccess = () => {
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      settled = true;
      reject(request.error ?? new Error('Backup request failed.'));
    };

    tx.oncomplete = () => {
      db.close();
    };
    tx.onerror = () => {
      db.close();
      if (!settled) {
        reject(tx.error ?? new Error('Backup transaction failed.'));
      }
    };
    tx.onabort = () => {
      db.close();
      if (!settled) {
        reject(tx.error ?? new Error('Backup transaction aborted.'));
      }
    };
  });
};

const withBackupStores = async (
  mode: IDBTransactionMode,
  handler: (stores: { sessions: IDBObjectStore; summaries: IDBObjectStore }) => void,
  databaseName: string,
): Promise<void> => {
  const db = await openBackupDb(databaseName);
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME, SUMMARY_STORE_NAME], mode);
    const stores = {
      sessions: tx.objectStore(STORE_NAME),
      summaries: tx.objectStore(SUMMARY_STORE_NAME),
    };
    let settled = false;
    handler(stores);

    tx.oncomplete = () => {
      db.close();
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    tx.onerror = () => {
      db.close();
      if (!settled) {
        settled = true;
        reject(tx.error ?? new Error('Backup transaction failed.'));
      }
    };
    tx.onabort = () => {
      db.close();
      if (!settled) {
        settled = true;
        reject(tx.error ?? new Error('Backup transaction aborted.'));
      }
    };
  });
};

const listLegacyBackupSessionsBestEffort = async (databaseName: string): Promise<BackupSessionSummary[]> => {
  try {
    return (await withStore(SUMMARY_STORE_NAME, 'readonly', store => store.getAll(), databaseName)) as BackupSessionSummary[];
  } catch (error) {
    console.warn('Legacy IndexedDB backup summaries are unavailable.', error); // Native disk backups remain authoritative.
    return [];
  }
};

const getLegacyBackupSessionBestEffort = async (id: string, databaseName: string): Promise<BackupSessionRecord | null> => {
  try {
    const record = await withStore(STORE_NAME, 'readonly', store => store.get(id), databaseName);
    return (record as BackupSessionRecord | undefined) ?? null;
  } catch (error) {
    console.warn('Legacy IndexedDB backup data is unavailable.', error); // A corrupt migration source must not hide native backups.
    return null;
  }
};

const deleteLegacyBackupSessionBestEffort = async (id: string, databaseName: string): Promise<void> => {
  try {
    await withBackupStores('readwrite', ({ sessions, summaries }) => {
      sessions.delete(id);
      summaries.delete(id);
    }, databaseName);
  } catch (error) {
    console.warn('Legacy IndexedDB backup cleanup failed.', error); // Native deletion has already completed independently.
  }
};

interface BackupStorage {
  fileMenu: ReturnType<typeof getDesktopFileMenu>;
  databaseName: string;
}

const captureBackupStorage = (): BackupStorage => ({
  fileMenu: getDesktopFileMenu(), databaseName: workspaceStorageKey(DB_NAME),
}); // A logical operation keeps its original project even when a workspace is remounted during an await.

const saveBackupSessionInStorage = async (record: BackupSessionRecord, storage: BackupStorage): Promise<void> => {
  const { blob } = record;
  if (!blob) throw new Error('Backup blob is missing.');
  if (hasDesktopBackupBridge(storage.fileMenu)) {
    await writeDesktopBackup(record, storage.fileMenu, (fileMenu, writeId) => writeDesktopSnapshotData(fileMenu, writeId, blob));
    return;
  }
  await withBackupStores('readwrite', ({ sessions, summaries }) => {
    const versioned = { ...record, revision: crypto.randomUUID() };
    sessions.put(versioned);
    summaries.put(toBackupSummary(versioned));
  }, storage.databaseName);
};

export const saveBackupSession = (record: BackupSessionRecord): Promise<void> =>
  saveBackupSessionInStorage(record, captureBackupStorage());

export const saveBackupSessionBinary = async (record: BackupSessionRecord, binary: SnapshotBinary): Promise<void> => {
  const storage = captureBackupStorage();
  if (hasDesktopBackupBridge(storage.fileMenu)) {
    await writeDesktopBackup(record, storage.fileMenu, (fileMenu, writeId) => (
      writeSnapshotBinaryStreaming(binary, { write: data => writeDesktopSnapshotData(fileMenu, writeId, data) })
    ));
    return;
  }
  const blob = record.blob ?? await materializeSnapshotBinary(binary);
  await saveBackupSessionInStorage({ ...record, size: blob.size, blob }, storage);
};

export const saveBackupSessionSource = async (record: BackupSessionRecord, source: SnapshotByteSource): Promise<void> => {
  const storage = captureBackupStorage();
  if (hasDesktopBackupBridge(storage.fileMenu)) {
    await writeDesktopBackup({ ...record, size: source.size }, storage.fileMenu, async (fileMenu, writeId) => {
      for (let offset = 0; offset < source.size; offset += DESKTOP_BACKUP_CHUNK_BYTES) {
        const data = await readSnapshotSourceRange(source, offset, Math.min(DESKTOP_BACKUP_CHUNK_BYTES, source.size - offset));
        await fileMenu.writeSnapshotChunk!({ writeId, data });
      }
    });
    return;
  }
  const blob = await copySnapshotSource(source);
  await saveBackupSessionInStorage({ ...record, size: blob.size, blob }, storage);
};

const listBackupSessionsInStorage = async (storage: BackupStorage): Promise<BackupSessionSummary[]> => {
  if (hasDesktopBackupBridge(storage.fileMenu)) {
    const desktopSessions = await storage.fileMenu!.listSnapshotBackups!();
    const indexedDbSessions = await listLegacyBackupSessionsBestEffort(storage.databaseName);
    const merged = new Map(indexedDbSessions.map(session => [session.id, session]));
    desktopSessions.forEach(session => merged.set(session.id, { ...session, origin: 'desktop' })); // Prefer desktop copies when both stores know the id.
    return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }
  const sessions = await withStore(SUMMARY_STORE_NAME, 'readonly', store => store.getAll(), storage.databaseName);
  return (sessions as BackupSessionSummary[]).sort((a, b) => b.updatedAt - a.updatedAt);
};

export const listBackupSessions = (): Promise<BackupSessionSummary[]> => listBackupSessionsInStorage(captureBackupStorage());

export const getBackupSession = async (id: string): Promise<BackupSessionRecord | null> => {
  const storage = captureBackupStorage();
  if (hasDesktopBackupBridge(storage.fileMenu)) {
    const desktopSummary = (await storage.fileMenu!.listSnapshotBackups!()).find(item => item.id === id);
    if (!desktopSummary) return getLegacyBackupSessionBestEffort(id, storage.databaseName);
    const source = await storage.fileMenu!.openBackupSnapshot!({ id });
    return { ...desktopSummary, fileName: source.fileName, size: source.size, source };
  }
  const record = await withStore(STORE_NAME, 'readonly', store => store.get(id), storage.databaseName);
  return (record as BackupSessionRecord | undefined) ?? null;
};

const deleteBackupSessionInStorage = async (id: string, storage: BackupStorage): Promise<void> => {
  if (hasDesktopBackupBridge(storage.fileMenu)) {
    await storage.fileMenu!.deleteBackupSnapshot!({ id }); // Main uses force deletion, so legacy-only ids are safe.
    await deleteLegacyBackupSessionBestEffort(id, storage.databaseName);
    return;
  }
  await withBackupStores('readwrite', ({ sessions, summaries }) => {
    sessions.delete(id);
    summaries.delete(id);
  }, storage.databaseName);
};

export const deleteBackupSession = (id: string): Promise<void> => deleteBackupSessionInStorage(id, captureBackupStorage());

const deleteSelectedBackup = async (expected: BackupSelection, { databaseName, fileMenu }: BackupStorage): Promise<boolean> => {
  if (expected.origin === 'desktop') {
    if (!fileMenu?.deleteBackupSnapshot) return false;
    const { origin: _origin, ...version } = expected;
    return (await fileMenu.deleteBackupSnapshot({ id: expected.id, expected: version })).deleted;
  }
  let deleted = false;
  await withBackupStores('readwrite', ({ sessions, summaries }) => {
    const request = summaries.get(expected.id);
    request.onsuccess = () => {
      if (!matchesBackupSelection(request.result, expected)) return;
      sessions.delete(expected.id);
      summaries.delete(expected.id);
      deleted = true;
    };
  }, databaseName);
  return deleted;
};

export const deleteSelectedBackups = (backups: readonly BackupSelection[]) => {
  const storage = captureBackupStorage();
  return deleteBackupSelection(backups, backup => deleteSelectedBackup(backup, storage));
};

export const SAFETY_BACKUP_LIMIT = 5;
export const ORIGINAL_BACKUP_LIMIT = 5;

const pruneBackupKind = async (limit: number, isKind: (session: BackupSessionSummary) => boolean, keepIds: readonly string[]): Promise<void> => {
  const storage = captureBackupStorage();
  const sessions = (await listBackupSessionsInStorage(storage)).filter(isKind);
  const kept = new Set(keepIds);
  const stale = sessions.slice(limit).filter(session => !kept.has(session.id));
  await Promise.all(stale.map(session => deleteBackupSessionInStorage(session.id, storage)));
};

export const pruneBackupSessions = (limit: number): Promise<void> =>
  pruneBackupKind(limit, session => session.kind === undefined, []);

export const pruneSafetyBackups = (limit: number, keepIds: readonly string[] = []): Promise<void> =>
  pruneBackupKind(limit, session => session.kind === 'safety', keepIds);

export const pruneOriginalBackups = (limit: number, keepIds: readonly string[] = []): Promise<void> =>
  pruneBackupKind(limit, session => session.kind === 'original', keepIds);
