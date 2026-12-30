import { isRecord } from '../../utils/isRecord';
import { workspaceStorageKey } from '../runtimeConfig';

const MAX_ENTRIES = 200;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export type UnfinishedRun = { runId: string; nodeId: string; project: string | null; startedAt: number };

const getKey = (): string => workspaceStorageKey('node-runs-in-progress');

const isRecent = (startedAt: unknown): startedAt is number => (
  typeof startedAt === 'number' && Number.isFinite(startedAt) && Date.now() - startedAt <= MAX_AGE_MS
);

const parseRun = (value: unknown): UnfinishedRun[] => {
  if (!isRecord(value) || typeof value.runId !== 'string' || typeof value.nodeId !== 'string' || !isRecent(value.startedAt)) return [];
  const { runId, nodeId, project, startedAt } = value;
  return [{ runId, nodeId, project: typeof project === 'string' ? project : null, startedAt }];
};

const parseStartTimes = (value: unknown): UnfinishedRun[] => (
  isRecord(value)
    ? Object.entries(value).flatMap(([nodeId, startedAt]) => (isRecent(startedAt) ? [{ runId: nodeId, nodeId, project: null, startedAt }] : []))
    : []
);

const readRuns = (): UnfinishedRun[] => {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(getKey()) ?? '[]');
    return Array.isArray(stored) ? stored.flatMap(parseRun) : parseStartTimes(stored);
  } catch {
    return [];
  }
};

const write = (runs: readonly UnfinishedRun[]): void => {
  const newest = [...runs].sort((left, right) => right.startedAt - left.startedAt).slice(0, MAX_ENTRIES);
  try {
    if (newest.length === 0) window.localStorage.removeItem(getKey());
    else window.localStorage.setItem(getKey(), JSON.stringify(newest));
  } catch {
    return;
  }
};

const removeRuns = (isRemoved: (run: UnfinishedRun) => boolean): void => {
  const runs = readRuns();
  const kept = runs.filter(run => !isRemoved(run));
  if (kept.length < runs.length) write(kept);
};

const belongsTo = (run: UnfinishedRun, project: string | null): boolean => run.project === null || run.project === project;

export const listUnfinishedRuns = (project: string | null): UnfinishedRun[] => readRuns().filter(run => belongsTo(run, project));

export const noteRunStarted = (run: Omit<UnfinishedRun, 'startedAt'>): void => write([...readRuns(), { ...run, startedAt: Date.now() }]);

export const noteRunFinished = (runId: string): void => removeRuns(run => run.runId === runId);

export const forgetUnfinishedRuns = (nodeId: string, project: string | null): void => (
  removeRuns(run => run.nodeId === nodeId && belongsTo(run, project))
);
