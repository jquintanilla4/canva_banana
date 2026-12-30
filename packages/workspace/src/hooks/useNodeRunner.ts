import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import type { UiMessage } from '../localization/uiMessage';
import { writeText as writeTextWithModel, type WriteText } from '../services/nodeGraph/aiText';
import { deriveGraphView, isProducingView } from '../services/nodeGraph/deriveGraph';
import type { FindNodeProblem } from '../services/nodeGraph/chainPlan';
import { buildFlowIds, findNodeId } from '../services/nodeGraph/flowIds';
import { materializeNode, recordRun, type CreateId } from '../services/nodeGraph/graphEdits';
import { describeRunFailure } from '../services/nodeGraph/nodeMessages';
import { buildNodeRunInputs, type NodeRunWork, type StemSeparationRun, type TextRequest, type ToolRun, type Transcription } from '../services/nodeGraph/recipe';
import type { NodeOpenState } from '../services/nodeGraph/nodeMetrics';
import type { NodeRunFailure } from '../services/nodeGraph/runRules';
import { forgetUnfinishedRuns, listUnfinishedRuns, noteRunFinished, noteRunStarted } from '../services/nodeGraph/runJournal';
import { getFalApiErrorMessage } from '../services/fal/errors';
import { getDesktopBridge } from '../services/runtimeConfig';
import { useChatGPT } from './useChatGPT';
import type { NodeModels } from './useNodeModels';
import { signPlan, signTextInputs } from '../services/nodeGraph/runSignature';
import type { ToolResultPlace } from '../services/nodeGraph/toolResults';
import type { NodeEditors } from '../services/nodeGraph/nodeEditors';
import type { NodeRunStore } from '../services/nodeGraph/runStore';
import type { NodeRunRecord } from '../services/nodeGraph/types';
import { createValueStore, type ValueStore } from '../utils/valueStore';
import type { FalQueueJob, GenerationInputs, GenerationPlacedPayload } from '../types';
import type { AppState } from './useCanvasHistory';
import type { GenerationRunObserver, HandleGenerateOptions } from './useGeneration';
import type { MediaToolOutcome, RunTool } from './useMediaToolRuns';
import type { NodeGraphEdits } from './useNodeGraphEdits';
import type { SeparateItemStems } from './useStemSeparation';
import type { TranscribeItem } from './useItemTranscription';
import { useRepeatClickGuard } from './useRepeatClickGuard';

export type NodeRunOutcome =
  | { status: 'placed'; itemIds: string[]; place?: ToolResultPlace }
  | { status: 'written'; text: string }
  | { status: 'cancelled' }
  | { status: 'blocked'; message: string; failure?: NodeRunFailure }
  | { status: 'failed'; message: UiMessage; itemIds: string[] }
  | { status: 'already_running' | 'not_started' | 'inputs_changed' };

type NodeRunCheck =
  | ({ status: 'ready'; nodeId: string; version: number; inputItemIds: string[]; signature: string } & NodeRunWork)
  | Extract<NodeRunOutcome, { status: 'blocked' }>
  | { status: 'already_running' };

export type FindRunProblem = FindNodeProblem;

type NodeRunnerArgs = {
  store: NodeRunStore;
  projectName: string | null;
  edits: NodeGraphEdits;
  replaceState: (updater: (state: AppState) => AppState) => void;
  handleGenerate: (inputs: GenerationInputs, options: HandleGenerateOptions) => Promise<void>;
  addWithoutBackground: (itemId: string, observer: GenerationRunObserver) => Promise<void>;
  runTool: RunTool;
  transcribeItem: TranscribeItem;
  separateItemStems: SeparateItemStems;
  retryFalJob: (jobId: string, observer?: GenerationRunObserver) => Promise<boolean>;
  falJobs: readonly FalQueueJob[];
  editors: NodeEditors;
  getOpenState?: () => NodeOpenState;
  blockedReason?: string;
  findProblem?: FindRunProblem;
  documentVersion: number;
  writeText?: WriteText;
  writing?: NodeModels['writing'];
  onMovedProject: () => void;
  onBusy: () => void;
  t: Translate;
};

export type LiveTexts = ReadonlyMap<string, string>;

export type NodeRunner = {
  store: NodeRunStore;
  liveTexts: ValueStore<LiveTexts>;
  cancel: (id: string) => boolean;
  dismissInterrupted: (id: string) => boolean;
  check: (id: string, chainId?: string) => NodeRunCheck;
  run: (id: string, observer?: GenerationRunObserver, expectedSignature?: string, chainId?: string) => Promise<NodeRunOutcome>;
  retryJob: (jobId: string, observer?: GenerationRunObserver) => Promise<boolean>;
};

type RunLink = { nodeId: string; version: number; signature: string };
type ActiveRun = RunLink & { runId: string; itemIds: string[]; jobIds: string[]; error?: UiMessage };

const createReplayableIds = (): (() => CreateId) => {
  const ids: string[] = [];
  return () => {
    let next = 0;
    return () => {
      const index = next;
      next += 1;
      return (ids[index] ??= crypto.randomUUID());
    };
  };
};

const recordNodeRun = (state: AppState, nodeId: string, record: NodeRunRecord, createId: CreateId, openState?: NodeOpenState): AppState => {
  const placed = new Set(record.itemIds);
  const view = deriveGraphView(state.images.filter(image => !placed.has(image.id)), state.nodeGraph, openState);
  const targetId = findNodeId(view, nodeId);
  const stored = targetId ? materializeNode(state.nodeGraph, view, targetId, createId) : null;
  return stored ? { ...state, nodeGraph: recordRun(stored.graph, stored.nodeId, record) } : state;
};

const NO_TEXTS: LiveTexts = new Map();

const QUEUE_UPDATE_WAIT_MS = 50;

const settled = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, QUEUE_UPDATE_WAIT_MS); });

export function useNodeRunner(args: NodeRunnerArgs): NodeRunner {
  const { active, run: updateAccount } = useChatGPT(false);
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const isLeaving = useRef(false);
  useEffect(() => {
    const updateLeaving = ({ type }: Event) => { isLeaving.current = type === 'pagehide'; };
    window.addEventListener('pagehide', updateLeaving);
    window.addEventListener('pageshow', updateLeaving);
    return () => {
      window.removeEventListener('pagehide', updateLeaving);
      window.removeEventListener('pageshow', updateLeaving);
    };
  }, []);
  const [liveTexts] = useState(() => createValueStore(NO_TEXTS));
  const abortableRuns = useRef(new Map<string, AbortController>());
  const acceptsRepeatClick = useRepeatClickGuard();
  const links = useRef(new Map<string, RunLink>());
  const { documentVersion, store } = args;
  useEffect(() => {
    if (active) store.clearChatGPTFailures();
  }, [active, store]);
  const shownProject = useRef(args.projectName);
  useEffect(() => {
    const running = abortableRuns.current;
    shownProject.current = latest.current.projectName;
    store.showInterrupted(listUnfinishedRuns(shownProject.current));
    return () => {
      running.forEach(controller => controller.abort());
      store.changeProject();
    };
  }, [documentVersion, store]);

  return useMemo<NodeRunner>(() => {
    const startRun = ({ nodeId, runId }: ActiveRun) => {
      forgetUnfinishedRuns(nodeId, shownProject.current);
      noteRunStarted({ nodeId, runId, project: latest.current.projectName });
      store.start(nodeId, runId);
    };
    const closeJournalEntry = async (runId: string, hasResult: boolean) => {
      const isDesktopLeaving = hasResult ? undefined : getDesktopBridge()?.nodeRuns?.isLeaving;
      const isQuitting = isDesktopLeaving ? await isDesktopLeaving().catch(() => true) : false;
      if (!isLeaving.current && !isQuitting) noteRunFinished(runId);
    };
    const finishRun = ({ nodeId, runId }: ActiveRun, outcome: { error?: UiMessage; resultCount: number; writingModelId?: string }) => {
      void closeJournalEntry(runId, outcome.resultCount > 0);
      store.finish(nodeId, runId, outcome);
    };

    const placeResult = (run: ActiveRun, createIds: () => CreateId, { mediaIds }: GenerationPlacedPayload) => {
      const { edits, replaceState, onMovedProject, getOpenState } = latest.current;
      run.itemIds = [...new Set([...run.itemIds, ...mediaIds])];
      if (edits.read().version !== run.version) {
        onMovedProject();
        return;
      }
      const record: NodeRunRecord = { runId: run.runId, itemIds: run.itemIds, signature: run.signature, at: Date.now() };
      replaceState(state => recordNodeRun(state, run.nodeId, record, createIds(), getOpenState?.()));
    };

    const observe = (run: ActiveRun, observer?: GenerationRunObserver): GenerationRunObserver => {
      const createIds = createReplayableIds();
      return {
        onJobQueued: jobId => {
          run.jobIds.push(jobId);
          links.current.set(jobId, { nodeId: run.nodeId, version: run.version, signature: run.signature });
          observer?.onJobQueued?.(jobId);
        },
        onPlaced: payload => {
          placeResult(run, createIds, payload);
          observer?.onPlaced?.(payload);
        },
        onError: message => {
          run.error = message;
          observer?.onError?.(message);
        },
      };
    };

    const finish = async (run: ActiveRun): Promise<NodeRunOutcome> => {
      if (!run.error && run.itemIds.length === 0 && run.jobIds.length > 0) {
        await settled();
        const isStillQueued = latest.current.falJobs.some(job => run.jobIds.includes(job.id));
        if (isStillQueued) run.error = { key: 'nodes.run.notPlaced' };
      }
      finishRun(run, { error: run.error, resultCount: run.itemIds.length });
      if (run.error) return { status: 'failed', message: run.error, itemIds: run.itemIds };
      return run.itemIds.length > 0 ? { status: 'placed', itemIds: run.itemIds } : { status: 'not_started' };
    };

    const execute = async (run: ActiveRun, start: () => Promise<unknown>): Promise<NodeRunOutcome> => {
      startRun(run);
      try {
        await start();
      } catch (error) {
        run.error = error instanceof Error ? error.message : { key: 'nodes.run.notPlaced' };
      }
      return finish(run);
    };

    const setLiveText = (nodeId: string, text: string | undefined) => {
      const next = new Map(liveTexts.get());
      if (text === undefined) next.delete(nodeId);
      else next.set(nodeId, text);
      liveTexts.set(next);
    };

    const keepDraft = ({ nodeId, version }: RunLink, text: string, info: { signature: string; modelId: string }): NodeRunOutcome => {
      const { edits, editors } = latest.current;
      if (edits.read().version !== version) return { status: 'cancelled' };
      editors.flush();
      return edits.addDraft(nodeId, { text, ...info })
        ? { status: 'written', text }
        : { status: 'failed', message: { key: 'nodes.write.nodeRemoved' }, itemIds: [] };
    };

    const executeText = async (run: ActiveRun, request: TextRequest): Promise<NodeRunOutcome> => {
      const { edits, writeText = writeTextWithModel } = latest.current;
      const { images } = edits.read();
      const controller = new AbortController();
      const draftInfo = { signature: signTextInputs(request, images), modelId: request.modelId };
      let outcome: NodeRunOutcome;
      startRun(run);
      abortableRuns.current.set(run.nodeId, controller);
      try {
        const written = await writeText({ request, accountId: latest.current.writing?.accountId, items: images, signal: controller.signal, onText: text => setLiveText(run.nodeId, text) });
        if (written.status === 'written' && !controller.signal.aborted) outcome = keepDraft(run, written.text, draftInfo);
        else if (written.status === 'failed') {
          if (typeof written.message === 'object' && written.message.key === 'chatGPT.revoked') void updateAccount('status');
          outcome = { ...written, itemIds: [] };
        } else outcome = { status: 'cancelled' };
      } catch {
        outcome = controller.signal.aborted ? { status: 'cancelled' } : { status: 'failed', message: { key: 'nodes.write.failed' }, itemIds: [] };
      }
      abortableRuns.current.delete(run.nodeId);
      setLiveText(run.nodeId, undefined);
      finishRun(run, { writingModelId: request.modelId, error: outcome.status === 'failed' ? outcome.message : undefined, resultCount: outcome.status === 'written' ? 1 : 0 });
      return outcome;
    };

    const transcribe = async ({ itemId, language }: Transcription, signal: AbortSignal): Promise<NodeRunOutcome> => {
      try {
        const { transcript, stored } = await latest.current.transcribeItem(itemId, { language, signal });
        if (signal.aborted) return { status: 'cancelled' };
        return stored ? { status: 'written', text: transcript.text } : { status: 'failed', message: { key: 'nodes.transcribe.notStored' }, itemIds: [] };
      } catch (error) {
        return signal.aborted ? { status: 'cancelled' } : { status: 'failed', message: getFalApiErrorMessage(error) || { key: 'nodes.transcribe.failed' }, itemIds: [] };
      }
    };

    const executeTranscription = async (run: ActiveRun, transcription: Transcription): Promise<NodeRunOutcome> => {
      const controller = new AbortController();
      startRun(run);
      abortableRuns.current.set(run.nodeId, controller);
      const outcome = await transcribe(transcription, controller.signal);
      abortableRuns.current.delete(run.nodeId);
      finishRun(run, { error: outcome.status === 'failed' ? outcome.message : undefined, resultCount: outcome.status === 'written' ? 1 : 0 });
      return outcome;
    };

    const executeStemSeparation = async (run: ActiveRun, stemSeparation: StemSeparationRun, observer?: GenerationRunObserver): Promise<NodeRunOutcome> => {
      const controller = new AbortController();
      const runObserver = observe(run, observer);
      startRun(run);
      abortableRuns.current.set(run.nodeId, controller);
      try {
        await latest.current.separateItemStems(stemSeparation.sourceId, {
          settings: stemSeparation.settings,
          prompt: stemSeparation.prompt,
          signal: controller.signal,
          observer: runObserver,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          abortableRuns.current.delete(run.nodeId);
          finishRun(run, { resultCount: run.itemIds.length });
          return { status: 'cancelled' };
        }
        run.error ??= getFalApiErrorMessage(error) || { key: 'nodes.stems.failed' };
      }
      abortableRuns.current.delete(run.nodeId);
      return finish(run);
    };

    const executeTool = async ({ nodeId, runId, version, signature }: ActiveRun, toolRun: ToolRun): Promise<NodeRunOutcome> => {
      const { edits, runTool } = latest.current;
      const controller = new AbortController();
      let outcome: MediaToolOutcome;
      store.start(nodeId, runId);
      abortableRuns.current.set(nodeId, controller);
      try {
        outcome = await runTool({ nodeId: edits.resolve(nodeId) ?? nodeId, version, runId, signature, toolRun }, controller.signal);
      } catch {
        outcome = { status: 'failed', message: { key: 'nodes.tool.failed' } };
      }
      abortableRuns.current.delete(nodeId);
      store.finish(nodeId, runId, { error: outcome.status === 'failed' ? outcome.message : undefined, resultCount: outcome.status === 'placed' ? 1 : 0 });
      return outcome.status === 'failed' ? { ...outcome, itemIds: [] } : outcome;
    };

    const check = (id: string, chainId?: string): NodeRunCheck => {
      const { blockedReason, edits, editors, t } = latest.current;
      editors.flush();
      const reading = edits.read();
      const { view, images, version } = reading;
      const nodeId = findNodeId(view, id);
      if (blockedReason) return { status: 'blocked', message: blockedReason };
      const flowId = nodeId ? buildFlowIds(view).toFlowId(nodeId) : id;
      if (store.isBusy(flowId, chainId)) return { status: 'already_running' };
      const plan = buildNodeRunInputs(view, nodeId ?? id, images);
      const editorError = editors.getError(flowId);
      if (editorError) return { status: 'blocked', message: editorError };
      if (plan.ok === false) return { status: 'blocked', message: describeRunFailure(plan.reason, t), failure: plan.reason };
      const node = view.nodes.find(candidate => candidate.id === nodeId);
      const problem = plan.textRequest ? latest.current.writing?.problem(plan.textRequest.modelId)
        : node && isProducingView(node) ? latest.current.findProblem?.(reading, node) : undefined;
      if (problem !== undefined) return { status: 'blocked', message: problem };
      const { inputItemIds } = plan;
      const ready = { status: 'ready', nodeId: flowId, version, inputItemIds, signature: signPlan(plan, images, latest.current.writing?.accountId) } as const;
      if (plan.toolRun) return { ...ready, toolRun: plan.toolRun };
      if (plan.stemSeparation) return { ...ready, stemSeparation: plan.stemSeparation };
      if (plan.transcription) return { ...ready, transcription: plan.transcription };
      if (plan.inputs) return { ...ready, inputs: plan.inputs };
      return plan.textRequest ? { ...ready, textRequest: plan.textRequest } : { ...ready, backgroundItemId: plan.backgroundItemId };
    };

    return {
      store,
      liveTexts,
      cancel: id => {
        const nodeId = latest.current.edits.resolve(id) ?? id;
        const controller = abortableRuns.current.get(id) ?? abortableRuns.current.get(nodeId);
        controller?.abort();
        return controller !== undefined;
      },
      dismissInterrupted: id => {
        const { view } = latest.current.edits.read();
        const nodeId = findNodeId(view, id);
        const flowId = nodeId ? buildFlowIds(view).toFlowId(nodeId) : id;
        const wasShown = store.dismissInterrupted(flowId);
        if (wasShown) forgetUnfinishedRuns(flowId, shownProject.current);
        return wasShown;
      },
      check,
      run: async (id, observer, expectedSignature, chainId) => {
        const checked = check(id, chainId);
        if (checked.status !== 'ready') return checked;
        const { nodeId, version, signature } = checked;
        if (expectedSignature !== undefined && signature !== expectedSignature) return { status: 'inputs_changed' };
        if (!acceptsRepeatClick(checked.toolRun ? `${nodeId}:${signature}` : nodeId) && chainId === undefined) return { status: 'already_running' };
        const run: ActiveRun = { nodeId, version, signature, runId: crypto.randomUUID(), itemIds: [], jobIds: [] };
        if (checked.toolRun) return executeTool(run, checked.toolRun);
        if (checked.stemSeparation) return executeStemSeparation(run, checked.stemSeparation, observer);
        if (checked.transcription) return executeTranscription(run, checked.transcription);
        if (checked.textRequest) return executeText(run, checked.textRequest);
        const runObserver = observe(run, observer);
        return execute(run, () => (checked.inputs
          ? latest.current.handleGenerate(checked.inputs, { runObserver, keepsResultAfterDocumentChange: true })
          : latest.current.addWithoutBackground(checked.backgroundItemId, runObserver)));
      },
      retryJob: async (jobId, observer) => {
        const link = links.current.get(jobId);
        if (!link || latest.current.edits.read().version !== link.version) return latest.current.retryFalJob(jobId, observer);
        if (store.isBusy(link.nodeId)) {
          latest.current.onBusy();
          return false;
        }
        const run: ActiveRun = { ...link, runId: crypto.randomUUID(), itemIds: [], jobIds: [] };
        let hasStarted = false;
        await execute(run, async () => { hasStarted = await latest.current.retryFalJob(jobId, observe(run, observer)); });
        return hasStarted;
      },
    };
  }, [acceptsRepeatClick, liveTexts, store, updateAccount]);
}
