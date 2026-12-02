import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { getFileTargetKey } from './file-target-lock.mjs';

export const REPLACE_JOURNAL_FILE_NAME = 'replace-journal.json';

const REPLACE_JOURNAL_VERSION = 2;
const JOURNAL_WRITE_RETRY_DELAYS_MS = Object.freeze([20, 50, 100, 200]);
const RETRYABLE_JOURNAL_ERROR_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const defaultJournalFs = Object.freeze({ mkdir, readFile, rename, rm, writeFile });

let journal = null;
let journalQueue = Promise.resolve();

export const configureReplaceJournal = (path, { fsImpl = defaultJournalFs, delayImpl = sleep } = {}) => {
  journal = path ? { path, fsImpl, delayImpl, state: null } : null;
};

const createEmptyState = () => ({ targets: new Map(), discards: new Map() });

const normalizeTargetEntry = (entry) => {
  if (typeof entry === 'string') {
    return { path: entry, attempts: 0 };
  }
  if (entry && typeof entry.path === 'string') {
    return { path: entry.path, attempts: Number.isSafeInteger(entry.attempts) && entry.attempts > 0 ? entry.attempts : 0 };
  }
  return null;
};

export const parseReplaceJournal = (parsed) => {
  const state = createEmptyState();
  const rawTargets = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.targets) ? parsed.targets : [];
  for (const entry of rawTargets.map(normalizeTargetEntry).filter(Boolean)) {
    state.targets.set(getFileTargetKey(entry.path), entry);
  }
  const rawDiscards = Array.isArray(parsed?.discards) ? parsed.discards : [];
  for (const stalePath of rawDiscards.filter(value => typeof value === 'string')) {
    state.discards.set(getFileTargetKey(stalePath), stalePath);
  }
  return state;
};

const serializeState = (state) => JSON.stringify({
  version: REPLACE_JOURNAL_VERSION,
  targets: [...state.targets.values()],
  discards: [...state.discards.values()],
});

const cloneState = (state) => ({ targets: new Map(state.targets), discards: new Map(state.discards) });

const isEmptyState = (state) => state.targets.size === 0 && state.discards.size === 0;

const retryOnSharingErrors = async (operation, delayImpl) => {
  const attemptDelaysMs = [0, ...JOURNAL_WRITE_RETRY_DELAYS_MS];
  for (const [attemptIndex, retryDelayMs] of attemptDelaysMs.entries()) {
    if (retryDelayMs > 0) {
      await delayImpl(retryDelayMs);
    }
    try {
      return await operation();
    } catch (error) {
      if (!RETRYABLE_JOURNAL_ERROR_CODES.has(error?.code) || attemptIndex === attemptDelaysMs.length - 1) {
        throw error;
      }
    }
  }
};

const setAsideCorruptJournal = async ({ path, fsImpl }) => {
  await fsImpl.rename(path, `${path}.corrupt-${randomBytes(4).toString('hex')}`);
};

const loadState = async (current) => {
  if (current.state) {
    return current.state;
  }
  let content;
  try {
    content = await current.fsImpl.readFile(current.path, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }
    current.state = createEmptyState();
    return current.state;
  }
  try {
    current.state = parseReplaceJournal(JSON.parse(content));
  } catch {
    await setAsideCorruptJournal(current);
    current.state = createEmptyState();
  }
  return current.state;
};

const writeState = async ({ path, fsImpl, delayImpl }, state) => {
  if (isEmptyState(state)) {
    await retryOnSharingErrors(() => fsImpl.rm(path, { force: true }), delayImpl);
    return;
  }
  await fsImpl.mkdir(dirname(path), { recursive: true });
  const tempPath = `${path}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    await fsImpl.writeFile(tempPath, serializeState(state), 'utf8');
    await retryOnSharingErrors(() => fsImpl.rename(tempPath, path), delayImpl);
  } catch (error) {
    await fsImpl.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
};

const enqueueJournalTask = (task) => {
  const run = journalQueue.then(task);
  journalQueue = run.catch(() => {});
  return run;
};

const mutateJournal = (mutate) => {
  const current = journal;
  if (!current) {
    return Promise.resolve(undefined);
  }
  return enqueueJournalTask(async () => {
    const previousState = await loadState(current);
    const nextState = cloneState(previousState);
    const result = mutate(nextState);
    if (serializeState(nextState) !== serializeState(previousState)) {
      await writeState(current, nextState);
      current.state = nextState;
    }
    return result;
  });
};

const readJournal = (select) => {
  const current = journal;
  return current ? enqueueJournalTask(async () => select(await loadState(current))) : Promise.resolve(select(createEmptyState()));
};

export const addReplaceJournalEntry = (targetPath) => mutateJournal(state => {
  const key = getFileTargetKey(targetPath);
  state.targets.set(key, state.targets.get(key) ?? { path: targetPath, attempts: 0 });
});

export const removeReplaceJournalEntry = (targetPath) => mutateJournal(state => {
  state.targets.delete(getFileTargetKey(targetPath));
});

export const incrementReplaceJournalAttempts = (targetPath) => mutateJournal(state => {
  const key = getFileTargetKey(targetPath);
  const entry = state.targets.get(key);
  if (!entry) {
    return 0;
  }
  const attempts = entry.attempts + 1;
  state.targets.set(key, { ...entry, attempts });
  return attempts;
});

export const addReplaceJournalDiscards = (stalePaths) => mutateJournal(state => {
  for (const stalePath of stalePaths) {
    state.discards.set(getFileTargetKey(stalePath), stalePath);
  }
});

export const removeReplaceJournalDiscard = (stalePath) => mutateJournal(state => {
  state.discards.delete(getFileTargetKey(stalePath));
});

export const listReplaceJournalTargets = () => readJournal(state => [...state.targets.values()].map(entry => entry.path));

export const listReplaceJournalEntries = () => readJournal(state => [...state.targets.values()].map(entry => ({ ...entry })));

export const listReplaceJournalDiscards = () => readJournal(state => [...state.discards.values()]);
