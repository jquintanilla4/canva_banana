import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { UiMessage } from '../localization/uiMessage';
import { signChainStep } from '../services/nodeGraph/chainPlan';
import { getRunLane, listDependents, MAX_PARALLEL_STEPS, type RunLane } from '../services/nodeGraph/chainSchedule';
import type { ChainEnding, ChainOutcome, ChainState, ChainStepState } from '../services/nodeGraph/chainState';
import { findNodeId } from '../services/nodeGraph/flowIds';
import type { NodeEditors } from '../services/nodeGraph/nodeEditors';
import { getTranscribedText } from '../services/nodeGraph/recipe';
import { signNodeRun } from '../services/nodeGraph/runSignature';
import { getPickedDraft } from '../services/nodeGraph/textDrafts';
import { createValueStore, type ValueStore } from '../utils/valueStore';
import type { GenerationRunObserver } from './useGeneration';
import type { NodeGraphEdits, NodeGraphReading } from './useNodeGraphEdits';
import type { NodeRunner } from './useNodeRunner';

type ChainRequestStep = { nodeId: string; needs: string[]; signature: string };
export type ChainRequest = { version: number; steps: readonly ChainRequestStep[] };
export type ChainStart = ChainOutcome | { status: 'busy'; steps: ChainStepState[] };

export type NodeChainRunner = {
  store: ValueStore<ChainState | null>;
  isRunning: () => boolean;
  start: (request: ChainRequest, createObserver?: () => GenerationRunObserver) => Promise<ChainStart>;
  stop: () => void;
  dismiss: () => void;
};

type FinishedStep = { result: string; token: string };
type RunningStep = { lane?: RunLane; work: Promise<void> };

type NodeChainRunnerArgs = {
  chatGPTAccountId?: string | null;
  edits: NodeGraphEdits;
  editors: NodeEditors;
  runner: NodeRunner;
  documentVersion: number;
};

const PLACEMENT_WAIT_MS = 5_000;
const RENDER_INTERVAL_MS = 16;

const nextRender = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, RENDER_INTERVAL_MS); });

const readResult = ({ view, images }: NodeGraphReading, flowId: string): FinishedStep | undefined => {
  const nodeId = findNodeId(view, flowId);
  const node = view.nodes.find(({ id }) => id === nodeId);
  const draft = node?.kind === 'aiText' ? getPickedDraft(node.node) : undefined;
  if (draft !== undefined) return { result: draft, token: 'text' };
  const transcribed = node?.kind === 'transcribe' ? getTranscribedText(view, node.id, images) : undefined;
  if (transcribed !== undefined) return { result: transcribed, token: 'text' };
  const itemId = node && 'pickedItemId' in node ? node.pickedItemId : undefined;
  return itemId === undefined ? undefined : { result: itemId, token: signNodeRun('', images, [itemId]) };
};

export function useNodeChainRunner(args: NodeChainRunnerArgs): NodeChainRunner {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const [store] = useState(() => createValueStore<ChainState | null>(null));
  const active = useRef<{ id: string; isStopped: boolean; isClosed: boolean } | null>(null);
  useEffect(() => () => {
    if (active.current) active.current.isClosed = true;
  }, []);
  const { documentVersion } = args;
  useEffect(() => () => {
    if (!active.current) store.set(null);
  }, [documentVersion, store]);

  return useMemo<NodeChainRunner>(() => {
    const read = (): NodeGraphReading => {
      latest.current.editors.flush();
      return latest.current.edits.read();
    };

    const isUnchanged = ({ steps }: ChainRequest, finished: ReadonlyMap<string, FinishedStep>, settledIds: ReadonlySet<string>): boolean => {
      const reading = read();
      const { view } = reading;
      const toNodeId = (flowId: string) => findNodeId(view, flowId);
      const chainNodeIds = new Set(steps.flatMap(({ nodeId }) => toNodeId(nodeId) ?? []));
      const remaining = steps.filter(({ nodeId }) => !settledIds.has(nodeId));
      const neededIds = new Set(remaining.flatMap(({ needs }) => needs));
      const keepsResults = [...finished].filter(([flowId]) => neededIds.has(flowId)).every(([flowId, { result, token }]) => {
        const now = readResult(reading, flowId);
        return now?.result === result && now.token === token;
      });
      return keepsResults && remaining.every(({ nodeId, signature }) => {
        const currentId = toNodeId(nodeId);
        return currentId !== undefined && signChainStep({ ...reading, chatGPTAccountId: latest.current.chatGPTAccountId }, currentId, chainNodeIds) === signature;
      });
    };

    const waitForResult = async (version: number, flowId: string, results: readonly string[]): Promise<FinishedStep | null> => {
      const giveUpAt = performance.now() + PLACEMENT_WAIT_MS;
      do {
        await nextRender();
        const reading = latest.current.edits.read();
        if (reading.version !== version) return null;
        const finished = readResult(reading, flowId);
        if (finished && results.includes(finished.result)) {
          await nextRender();
          return finished;
        }
      } while (performance.now() < giveUpAt);
      return null;
    };

    const start = async (request: ChainRequest, createObserver?: () => GenerationRunObserver): Promise<ChainStart> => {
      const { runner } = latest.current;
      const flowIds = request.steps.map(({ nodeId }) => nodeId);
      let steps = flowIds.map((nodeId): ChainStepState => ({ nodeId, status: 'waiting', itemIds: [] }));
      if (active.current || flowIds.length === 0 || flowIds.some(nodeId => runner.store.isBusy(nodeId))) return { status: 'busy', steps };
      const chain = { id: crypto.randomUUID(), isStopped: false, isClosed: false };
      active.current = chain;
      runner.store.clearSkipped();
      runner.store.reserve(chain.id, flowIds);
      const finished = new Map<string, FinishedStep>();
      const settledIds = new Set<string>();
      const running = new Map<string, RunningStep>();
      let halted: ChainEnding | undefined;
      let hasFailed = false;
      let wasCancelled = false;
      const publish = (ending?: ChainEnding) => store.set({ steps, isStopping: chain.isStopped, ...(ending ? { ending } : {}) });
      const setSteps = (nodeIds: readonly string[], change: Partial<ChainStepState>) => {
        steps = steps.map(step => (nodeIds.includes(step.nodeId) ? { ...step, ...change } : step));
        publish();
      };
      const isOtherProject = () => chain.isClosed || latest.current.edits.read().version !== request.version;

      const endBranch = (nodeId: string, change: Partial<ChainStepState>) => {
        const dependentIds = listDependents(request.steps, nodeId);
        [nodeId, ...dependentIds].forEach(id => settledIds.add(id));
        setSteps([nodeId], change);
        setSteps(dependentIds, { status: 'skipped' });
        if (!isOtherProject()) runner.store.releaseNodes(chain.id, [nodeId, ...dependentIds]);
      };

      const failStep = (nodeId: string, message: UiMessage, itemIds: string[] = []) => {
        hasFailed = true;
        if (!isOtherProject() && runner.store.getSnapshot().get(nodeId)?.status !== 'failed') runner.store.fail(nodeId, message);
        endBranch(nodeId, { status: 'failed', itemIds, message });
      };

      const keepResult = async (nodeId: string, results: readonly string[]) => {
        if (!request.steps.some(step => step.needs.includes(nodeId) && !settledIds.has(step.nodeId))) return;
        const result = await waitForResult(request.version, nodeId, results);
        if (result) finished.set(nodeId, result);
        else halted ??= 'inputs_changed';
      };

      const runStep = async (nodeId: string, signature: string) => {
        const outcome = await runner.run(nodeId, createObserver?.(), signature, chain.id);
        switch (outcome.status) {
          case 'placed':
          case 'written':
            setSteps([nodeId], { status: 'done', itemIds: outcome.status === 'placed' ? outcome.itemIds : [], ...(outcome.status === 'placed' && outcome.place ? { place: outcome.place } : {}) });
            await keepResult(nodeId, outcome.status === 'placed' ? outcome.itemIds : [outcome.text]);
            return;
          case 'inputs_changed':
            setSteps([nodeId], { status: 'waiting' });
            halted ??= 'inputs_changed';
            return;
          case 'cancelled':
            wasCancelled = true;
            endBranch(nodeId, { status: 'skipped' });
            return;
          case 'failed':
            failStep(nodeId, outcome.message, outcome.itemIds);
            return;
          case 'blocked':
            failStep(nodeId, outcome.message);
            return;
          default:
            failStep(nodeId, { key: outcome.status === 'already_running' ? 'nodes.run.alreadyRunning' : 'nodes.run.notStarted' });
        }
      };

      const startReadySteps = () => {
        for (const { nodeId, needs } of request.steps) {
          if (halted || running.size >= MAX_PARALLEL_STEPS) return;
          if (settledIds.has(nodeId) || !needs.every(id => finished.has(id))) continue;
          if (isOtherProject()) halted = 'aborted';
          else if (chain.isStopped) halted = 'stopped';
          else if (!isUnchanged(request, finished, settledIds)) halted = 'inputs_changed';
          if (halted) return;
          const checked = runner.check(nodeId, chain.id);
          if (checked.status !== 'ready') {
            failStep(nodeId, checked.status === 'blocked' ? checked.message : { key: 'nodes.run.alreadyRunning' });
            continue;
          }
          const lane = getRunLane(checked);
          if (lane && [...running.values()].some(step => step.lane === lane)) continue;
          settledIds.add(nodeId);
          setSteps([nodeId], { status: 'running' });
          const work = runStep(nodeId, checked.signature)
            .catch((error: unknown) => failStep(nodeId, error instanceof Error ? error.message : { key: 'nodes.run.notPlaced' }))
            .finally(() => { running.delete(nodeId); });
          running.set(nodeId, { lane, work });
        }
      };

      const getEnding = (): ChainEnding => {
        if (isOtherProject()) return 'aborted';
        if (halted) return halted;
        if (hasFailed) return 'failed';
        return wasCancelled ? 'stopped' : 'finished';
      };

      const finish = (ending: ChainEnding): ChainOutcome => {
        steps = steps.map(step => (step.status === 'waiting' ? { ...step, status: 'skipped' } : step));
        runner.store.release(chain.id, ending === 'aborted' ? [] : flowIds);
        active.current = null;
        publish(ending);
        return { status: ending, steps };
      };

      publish();
      try {
        startReadySteps();
        while (running.size > 0) {
          await Promise.race([...running.values()].map(({ work }) => work));
          startReadySteps();
        }
        return finish(getEnding());
      } catch (error) {
        halted = 'failed';
        await Promise.all([...running.values()].map(({ work }) => work));
        const message = error instanceof Error ? error.message : { key: 'nodes.run.notPlaced' } as const;
        const unfinishedId = steps.find(({ status }) => status === 'waiting')?.nodeId;
        if (unfinishedId !== undefined) setSteps([unfinishedId], { status: 'failed', message });
        return finish('failed');
      }
    };

    return {
      store,
      isRunning: () => active.current !== null,
      start,
      stop: () => {
        const state = store.get();
        if (!active.current || active.current.isStopped || !state) return;
        active.current.isStopped = true;
        store.set({ ...state, isStopping: true });
        state.steps.filter(({ status }) => status === 'running').forEach(({ nodeId }) => latest.current.runner.cancel(nodeId));
      },
      dismiss: () => {
        if (active.current) return;
        latest.current.runner.store.clearSkipped();
        store.set(null);
      },
    };
  }, [store]);
}
