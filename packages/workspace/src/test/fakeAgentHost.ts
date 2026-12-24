import { svgLayerActions } from '../services/canvasAgent/svgLayerActions';
import { createIdentityTokens } from '../services/canvasAgent/runInputsDigest';
import { englishMessage } from '../localization/uiMessage';
import type { CanvasImage, CanvasNote, CanvasTranscript, FalQueueJob, Path } from '../types';
import type { MentionEdit } from '../hooks/useCanvasHistory';
import type { CameraSettingsSelection } from '../utils/cameraSettings';
import type { CanvasDownloadOutcome } from '../hooks/useCanvasMediaActions';
import type { GenerationRunObserver } from '../hooks/useGeneration';
import type { ChainStart } from '../hooks/useNodeChainRunner';
import type { NodeRunOutcome } from '../hooks/useNodeRunner';
import type { EditStart } from '../hooks/useNodeEditSession';
import type { AgentBackupSummary, AgentBoundingBoxes, AgentChromeState, AgentDebugLogView, AgentFileState, AgentMode, AgentOption, AgentPlayback, AgentSettingsControl, AgentView, AgentViewOption, AgentViewRequest, AgentChainRequest, AgentNodeChain, AgentNodeDetail, AgentNodeEdit, AgentNodeEditing, AgentNodeEditRequest, AgentNodeEditResult, AgentNodeGroup, AgentNodeProblem, AgentNodeView, AgentWorkflow, AgentWorkspaceView, CanvasAgentHost, CanvasAgentSnapshot } from '../services/canvasAgent/types';
import type { LastFrameOutcome } from '../hooks/useSeedanceDraftFinalization';
import { deleteBackupSelection, matchesBackupSelection } from '../services/backupSelection';
import type { DebugLogEntry } from '../services/debugLog';
import type { ApprovalDecision } from '../services/canvasAgent/approvals';
import type { ApprovalSummary } from '../services/canvasAgent/transcriptTypes';
import type { AgentToolContext } from '../services/canvasAgent/tools/defineTool';
import { createCsvAttachmentStore } from '../services/canvasAgent/csvAttachment';
import type { VideoFrameRole } from '../utils/videoFrameRoles';
import {
  getStemSeparationModelLabel,
  isStemSeparationModelId,
  STEM_SEPARATION_MODELS,
  type StemSeparationModelId,
  type StemSeparationSettings,
} from '../services/stemSeparationConfig';

const FAKE_MIN_SCALE = 0.1;
const FAKE_MAX_SCALE = 5;

export type FakeGenerationBehavior = 'place' | 'fail' | 'hang' | 'not_started';

export type FakeGenerationRun = { prompt: string; modelId: string; selectedIds: string[]; tailFrameId: string | null; settings: Record<string, string>; retryOf?: string };

export type FakeSavedSettings = { prompt: string; modelId: string; selectedIds: string[]; unavailable?: true };

export type FakeAgentHostState = Omit<CanvasAgentSnapshot, 'settings'> & {
  settingsByModel: Record<string, AgentSettingsControl[]>;
  modelOptions: Record<AgentMode, AgentOption[]>;
  nextGeneration: FakeGenerationBehavior;
  runs: FakeGenerationRun[];
  removed: string[];
  savedSettings: Record<string, FakeSavedSettings>;
  savedRunFallbacks?: unknown;
  chrome: AgentChromeState;
  files: AgentFileState;
  saveCount: number;
  backups: AgentBackupSummary[];
  safetyBackups: number;
  fileBusy: boolean;
  filePickerNeedsClick?: boolean;
  onSafetyBackup?: () => void;
  onReplacementLoading?: () => void;
  safetyBackupError?: Error;
  pickedFile?: string;
  dismissedJobs: string[];
  batchCapabilities: { batches: boolean; pickCsv: boolean };
  placedBatchRows: Array<{ batchId: string; rowId: string; prompt: string }>;
  runInputs: Record<string, unknown>;
  supportsLastFrame: boolean;
  placements: Record<string, string[]>;
  debugLog: DebugLogEntry[];
  openedDebugLogViews: AgentDebugLogView[];
  itemRevisions: Record<string, number>;
  view: AgentView | null;
  viewRequests: AgentViewRequest[];
  workspaceView: AgentWorkspaceView;
  viewLocked: boolean;
  nodeView: AgentNodeView | null;
  nodeViewRequests: AgentViewRequest[];
  nodeFolds: Record<string, boolean>;
  nodes: AgentNodeDetail[];
  nodeChains: Record<string, string[]>;
  nodeEdits: AgentNodeEdit[];
  nodeEditing: AgentNodeEditing | null;
  nodeEditRequests: AgentNodeEditRequest[];
  nodeEditStart: EditStart;
  nodeEditHidesChat: boolean;
  nodeEditResult: AgentNodeEditResult | null;
  nodeRuns: string[];
  nodeRunOutcome: NodeRunOutcome | null;
  nodeRunStops: string[];
  workflows: AgentWorkflow[];
  unavailableWorkflowModels: boolean;
  nodeGroups: AgentNodeGroup[];
  nodeChain: AgentNodeChain | null;
  nodeChainOutcome: ChainStart | null;
  nodeChainRuns: AgentChainRequest[];
  nodeChainStops: number;
  viewOptions: Record<AgentViewOption, boolean>;
  negativePrompt: { available: boolean; value: string };
  historyMoveLands: boolean;
  canvasBusy: boolean;
  failingFileEdits: string[];
  notes: CanvasNote[];
  shownNotes: string[];
  strokeCount: number;
  drawnPaths: Path[];
  modelsWithoutStrokes: string[];
  boundingBoxes: AgentBoundingBoxes;
  boxMentions: MentionEdit[];
  cameraAvailable: boolean;
  camera: CameraSettingsSelection;
  downloads: string[][];
  downloadOutcome: CanvasDownloadOutcome | null;
  uploadPicker: 'opened' | 'needs_user_click';
  saveFolderChoice: 'chosen' | 'cancelled' | 'needs_user_click' | 'failed';
  saveNowResult: 'saving' | 'nothing_to_save' | 'no_folder' | 'bypassed';
  playback: Record<string, AgentPlayback>;
  playbackBlocked: boolean;
  videoFrameRoles: VideoFrameRole[];
  trimDownloads: Array<{ id: string; start: number; end: number }>;
  lastFrameOutcomes: Record<string, LastFrameOutcome>;
  lastFrameVanishes: boolean;
  awaitingPlacement: string[];
  soundCaptions: boolean;
  transcribeCalls: Array<{ id: string; language: string | null }>;
  transcribeError: string | null;
  stemSeparationCalls: Array<{ id: string; settings: StemSeparationSettings; prompt?: string }>;
  stemSeparationError: string | null;
};

export const fakeCanvasItem = (id: string, extra: Partial<CanvasImage> & { prompt?: string } = {}): CanvasImage => {
  const { prompt, ...rest } = extra;
  return {
    id,
    src: `blob:${id}`,
    x: 0,
    y: 0,
    width: 512,
    height: 512,
    mediaType: 'image',
    metadata: { source: 'generated', ...(prompt ? { prompt } : {}) },
    ...rest,
  } as unknown as CanvasImage;
};

export const fakeNode = (id: string, extra: Partial<AgentNodeDetail> = {}): AgentNodeDetail => ({
  id, kind: 'generate', name: 'Generate image: Image A', displayName: 'Generate image: Image A', origin: 'stored', makes: 'image', model: { id: 'image-model-a', label: 'Image A' },
  prompt: 'A red fox', promptPreview: 'A red fox', inputs: [], unusedInputs: [], resultCount: 0, resultIds: [], state: 'ready', position: { x: 0, y: 0 },
  ports: [{ id: 'prompt', accepts: ['text'], max: 1, used: 0 }, { id: 'source', accepts: ['image'], max: 1, used: 0 }],
  settings: [], outputs: [], isDraft: false, ...extra,
});

const UNKNOWN_WORKFLOW: AgentNodeProblem = { ok: false, code: 'unknown_workflow', message: 'That workflow id is not in My workflows.' };

const listEditedNodes = (edit: Exclude<AgentNodeEdit, { action: 'add' }>): string[] => {
  switch (edit.action) {
    case 'set': return [edit.nodeId];
    case 'move': return edit.positions.map(({ nodeId }) => nodeId);
    case 'connect':
    case 'disconnect':
    case 'reorder': return [edit.to];
    case 'duplicate': return [edit.nodeId];
    case 'update_group':
    case 'ungroup':
    case 'insert_workflow': return [];
    default: return edit.nodeIds ?? [];
  }
};

const aspectRatioControl = (value = 'default'): AgentSettingsControl => ({
  id: 'aspect-ratio-select',
  label: 'Aspect Ratio',
  value,
  options: [
    { value: 'default', label: 'Auto' },
    { value: '1:1', label: '1:1' },
    { value: '16:9', label: '16:9' },
  ],
  disabled: false,
});

const durationControl = (value = '6'): AgentSettingsControl => ({
  id: 'video-duration-select',
  label: 'Duration',
  value,
  options: [{ value: '6', label: '6s' }, { value: '10', label: '10s' }],
  disabled: false,
});

export const createFakeAgentHost = (overrides: Partial<FakeAgentHostState> = {}) => {
  const state: FakeAgentHostState = {
    documentVersion: 1,
    items: [],
    prompt: 'A cinematic product shot',
    provider: 'fal',
    mode: 'image',
    imageModelId: 'image-model-a',
    videoModelId: 'video-model-a',
    selectedModelId: 'image-model-a',
    selection: { selectedIds: [], primaryId: null, referenceIds: [], tailFrameId: null, elementIds: [], sourceVideoId: null, sourceAudioId: null },
    jobs: [],
    generation: { ready: true },
    nextGeneration: 'place',
    runs: [],
    removed: [],
    savedSettings: {},
    files: { fileName: null, savesToFile: false, autosave: true },
    saveCount: 0,
    backups: [],
    safetyBackups: 0,
    fileBusy: false,
    chrome: {
      panels: { notes: false, queue: false, backups: false, debug_log: false, manage_keys: false, app_icon: false, jimeng_setup: false, storage: false, about: false },
      availablePanels: ['notes', 'queue', 'backups', 'debug_log', 'jimeng_setup', 'storage', 'about'],
      blockingPanels: ['backups', 'debug_log', 'manage_keys', 'app_icon', 'storage', 'about'],
      presentation: false,
      language: 'en',
      languages: [{ id: 'en', name: 'English' }, { id: 'ja', name: '日本語' }],
      canSetLanguage: true,
      drawing: { appMode: 'CANVAS', canAnnotate: true, tool: 'PAN', tools: ['SELECTION', 'FREE_SELECTION', 'PAN', 'NOTE'], brushSize: 20, eraserSize: 20, brushColor: '#ff0000' },
    },
    dismissedJobs: [],
    batchCapabilities: { batches: true, pickCsv: false },
    placedBatchRows: [],
    runInputs: {},
    supportsLastFrame: true,
    placements: {},
    debugLog: [],
    openedDebugLogViews: [],
    itemRevisions: {},
    view: { scale: 1, visible: { x: 0, y: 0, width: 1000, height: 800 } },
    viewRequests: [],
    workspaceView: {
      mode: 'canvas', requestedMode: 'canvas', activePane: 'canvas', visiblePanes: ['canvas'], selectedNodeIds: [], selectedNodeItemIds: [], focusItemId: null,
      showSettings: true, map: 'off',
    },
    viewLocked: false,
    nodeView: null,
    nodeViewRequests: [],
    nodeFolds: {},
    nodes: [],
    nodeChains: {},
    nodeEdits: [],
    nodeEditing: null,
    nodeEditRequests: [],
    nodeEditStart: 'started',
    nodeEditHidesChat: false,
    nodeEditResult: null,
    nodeRuns: [],
    nodeRunOutcome: null,
    nodeRunStops: [],
    workflows: [],
    unavailableWorkflowModels: false,
    nodeGroups: [],
    nodeChain: null,
    nodeChainOutcome: null,
    nodeChainRuns: [],
    nodeChainStops: 0,
    viewOptions: { metadataOverlay: false, fileNames: true, trackpadMode: false, zoomBadge: true },
    negativePrompt: { available: false, value: '' },
    historyMoveLands: true,
    canvasBusy: false,
    failingFileEdits: [],
    notes: [],
    shownNotes: [],
    strokeCount: 0,
    drawnPaths: [],
    modelsWithoutStrokes: [],
    boundingBoxes: { available: false, aspectRatio: '1:1', regions: [] },
    boxMentions: [],
    cameraAvailable: true,
    camera: { cameraId: null, lensId: null, focalLengthIds: [] },
    downloads: [],
    downloadOutcome: null,
    uploadPicker: 'opened',
    saveFolderChoice: 'chosen',
    saveNowResult: 'saving',
    playback: {},
    playbackBlocked: false,
    videoFrameRoles: [],
    trimDownloads: [],
    lastFrameOutcomes: {},
    lastFrameVanishes: false,
    awaitingPlacement: [],
    soundCaptions: false,
    transcribeCalls: [],
    transcribeError: null,
    stemSeparationCalls: [],
    stemSeparationError: null,
    settingsByModel: {
      'image-model-a': [aspectRatioControl()],
      'image-model-b': [aspectRatioControl()],
      'video-model-a': [durationControl()],
    },
    modelOptions: {
      image: [{ value: 'image-model-a', label: 'Image A' }, { value: 'image-model-b', label: 'Image B' }],
      video: [{ value: 'video-model-a', label: 'Video A' }],
    },
    ...overrides,
  };
  const activeModel = () => (state.mode === 'video' ? state.videoModelId : state.imageModelId);
  const jobListeners = new Set<() => void>();
  const canvasListeners = new Set<() => void>();
  const notifyCanvas = () => canvasListeners.forEach(listener => listener());
  const edits = new Map<string, { after: readonly CanvasImage[]; before: readonly CanvasImage[] }>();
  let pendingRedo: { after: readonly CanvasImage[]; before: readonly CanvasImage[] } | null = null;
  let lastEditId: string | null = null;
  const notifyJobs = () => jobListeners.forEach(listener => listener());
  const updateJob = (jobId: string, status: FalQueueJob['status'], error?: string) => {
    state.jobs = state.jobs.map(job => (job.id === jobId ? { ...job, status, ...(error ? { error } : {}) } : job));
    notifyJobs();
  };
  const execute = async (observer: GenerationRunObserver, retryOf?: string) => {
    const settings = Object.fromEntries((state.settingsByModel[activeModel()] ?? []).map(control => [control.id, control.value]));
    state.runs.push({ prompt: state.prompt, modelId: activeModel(), selectedIds: [...state.selection.selectedIds], tailFrameId: state.selection.tailFrameId, settings, ...(retryOf ? { retryOf } : {}) });
    if (state.nextGeneration === 'not_started') return;
    const jobId = retryOf ?? `job-${state.runs.length}`;
    const mediaType = state.mode === 'video' ? 'video' : 'image';
    if (retryOf) updateJob(jobId, 'IN_PROGRESS');
    else {
      state.jobs = [...state.jobs, {
        id: jobId, prompt: state.prompt, modelId: activeModel(), modelLabel: mediaType === 'video' ? 'Video A' : 'Image A', provider: 'fal',
        status: 'IN_PROGRESS', logs: [], createdAt: 0, updatedAt: 0,
      } as FalQueueJob];
    }
    observer.onJobQueued?.(jobId);
    if (state.nextGeneration === 'hang') {
      await new Promise(() => {});
      return;
    }
    if (state.nextGeneration === 'fail') {
      updateJob(jobId, 'FAILED', 'Provider is down');
      observer.onError?.('Provider is down');
      return;
    }
    const count = mediaType === 'image' ? Number(settings['fal-num-images-select'] ?? '1') : 1;
    const sourceId = state.selection.selectedIds[0];
    const placed = Array.from({ length: count }, (_, index) => fakeCanvasItem(`gen-${state.runs.length}${count > 1 ? `-${index + 1}` : ''}`, {
      mediaType,
      metadata: { source: 'generated', prompt: state.prompt, ...(sourceId ? { generation: { primaryImageId: sourceId } } : {}) },
    } as unknown as Partial<CanvasImage>));
    state.items = [...state.items, ...placed];
    state.documentVersion += 1;
    state.placements[jobId] = placed.map(item => item.id);
    updateJob(jobId, 'COMPLETED');
    observer.onPlaced?.({ mediaIds: placed.map(item => item.id), mediaType, modelLabel: mediaType === 'video' ? 'Video A' : 'Image A' });
  };
  const host: CanvasAgentHost = {
    getSnapshot: () => ({ ...state, selectedModelId: activeModel(), settings: state.settingsByModel[activeModel()] ?? [] }),
    getModelOptions: mode => state.modelOptions[mode],
    listWritingModels: async () => ({ models: [] }),
    setPrompt: text => { state.prompt = text; },
    select: ids => {
      state.selection = { ...state.selection, selectedIds: [...ids], primaryId: ids[0] ?? null };
    },
    setMode: mode => { state.mode = mode; },
    setModel: modelId => {
      if (state.modelOptions.video.some(option => option.value === modelId)) {
        state.mode = 'video';
        state.videoModelId = modelId;
      } else {
        state.mode = 'image';
        state.imageModelId = modelId;
      }
    },
    setControl: (controlId, value) => {
      const control = (state.settingsByModel[activeModel()] ?? []).find(candidate => candidate.id === controlId);
      if (!control || control.disabled) return false;
      control.value = value;
      return true;
    },
    waitForRender: async () => {},
    runGeneration: observer => execute(observer),
    retryJob: async (jobId, observer) => {
      const job = state.jobs.find(candidate => candidate.id === jobId);
      if (!job || job.status !== 'FAILED') return false;
      await execute(observer, jobId);
      return true;
    },
    getJob: jobId => state.jobs.find(job => job.id === jobId),
    isAwaitingPlacement: jobId => state.awaitingPlacement.includes(jobId),
    getPlacedMediaIds: jobId => state.placements[jobId] ?? [],
    subscribeJobs: listener => {
      jobListeners.add(listener);
      return () => { jobListeners.delete(listener); };
    },
    loadItemSettings: id => {
      const saved = state.savedSettings[id];
      if (!saved) return 'no_saved_settings';
      if (saved.unavailable) return 'unavailable';
      host.setModel(saved.modelId);
      state.prompt = saved.prompt;
      state.selection = { ...state.selection, selectedIds: [...saved.selectedIds], primaryId: saved.selectedIds[0] ?? null, tailFrameId: null };
      return 'loaded';
    },
    applyCanvasEdit: async edit => {
      pendingRedo = null;
      if (edit.kind === 'notes' || edit.kind === 'clearStrokes' || edit.kind === 'addStrokes' || edit.kind === 'boundingBoxes') {
        if (edit.kind === 'notes') state.notes = edit.update(state.notes);
        else if (edit.kind === 'addStrokes') {
          state.drawnPaths.push(...edit.paths);
          state.strokeCount += edit.paths.length;
        } else if (edit.kind === 'boundingBoxes') {
          state.boundingBoxes = { ...state.boundingBoxes, regions: edit.update(state.boundingBoxes.regions) };
          if (edit.mentions) state.boxMentions.push(edit.mentions);
        } else state.strokeCount = 0;
        const editId = `edit-${edits.size + 1}`;
        edits.set(editId, { after: state.items, before: state.items });
        lastEditId = editId;
        return editId;
      }
      const before = state.items;
      const after = edit.kind === 'move'
        ? before.map(item => {
          const target = edit.positions.get(item.id);
          return target ? { ...item, x: target.x, y: target.y } : item;
        })
        : edit.kind === 'images' ? edit.update(before) : before.filter(item => !edit.ids.includes(item.id));
      if (edit.kind === 'delete') state.removed.push(...edit.ids);
      state.items = after;
      const editId = `edit-${edits.size + 1}`;
      edits.set(editId, { after, before });
      lastEditId = editId;
      notifyCanvas();
      return editId;
    },
    canUndoEdit: editId => edits.get(editId)?.after === state.items,
    undoEdit: (editId, source = 'user') => {
      const edit = edits.get(editId);
      if (!edit || edit.after !== state.items) return false;
      pendingRedo = source === 'agent' ? edit : null;
      state.items = edit.before;
      notifyCanvas();
      return true;
    },
    historyMoveLanded: () => state.historyMoveLands,
    isCanvasBusy: () => state.canvasBusy,
    prepareDuplicates: async ids => ids.map(id => {
      const item = state.items.find(candidate => candidate.id === id);
      return item && !state.failingFileEdits.includes(id) ? { ...item, id: `${id}-copy`, y: item.y + item.height + 20 } : null;
    }),
    ...svgLayerActions(id => {
      const image = state.items.find(item => item.id === id);
      if (!image) throw new Error('Missing SVG');
      return image;
    }, createIdentityTokens(), englishMessage),
    prepareCrop: async (id, rect) => {
      const item = state.items.find(candidate => candidate.id === id) as CanvasImage;
      if (state.failingFileEdits.includes(id)) throw new Error('decode failed');
      const cropped = { ...item, file: new File(['c'], `${id}-cropped.png`), width: rect.width, height: rect.height, x: item.x + rect.x, y: item.y + rect.y };
      return item.file.name.endsWith('.gif') ? { image: { ...cropped, id: `${id}-crop` }, asCopy: true } : { image: cropped, asCopy: false };
    },
    prepareVideoFrame: async (id, position) => {
      if (state.failingFileEdits.includes(id)) throw new Error('decode failed');
      const video = state.items.find(candidate => candidate.id === id) as CanvasImage;
      const { atSeconds, durationSeconds } = host.getPlayback(id) as AgentPlayback;
      const resolved = position === 'current' ? atSeconds : position === 'first' ? 0 : position === 'last' ? durationSeconds ?? 0 : position;
      return { atSeconds: resolved, image: fakeCanvasItem(`${id}-frame`, { file: new File(['f'], `${id}-frame.png`), x: video.x + video.width + 20 }) };
    },
    getVideoFrameRoles: () => state.videoFrameRoles,
    assignVideoFrame: (role, image) => {
      if (!state.videoFrameRoles.includes(role)) return false;
      if (role === 'start') state.selection.primaryId = image.id;
      else if (role === 'end') state.selection.tailFrameId = image.id;
      else state.selection.referenceIds.push(image.id);
      return true;
    },
    removeVideoFrame: (role, id) => {
      if (role === 'start') {
        if (state.selection.primaryId !== id && !state.selection.selectedIds.includes(id)) return false;
        state.selection.selectedIds = state.selection.selectedIds.filter(itemId => itemId !== id);
        if (state.selection.primaryId === id) state.selection.primaryId = state.selection.selectedIds[0] ?? null;
        return true;
      }
      if (role === 'end') {
        if (state.selection.tailFrameId !== id) return false;
        state.selection.tailFrameId = null;
        return true;
      }
      if (!state.selection.referenceIds.includes(id)) return false;
      state.selection.referenceIds = state.selection.referenceIds.filter(itemId => itemId !== id);
      return true;
    },
    downloadFrame: async image => { state.downloads.push([image.id]); },
    downloadVideoTrim: async (id, start, end, signal) => {
      signal.throwIfAborted();
      state.trimDownloads.push({ id, start, end });
      return `${id}-trimmed.mp4`;
    },
    retryLastFrame: async id => {
      const outcome = state.lastFrameOutcomes[id] ?? { status: 'nothing_to_retry' as const };
      if (outcome.status === 'placed' && !state.lastFrameVanishes) state.items = [...state.items, fakeCanvasItem(outcome.frameId)];
      return outcome;
    },
    getPlayback: id => {
      const item = state.items.find(candidate => candidate.id === id);
      if (!item || item.mediaType === 'image') return null;
      return state.playback[id] ?? { playing: false, atSeconds: 0, durationSeconds: 10 };
    },
    setPlaying: async (id, playing) => {
      if (state.playbackBlocked) return false;
      state.playback = { ...state.playback, [id]: { ...host.getPlayback(id) as AgentPlayback, playing } };
      return true;
    },
    seekMedia: async (id, seconds) => {
      state.playback = { ...state.playback, [id]: { ...host.getPlayback(id) as AgentPlayback, atSeconds: seconds } };
      return seconds;
    },
    getNotes: () => state.notes,
    nextNoteLabel: () => state.notes.reduce((max, note) => Math.max(max, note.label ?? 0), 0) + 1,
    getNodeNotePlace: nodeId => (state.nodes.some(({ id }) => id === nodeId) ? { nodeId } : null),
    findNoteNode: ({ nodeId }) => state.nodes.find(({ id }) => id === nodeId)?.id ?? null,
    showNote: id => { state.shownNotes.push(id); },
    getStrokeCount: () => state.strokeCount,
    getStrokes: () => state.drawnPaths,
    modelTakesStrokes: modelId => !state.modelsWithoutStrokes.includes(modelId),
    getBoundingBoxes: () => state.boundingBoxes,
    getCameraSettings: () => ({ available: state.cameraAvailable, selection: state.camera, promptPrefix: state.camera.cameraId ? `Shot on ${state.camera.cameraId}. ` : '' }),
    setCameraSettings: selection => { state.camera = selection; },
    downloadItems: async ids => {
      state.downloads.push([...ids]);
      return state.downloadOutcome ?? { status: 'done', downloaded: ids.length, skipped: [] };
    },
    openUploadPicker: () => state.uploadPicker,
    prepareResize: async (id, width, height) => {
      const item = state.items.find(candidate => candidate.id === id) as CanvasImage;
      if (item.file.name.endsWith('.svg')) return null;
      return { ...item, file: new File(['r'], `${id}-resized.png`), naturalWidth: width, naturalHeight: height };
    },
    forgetRedo: () => { pendingRedo = null; },
    redoEdit: () => {
      const edit = pendingRedo;
      pendingRedo = null;
      if (!edit) return 'nothing_to_redo';
      if (state.items !== edit.before) return 'canvas_changed';
      state.items = edit.after;
      notifyCanvas();
      return 'redone';
    },
    getLastEditId: () => lastEditId,
    subscribeCanvas: listener => {
      canvasListeners.add(listener);
      return () => { canvasListeners.delete(listener); };
    },
    rerunItem: async () => {},
    getSavedRunFallbackSignature: () => JSON.stringify(state.savedRunFallbacks ?? null),
    getChromeState: () => state.chrome,
    setPanelOpen: (panel, open) => {
      if (!state.chrome.availablePanels.includes(panel)) return 'unavailable';
      state.chrome = { ...state.chrome, panels: { ...state.chrome.panels, [panel]: open } };
      return 'ok';
    },
    setPresentationMode: enabled => { state.chrome = { ...state.chrome, presentation: enabled }; },
    setLanguage: async language => {
      if (!state.chrome.canSetLanguage) return 'unavailable';
      state.chrome = { ...state.chrome, language };
      return 'ok';
    },
    getFileState: () => state.files,
    saveSnapshotNow: async () => {
      if (!state.files.fileName) return { status: 'no_target' };
      state.saveCount += 1;
      return { status: 'saved', savedTo: state.files.savesToFile ? 'file_and_backups' : 'backups_only' };
    },
    isFileOperationBusy: () => state.fileBusy,
    getCanvasStateToken: () => state.items,
    isCanvasEmpty: () => state.items.length === 0,
    canvasFilePickerNeedsClick: () => state.filePickerNeedsClick ?? false,
    exportSnapshot: async () => {
      const fileName = 'banana-canvas-snapshot.bcsnap';
      state.files = { ...state.files, fileName, savesToFile: false };
      return { status: 'exported', fileName, via: 'download', savesToFile: false };
    },
    setAutosave: enabled => { state.files = { ...state.files, autosave: enabled }; },
    listBackups: async () => state.backups.map(backup => ({ ...backup })),
    deleteBackups: backups => deleteBackupSelection(backups, async expected => {
      const index = state.backups.findIndex(backup => matchesBackupSelection(backup, expected));
      if (index < 0) return false;
      state.backups.splice(index, 1);
      return true;
    }),
    saveSafetyBackup: async () => {
      if (state.safetyBackupError) throw state.safetyBackupError;
      if (state.items.length === 0) return 'skipped_empty';
      state.safetyBackups += 1;
      state.onSafetyBackup?.();
      return 'saved';
    },
    replaceCanvas: async (request, beforeReplace, assertUnchanged) => {
      if (request.source === 'empty') {
        const { fileName } = state.files;
        await beforeReplace(fileName ?? '');
        state.onReplacementLoading?.();
        assertUnchanged();
        state.items = [];
        state.files = { ...state.files, fileName: null, savesToFile: false };
        return { status: 'closed', fileName };
      }
      if (request.source === 'file') {
        if (!state.pickedFile) return { status: 'cancelled' };
        await beforeReplace(state.pickedFile);
        state.onReplacementLoading?.();
        assertUnchanged();
        state.items = [];
        return { status: 'replaced', fileName: state.pickedFile };
      }
      const backup = state.backups.find(entry => entry.id === request.backupId);
      if (!backup) return { status: 'not_found' };
      await beforeReplace(backup.fileName);
      state.onReplacementLoading?.();
      assertUnchanged();
      state.items = [];
      return { status: 'replaced', fileName: backup.fileName };
    },
    setDrawing: change => {
      const { appMode, tool, ...rest } = change;
      const drawing = { ...state.chrome.drawing, ...rest, ...(appMode ? { appMode, tool: appMode === 'ANNOTATE' ? 'BRUSH' : 'PAN' } : {}), ...(tool ? { tool } : {}) };
      state.chrome = { ...state.chrome, drawing };
    },
    prepareBackgroundRemoval: async () => { throw new Error('Not used by the fake host.'); },
    getLayerizeState: () => ({ sourceId: null, modelIds: [] }),
    layerize: async () => {},
    renderSeedanceDraft: async () => {},
    dismissJob: async jobId => {
      state.dismissedJobs.push(jobId);
      state.jobs = state.jobs.filter(job => job.id !== jobId);
      return true;
    },
    getBatchCapabilities: () => state.batchCapabilities,
    placeBatchImage: async (batchId, row) => {
      state.placedBatchRows.push({ batchId, rowId: row.id, prompt: row.input.prompt });
      return true;
    },
    setLastFrame: id => {
      if (!state.supportsLastFrame && id) return;
      state.selection = { ...state.selection, tailFrameId: id };
    },
    removeItems: ids => {
      state.removed.push(...ids);
      state.items = state.items.filter(item => !ids.includes(item.id));
      state.documentVersion += 1;
    },
    getSettingsDisplay: () => (state.settingsByModel[activeModel()] ?? [])
      .filter(control => !control.disabled)
      .map(control => ({ key: control.label, value: control.options.find(option => option.value === control.value)?.label ?? control.value })),
    getRunInputsSignature: () => JSON.stringify(state.runInputs),
    getItemsSignature: ids => JSON.stringify(ids.map(id => [id, state.itemRevisions[id] ?? 0])),
    getItemThumbnail: id => {
      const item = state.items.find(candidate => candidate.id === id);
      if (!item) return null;
      return item.mediaType === 'video' ? { ok: false, reason: 'not_loaded' } : { ok: true, data: `thumb-${id}`, mimeType: 'image/jpeg' };
    },
    getItemPreview: id => {
      const item = state.items.find(candidate => candidate.id === id);
      return item ? { mediaType: item.mediaType, src: `blob:${id}` } : null;
    },
    manageStorage: async () => ({ platform: 'web', diskBytes: { backups: 0, other: 0, temporary: 0 }, cacheBytes: 0, totalBytes: 0, failed: false }),
    getDebugLogEntries: () => state.debugLog,
    describeModel: (modelId, label) => label ?? modelId,
    modelNamesHidden: () => false,
    openDebugLog: view => { state.openedDebugLogViews.push(view); },
    clearDebugLog: () => { state.debugLog = []; },
    getView: () => (state.view ? { scale: state.view.scale, visible: { ...state.view.visible } } : null),
    setView: request => {
      if (!state.view) return false;
      state.viewRequests.push(request);
      const zoomTo = (scale: number) => {
        const clamped = Math.min(FAKE_MAX_SCALE, Math.max(FAKE_MIN_SCALE, scale));
        const { visible } = state.view!;
        const centerX = visible.x + visible.width / 2;
        const centerY = visible.y + visible.height / 2;
        const width = (visible.width * state.view!.scale) / clamped;
        const height = (visible.height * state.view!.scale) / clamped;
        state.view = { scale: clamped, visible: { x: centerX - width / 2, y: centerY - height / 2, width, height } };
      };
      if (request.kind === 'scale') zoomTo(request.scale);
      else if (request.kind === 'step') zoomTo(state.view.scale * (request.direction === 'in' ? 1.25 : 0.8));
      else {
        const targets = request.kind === 'items' ? state.items.filter(item => request.ids.includes(item.id)) : state.items;
        if (targets.length === 0) return false;
        const minX = Math.min(...targets.map(item => item.x));
        const minY = Math.min(...targets.map(item => item.y));
        const maxX = Math.max(...targets.map(item => item.x + item.width));
        const maxY = Math.max(...targets.map(item => item.y + item.height));
        state.view = { scale: 2, visible: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
      }
      return true;
    },
    getWorkspaceView: () => state.workspaceView,
    setWorkspaceView: ({ viewMode, focusItemId, showSettings, nodeId, map }) => {
      if (state.viewLocked) return 'locked';
      if (nodeId !== undefined && showSettings !== undefined) state.nodeFolds[nodeId] = !showSettings;
      const mode = viewMode ?? (focusItemId && state.workspaceView.mode === 'canvas' ? 'split' : state.workspaceView.mode);
      state.workspaceView = {
        ...state.workspaceView,
        mode,
        requestedMode: mode,
        activePane: focusItemId || mode === 'nodes' ? 'nodes' : mode === 'canvas' ? 'canvas' : state.workspaceView.activePane,
        visiblePanes: mode === 'split' ? ['canvas', 'nodes'] : [mode],
        focusItemId: focusItemId === undefined ? state.workspaceView.focusItemId : focusItemId,
        showSettings: (nodeId === undefined ? showSettings : undefined) ?? state.workspaceView.showSettings,
        map: map ?? state.workspaceView.map,
      };
      return 'ok';
    },
    getNodeView: () => state.nodeView,
    setNodeView: request => {
      if (!state.nodeView) return false;
      state.nodeViewRequests.push(request);
      if (request.kind === 'scale') state.nodeView = { ...state.nodeView, scale: Math.min(2, request.scale) };
      return true;
    },
    getNodeGraph: () => ({ documentVersion: state.documentVersion, nodeIds: state.nodes.map(({ id }) => id), groups: state.nodeGroups }),
    getNodeChain: itemId => state.nodeChains[itemId] ?? [],
    summarizeNode: nodeId => {
      const node = host.describeNode(nodeId);
      if (!node) return null;
      const { prompt: _prompt, text: _text, instruction: _instruction, drafts: _drafts, ports: _ports, settings: _settings, outputs: _outputs, isDraft: _isDraft, displayName: _displayName, ...summary } = node;
      return summary;
    },
    describeNode: nodeId => state.nodes.find(({ id, itemId, resultIds = [] }) => id === nodeId || itemId === nodeId || resultIds.includes(nodeId)) ?? null,
    applyNodeEdit: async edit => {
      state.nodeEdits.push(edit);
      if (state.nodeEditResult) return state.nodeEditResult;
      const editId = `node-edit-${state.nodeEdits.length}`;
      if (edit.action === 'add') {
        const node = fakeNode(`node-${state.nodes.length + 1}`, { prompt: edit.prompt ?? '', isDraft: !edit.prompt });
        state.nodes = [...state.nodes, node];
        return { ok: true, editId, nodeIds: [node.id], applied: [], refused: [] };
      }
      if (edit.action === 'insert_workflow') {
        if (!state.workflows.some(({ id }) => id === edit.workflowId)) return UNKNOWN_WORKFLOW;
        const node = fakeNode(`inserted-${state.nodeEdits.length}`);
        state.nodes = [...state.nodes, node];
        return { ok: true, editId, nodeIds: [node.id], ...(state.unavailableWorkflowModels ? { unavailableIds: [node.id] } : {}) };
      }
      if (edit.action === 'remove') state.nodes = state.nodes.filter(({ id }) => !edit.nodeIds.includes(id));
      const nodeIds = listEditedNodes(edit);
      return { ok: true, editId, nodeIds, applied: [], refused: [] };
    },
    prepareNodeRun: nodeId => {
      const node = host.describeNode(nodeId);
      if (!node) return { ok: false, code: 'unknown_node', message: 'That node id is not in the node view.' };
      if (node.state !== 'ready') return { ok: false, code: node.state === 'running' ? 'already_running' : 'not_ready', message: node.blockedReason ?? 'Already running.' };
      const { inputs, settings, resultIds = [] } = node;
      const prompt = node.instruction ?? node.prompt ?? '';
      return {
        ok: true, nodeId: node.id, modelLabel: node.model?.label ?? '', mode: node.makes ?? 'image', prompt, details: [], resultIds,
        inputIds: inputs.flatMap(({ itemId }) => itemId ?? []), signature: JSON.stringify([prompt, inputs, settings]),
      };
    },
    startNodeRun: async (nodeId, _signature, observer) => {
      state.nodeRuns.push(nodeId);
      if (state.nodeRunOutcome) return state.nodeRunOutcome;
      const isVideo = host.describeNode(nodeId)?.makes === 'video';
      observer.onJobQueued?.(`node-job-${state.nodeRuns.length}`);
      if (isVideo) return new Promise(() => {});
      const itemId = `node-result-${state.nodeRuns.length}`;
      state.items = [...state.items, fakeCanvasItem(itemId)];
      observer.onPlaced?.({ mediaIds: [itemId], mediaType: 'image', modelLabel: 'Image A' });
      return { status: 'placed', itemIds: [itemId] };
    },
    getWorkflows: () => ({
      list: async () => ({ ok: true, workflows: state.workflows }),
      save: async (nodeIds, name = `Workflow ${state.workflows.length + 1}`) => {
        const workflow: AgentWorkflow = { id: `workflow-${state.workflows.length + 1}`, name, nodeCount: nodeIds.length, nodes: { image: nodeIds.length }, groups: [] };
        state.workflows = [workflow, ...state.workflows];
        return { ok: true, workflow };
      },
      rename: async (workflowId, name) => {
        const workflow = state.workflows.find(({ id }) => id === workflowId);
        if (!workflow) return UNKNOWN_WORKFLOW;
        const renamed = { ...workflow, name };
        state.workflows = state.workflows.map(current => (current === workflow ? renamed : current));
        return { ok: true, workflow: renamed };
      },
      remove: async workflowId => {
        const workflow = state.workflows.find(({ id }) => id === workflowId);
        if (!workflow) return UNKNOWN_WORKFLOW;
        state.workflows = state.workflows.filter(current => current !== workflow);
        return { ok: true, workflow };
      },
      exportFile: async workflowId => {
        const workflow = state.workflows.find(({ id }) => id === workflowId);
        return workflow ? { ok: true, fileName: `${workflow.name}.json` } : UNKNOWN_WORKFLOW;
      },
    }),
    dismissCutOffRun: nodeId => {
      const wasShown = state.nodes.some(({ id, lastRunInterrupted }) => id === nodeId && lastRunInterrupted);
      state.nodes = state.nodes.map(({ lastRunInterrupted, ...node }) => (node.id === nodeId || !lastRunInterrupted ? node : { ...node, lastRunInterrupted }));
      return wasShown;
    },
    chooseSaveFolder: async nodeId => (state.nodes.some(({ id, kind }) => id === nodeId && kind === 'autoDownload') ? state.saveFolderChoice : 'unknown_node'),
    saveNodeFiles: nodeId => (state.nodes.some(({ id, kind }) => id === nodeId && kind === 'autoDownload') ? state.saveNowResult : 'unknown_node'),
    areNodesRunning: () => state.nodes.some(({ state: runState }) => runState === 'running' || runState === 'waiting'),
    cancelNodeRun: nodeId => {
      state.nodeRunStops.push(nodeId);
      return state.nodes.some(({ id, makes, state: runState }) => id === nodeId && makes === 'text' && runState === 'running');
    },
    prepareNodeChain: () => state.nodeChain ?? { ok: true, documentVersion: state.documentVersion, steps: [], blocked: [], bypassed: [] },
    startNodeChain: async (request, observer) => {
      state.nodeChainRuns.push(request);
      if (state.nodeChainOutcome) return state.nodeChainOutcome;
      const steps = request.steps.map(({ nodeId }) => ({ nodeId, status: 'done' as const, itemIds: [`${nodeId}-result`] }));
      steps.forEach(({ itemIds }) => {
        state.items = [...state.items, ...itemIds.map(id => fakeCanvasItem(id))];
        observer.onPlaced?.({ mediaIds: itemIds, mediaType: 'image', modelLabel: 'Image A' });
      });
      return { status: 'finished', steps };
    },
    stopNodeChain: () => {
      state.nodeChainStops += 1;
      return state.nodeChain !== null;
    },
    getNodeEditing: () => state.nodeEditing,
    startNodeEditing: request => {
      state.nodeEditRequests.push(request);
      if (state.nodeEditStart !== 'started') return state.nodeEditStart;
      state.nodeEditing = { nodeId: request.nodeId, tool: request.tool, ...(state.nodeEditHidesChat ? { hidesChat: true } : {}) };
      state.workspaceView = { ...state.workspaceView, mode: 'split', requestedMode: 'split', activePane: 'canvas', visiblePanes: ['canvas', 'nodes'] };
      return 'started';
    },
    finishNodeEditing: () => {
      const wasOpen = state.nodeEditing !== null;
      state.nodeEditing = null;
      return wasOpen;
    },
    getViewOptions: () => ({ ...state.viewOptions }),
    setViewOption: (option, enabled) => { state.viewOptions = { ...state.viewOptions, [option]: enabled }; },
    getNegativePrompt: () => ({ ...state.negativePrompt }),
    setNegativePrompt: text => {
      if (!state.negativePrompt.available) return false;
      state.negativePrompt = { ...state.negativePrompt, value: text };
      state.runInputs = { ...state.runInputs, negativePrompt: text };
      return true;
    },
    getSoundCaptionsEnabled: () => state.soundCaptions,
    setSoundCaptionsEnabled: enabled => { state.soundCaptions = enabled; },
    describeTranscription: (id, language) => [{ key: 'Language', value: language ?? 'auto' }, { key: 'Item', value: id }],
    transcribeItem: async (id, { language }) => {
      state.transcribeCalls.push({ id, language });
      if (state.transcribeError) throw new Error(state.transcribeError);
      const transcript: CanvasTranscript = { text: `Speech in ${id}`, language: language ?? 'en', segments: [{ start: 0, end: 1, text: `Speech in ${id}` }], modelId: 'fal-ai/wizper', createdAt: 1 };
      state.items = state.items.map(item => (item.id === id ? { ...item, metadata: { source: 'generated', ...item.metadata, transcript } } : item));
      return { transcript, charged: true, stored: true };
    },
    listStemModels: () => STEM_SEPARATION_MODELS.map(option => ({ id: option.value, label: option.label })),
    resolveStemModelId: (modelId: string): StemSeparationModelId | null => {
      if (isStemSeparationModelId(modelId)) return modelId;
      return STEM_SEPARATION_MODELS.find(option => option.label.toLowerCase() === modelId.trim().toLowerCase())?.value ?? null;
    },
    describeStemSeparation: (id, settings) => ({
      modelLabel: getStemSeparationModelLabel(settings.modelId),
      details: [{ key: 'Format', value: settings.outputFormat.toUpperCase() }, { key: 'Item', value: id }],
    }),
    separateStems: async (id, { settings, prompt }) => {
      state.stemSeparationCalls.push({ id, settings, prompt });
      if (state.stemSeparationError) throw new Error(state.stemSeparationError);
      const modelLabel = getStemSeparationModelLabel(settings.modelId);
      const stems = [
        { id: `${id}-stem-1`, label: 'Vocals', type: 'vocals', description: 'Lead vocals', durationSeconds: 10 },
        { id: `${id}-stem-2`, label: 'BGM', type: 'bgm', description: 'Background music', durationSeconds: 10 },
      ];
      state.items = [
        ...state.items,
        ...stems.map(stem => fakeCanvasItem(stem.id, {
          mediaType: 'audio',
          metadata: { source: 'derived', modelLabel, audioStem: { label: stem.label, type: stem.type, description: stem.description } },
        })),
      ];
      return { modelId: settings.modelId, modelLabel, stems };
    },
  };
  const finishJob = (jobId: string, mediaIds: string[]) => {
    state.placements[jobId] = mediaIds;
    updateJob(jobId, 'COMPLETED');
  };
  const editCanvas = (items: CanvasImage[]) => {
    state.items = items;
    notifyCanvas();
  };
  return { host, state, finishJob, editCanvas };
};

export const createToolContext = (host: CanvasAgentHost, decide: ApprovalDecision | ((summary: ApprovalSummary) => Promise<ApprovalDecision>) = 'approved') => {
  const approvals: ApprovalSummary[] = [];
  const context: AgentToolContext = {
    host,
    toolCallId: 'call-1',
    csv: createCsvAttachmentStore(),
    requestApproval: async summary => {
      approvals.push(summary);
      return typeof decide === 'function' ? decide(summary) : decide;
    },
  };
  return { context, approvals };
};
