import type { WritingProvider } from './writingModels';
import type { ApprovalBlock, ApprovalDetail, ApprovalStep } from './transcriptTypes';
import type { GraphNodeView, NodeOrigin } from '../nodeGraph/deriveGraph';
import type { NodePortTypeLimits } from '../nodeGraph/ports';
import type { DrawingKind, ImageToolKind, MediaToolKind, NodeInputPortId, NodePortType } from '../nodeGraph/types';
import type { NodeChipKind } from '../nodeGraph/nodeChips';
import type { NodeEditPurpose } from '../nodeGraph/editTargets';
import type { EditStart } from '../../hooks/useNodeEditSession';
import type { ChainStart } from '../../hooks/useNodeChainRunner';
import type { NodeRunOutcome } from '../../hooks/useNodeRunner';
import type { FluxBatchResultRow } from '../fluxBatchService';
import type { ItemThumbnail } from './thumbnails';
import type { NotePlace } from '../nodeGraph/notePins';
import type { ApiProviderId, CanvasImage, CanvasMediaType, CanvasNote, CanvasRect, CanvasTranscript, FalQueueJob, FluxImageBoundingBox, Path, Point } from '../../types';
import type { MentionEdit } from '../../hooks/useCanvasHistory';
import type { SeedanceFinalResolution } from '../seedanceDraft/draft';
import type { GenerationRunObserver } from '../../hooks/useGeneration';
import type { DebugLogEntry } from '../debugLog';
import type { HappyWanSettings } from '../happyWanConfig';
import type { FramePosition } from '../videoFrame';
import type { VideoFrameRole } from '../../utils/videoFrameRoles';
import type { LastFrameOutcome } from '../../hooks/useSeedanceDraftFinalization';
import type { SeparateItemStems } from '../../hooks/useStemSeparation';
import type { StemSeparationModelId, StemSeparationSettings } from '../stemSeparationConfig';

export const AGENT_PANELS = ['notes', 'queue', 'backups', 'debug_log', 'manage_keys', 'app_icon', 'jimeng_setup', 'storage', 'about'] as const;
export type AgentPanel = typeof AGENT_PANELS[number];

export const AGENT_DRAWING_TOOLS = ['SELECTION', 'FREE_SELECTION', 'PAN', 'NOTE', 'BOUNDING_BOXES', 'BRUSH', 'ERASE'] as const;
export type AgentDrawingTool = typeof AGENT_DRAWING_TOOLS[number];
export type AgentAppMode = 'CANVAS' | 'ANNOTATE';

export type AgentDrawingState = {
  appMode: AgentAppMode;
  canAnnotate: boolean;
  tool: string;
  tools: string[];
  brushSize: number;
  eraserSize: number;
  brushColor: string;
};

export type AgentDrawingChange = {
  appMode?: AgentAppMode;
  tool?: AgentDrawingTool;
  brushSize?: number;
  eraserSize?: number;
  brushColor?: string;
};

export type AgentChromeState = {
  panels: Record<AgentPanel, boolean>;
  availablePanels: AgentPanel[];
  blockingPanels: AgentPanel[];
  presentation: boolean;
  language: string;
  languages: Array<{ id: string; name: string }>;
  canSetLanguage: boolean;
  drawing: AgentDrawingState;
};

export type AgentFileState = {
  fileName: string | null;
  savesToFile: boolean;
  autosave: boolean;
};

export type AgentBackupSummary = import('../backupSelection').BackupSelection;

export type AgentExportOutcome =
  | { status: 'exported'; fileName: string; via: 'dialog' | 'download'; savesToFile: boolean }
  | { status: 'cancelled' }
  | { status: 'failed'; message?: string };

export type AgentSaveOutcome = { status: 'saved'; savedTo: 'file_and_backups' | 'file_only' | 'backups_only' } | { status: 'no_target' | 'failed' };

export type AgentReplaceRequest = { source: 'backup'; backupId: string } | { source: 'file' } | { source: 'empty' };

export type AgentReplaceOutcome =
  | { status: 'replaced'; fileName: string }
  | { status: 'closed'; fileName: string | null }
  | { status: 'cancelled' | 'needs_user_click' | 'unavailable' | 'not_found' | 'nothing_open' | 'exporting' };

export type AgentSafetyCopyOutcome = 'saved' | 'skipped_empty' | 'skipped_unchanged';

export type AgentBeforeReplace = (fileName: string) => Promise<void>;

export type AgentFiles = {
  state: AgentFileState;
  saveNow: () => Promise<AgentSaveOutcome>;
  exportSnapshot: () => Promise<AgentExportOutcome>;
  setAutosave: (enabled: boolean) => void;
  listBackups: () => Promise<AgentBackupSummary[]>;
  deleteBackups: (backups: readonly AgentBackupSummary[]) => Promise<import('../backupSelection').BackupDeletion>;
  saveSafetyBackup: (keepIds: readonly string[]) => Promise<AgentSafetyCopyOutcome>;
  replaceCanvas: (request: AgentReplaceRequest, beforeReplace: AgentBeforeReplace, assertUnchanged: () => void) => Promise<AgentReplaceOutcome>;
  isImporting: () => boolean;
  getContentToken: () => unknown;
  isCanvasEmpty: () => boolean;
  pickerNeedsClick: () => boolean;
};

export type AgentChrome = {
  state: AgentChromeState;
  setPanelOpen: (panel: AgentPanel, open: boolean) => void;
  setPresentationMode: (enabled: boolean) => void;
  setLanguage: (language: string) => Promise<boolean>;
  setDrawing: (change: AgentDrawingChange) => void;
};
import type { MapState, WorkspaceMode, WorkspacePane } from '../../utils/workspaceLayout';
import type { CameraSettingsSelection } from '../../utils/cameraSettings';
import type { AutoDownloads } from '../../hooks/useAutoDownloads';
import type { CanvasDownloadOutcome } from '../../hooks/useCanvasMediaActions';

export type AgentMode = 'image' | 'video';
export type AgentOutput = AgentMode | 'audio' | 'text';
export type AgentToolKind = ImageToolKind | MediaToolKind | 'transcribe' | 'separateStems';

export type AgentSelectionRoles = {
  selectedIds: string[];
  primaryId: string | null;
  referenceIds: string[];
  tailFrameId: string | null;
  elementIds: string[];
  sourceVideoId: string | null;
  sourceAudioId: string | null;
};

export type AgentOption = { value: string; label: string; disabled?: true };

export type AgentSettingsControl = {
  id: string;
  label: string;
  value: string;
  options: AgentOption[];
  disabled: boolean;
  accepts?: string;
  min?: number;
  max?: number;
  itemId?: string;
  problem?: string;
};

export type CanvasAgentSnapshot = {
  documentVersion: number;
  items: readonly CanvasImage[];
  prompt: string;
  provider: ApiProviderId;
  mode: AgentMode;
  imageModelId: string;
  videoModelId: string;
  selectedModelId: string;
  settings: AgentSettingsControl[];
  selection: AgentSelectionRoles;
  jobs: readonly FalQueueJob[];
  generation: { ready: boolean; blockedReason?: string; happyWanAction?: HappyWanSettings['action'] };
};

export type AgentRedoOutcome = 'redone' | 'nothing_to_redo' | 'canvas_changed';

export type AgentView = { scale: number; visible: CanvasRect };

export type AgentViewRequest =
  | { kind: 'items'; ids: readonly string[] }
  | { kind: 'fit' }
  | { kind: 'step'; direction: 'in' | 'out' }
  | { kind: 'scale'; scale: number };

export type AgentWorkspaceView = {
  mode: WorkspaceMode;
  requestedMode: WorkspaceMode;
  differsBecause?: 'no_room' | 'presentation';
  activePane: WorkspacePane;
  visiblePanes: WorkspacePane[];
  selectedNodeIds: string[];
  selectedNodeItemIds: string[];
  focusItemId: string | null;
  showSettings: boolean;
  map: MapState;
};

export type AgentWorkspaceChange = { viewMode?: WorkspaceMode; focusItemId?: string | null; showSettings?: boolean; nodeId?: string; map?: MapState };

export type AgentNodeView = {
  scale: number;
  totalNodes: number;
  nodes: Array<{ id: string; kind: string; itemIds: string[] }>;
};

export type AgentNodeWire = {
  port: NodeInputPortId;
  from: string;
  itemId?: string;
  pinned?: true;
  missing?: true;
  passedFrom?: string;
  nothingPassed?: true;
};

export type AgentNodeState = 'ready' | 'blocked' | 'running' | 'waiting';

export type AgentGroupColor = 'blue' | 'purple' | 'amber' | 'gray';

export type AgentNodeGroup = { id: string; title: string; color: AgentGroupColor; nodeIds: string[] };

export type AgentNodeDrawing = { kind: DrawingKind; count: number; drawnOnItemId?: string; unused?: true };

export type AgentDrawingMismatch = {
  code: 'drawing_mismatch' | 'drawing_without_source';
  drawings: readonly DrawingKind[];
  currentImageId?: string;
  choices: Array<{ choice: string; how: string }>;
};

export type AgentNodeSummary = {
  id: string;
  kind: GraphNodeView['kind'];
  name: string;
  title?: string;
  origin: NodeOrigin;
  tool?: AgentToolKind;
  free?: true;
  makes?: AgentOutput;
  outputSize?: string;
  pickedDraft?: number;
  model?: { id: string; label: string };
  itemId?: string;
  mediaType?: CanvasMediaType;
  promptPreview?: string;
  promptFrom?: string;
  inputs: AgentNodeWire[];
  unusedInputs: AgentNodeWire[];
  resultCount?: number;
  resultIds?: string[];
  pickedItemId?: string;
  state?: AgentNodeState;
  blockedReason?: string;
  drawings?: AgentNodeDrawing[];
  camera?: CameraSettingsSelection & { unused?: true };
  drawingMismatch?: AgentDrawingMismatch;
  lastError?: string;
  lastRunInterrupted?: true;
  stale?: true;
  bypassed?: true;
  autoDownload?: { folder: string | null; savedSinceOpened: number; waiting?: number; lastFile?: string; problem?: string; neverSavesNewResultsOf?: string[] };
  groupId?: string;
  position: Point;
};

export type AgentNodePort = { id: NodeInputPortId; accepts: readonly NodePortType[]; max: number; maxByType?: NodePortTypeLimits; used: number; required?: true };

export type AgentTextDraft = { draft: number; preview: string; edited?: true; picked?: true };

export type AgentNodeDetail = AgentNodeSummary & {
  displayName: string;
  prompt?: string;
  ownPrompt?: string;
  text?: string;
  instruction?: string;
  drafts?: AgentTextDraft[];
  negativePrompt?: string;
  secondPrompt?: string;
  ports: AgentNodePort[];
  settings: AgentSettingsControl[];
  notes?: string[];
  canUse?: NodeChipKind[];
  outputs: Array<{ to: string; port: NodeInputPortId; itemId?: string }>;
  isDraft: boolean;
};

export type AgentNodeGraph = { documentVersion: number; nodeIds: string[]; groups: AgentNodeGroup[] };

export type AgentNodeChanges = {
  title?: string;
  prompt?: string;
  negativePrompt?: string;
  secondPrompt?: string;
  modelId?: string;
  settings?: Array<{ control: string; value: string }>;
  pickedItemId?: string;
  text?: string;
  instruction?: string;
  draft?: number;
  clear?: NodeChipKind[];
  moveDrawings?: boolean;
  useCanvasStrokes?: boolean;
  camera?: Partial<CameraSettingsSelection> | null;
};

export type AgentNodeEdit =
  | ({ action: 'add'; kind: AgentMode | 'text' | 'aiText' | 'autoDownload'; from?: string; alsoFrom?: string[]; pinItemId?: string; port?: NodeInputPortId } & Omit<AgentNodeChanges, 'pickedItemId'>)
  | ({ action: 'add'; kind: 'tool'; tool: AgentToolKind; from?: string; alsoFrom?: string[]; pinItemId?: string; port?: NodeInputPortId } & Omit<AgentNodeChanges, 'pickedItemId'>)
  | { action: 'connect'; from: string; alsoFrom?: string[]; to: string; port?: NodeInputPortId; pinItemId?: string }
  | { action: 'disconnect'; to: string; from?: string; port?: NodeInputPortId; pinItemId?: string }
  | { action: 'reorder'; to: string; position: number; from?: string; port?: NodeInputPortId; pinItemId?: string }
  | { action: 'duplicate'; nodeId: string }
  | ({ action: 'set'; nodeId: string; port?: NodeInputPortId } & AgentNodeChanges)
  | { action: 'move'; positions: Array<{ nodeId: string; x: number; y: number }> }
  | { action: 'tidy'; nodeIds?: string[] }
  | { action: 'remove'; nodeIds: string[] }
  | { action: 'group'; nodeIds: string[]; title?: string; color?: AgentGroupColor }
  | { action: 'update_group'; groupId: string; title?: string; color?: AgentGroupColor }
  | { action: 'ungroup'; groupId: string }
  | { action: 'bypass' | 'unbypass'; nodeIds?: string[]; groupId?: string }
  | { action: 'insert_workflow'; workflowId: string };

export type AgentPortMode = { control: string; value: string; label: string; dropsInputs?: true };

export type AgentNodeRefusal = {
  field: keyof AgentNodeChanges | 'port' | 'pinItemId';
  reason: string;
  kind?: NodeChipKind;
  itemIds?: string[];
  modes?: AgentPortMode[];
  control?: string;
  value?: string;
  allowed?: string[];
  available?: string[];
  needs?: { control: string; value: string };
  min?: number;
  max?: number;
  now?: string;
};

export type AgentNodeApplied = {
  field: keyof AgentNodeChanges | 'port';
  value?: string;
  control?: string;
  label?: string;
  neededForPort?: NodeInputPortId;
  kind?: NodeChipKind;
  count?: number;
  leftOut?: number;
};

export type AgentNodeProblem = { ok: false; code: string; message: string; details?: Record<string, unknown> };

export type AgentLeftOutSource = { from: string; reason: string; message: string };

export type AgentNodeEditOutcome = {
  ok: true;
  nodeIds: string[];
  applied?: AgentNodeApplied[];
  refused?: AgentNodeRefusal[];
  port?: NodeInputPortId;
  connected?: Array<{ from: string; port: NodeInputPortId }>;
  notConnected?: AgentLeftOutSource[];
  replaced?: AgentNodeWire[];
  disconnected?: AgentNodeWire[];
  skippedIds?: string[];
  groupId?: string;
  unavailableIds?: string[];
};

export type PreparedNodeEdit<Outcome = AgentNodeEditOutcome> = { ok: true; commit: () => Outcome | AgentNodeProblem } | AgentNodeProblem;

export type AgentNodeEditResult = (AgentNodeEditOutcome & { editId: string | null }) | AgentNodeProblem;

export type AgentNodeRun = {
  ok: true;
  nodeId: string;
  modelLabel: string;
  mode: AgentOutput;
  free?: true;
  prompt: string;
  inputIds: string[];
  details: ApprovalDetail[];
  signature: string;
  resultIds: string[];
} | AgentNodeProblem;

export type AgentChainScope = { kind: 'upstream' | 'freeUpstream'; nodeId: string } | { kind: 'nodes'; nodeIds: readonly string[] } | { kind: 'all' } | { kind: 'group'; groupId: string };

export type AgentChainStep = ApprovalStep & { nodeId: string; needs: string[]; signature: string; mode: AgentOutput };

export type AgentNodeChain = {
  ok: true;
  documentVersion: number;
  steps: AgentChainStep[];
  blocked: Array<ApprovalBlock & { nodeId: string; message: string }>;
  bypassed: Array<{ nodeId: string; name: string }>;
} | AgentNodeProblem;

export type AgentChainRequest = { documentVersion: number; steps: ReadonlyArray<Pick<AgentChainStep, 'nodeId' | 'needs' | 'signature'>> };

export type AgentWorkflow = { id: string; name: string; nodeCount: number; nodes: Record<string, number>; groups: string[] };

export type AgentWorkflowResult = { ok: true; workflow: AgentWorkflow } | AgentNodeProblem;

export type AgentWorkflows = {
  list: () => Promise<{ ok: true; workflows: AgentWorkflow[]; setAsideFile?: string } | AgentNodeProblem>;
  save: (nodeIds: readonly string[], name: string | undefined) => Promise<AgentWorkflowResult>;
  rename: (workflowId: string, name: string) => Promise<AgentWorkflowResult>;
  remove: (workflowId: string) => Promise<AgentWorkflowResult>;
  exportFile: (workflowId: string) => Promise<{ ok: true; fileName: string } | AgentNodeProblem>;
};

export type AgentNodes = {
  getWorkflows: () => AgentWorkflows;
  read: () => AgentNodeGraph;
  chain: (itemId: string) => string[];
  summarize: (nodeId: string) => AgentNodeSummary | null;
  describe: (nodeId: string) => AgentNodeDetail | null;
  prepareEdit: (edit: AgentNodeEdit) => Promise<PreparedNodeEdit<AgentNodeEditOutcome & { changed: boolean }>>;
  show: (nodeIds: readonly string[]) => void;
  placeNote: (nodeId: string, notes: readonly CanvasNote[]) => NotePlace | null;
  findNoteNode: (note: CanvasNote) => string | null;
  chooseSaveFolder: AutoDownloads['chooseFolder'];
  saveNow: AutoDownloads['saveNow'];
  prepareRun: (nodeId: string) => AgentNodeRun;
  startRun: (nodeId: string, signature: string, observer: GenerationRunObserver) => Promise<NodeRunOutcome>;
  cancelRun: (nodeId: string) => boolean;
  dismissCutOffRun: (nodeId: string) => boolean;
  isRunning: () => boolean;
  prepareChain: (scope: AgentChainScope) => AgentNodeChain;
  startChain: (request: AgentChainRequest, createObserver: () => GenerationRunObserver) => Promise<ChainStart>;
  stopChain: () => boolean;
};

export type AgentNodeEditing = { nodeId: string; tool: NodeEditPurpose; hidesChat?: true };

export type AgentNodeEditRequest = { nodeId: string; tool: NodeEditPurpose; itemId?: string; clears?: readonly DrawingKind[] };

export type AgentWorkspace = {
  nodes: AgentNodes;
  getView: () => AgentWorkspaceView;
  setView: (change: AgentWorkspaceChange) => 'ok' | 'locked';
  getNodeView: () => AgentNodeView | null;
  setNodeView: (request: AgentViewRequest) => boolean;
  selectItems: (ids: readonly string[]) => void;
};

export const AGENT_VIEW_OPTIONS = ['metadataOverlay', 'fileNames', 'trackpadMode', 'zoomBadge'] as const;

export type AgentViewOption = typeof AGENT_VIEW_OPTIONS[number];


export type AgentDebugLogView = { search: string; mediaOnly: boolean };

export type AgentBoundingBoxes = { available: boolean; aspectRatio: string; regions: readonly FluxImageBoundingBox[] };

export type AgentItemPreview = { mediaType: CanvasMediaType; src: string };

export type AgentPlayback = { playing: boolean; atSeconds: number; durationSeconds: number | null };

export type CanvasAgentHost = ReturnType<typeof import('./svgLayerActions').svgLayerActions> & {
  getSnapshot: () => CanvasAgentSnapshot;
  getModelOptions: (mode: AgentMode) => AgentOption[];
  listWritingModels: (provider: WritingProvider, signal?: AbortSignal) => Promise<{ models: { id: string; label: string; default?: boolean }[]; message?: string }>;
  setPrompt: (text: string) => void;
  select: (ids: string[]) => void;
  setMode: (mode: AgentMode) => void;
  setModel: (modelId: string) => void;
  describeModel: (modelId: string | undefined, label: string | undefined) => string | undefined;
  modelNamesHidden: () => boolean;
  setControl: (controlId: string, value: string) => boolean;
  waitForRender: () => Promise<void>;
  runGeneration: (observer: GenerationRunObserver) => Promise<void>;
  removeItems: (ids: string[]) => void;
  getItemPreview: (id: string) => AgentItemPreview | null;
  getItemThumbnail: (id: string, options?: { grid?: boolean }) => ItemThumbnail | null;
  getRunInputsSignature: () => string;
  getItemsSignature: (ids: readonly string[]) => string;
  getSettingsDisplay: () => ApprovalDetail[];
  loadItemSettings: (id: string) => 'loaded' | 'unavailable' | 'no_saved_settings';
  setLastFrame: (id: string | null) => void;
  retryJob: (jobId: string, observer: GenerationRunObserver) => Promise<boolean>;
  getJob: (jobId: string) => FalQueueJob | undefined;
  isAwaitingPlacement: (jobId: string) => boolean;
  getPlacedMediaIds: (jobId: string) => string[];
  subscribeJobs: (listener: () => void) => () => void;
  applyCanvasEdit: (edit: CanvasEdit) => Promise<string | null>;
  canUndoEdit: (editId: string) => boolean;
  undoEdit: (editId: string, source?: 'agent' | 'user') => boolean;
  redoEdit: () => AgentRedoOutcome;
  isCanvasBusy: () => boolean;
  prepareDuplicates: (ids: readonly string[]) => Promise<Array<CanvasImage | null>>;
  prepareCrop: (id: string, rect: CanvasRect) => Promise<{ image: CanvasImage; asCopy: boolean }>;
  prepareResize: (id: string, width: number, height: number) => Promise<CanvasImage | null>;
  prepareVideoFrame: (id: string, position: FramePosition) => Promise<{ image: CanvasImage; atSeconds: number }>;
  getVideoFrameRoles: () => readonly VideoFrameRole[];
  assignVideoFrame: (role: VideoFrameRole, image: CanvasImage, videoId: string) => boolean;
  removeVideoFrame: (role: VideoFrameRole, id: string) => boolean;
  downloadFrame: (image: CanvasImage) => Promise<void>;
  downloadVideoTrim: (id: string, start: number, end: number, signal: AbortSignal) => Promise<string>;
  retryLastFrame: (id: string) => Promise<LastFrameOutcome>;
  getPlayback: (id: string) => AgentPlayback | null;
  setPlaying: (id: string, playing: boolean) => Promise<boolean>;
  seekMedia: (id: string, seconds: number) => Promise<number | null>;
  getNotes: () => readonly CanvasNote[];
  nextNoteLabel: () => number;
  getNodeNotePlace: (nodeId: string) => NotePlace | null;
  findNoteNode: (note: CanvasNote) => string | null;
  showNote: (id: string) => void;
  getStrokeCount: () => number;
  getStrokes: () => readonly Path[];
  modelTakesStrokes: (modelId: string) => boolean;
  getBoundingBoxes: () => AgentBoundingBoxes;
  getCameraSettings: () => { available: boolean; selection: CameraSettingsSelection; promptPrefix: string };
  setCameraSettings: (selection: CameraSettingsSelection) => void;
  downloadItems: (ids: readonly string[]) => Promise<CanvasDownloadOutcome>;
  openUploadPicker: () => 'opened' | 'needs_user_click';
  historyMoveLanded: () => boolean;
  forgetRedo: () => void;
  getLastEditId: () => string | null;
  subscribeCanvas: (listener: () => void) => () => void;
  rerunItem: (id: string, observer: GenerationRunObserver) => Promise<void>;
  getSavedRunFallbackSignature: () => string;
  prepareBackgroundRemoval: (id: string) => Promise<{ image: CanvasImage; asCopy: boolean }>;
  getLayerizeState: () => { sourceId: string | null; modelIds: string[] };
  layerize: (observer: GenerationRunObserver) => Promise<void>;
  renderSeedanceDraft: (id: string, resolution: SeedanceFinalResolution, observer: GenerationRunObserver) => Promise<void>;
  dismissJob: (jobId: string) => Promise<boolean>;
  getBatchCapabilities: () => { batches: boolean; pickCsv: boolean };
  placeBatchImage: (batchId: string, row: FluxBatchResultRow) => Promise<boolean>;
  manageStorage: typeof import('../storage').manageStorage;
  getDebugLogEntries: () => readonly DebugLogEntry[];
  openDebugLog: (view: AgentDebugLogView) => void;
  getChromeState: () => AgentChromeState;
  setPanelOpen: (panel: AgentPanel, open: boolean) => 'ok' | 'unavailable';
  setPresentationMode: (enabled: boolean) => void;
  setLanguage: (language: string) => Promise<'ok' | 'unavailable' | 'failed'>;
  setDrawing: (change: AgentDrawingChange) => void;
  getFileState: () => AgentFileState;
  saveSnapshotNow: () => Promise<AgentSaveOutcome>;
  exportSnapshot: () => Promise<AgentExportOutcome>;
  setAutosave: (enabled: boolean) => void;
  listBackups: () => Promise<AgentBackupSummary[]>;
  deleteBackups: (backups: readonly AgentBackupSummary[]) => Promise<import('../backupSelection').BackupDeletion>;
  saveSafetyBackup: (keepIds: readonly string[]) => Promise<AgentSafetyCopyOutcome>;
  replaceCanvas: (request: AgentReplaceRequest, beforeReplace: AgentBeforeReplace, assertUnchanged: () => void) => Promise<AgentReplaceOutcome>;
  isFileOperationBusy: () => boolean;
  getCanvasStateToken: () => unknown;
  isCanvasEmpty: () => boolean;
  canvasFilePickerNeedsClick: () => boolean;
  clearDebugLog: () => void;
  getView: () => AgentView | null;
  setView: (request: AgentViewRequest) => boolean;
  getWorkspaceView: () => AgentWorkspaceView;
  setWorkspaceView: (change: AgentWorkspaceChange) => 'ok' | 'locked';
  getNodeView: () => AgentNodeView | null;
  setNodeView: (request: AgentViewRequest) => boolean;
  getNodeGraph: () => AgentNodeGraph;
  getNodeChain: (itemId: string) => string[];
  summarizeNode: (nodeId: string) => AgentNodeSummary | null;
  describeNode: (nodeId: string) => AgentNodeDetail | null;
  applyNodeEdit: (edit: AgentNodeEdit, signal?: AbortSignal) => Promise<AgentNodeEditResult>;
  prepareNodeRun: (nodeId: string) => AgentNodeRun;
  startNodeRun: (nodeId: string, signature: string, observer: GenerationRunObserver) => Promise<NodeRunOutcome>;
  cancelNodeRun: (nodeId: string) => boolean;
  dismissCutOffRun: (nodeId: string) => boolean;
  areNodesRunning: () => boolean;
  getWorkflows: () => AgentWorkflows | null;
  prepareNodeChain: (scope: AgentChainScope) => AgentNodeChain;
  startNodeChain: (request: AgentChainRequest, observer: GenerationRunObserver) => Promise<ChainStart>;
  stopNodeChain: () => boolean;
  chooseSaveFolder: AutoDownloads['chooseFolder'];
  saveNodeFiles: AutoDownloads['saveNow'];
  getNodeEditing: () => AgentNodeEditing | null;
  startNodeEditing: (request: AgentNodeEditRequest) => EditStart;
  finishNodeEditing: () => boolean;
  getViewOptions: () => Record<AgentViewOption, boolean>;
  setViewOption: (option: AgentViewOption, enabled: boolean) => void;
  getNegativePrompt: () => { available: boolean; value: string };
  setNegativePrompt: (text: string) => boolean;
  getSoundCaptionsEnabled: () => boolean;
  setSoundCaptionsEnabled: (enabled: boolean) => void;
  describeTranscription: (id: string, language: string | null) => ApprovalDetail[];
  transcribeItem: (id: string, options: { language: string | null }) => Promise<{ transcript: CanvasTranscript; charged: boolean; stored: boolean }>;
  listStemModels: () => Array<{ id: string; label: string }>;
  resolveStemModelId: (modelId: string) => StemSeparationModelId | null;
  describeStemSeparation: (id: string, settings: StemSeparationSettings, prompt?: string) => { modelLabel: string; details: ApprovalDetail[] };
  separateStems: SeparateItemStems;
};

export type CanvasEdit =
  | { kind: 'move'; positions: ReadonlyMap<string, { x: number; y: number }> }
  | { kind: 'delete'; ids: string[] }
  | { kind: 'images'; update: (images: readonly CanvasImage[]) => CanvasImage[]; copies?: ReadonlyMap<string, readonly string[]> }
  | { kind: 'notes'; update: (notes: readonly CanvasNote[]) => CanvasNote[] }
  | { kind: 'clearStrokes' }
  | { kind: 'addStrokes'; paths: readonly Path[] }
  | { kind: 'boundingBoxes'; update: (regions: readonly FluxImageBoundingBox[]) => readonly FluxImageBoundingBox[]; mentions?: MentionEdit };
