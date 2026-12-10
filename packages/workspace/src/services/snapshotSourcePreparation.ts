import type { SnapshotByteSource } from './snapshotService';

export const closeSnapshotByteSource = async (source: SnapshotByteSource): Promise<void> => {
  if ('close' in source && typeof source.close === 'function') await source.close();
};

export const prepareSnapshotSource = async (source: SnapshotByteSource, prepare: () => Promise<void>): Promise<void> => {
  try {
    if ('retain' in source && typeof source.retain === 'function') await source.retain();
    await prepare();
  } catch (error) {
    await closeSnapshotByteSource(source).catch(closeError => console.error(closeError));
    throw error;
  }
};
