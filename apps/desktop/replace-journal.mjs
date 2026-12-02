import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { getFileTargetKey } from './file-target-lock.mjs';

export const REPLACE_JOURNAL_FILE_NAME = 'replace-journal.json';

const REPLACE_JOURNAL_VERSION = 1;
let journalPath = null;
let journalQueue = Promise.resolve();

export const configureReplaceJournal = (path) => {
  journalPath = path;
};

const readJournalTargets = async (path) => {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));
    return Array.isArray(parsed?.targets) ? parsed.targets.filter(target => typeof target === 'string') : [];
  } catch {
    return [];
  }
};

const writeJournalTargets = async (path, targets) => {
  if (targets.length === 0) {
    await rm(path, { force: true });
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  const tempPath = `${path}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    await writeFile(tempPath, JSON.stringify({ version: REPLACE_JOURNAL_VERSION, targets }), 'utf8');
    await rename(tempPath, path);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
};

const enqueueJournalTask = (task) => {
  const run = journalQueue.then(task);
  journalQueue = run.catch(() => {});
  return run;
};

const mutateJournal = (mutate) => {
  const path = journalPath;
  if (!path) {
    return Promise.resolve();
  }
  return enqueueJournalTask(async () => {
    const targets = await readJournalTargets(path);
    const nextTargets = mutate(targets);
    if (nextTargets !== targets) {
      await writeJournalTargets(path, nextTargets);
    }
  });
};

const hasTarget = (targets, targetPath) => targets.some(target => getFileTargetKey(target) === getFileTargetKey(targetPath));

export const addReplaceJournalEntry = (targetPath) => mutateJournal(targets => (
  hasTarget(targets, targetPath) ? targets : [...targets, targetPath]
));

export const removeReplaceJournalEntry = (targetPath) => mutateJournal(targets => (
  hasTarget(targets, targetPath) ? targets.filter(target => getFileTargetKey(target) !== getFileTargetKey(targetPath)) : targets
));

export const listReplaceJournalTargets = () => {
  const path = journalPath;
  return path ? enqueueJournalTask(() => readJournalTargets(path)) : Promise.resolve([]);
};
