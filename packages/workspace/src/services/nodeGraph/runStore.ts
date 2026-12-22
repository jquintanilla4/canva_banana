import type { UiMessage } from '../../localization/uiMessage';
import { isChatGPTModel } from '../openRouterChatService';
import type { UnfinishedRun } from './runJournal';

export type NodeRunState =
  | { status: 'running'; startedAt: number; isChained?: true }
  | { status: 'failed'; message: UiMessage; writingModelId?: string }
  | { status: 'done'; seconds: number; resultCount: number }
  | { status: 'waiting' | 'skipped' | 'interrupted' };

export const writingRun = (run: NodeRunState | undefined, modelId: string) => (
  run?.status === 'failed' && run.writingModelId && run.writingModelId !== modelId ? undefined : run
);

export type NodeRunStates = ReadonlyMap<string, NodeRunState>;

export type NodeRunStore = {
  getSnapshot: () => NodeRunStates;
  subscribe: (listener: () => void) => () => void;
  isRunning: (nodeId: string) => boolean;
  isBusy: (nodeId: string, chainId?: string) => boolean;
  reserve: (chainId: string, nodeIds: readonly string[]) => void;
  release: (chainId: string, skippedIds: readonly string[]) => void;
  releaseNodes: (chainId: string, nodeIds: readonly string[]) => void;
  clearSkipped: () => void;
  clearChatGPTFailures: () => void;
  fail: (nodeId: string, message: UiMessage) => void;
  start: (nodeId: string, runId: string) => void;
  finish: (nodeId: string, runId: string, outcome?: { error?: UiMessage; resultCount?: number; writingModelId?: string }) => void;
  changeProject: () => void;
  hasUnfinishedWork: () => boolean;
  showInterrupted: (runs: readonly Pick<UnfinishedRun, 'nodeId' | 'runId'>[]) => void;
  dismissInterrupted: (nodeId: string) => boolean;
};

export const createNodeRunStore = (): NodeRunStore => {
  const interrupted = new Map<string, NodeRunState>();
  const activeRuns = new Map<string, Map<string, number>>();
  const chainByNodeId = new Map<string, string>();
  const earlierProjectRunIds = new Set<string>();
  const listeners = new Set<() => void>();
  let states: NodeRunStates = new Map();

  const publish = (nodeId: string, state: NodeRunState | undefined) => {
    const next = new Map(states);
    const shown = state ?? interrupted.get(nodeId);
    if (shown) next.set(nodeId, shown);
    else next.delete(nodeId);
    states = next;
    listeners.forEach(listener => listener());
  };

  const releaseHeld = (chainId: string, isReleased: (nodeId: string) => boolean, isSkipped: (nodeId: string) => boolean) => {
    const heldIds = [...chainByNodeId].filter(([nodeId, heldBy]) => heldBy === chainId && isReleased(nodeId)).map(([nodeId]) => nodeId);
    heldIds.forEach(nodeId => chainByNodeId.delete(nodeId));
    heldIds.filter(nodeId => states.get(nodeId)?.status === 'waiting').forEach(nodeId => publish(nodeId, isSkipped(nodeId) ? { status: 'skipped' } : undefined));
  };

  return {
    getSnapshot: () => states,
    subscribe: listener => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    isRunning: nodeId => activeRuns.has(nodeId),
    isBusy: (nodeId, chainId) => activeRuns.has(nodeId) || (chainByNodeId.has(nodeId) && chainByNodeId.get(nodeId) !== chainId),
    reserve: (chainId, nodeIds) => {
      nodeIds.forEach(nodeId => chainByNodeId.set(nodeId, chainId));
      states = new Map([...states, ...nodeIds.map(nodeId => [nodeId, { status: 'waiting' }] as const)]);
      listeners.forEach(listener => listener());
    },
    release: (chainId, skippedIds) => {
      const skipped = new Set(skippedIds);
      releaseHeld(chainId, () => true, nodeId => skipped.has(nodeId));
    },
    releaseNodes: (chainId, nodeIds) => {
      const released = new Set(nodeIds);
      releaseHeld(chainId, nodeId => released.has(nodeId), () => true);
    },
    fail: (nodeId, message) => publish(nodeId, { status: 'failed', message }),
    clearSkipped: () => [...states].filter(([, { status }]) => status === 'skipped').forEach(([nodeId]) => publish(nodeId, undefined)),
    clearChatGPTFailures: () => {
      for (const [id, run] of states) {
        if (run.status === 'failed' && isChatGPTModel(run.writingModelId)) publish(id, undefined);
      }
    },
    start: (nodeId, runId) => {
      interrupted.delete(nodeId);
      const runs = activeRuns.get(nodeId) ?? new Map<string, number>();
      runs.set(runId, Date.now());
      activeRuns.set(nodeId, runs);
      publish(nodeId, { status: 'running', startedAt: Math.min(...runs.values()), ...(chainByNodeId.has(nodeId) ? { isChained: true as const } : {}) });
    },
    finish: (nodeId, runId, { error, resultCount = 0, writingModelId } = {}) => {
      const runs = activeRuns.get(nodeId);
      const startedAt = runs?.get(runId);
      if (!runs || startedAt === undefined) return;
      runs.delete(runId);
      const isFromEarlierProject = earlierProjectRunIds.delete(runId);
      if (runs.size > 0) return;
      activeRuns.delete(nodeId);
      if (isFromEarlierProject) publish(nodeId, undefined);
      else if (error !== undefined) publish(nodeId, { status: 'failed', message: error, writingModelId });
      else publish(nodeId, resultCount > 0 ? { status: 'done', seconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)), resultCount } : undefined);
    },
    changeProject: () => {
      activeRuns.forEach(runs => runs.forEach((_startedAt, runId) => earlierProjectRunIds.add(runId)));
      chainByNodeId.clear();
      interrupted.clear();
      states = new Map([...activeRuns].map(([nodeId, runs]) => [nodeId, { status: 'running', startedAt: Math.min(...runs.values()) }] as const));
      listeners.forEach(listener => listener());
    },
    hasUnfinishedWork: () => activeRuns.size > 0 || chainByNodeId.size > 0,
    showInterrupted: runs => {
      runs.filter(({ nodeId, runId }) => !activeRuns.get(nodeId)?.has(runId)).forEach(({ nodeId }) => {
        interrupted.set(nodeId, { status: 'interrupted' });
        publish(nodeId, states.get(nodeId));
      });
    },
    dismissInterrupted: nodeId => {
      if (states.get(nodeId)?.status !== 'interrupted') return false;
      interrupted.delete(nodeId);
      publish(nodeId, undefined);
      return true;
    },
  };
};
