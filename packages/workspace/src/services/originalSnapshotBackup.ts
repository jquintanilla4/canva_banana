import { ORIGINAL_BACKUP_LIMIT, pruneOriginalBackups, saveBackupSessionSource } from './backupService';
import { englishMessage, type UiMessage } from '../localization/uiMessage';
import { SnapshotContentError } from './snapshotContentError';
import { isSnapshotMediaReadError, type SnapshotByteSource } from './snapshotService';

const COPY_FAILED = { key: 'snapshot.originalNotKept' } as const satisfies UiMessage;

class OriginalSnapshotCopyError extends Error {
  constructor(cause: unknown) {
    super(englishMessage(COPY_FAILED.key), { cause });
    this.name = 'OriginalSnapshotCopyError';
  }
}

export const describeSnapshotFailure = (error: unknown, operation: 'export' | 'autosave' | { fileName?: string }): UiMessage => {
  if (error instanceof OriginalSnapshotCopyError) return COPY_FAILED;
  if (error instanceof SnapshotContentError) return error.uiMessage;
  if (isSnapshotMediaReadError(error)) return error.message;
  if (typeof operation === 'object') return operation.fileName
    ? { key: 'snapshot.saveFailed', values: { name: operation.fileName } }
    : { key: 'snapshot.saveFailedWithoutName' };
  return error instanceof Error || error instanceof DOMException ? error.message : { key: operation === 'export' ? 'snapshot.exportFailed' : 'snapshot.autosaveFailed' };
};

export type OriginalSnapshot = {
  fileName: string;
  holdOpen: () => Promise<() => Promise<void>>;
  keep: () => Promise<void>;
};

const toComparableName = (fileName: string): string => fileName.normalize('NFC').toLowerCase();

export const isSameSnapshotFileName = (left: string, right: string): boolean => toComparableName(left) === toComparableName(right);

const acquireLease = async (source: SnapshotByteSource) => {
  if (!('acquireLease' in source)) return undefined;
  try {
    return await source.acquireLease?.();
  } catch {
    return undefined;
  }
};

export const trackOriginalSnapshot = (source: SnapshotByteSource, fileName: string): OriginalSnapshot => {
  let copy: Promise<void> | null = null;
  const saveCopy = async (): Promise<void> => {
    const id = crypto.randomUUID();
    const savedAt = Date.now();
    await saveBackupSessionSource({ id, createdAt: savedAt, updatedAt: savedAt, fileName, size: source.size, kind: 'original' }, source);
    await pruneOriginalBackups(ORIGINAL_BACKUP_LIMIT, [id]).catch(error => console.warn('Old original copies could not be pruned.', error));
  };
  return {
    fileName,
    holdOpen: async () => {
      const release = await acquireLease(source);
      return async () => { await release?.(); };
    },
    keep: () => {
      copy ??= saveCopy().catch(error => {
        copy = null;
        throw new OriginalSnapshotCopyError(error);
      });
      return copy;
    },
  };
};
