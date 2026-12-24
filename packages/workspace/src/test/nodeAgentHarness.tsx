import { act, render, waitFor } from '@testing-library/react';
import { useRef, useState } from 'react';
import { vi } from 'vitest';
import type { Translate } from '../../../localization/index.mjs';
import { NodeSettingsScratch, type NodeSettingsScratchHandle } from '../components/nodes/NodeSettingsScratch';
import { useCanvasAgentHost, type CanvasAgentHostInput } from '../hooks/useCanvasAgentHost';
import { useCanvasHistory } from '../hooks/useCanvasHistory';
import type { HandleGenerateOptions } from '../hooks/useGeneration';
import { useItemTranscription } from '../hooks/useItemTranscription';
import { useStemSeparation } from '../hooks/useStemSeparation';
import { useNodeEditSession, type NodeEditSession } from '../hooks/useNodeEditSession';
import { useNodeModels } from '../hooks/useNodeModels';
import { useNodeWorkspace, type NodeWorkspace } from '../hooks/useNodeWorkspace';
import { useWorkspaceView } from '../hooks/useWorkspaceView';
import type { BlindTestMapping } from '../services/blindTestService';
import type { ApprovalDecision } from '../services/canvasAgent/approvals';
import type { ApprovalSummary } from '../services/canvasAgent/transcriptTypes';
import type { CanvasAgentHost } from '../services/canvasAgent/types';
import { GPT_IMAGE_26_MODEL_ID } from '../services/gptImage26Config';
import { KLING_V4_VIDEO_MODEL_ID } from '../services/klingV4Config';
import { createNodeEditors } from '../services/nodeGraph/nodeEditors';
import { createNodeRunStore } from '../services/nodeGraph/runStore';
import { createNodeViewPlace } from '../services/nodeGraph/nodeViewPlace';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../services/nodeGraph/types';
import type { CanvasImage, FalQueueJob, FluxImageBoundingBox, GenerationInputs, Path } from '../types';
import { createItemActions } from './canvasItemActions';
import { createToolContext } from './fakeAgentHost';
import { canvasZoom, createHarnessHandlers, createItemEditors, translate } from './nodeWorkspaceHarness';

type HarnessOptions = {
  images?: CanvasImage[];
  nodeGraph?: NodeGraphState;
  blindTestMapping?: BlindTestMapping;
  videoModelId?: string;
  paths?: Path[];
  regions?: FluxImageBoundingBox[];
  hasGoogle?: boolean;
  t?: Translate;
};

type Held = { history: ReturnType<typeof useCanvasHistory>; workspace: NodeWorkspace; host: CanvasAgentHost; session: NodeEditSession };

const NO_JOBS: FalQueueJob[] = [];
const NO_SELECTION: string[] = [];
const keepNames = <T,>(options: ReadonlyArray<T>) => options;

export const openNodeAgent = ({ images = [], nodeGraph = EMPTY_NODE_GRAPH, blindTestMapping, videoModelId = KLING_V4_VIDEO_MODEL_ID, paths = [], regions, hasGoogle = true, t = translate }: HarnessOptions = {}) => {
  const held: Partial<Held> = {};
  const get = <Key extends keyof Held>(key: Key): Held[Key] => {
    const value = held[key];
    if (!value) throw new Error('The harness is not mounted');
    return value as Held[Key];
  };
  const handlers = createHarnessHandlers();
  const handleGenerate = vi.fn<(inputs: GenerationInputs, options: HandleGenerateOptions) => Promise<void>>(async () => undefined);
  const itemActions = createItemActions();
  const itemEditors = createItemEditors();
  const canvasViewApiRef = { current: null };

  const Harness = () => {
    const history = useCanvasHistory({ images, paths, ...(regions ? { fluxImageLayout: { regions } } : {}), notes: [], nodeGraph });
    const view = useWorkspaceView({ presentation: false });
    const [editors] = useState(createNodeEditors);
    const [runStore] = useState(createNodeRunStore);
    const [viewPlace] = useState(() => createNodeViewPlace(() => history.getCanvasDocument().version));
    const settingsScratchRef = useRef<NodeSettingsScratchHandle>(null);
    const models = useNodeModels({
      nodes: history.nodeGraph.nodes,
      mapModelOptions: keepNames, blindTestMapping, tokenHubSeedanceEnabled: true, hasJimengSeedream55: false, hasGoogle,
      imageModelId: GPT_IMAGE_26_MODEL_ID, videoModelId, seedance2VolcengineModel: 'standard', t,
    });
    const { transcribeItem } = useItemTranscription({ getCanvasDocument: history.getCanvasDocument, updateImagesMetadata: history.updateImagesMetadata, transcribe: handlers.transcribe });
    const { separateItemStems } = useStemSeparation({ getCanvasDocument: history.getCanvasDocument, setState: history.setState, separateStems: handlers.separateStems });
    const workspace = useNodeWorkspace({
      ...handlers, transcribeItem, separateItemStems, handleGenerate, view, getCanvasDocument: history.getCanvasDocument, setState: history.setState, replaceState: history.replaceState,
      falJobs: NO_JOBS, editors, runStore, projectName: null, models, itemActions, isItemBusy: false, showsDetails: false, images: history.images, nodeGraph: history.nodeGraph, notes: history.notes, createNote: () => {}, openNote: () => {}, canvasViewApiRef, soundItemIds: null, selectedImageIds: NO_SELECTION,
      presentation: false, trackpadMode: false, locked: false, canvasZoom, viewPlace, settingsScratchRef, t, locale: 'en',
    });
    const session = useNodeEditSession({
      view, presentation: false, isSuspended: false, edits: workspace.nodeViewProps.edits, images: history.images, nodeGraph: history.nodeGraph,
      chat: { isOpen: false, setOpen: handlers.setChatOpen }, notes: { isOpen: false, setOpen: handlers.setNotesOpen },
      documentVersion: history.getCanvasDocument().version, canvasViewApiRef, nodeViewApiRef: workspace.nodeViewApiRef,
      openingViewportRef: workspace.nodeViewProps.openingViewportRef, selectedItemIds: NO_SELECTION, selectItems: () => {},
      editors: itemEditors, setState: history.setState, onCommit: history.commit, notify: handlers.notifyEdit, t: translate,
    });
    const host = useCanvasAgentHost({
      getCanvasDocument: history.getCanvasDocument, mutateCanvas: history.setState, undoCanvas: history.undo,
      prompt: '', setPrompt: () => {}, apiProvider: 'fal', fal: { setFlux3KeyframeTimings: () => {} },
      selection: {
        replaceCanvasSelection: () => {}, setSeedanceReferenceOrderIds: () => {}, selectedImageIds: [], referenceImageIds: [], referenceVideoIds: [],
        referenceAudioIds: [], elementImageIds: [], primaryImageId: null, videoLastFrameImageId: null, sourceVideoId: null, sourceAudioId: null,
      },
      falJobs: NO_JOBS, selectedModelId: 'model', modelControls: [], getModelOptions: () => [], onModeChange: () => {}, generationReady: true,
      submitPromptBar: async () => {}, deleteItems: () => {}, ensureSelectionTool: () => {}, batchCapabilities: { batches: false, pickCsv: false },
      runInputs: { promptPrefix: '', boundingBoxes: undefined, negativePrompt: '', secondShotPrompt: '', referenceOrder: [], edit: null },
      blindTestMapping, t: translate, locale: 'en', workspace: workspace.agentWorkspace, nodeEditing: session, separateItemStems,
    } as unknown as CanvasAgentHostInput);
    Object.assign(held, { history, workspace, host, session });
    return <NodeSettingsScratch ref={settingsScratchRef} />;
  };

  const rendered = render(<Harness />);
  const state = () => get('history').getCanvasDocument().state;
  const placeResults = (...added: CanvasImage[]) => {
    handleGenerate.mockImplementation(async (_inputs, { runObserver }) => {
      const jobId = `job-${handleGenerate.mock.calls.length}`;
      runObserver?.onJobQueued?.(jobId);
      act(() => get('history').setState(current => ({ ...current, images: [...current.images, ...added] })));
      act(() => runObserver?.onPlaced?.({ mediaIds: added.map(({ id }) => id), mediaType: 'image', modelLabel: 'Result' }));
    });
  };
  const run = async <T,>(work: () => T | Promise<T>): Promise<T> => {
    const settled: { value?: T; error?: unknown; done: boolean } = { done: false };
    act(() => {
      void Promise.resolve().then(work).then(value => { settled.value = value; }, (error: unknown) => { settled.error = error; }).finally(() => { settled.done = true; });
    });
    await waitFor(() => { if (!settled.done) throw new Error('The tool is still running'); }, { timeout: 10_000, interval: 5 });
    if (settled.error) throw settled.error;
    return settled.value as T;
  };
  return {
    ...rendered, run, state, handleGenerate, transcribe: handlers.transcribe, separateStems: handlers.separateStems, placeResults,
    host: () => get('host'),
    history: () => get('history'),
    workspace: () => get('workspace'),
    session: () => get('session'),
    tools: (decide?: ApprovalDecision | ((summary: ApprovalSummary) => Promise<ApprovalDecision>)) => createToolContext(get('host'), decide),
  };
};
