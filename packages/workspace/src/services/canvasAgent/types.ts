import type { ApprovalDetail } from './transcriptTypes';
import type { FluxBatchResultRow } from '../fluxBatchService';
import type { ItemThumbnail } from './thumbnails';
import type { ApiProviderId, CanvasImage, CanvasMediaType, CanvasNote, CanvasRect, CanvasTranscript, CanvasVideoPromptBar, FalQueueJob, FluxImageBoundingBox, GenerationInputs, Path, VideoPromptAreaMembership } from '../../types';
import type { MentionEdit } from '../../hooks/useCanvasHistory';
import type { VideoAreaState } from '../../utils/videoPromptAreaEdits';
import type { NewVideoPromptBarDefaults } from '../../utils/videoPromptBarDefaults';
import type { SeedanceFinalResolution } from '../seedanceDraft/draft';
import type { GenerationRunObserver } from '../../hooks/useGeneration';
import type { DebugLogEntry } from '../debugLog';
import type { HappyWanSettings } from '../happyWanConfig';
import type { FramePosition } from '../videoFrame';
import type { VideoFrameRole } from '../../utils/videoFrameRoles';
import type { LastFrameOutcome } from '../../hooks/useSeedanceDraftFinalization';

export const AGENT_PANELS = ['notes', 'queue', 'backups', 'debug_log', 'manage_keys', 'app_icon', 'jimeng_setup'] as const;
export type AgentPanel = typeof AGENT_PANELS[number];

export const AGENT_DRAWING_TOOLS = ['SELECTION', 'FREE_SELECTION', 'PAN', 'NOTE', 'VIDEO_PROMPT_AREA', 'BOUNDING_BOXES', 'BRUSH', 'ERASE'] as const;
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

export type AgentBackupSummary = {
  id: string;
  fileName: string;
  updatedAt: number;
  size: number;
  kind?: 'safety';
};

export type AgentExportOutcome =
  | { status: 'exported'; fileName: string; via: 'dialog' | 'download'; savesToFile: boolean }
  | { status: 'cancelled' }
  | { status: 'failed'; message?: string };

export type AgentSaveOutcome = { status: 'saved'; savedTo: 'file_and_backups' | 'file_only' | 'backups_only' } | { status: 'no_target' | 'failed' };

export type AgentReplaceRequest = { source: 'backup'; backupId: string } | { source: 'file' };

export type AgentReplaceOutcome =
  | { status: 'replaced'; fileName: string }
  | { status: 'cancelled' | 'needs_user_click' | 'unavailable' | 'not_found' };

export type AgentSafetyCopyOutcome = 'saved' | 'skipped_empty' | 'skipped_unchanged';

export type AgentBeforeReplace = (fileName: string) => Promise<void>;

export type AgentFiles = {
  state: AgentFileState;
  saveNow: () => Promise<AgentSaveOutcome>;
  exportSnapshot: () => Promise<AgentExportOutcome>;
  setAutosave: (enabled: boolean) => void;
  listBackups: () => Promise<AgentBackupSummary[]>;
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
import type { CameraSettingsSelection } from '../../utils/cameraSettings';
import type { CanvasDownloadOutcome } from '../../hooks/useCanvasMediaActions';

export type AgentMode = 'image' | 'video';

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

export const AGENT_VIEW_OPTIONS = ['metadataOverlay', 'fileNames', 'trackpadMode', 'zoomBadge'] as const;

export type AgentViewOption = typeof AGENT_VIEW_OPTIONS[number];

export type AgentPromptArea = CanvasRect & { id: string; memberIds?: readonly string[] };

export type AgentDebugLogView = { search: string; mediaOnly: boolean };

export type AgentBoundingBoxes = { available: boolean; aspectRatio: string; regions: readonly FluxImageBoundingBox[] };

export type AgentItemPreview = { mediaType: CanvasMediaType; src: string };

export type AgentPlayback = { playing: boolean; atSeconds: number; durationSeconds: number | null };

export type CanvasAgentHost = ReturnType<typeof import('./svgLayerActions').svgLayerActions> & {
  getSnapshot: () => CanvasAgentSnapshot;
  getModelOptions: (mode: AgentMode) => AgentOption[];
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
  getVideoPromptAreas: () => AgentPromptArea[];
  getVideoAreaState: () => VideoAreaSnapshot;
  newVideoBarDefaults: () => NewVideoPromptBarDefaults;
  getVideoBarModelOptions: () => AgentOption[];
  setVideoBarModel: (bar: CanvasVideoPromptBar, agentModelId: string) => CanvasVideoPromptBar | null;
  describeVideoBar: (bar: CanvasVideoPromptBar) => VideoBarDescription;
  setVideoBarSetting: (bar: CanvasVideoPromptBar, controlId: string, value: string) => VideoBarSettingOutcome;
  prepareVideoBarRun: (barId: string) => VideoBarRun;
  rerunItem: (id: string, observer: GenerationRunObserver) => Promise<void>;
  getSavedRunFallbackSignature: () => string;
  prepareBackgroundRemoval: (id: string) => Promise<{ image: CanvasImage; asCopy: boolean }>;
  getLayerizeState: () => { sourceId: string | null; modelIds: string[] };
  layerize: (observer: GenerationRunObserver) => Promise<void>;
  renderSeedanceDraft: (id: string, resolution: SeedanceFinalResolution, observer: GenerationRunObserver) => Promise<void>;
  submitVideoBarRun: (inputs: GenerationInputs, observer: GenerationRunObserver) => Promise<unknown>;
  dismissJobs: (jobIds: string[]) => void;
  getBatchCapabilities: () => { batches: boolean; pickCsv: boolean };
  placeBatchImage: (batchId: string, row: FluxBatchResultRow) => Promise<boolean>;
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
  saveSafetyBackup: (keepIds: readonly string[]) => Promise<AgentSafetyCopyOutcome>;
  replaceCanvas: (request: AgentReplaceRequest, beforeReplace: AgentBeforeReplace, assertUnchanged: () => void) => Promise<AgentReplaceOutcome>;
  isFileOperationBusy: () => boolean;
  getCanvasStateToken: () => unknown;
  isCanvasEmpty: () => boolean;
  canvasFilePickerNeedsClick: () => boolean;
  clearDebugLog: () => void;
  getView: () => AgentView | null;
  setView: (request: AgentViewRequest) => boolean;
  getViewOptions: () => Record<AgentViewOption, boolean>;
  setViewOption: (option: AgentViewOption, enabled: boolean) => void;
  getNegativePrompt: () => { available: boolean; value: string };
  setNegativePrompt: (text: string) => boolean;
  getSoundCaptionsEnabled: () => boolean;
  setSoundCaptionsEnabled: (enabled: boolean) => void;
  describeTranscription: (id: string, language: string | null) => ApprovalDetail[];
  transcribeItem: (id: string, options: { language: string | null }) => Promise<{ transcript: CanvasTranscript; charged: boolean; stored: boolean }>;
};

export type CanvasEdit =
  | { kind: 'move'; positions: ReadonlyMap<string, { x: number; y: number }> }
  | { kind: 'delete'; ids: string[] }
  | { kind: 'images'; update: (images: readonly CanvasImage[]) => CanvasImage[] }
  | { kind: 'notes'; update: (notes: readonly CanvasNote[]) => CanvasNote[] }
  | { kind: 'clearStrokes' }
  | { kind: 'addStrokes'; paths: readonly Path[] }
  | { kind: 'boundingBoxes'; update: (regions: readonly FluxImageBoundingBox[]) => readonly FluxImageBoundingBox[]; mentions?: MentionEdit }
  | { kind: 'videoAreas'; update: (state: VideoAreaState, images: CanvasImage[]) => VideoAreaState };

export type VideoAreaSnapshot = VideoAreaState & {
  memberships: Record<string, VideoPromptAreaMembership>;
  canCreate: boolean;
};

export type VideoBarDescription = {
  model: { id: string; label: string };
  controls: AgentSettingsControl[];
  usesNegativePrompt: boolean;
  usesSecondShotPrompt: boolean;
  submitError: string | null;
  submitBlocked: boolean;
};

export type VideoBarRun =
  | { ok: true; inputs: GenerationInputs; inputIds: string[]; details: ApprovalDetail[]; signature: string }
  | { ok: false; reason: 'no_bar' | 'not_ready'; message?: string };

export type VideoBarSettingOutcome = CanvasVideoPromptBar | 'unknown_control' | 'control_disabled' | 'invalid_value';
