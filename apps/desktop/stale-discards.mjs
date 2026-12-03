import { getFileTargetKey } from './file-target-lock.mjs';
import { addReplaceJournalDiscards, listReplaceJournalDiscards, removeReplaceJournalDiscard } from './replace-journal.mjs';
import { clearPendingStaleDeletion, listUnconditionalPendingStalePaths, recordPendingStaleDeletions } from './pending-stale-deletions.mjs';

export const loadDiscardedStalePathPredicate = async () => {
  const discardedKeys = new Set([...await listReplaceJournalDiscards(), ...listUnconditionalPendingStalePaths()].map(getFileTargetKey));
  return (stalePath) => discardedKeys.has(getFileTargetKey(stalePath));
};

const deleteDiscardedStaleCopy = async (stalePath, fsImpl) => {
  try {
    await fsImpl.rm(stalePath, { force: true });
  } catch {
    return false;
  }
  clearPendingStaleDeletion(stalePath);
  await removeReplaceJournalDiscard(stalePath).catch(() => {});
  return true;
};

export const discardStaleCopies = async (stalePaths, fsImpl, { persistUndeletedFor = null } = {}) => {
  const undeleted = [];
  for (const stalePath of stalePaths) {
    if (!await deleteDiscardedStaleCopy(stalePath, fsImpl)) {
      undeleted.push(stalePath);
    }
  }
  if (undeleted.length > 0 && persistUndeletedFor) {
    await addReplaceJournalDiscards(undeleted);
    recordPendingStaleDeletions(undeleted, persistUndeletedFor, { unconditional: true });
  }
  return undeleted;
};
