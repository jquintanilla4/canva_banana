import { normalizeVolcengineSettings } from '../services/volcengineSettings';
import { resolveFlux3ImageSettings } from '../services/flux3ImageConfig';
import { getWorkspaceSignal } from '../services/workspaceSession';
import { getDesktopBridge } from '../services/runtimeConfig';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { UiMessage } from '../localization/uiMessage';
import type {
  ApiProviderId,
  AppMode,
  CanvasImage,
  CanvasNote,
  Path,
} from '../types';
import { Tool } from '../types';
import {
  assertSnapshotBinaryMediaReadable,
  getUnreadableSnapshotMediaIds,
  getSnapshotBinaryByteLength,
  isSnapshotMediaBlob,
  readSnapshotBlobPartAsArrayBuffer,
  materializeSnapshotBinary,
  writeSnapshotBinaryStreaming,
  isSnapshotMediaReadError,
  SnapshotMediaReadError,
  type SnapshotBinary,
  type RestoredSnapshotState,
  type SnapshotByteSource,
  type SnapshotMediaBlob,
  type SnapshotMetaState,
  buildSnapshotBinaryFromState,
  withSnapshotMediaLeases,
  type SnapshotStreamingWritable,
  restoreSnapshotFromFile,
} from '../services/snapshotService';
import { matchesBackupSelection, type BackupSelection } from '../services/backupSelection';
import { listBackupSessions, pruneBackupSessions, pruneSafetyBackups, SAFETY_BACKUP_LIMIT, saveBackupSessionBinary } from '../services/backupService';
import { createDesktopSnapshotSource } from '../services/desktopSnapshotSource';
import { createBrowserSnapshotWorkingSource } from '../services/browserSnapshotWorkingSource';
import { isHappyWanVideoModel, resolveHappyWanSettings, type HappyWanPromptContext, type HappyWanSettings } from '../services/happyWanConfig';
import { KLING_V4_DEFAULTS, isKlingV4Variant } from '../services/klingV4Config';
import { resolveKlingV4RunSettings } from '../services/klingV4RunSettings';
import { KLING_V45_DEFAULTS } from '../services/klingV45Config';
import { resolveKlingV45RunSettings } from '../services/klingV45RunSettings';
import { MUSE_VIDEO_2_DEFAULTS, isMuseVideo2Variant } from '../services/museVideo2Config';
import { resolveMuseVideo2RunSettings } from '../services/museVideo2RunSettings';
import { persistAutosaveSnapshot } from '../services/autosavePersistence';
import { enqueueSnapshotAutosave } from '../services/snapshotAutosaveQueue';
import { getAutosaveApprovedFileHandle, isFileSystemFileHandle } from '../services/fileSystemHandlePermissions';
import { isRetiredImageModelId } from '../services/fal/models';
import {
  DEFAULT_FAL_IMAGE_MODEL_ID,
  getFalNumImageMaxForModel,
  isFalAspectRatioSelectionValue,
  isFalImageModelId,
  isFalImageSizeSelectionValue,
  isFalResolutionSelectionValue,
  isFlux3AspectRatio,
  isFlux3Duration,
  isFlux3Resolution,
  isFlux3Variant,
  isKlingV3CfgScaleSelectionValue,
  isKlingV3DurationSelectionValue,
  isKlingV3ShotDurationSelectionValue,
  isGrokImagineVideoAspectRatioSelectionValue,
  isGrokImagineVideoDurationSelectionValue,
  isGrokImagineVideoResolutionSelectionValue,
  isJimengMultiframeDurationSelectionValue,
  isJimengMultiframeResolutionSelectionValue,
  isSeedance2AspectRatioSelectionValue,
  isSeedance2OutputFormatSelectionValue,
  isJimengSeedance2ModelVersion,
  isSeedance2VolcengineDurationSelectionValue,
  isSeedance2VolcengineModel,
  isSeedance2ResolutionSelectionValue,
  isSeedance2Variant,
  isSeedance25AspectRatioSelectionValue,
  isSeedance25DurationSelectionValue,
  isSeedance25ResolutionSelectionValue,
  isSeedance25Variant,
  isVeo31AspectRatioSelectionValue,
  isVeo31DurationSelectionValue,
  isVeo31ResolutionSelectionValue,
  isVeo31Variant,
  isWan27VideoAspectRatioSelectionValue,
  isWan27VideoDurationSelectionValue,
  isWan27VideoResolutionSelectionValue,
  isWan27VideoVariant,
  normalizeVeo31Variant,
  isFalVideoModelId,
  normalizeFalModelId,
} from '../services/modelConfig';
import type { WanCreativity } from '../services/modelConfig';
import type { UseFalSettingsResult } from './useFalSettings';
import type { SelectionStateResult } from './useSelectionState';
import type { AppState } from './useCanvasHistory';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../services/nodeGraph/types';
import type { NodeViewPlace } from '../services/nodeGraph/nodeViewPlace';
import { hasLostContent, isCanvasContentEmpty, isSameCanvasContent, type CanvasContent } from './useCanvasContent';
import { describeSnapshotFailure, isSameSnapshotFileName, trackOriginalSnapshot, type OriginalSnapshot } from '../services/originalSnapshotBackup';
import { closeSnapshotByteSource, prepareSnapshotSource } from '../services/snapshotSourcePreparation';
import { parseFlux3KeyframeTimings, resolveFlux3Settings } from '../utils/flux3';

type ApiProvider = ApiProviderId;

type SnapshotUIBindings = {
  appMode: AppMode;
  tool: Tool;
  brushSize: number;
  eraserSize: number;
  brushColor: string;
  prompt: string;
  fluxImageLayout?: AppState['fluxImageLayout'];
  apiProvider: ApiProvider;
  setAppMode: Dispatch<SetStateAction<AppMode>>;
  setTool: Dispatch<SetStateAction<Tool>>;
  setBrushSize: Dispatch<SetStateAction<number>>;
  setEraserSize: Dispatch<SetStateAction<number>>;
  setBrushColor: Dispatch<SetStateAction<string>>;
  setPrompt: Dispatch<SetStateAction<string>>;
  setApiProvider: Dispatch<SetStateAction<ApiProvider>>;
  setError: (message: UiMessage | null) => void;
  dismissError?: (message: UiMessage) => void;
  setToastMessage: Dispatch<SetStateAction<UiMessage | null>>;
  setIsFileMenuOpen: Dispatch<SetStateAction<boolean>>;
};

type SnapshotIOArgs = {
  ui: SnapshotUIBindings;
  fal: UseFalSettingsResult;
  selection: SelectionStateResult;
  noteLabelCounterRef: MutableRefObject<number>;
  nodeViewPlace?: Pick<NodeViewPlace, 'save' | 'restore'>;
  displayedImages: CanvasImage[];
  displayedNotes: CanvasNote[];
  displayedPaths: Path[];
  nodeGraph: NodeGraphState;
  resetHistory: (state: AppState) => void;
  providerAvailability: Record<ApiProvider, boolean>;
  availableProviders: ApiProvider[];
  autosaveEnabled: boolean;
  happyWanAction?: HappyWanSettings['action'];
  setRestoredHappyWan?: (context?: HappyWanPromptContext) => void;
};

type SnapshotIOResult = {
  detachSnapshotTarget: () => void;
  writeSnapshot: (destination: SnapshotStreamingWritable) => Promise<void>;
  activeSnapshotFileName: string | null;
  getPendingExport: () => Promise<SnapshotExportOutcome> | null;
  exportSnapshot: (options?: SnapshotExportOptions) => Promise<SnapshotExportOutcome>;
  importSnapshotFromFile: (file: SnapshotByteSource, options?: SnapshotImportOptions) => Promise<boolean>;
  importSnapshotWithPicker: (onFallback: () => void, options?: SnapshotPickerOptions) => Promise<SnapshotPickerOutcome>;
  closeSnapshot: (options?: SnapshotCloseOptions) => Promise<SnapshotCloseOutcome>;
  saveSafetyBackup: (keepIds?: readonly string[]) => Promise<SafetyBackupOutcome>;
  autosaveSnapshot: (stateOverride?: AppState) => void;
  saveSnapshotNow: () => Promise<SnapshotSaveNowOutcome>;
  isSnapshotImporting: () => boolean;
  snapshotPickerNeedsClick: () => boolean;
  hasSnapshotFileTarget: () => boolean;
};

export type SnapshotExportOptions = { allowPicker?: boolean; intent?: 'save' | 'export' };

export type SnapshotSaveTarget = 'file_and_backups' | 'file_only' | 'backups_only';

export type SnapshotSaveNowOutcome = { status: 'saved'; savedTo: SnapshotSaveTarget } | { status: 'no_target' | 'failed' };

export type SafetyBackupOutcome = 'saved' | 'skipped_empty' | 'skipped_unchanged';

export type SnapshotBeforeImport = (fileName: string) => Promise<void>;

export type SnapshotBeforeActivate = (isCurrent: () => boolean) => boolean | void | Promise<boolean | void>;

export type SnapshotCloseOptions = { beforeActivate?: SnapshotBeforeActivate };

export type SnapshotCloseOutcome =
  | { status: 'closed'; fileName: string | null }
  | { status: 'nothing_open' | 'exporting' | 'cancelled' }
  | { status: 'superseded' };

export type SnapshotPickerOptions = { beforeImport?: SnapshotBeforeImport; beforeActivate?: SnapshotBeforeActivate; forAgent?: boolean };

export type SnapshotPickerOutcome =
  | { status: 'imported'; fileName: string }
  | { status: 'cancelled' | 'needs_user_click' | 'unavailable' | 'fallback' | 'failed' };

export type SnapshotExportOutcome =
  | { status: 'exported'; fileName: string; via: 'dialog' | 'download'; savesToFile: boolean }
  | { status: 'cancelled' }
  | { status: 'failed'; message?: string };

type SnapshotOperationId = number; // Orders imports and exports across every asynchronous preparation phase.

type AutosaveSessionInfo = {
  id: string;
  createdAt: number;
  fileName: string;
  primaryTarget: AutosavePrimaryTarget;
  original?: OriginalSnapshot;
  savedState: AppState;
  pendingSave?: { queueSave: QueueSnapshotSave; place: DocumentPlace; outcome: Promise<SnapshotSaveNowOutcome> };
};

type DocumentPlace = Pick<SnapshotMetaState, 'noteLabelCounter' | 'nodeView'>;

type QueueSnapshotSave = (
  session: AutosaveSessionInfo,
  stateOverride?: AppState,
  place?: DocumentPlace,
) => Promise<SnapshotSaveNowOutcome>;

type ClosingFile = { fileName: string; closed: Promise<void>; saved: Promise<boolean> };

const samePlace = (a: DocumentPlace, b: DocumentPlace): boolean => (
  a.noteLabelCounter === b.noteLabelCounter
  && a.nodeView?.x === b.nodeView?.x && a.nodeView?.y === b.nodeView?.y
  && a.nodeView?.zoom === b.nodeView?.zoom && a.nodeView?.fitsAll === b.nodeView?.fitsAll
  && a.nodeView?.width === b.nodeView?.width && a.nodeView?.height === b.nodeView?.height
);

const SAVE_NOTICE_DELAY_MS = 400;

type DesktopAutosaveTarget = {
  kind: 'desktop';
  autosaveId: string;
};

type AutosavePrimaryTarget = FileSystemFileHandle | DesktopAutosaveTarget | null;
type SnapshotImportOptions = {
  backup?: BackupSelection;
  beforeActivate?: SnapshotBeforeActivate;
  throwOnError?: boolean;
  hostManagedPersistence?: boolean;
  autosaveTarget?: Exclude<AutosavePrimaryTarget, null>; // Writable picker imports may become the active autosave destination.
};
type SnapshotFallbackWriteResult = {
  snapshotBinary: SnapshotBinary;
  snapshotBlob?: Blob;
  fallbackCount: number;
};

const isDesktopAutosaveTarget = (target: AutosavePrimaryTarget): target is DesktopAutosaveTarget =>
  Boolean(target) && 'kind' in target && target.kind === 'desktop';

const DESKTOP_SNAPSHOT_CHUNK_BYTES = 8 * 1024 * 1024;

const getSnapshotSourceFileName = (file: SnapshotByteSource): string => {
  const fileName = 'fileName' in file ? file.fileName : file.name;
  return typeof fileName === 'string' && fileName.length > 0 ? fileName : 'imported-snapshot'; // Dynamic and legacy test sources may omit a basename.
};

const isCurrentSnapshotFileName = (fileName: string): boolean => fileName.toLowerCase().endsWith('.bcsnap'); // Legacy JSON imports stay read-only.

export const prepareImagesForSnapshot = (images: CanvasImage[]): CanvasImage[] => images.map(image => {
  if (image.mediaType !== 'audio' || !image.isPlaying || !image.audioElement) {
    return image;
  }
  const currentPlaybackTime = image.audioElement.currentTime;
  if (!Number.isFinite(currentPlaybackTime)) {
    return image;
  }
  return { ...image, currentPlaybackTime }; // Persist the live audio playhead without pushing RAF state.
});

export const prepareStateForSnapshot = (state: AppState): AppState => ({
  ...state,
  images: prepareImagesForSnapshot(state.images),
});

const createDesktopSnapshotWritable = (writeId: string, fileMenu: NonNullable<ReturnType<typeof getDesktopBridge>>['fileMenu']): { write: (data: SnapshotMediaBlob | Uint8Array | string, manifest?: SnapshotBinary['images'][number]['manifest']) => Promise<void> } => ({
  write: async (data, manifest) => {
    const writeSnapshotChunk = fileMenu?.writeSnapshotChunk;
    if (!writeSnapshotChunk) {
      throw new Error('Desktop snapshot export is unavailable.');
    }
    const writeBytes = async (bytes: Uint8Array) => {
      for (let offset = 0; offset < bytes.byteLength; offset += DESKTOP_SNAPSHOT_CHUNK_BYTES) {
        const chunk = bytes.subarray(offset, offset + DESKTOP_SNAPSHOT_CHUNK_BYTES);
        await writeSnapshotChunk({ writeId, data: chunk.slice().buffer }); // Keep non-Blob snapshot chunks bounded.
      }
    };
    if (isSnapshotMediaBlob(data)) {
      for (let offset = 0; offset < data.size; offset += DESKTOP_SNAPSHOT_CHUNK_BYTES) {
        const chunk = data.slice(offset, offset + DESKTOP_SNAPSHOT_CHUNK_BYTES);
        let chunkData: ArrayBuffer;
        try {
          chunkData = await readSnapshotBlobPartAsArrayBuffer(chunk, 0, chunk.size);
        } catch (error) {
          if (manifest) {
            throw new SnapshotMediaReadError(manifest, error);
          }
          throw error;
        }
        await writeSnapshotChunk({ writeId, data: chunkData }); // Keep snapshot IPC chunks bounded.
      }
      return;
    }
    if (typeof data === 'string') {
      await writeBytes(new TextEncoder().encode(data));
      return;
    }
    await writeBytes(data);
  },
});

const finishDesktopSnapshotWrite = async (writeId: string, fileMenu: NonNullable<ReturnType<typeof getDesktopBridge>>['fileMenu']): Promise<void> => {
  const finishSnapshotWrite = fileMenu?.finishSnapshotWrite;
  if (!finishSnapshotWrite) {
    throw new Error('Desktop snapshot export is unavailable.');
  }
  await finishSnapshotWrite({ writeId });
};

const abortDesktopSnapshotWrite = async (writeId: string, fileMenu: NonNullable<ReturnType<typeof getDesktopBridge>>['fileMenu']): Promise<void> => {
  await fileMenu?.abortSnapshotWrite?.({ writeId });
};

const getSnapshotExportToast = (fallbackCount: number): UiMessage =>
  fallbackCount > 0
    ? { key: fallbackCount === 1 ? 'snapshot.exportedOnePreview' : 'snapshot.exportedPreviews', values: { count: fallbackCount } }
    : { key: 'snapshot.exported' };

type ImportToast = { message: UiMessage; durationMs: number };

const getImportToasts = ({ droppedLegacyNoteCount, migratedVideoAreaCount }: RestoredSnapshotState): ImportToast[] => {
  const toasts: ImportToast[] = [
    ...(droppedLegacyNoteCount > 0 ? [{
      message: { key: droppedLegacyNoteCount === 1 ? 'snapshot.importedLostNote' : 'snapshot.importedLostNotes', values: { count: droppedLegacyNoteCount } } as const,
      durationMs: 5000,
    }] : []),
    ...(migratedVideoAreaCount > 0 ? [{
      message: {
        key: migratedVideoAreaCount === 1 ? 'snapshot.videoAreaIsNode' : 'snapshot.videoAreasAreNodes',
        values: { count: migratedVideoAreaCount },
        action: 'openNodes',
      } as const,
      durationMs: 12000,
    }] : []),
  ];
  return toasts.length > 0 ? toasts : [{ message: { key: 'snapshot.imported' }, durationMs: 2000 }];
};

const showImportToasts = ([toast, ...rest]: ImportToast[], setToastMessage: SnapshotUIBindings['setToastMessage'], isCurrent: () => boolean): void => {
  setToastMessage(toast.message);
  setTimeout(() => {
    if (rest.length > 0 && isCurrent()) showImportToasts(rest, setToastMessage, isCurrent);
    else setToastMessage(current => (current === toast.message ? null : current));
  }, toast.durationMs);
};

const autosavePreviewWarningKeys = {
  preview: ['snapshot.autosaveOnePreview', 'snapshot.autosavePreviews'],
  backup: ['snapshot.autosaveOnePreviewNoBackup', 'snapshot.autosavePreviewsNoBackup'],
  cleanup: ['snapshot.autosaveOnePreviewNoCleanup', 'snapshot.autosavePreviewsNoCleanup'],
} as const;

export function useSnapshotIO({
  ui,
  fal,
  selection,
  noteLabelCounterRef,
  nodeViewPlace,
  displayedImages,
  displayedNotes,
  displayedPaths,
  nodeGraph,
  resetHistory,
  providerAvailability,
  availableProviders,
  autosaveEnabled,
  happyWanAction,
  setRestoredHappyWan,
}: SnapshotIOArgs): SnapshotIOResult {
  const {
    appMode,
    tool,
    brushSize,
    eraserSize,
    brushColor,
    prompt,
    fluxImageLayout,
    apiProvider,
    setAppMode,
    setTool,
    setBrushSize,
    setEraserSize,
    setBrushColor,
    setPrompt,
    setApiProvider,
    dismissError,
    setError,
    setToastMessage,
    setIsFileMenuOpen,
  } = ui;

  const [workspaceSignal] = useState(getWorkspaceSignal);
  const [snapshotFileMenu] = useState(() => getDesktopBridge()?.fileMenu);
  const mountedRef = useRef(true);
  const isWorkspaceOpen = useCallback(() => mountedRef.current && !workspaceSignal?.aborted, [workspaceSignal]);
  const assertWorkspaceOpen = useCallback(() => {
    if (!isWorkspaceOpen()) throw new Error('Workspace is closed.');
  }, [isWorkspaceOpen]);
  const autosaveSessionRef = useRef<AutosaveSessionInfo | null>(null); // Keep document metadata and its write target together.
  const retainedSnapshotSourceClosersRef = useRef<Array<() => Promise<void>>>([]);
  const originalSnapshotRef = useRef<OriginalSnapshot | null>(null);
  const latestSnapshotOperationIdRef = useRef(0); // Ignore stale import and export completions.
  const [activeSnapshotFileName, setActiveSnapshotFileName] = useState<string | null>(null);
  const activeImportCountRef = useRef(0);
  const pendingExport = useRef<Promise<SnapshotExportOutcome> | null>(null);
  const storedContentRef = useRef<{ content: CanvasContent; backup?: BackupSelection | { id: string } } | null>(null);
  const closingFilesRef = useRef(new Set<ClosingFile>());
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const dropSaveNoticeRef = useRef<() => void>(() => {});
  const reserveSnapshotOperation = useCallback((): SnapshotOperationId => {
    dropSaveNoticeRef.current();
    const operationId = latestSnapshotOperationIdRef.current + 1;
    latestSnapshotOperationIdRef.current = operationId;
    return operationId;
  }, []); // Reserve before slow picker preparation so later user work always wins.
  const isSnapshotOperationCurrent = useCallback((operationId: SnapshotOperationId): boolean => (
    latestSnapshotOperationIdRef.current === operationId && isWorkspaceOpen()
  ), [isWorkspaceOpen]); // Stale work may clean up but cannot activate state or publish feedback.

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      autosaveSessionRef.current = null;
      latestSnapshotOperationIdRef.current += 1; // Pending imports cannot activate new source handles after teardown.
      const closers = retainedSnapshotSourceClosersRef.current;
      retainedSnapshotSourceClosersRef.current = [];
      void Promise.all(closers.map(close => close().catch(error => console.error(error)))); // Release retained desktop handles after renderer teardown.
    };
  }, []);

  const {
    falModelId,
    falImageSizeSelection,
    falAspectRatioSelection,
    falResolutionSelection,
    falNumImages,
    falScaleFactor,
    falNoiseScale,
    falCreativity,
    wanTargetResolution,
    wanCreativity,
    wanAnimateVariant,
    wanAnimateSteps,
    wanAnimateResolution,
    wanAnimateShift,
    wanAnimateQuality,
    wanAnimateUseTurbo,
    heygenEnableCaption,
    heygenEnableDynamicDuration,
    heygenDisableMusicTrack,
    heygenEnableSpeechEnhancement,
    grokImagineVideoDuration,
    grokImagineVideoResolution,
    grokImagineVideoAspectRatio,
    veo31Variant,
    veo31Duration,
    veo31Resolution,
    veo31AspectRatio,
    veo31GenerateAudio,
    wan27VideoResolution,
    wan27VideoDuration,
    wan27VideoAspectRatio,
    wan27VideoPromptExpansion,
    wan27VideoVariant,
    wan27VideoAudioSetting,
    seedance2Variant,
    seedance2JimengModelVersion,
    seedance2VolcengineModel,
    seedance2AspectRatio,
    seedance2Resolution,
    seedance2Duration,
    seedance2GenerateAudio,
    seedance2CameraFixed,
    seedance2OutputFormat,
    seedanceArkSettings,
    seedance25Variant,
    seedance25AspectRatio,
    seedance25Resolution,
    seedance25Duration,
    seedance25GenerateAudio,
    seedance25Draft = false,
    flux3Variant = 'smart',
    flux3AspectRatio = 'auto',
    flux3Resolution = '720p',
    flux3Duration = 'auto',
    flux3GenerateAudio = true,
    flux3KeyframeTimings = [],
    flux3ImageAspectRatio,
    flux3ImageResolution,
    happyWan,
    klingV4Variant = KLING_V4_DEFAULTS.klingV4Variant,
    klingV4Resolution = KLING_V4_DEFAULTS.klingV4Resolution,
    klingV4AspectRatio = KLING_V4_DEFAULTS.klingV4AspectRatio,
    klingV4Duration = KLING_V4_DEFAULTS.klingV4Duration,
    klingV45Resolution = KLING_V45_DEFAULTS.klingV45Resolution,
    klingV45AspectRatio = KLING_V45_DEFAULTS.klingV45AspectRatio,
    klingV45Duration = KLING_V45_DEFAULTS.klingV45Duration,
    museVideo2Variant = MUSE_VIDEO_2_DEFAULTS.museVideo2Variant,
    museVideo2Resolution = MUSE_VIDEO_2_DEFAULTS.museVideo2Resolution,
    museVideo2AspectRatio = MUSE_VIDEO_2_DEFAULTS.museVideo2AspectRatio,
    museVideo2Duration = MUSE_VIDEO_2_DEFAULTS.museVideo2Duration,
    jimengMultiframeDuration,
    jimengMultiframeResolution,
    jimengSessionId,
    klingV3Duration,
    klingV3GenerateAudio,
    klingV3CfgScale,
    klingV3MultiPromptEnabled,
    klingV3MultiPrompt,
    klingV3Shot1Duration,
    klingV3Shot2Duration,
    setFalModelMode,
    setFalImageModelId,
    setFalVideoModelId,
    setFalImageSizeSelection,
    setFalAspectRatioSelection,
    setFalResolutionSelection,
    setFalNumImages,
    setFalScaleFactor,
    setFalNoiseScale,
    setFalCreativity,
    setWanTargetResolution,
    setWanCreativity,
    setWanAnimateVariant,
    setWanAnimateSteps,
    setWanAnimateResolution,
    setWanAnimateShift,
    setWanAnimateQuality,
    setWanAnimateUseTurbo,
    setHeygenEnableCaption,
    setHeygenEnableDynamicDuration,
    setHeygenDisableMusicTrack,
    setHeygenEnableSpeechEnhancement,
    setGrokImagineVideoDuration,
    setGrokImagineVideoResolution,
    setGrokImagineVideoAspectRatio,
    setVeo31Variant,
    setVeo31Duration,
    setVeo31Resolution,
    setVeo31AspectRatio,
    setVeo31GenerateAudio,
    setWan27VideoResolution,
    setWan27VideoDuration,
    setWan27VideoAspectRatio,
    setWan27VideoPromptExpansion,
    setWan27VideoVariant,
    setWan27VideoAudioSetting,
    setSeedance2Variant,
    handleSeedance2JimengModelVersionChange,
    handleSeedance2VolcengineModelChange,
    setSeedance2AspectRatio,
    setSeedance2Resolution,
    setSeedance2Duration,
    setSeedance2GenerateAudio,
    setSeedance2CameraFixed,
    setSeedance2OutputFormat,
    setSeedanceArkSettings,
    setSeedance25Variant,
    setSeedance25AspectRatio,
    setSeedance25Resolution,
    setSeedance25Duration,
    setSeedance25GenerateAudio,
    setSeedance25Draft = () => undefined,
    setFlux3Variant = () => undefined,
    setFlux3AspectRatio = () => undefined,
    setFlux3Resolution = () => undefined,
    setFlux3Duration = () => undefined,
    setFlux3GenerateAudio = () => undefined,
    setFlux3KeyframeTimings = () => undefined,
    setFlux3ImageAspectRatio,
    setFlux3ImageResolution,
    setHappyWan = () => undefined,
    setKlingV4Variant = () => undefined,
    setKlingV4Resolution = () => undefined,
    setKlingV4AspectRatio = () => undefined,
    setKlingV4Duration = () => undefined,
    setKlingV45Resolution = () => undefined,
    setKlingV45AspectRatio = () => undefined,
    setKlingV45Duration = () => undefined,
    setMuseVideo2Variant = () => undefined,
    setMuseVideo2Resolution = () => undefined,
    setMuseVideo2AspectRatio = () => undefined,
    setMuseVideo2Duration = () => undefined,
    setJimengMultiframeDuration,
    setJimengMultiframeResolution,
    setJimengSessionId,
    setKlingV3Duration,
    setKlingV3GenerateAudio,
    setKlingV3CfgScale,
    setKlingV3MultiPromptEnabled,
    setKlingV3MultiPrompt,
    setKlingV3Shot1Duration,
    setKlingV3Shot2Duration,
  } = fal;

  const {
    selectedImageIds,
    referenceImageIds,
    referenceVideoIds,
    referenceAudioIds,
    seedanceReferenceOrderIds,
    elementImageIds,
    videoLastFrameImageId,
    sourceVideoId,
    setSelectedImageIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setReferenceAudioIds,
    setSeedanceReferenceOrderIds,
    setElementImageIds,
    setVideoLastFrameImageId,
    setSourceVideoId = () => undefined,
  } = selection;
  // Serialize current canvas state plus UI settings into a binary snapshot for export/share.
  const captureDocumentPlace = useCallback((): DocumentPlace => ({
    noteLabelCounter: noteLabelCounterRef.current,
    nodeView: nodeViewPlace?.save(),
  }), [nodeViewPlace, noteLabelCounterRef]);

  const buildSnapshotBinary = useCallback(async (stateOverride?: AppState, fallbackMediaIds?: ReadonlySet<string>, place = captureDocumentPlace()): Promise<SnapshotBinary> => {
    const snapshotState = prepareStateForSnapshot(stateOverride ?? {
      images: displayedImages,
      notes: displayedNotes,
      paths: displayedPaths,
      nodeGraph,
    });
    const meta: SnapshotMetaState = {
      appMode,
      tool,
      brushSize,
      eraserSize,
      brushColor,
      prompt,
      ...(fluxImageLayout?.regions.length ? { fluxImageBoundingBoxes: fluxImageLayout.regions, fluxImageLayoutAnchor: fluxImageLayout.anchor } : {}),
      flux3ImageAspectRatio,
      flux3ImageResolution,
      apiProvider,
      falModelId,
      falImageSizeSelection,
      falAspectRatioSelection,
      falResolutionSelection,
      falNumImages,
      falScaleFactor,
      falNoiseScale,
      falCreativity,
      wanTargetResolution,
      wanCreativity,
      wanAnimateVariant,
      wanAnimateSteps,
      wanAnimateResolution,
      wanAnimateShift,
      wanAnimateQuality,
      wanAnimateUseTurbo,
      heygenEnableCaption,
      heygenEnableDynamicDuration,
      heygenDisableMusicTrack,
      heygenEnableSpeechEnhancement,
      grokImagineVideoDuration,
      grokImagineVideoResolution,
      grokImagineVideoAspectRatio,
      veo31Variant,
      veo31Duration,
      veo31Resolution,
      veo31AspectRatio,
      veo31GenerateAudio,
      wan27VideoResolution,
      wan27VideoDuration,
      wan27VideoAspectRatio,
      wan27VideoPromptExpansion,
      wan27VideoVariant,
      wan27VideoAudioSetting,
      seedance2Variant,
      seedance2JimengModelVersion,
      seedance2VolcengineModel,
      seedance2AspectRatio,
      seedance2Resolution,
      seedance2Duration,
      seedance2GenerateAudio,
      seedance2CameraFixed,
      seedance2OutputFormat,
      seedanceArkSettings,
      seedance25Variant,
      seedance25AspectRatio,
      seedance25Resolution,
      seedance25Duration,
      seedance25GenerateAudio,
      seedance25Draft,
      flux3Variant,
      flux3AspectRatio,
      flux3Resolution,
      flux3Duration,
      flux3GenerateAudio,
      flux3KeyframeTimings: flux3KeyframeTimings.map(entry => ({ ...entry })),
      happyWan: happyWan && { ...happyWan, action: happyWanAction ?? 'generate' },
      klingV4Variant,
      klingV4Resolution,
      klingV4AspectRatio,
      klingV4Duration,
      klingV45Resolution,
      klingV45AspectRatio,
      klingV45Duration,
      museVideo2Variant,
      museVideo2Resolution,
      museVideo2AspectRatio,
      museVideo2Duration,
      jimengMultiframeDuration,
      jimengMultiframeResolution,
      jimengSessionId,
      klingV3Duration,
      klingV3GenerateAudio,
      klingV3CfgScale,
      klingV3MultiPromptEnabled,
      klingV3MultiPrompt,
      klingV3Shot1Duration,
      klingV3Shot2Duration,
      selectedImageIds: [...selectedImageIds],
      ...place,
      referenceImageIds: [...referenceImageIds],
      ...(referenceVideoIds.length ? { referenceVideoIds: [...referenceVideoIds] } : {}),
      ...(referenceAudioIds.length ? { referenceAudioIds: [...referenceAudioIds] } : {}),
      ...(seedanceReferenceOrderIds.length ? { seedanceReferenceOrderIds: [...seedanceReferenceOrderIds] } : {}), // Snapshot restore should preserve Seedance label order.
      ...(elementImageIds.length ? { elementImageIds: [...elementImageIds] } : {}),
      ...(videoLastFrameImageId ? { videoLastFrameImageId } : {}),
      ...(sourceVideoId ? { sourceVideoId } : {}),
    };

    return buildSnapshotBinaryFromState({
      images: snapshotState.images,
      notes: snapshotState.notes,
      paths: snapshotState.paths,
      nodeGraph: snapshotState.nodeGraph,
      meta,
    }, { fallbackMediaIds });
  }, [
    appMode,
    apiProvider,
    brushColor,
    brushSize,
    displayedImages,
    displayedNotes,
    displayedPaths,
    nodeGraph,
    eraserSize,
    falAspectRatioSelection,
    falCreativity,
    wanTargetResolution,
    wanCreativity,
    wanAnimateVariant,
    wanAnimateSteps,
    wanAnimateResolution,
    wanAnimateShift,
    wanAnimateQuality,
    wanAnimateUseTurbo,
    heygenEnableCaption,
    heygenEnableDynamicDuration,
    heygenDisableMusicTrack,
    heygenEnableSpeechEnhancement,
    grokImagineVideoDuration,
    grokImagineVideoResolution,
    grokImagineVideoAspectRatio,
    veo31Variant,
    veo31Duration,
    veo31Resolution,
    veo31AspectRatio,
    veo31GenerateAudio,
    wan27VideoResolution,
    wan27VideoDuration,
    wan27VideoAspectRatio,
    wan27VideoPromptExpansion,
    wan27VideoVariant,
    wan27VideoAudioSetting,
    seedance2Variant,
    seedance2JimengModelVersion,
    seedance2VolcengineModel,
    seedance2AspectRatio,
    seedance2Resolution,
    seedance2Duration,
    seedance2GenerateAudio,
    seedance2CameraFixed,
    seedance2OutputFormat,
    seedanceArkSettings,
    seedance25Variant,
    seedance25AspectRatio,
    seedance25Resolution,
    seedance25Duration,
    seedance25GenerateAudio,
    seedance25Draft,
    flux3Variant,
    flux3AspectRatio,
    flux3Resolution,
    flux3Duration,
    flux3GenerateAudio,
    flux3KeyframeTimings,
    flux3ImageAspectRatio,
    flux3ImageResolution,
    fluxImageLayout,
    happyWan,
    happyWanAction,
    klingV4Variant,
    klingV4Resolution,
    klingV4AspectRatio,
    klingV4Duration,
    klingV45Resolution,
    klingV45AspectRatio,
    klingV45Duration,
    museVideo2Variant,
    museVideo2Resolution,
    museVideo2AspectRatio,
    museVideo2Duration,
    jimengMultiframeDuration,
    jimengMultiframeResolution,
    jimengSessionId,
    klingV3Duration,
    klingV3GenerateAudio,
    klingV3CfgScale,
    klingV3MultiPromptEnabled,
    klingV3MultiPrompt,
    klingV3Shot1Duration,
    klingV3Shot2Duration,
    falImageSizeSelection,
    falModelId,
    falNoiseScale,
    falNumImages,
    falResolutionSelection,
    elementImageIds,
    falScaleFactor,
    prompt,
    referenceAudioIds,
    referenceImageIds,
    referenceVideoIds,
    seedanceReferenceOrderIds,
    selectedImageIds,
    noteLabelCounterRef,
    nodeViewPlace,
    tool,
    videoLastFrameImageId,
    sourceVideoId,
  ]);

  const writeSnapshotWithMediaFallbacks = useCallback(async (
    snapshotState: AppState,
    writeAttempt: (snapshotBinary: SnapshotBinary, getSnapshotBlob: () => Promise<Blob>) => Promise<void>,
    afterMediaFallback?: () => Promise<void>,
    place?: DocumentPlace,
  ): Promise<SnapshotFallbackWriteResult> => {
    const fallbackMediaIds = new Set<string>();
    let shouldProbeAllMedia = true;
    let shouldResetDestination = false;

    while (true) {
      const snapshotBinary = await buildSnapshotBinary(snapshotState, fallbackMediaIds, place);
      if (shouldProbeAllMedia) {
        const unreadableMediaIds = await getUnreadableSnapshotMediaIds(snapshotBinary);
        shouldProbeAllMedia = false;
        let discoveredFallback = false;
        unreadableMediaIds.forEach(mediaId => {
          if (fallbackMediaIds.has(mediaId)) return;
          fallbackMediaIds.add(mediaId);
          discoveredFallback = true;
        });
        if (discoveredFallback) {
          shouldResetDestination = true;
          continue;
        }
      }
      let snapshotBlob: Blob | undefined;
      const getSnapshotBlob = async () => {
        snapshotBlob ??= await materializeSnapshotBinary(snapshotBinary);
        return snapshotBlob;
      };
      if (shouldResetDestination) {
        await afterMediaFallback?.();
        shouldResetDestination = false;
      }
      try {
        await writeAttempt(snapshotBinary, getSnapshotBlob);
        return { snapshotBinary, snapshotBlob, fallbackCount: fallbackMediaIds.size };
      } catch (error) {
        if (!isSnapshotMediaReadError(error) || fallbackMediaIds.has(error.mediaId)) {
          throw error;
        }
        fallbackMediaIds.add(error.mediaId);
        shouldProbeAllMedia = true;
        shouldResetDestination = true;
      }
    }
  }, [buildSnapshotBinary]);

  // Wrap FileSystemFileHandle writes so callers don't repeat the write/close flow.
  const writeSnapshotToHandle = useCallback(async (
    handle: FileSystemFileHandle,
    snapshotBinary: SnapshotBinary,
  ): Promise<void> => {
    const writable = await handle.createWritable();
    try {
      await writeSnapshotBinaryStreaming(snapshotBinary, {
        write: async (data) => {
          if (isSnapshotMediaBlob(data) && !(data instanceof Blob)) {
            for (let offset = 0; offset < data.size; offset += DESKTOP_SNAPSHOT_CHUNK_BYTES) {
              const chunk = data.slice(offset, offset + DESKTOP_SNAPSHOT_CHUNK_BYTES);
              await writable.write(new Uint8Array(await readSnapshotBlobPartAsArrayBuffer(chunk, 0, chunk.size))); // File handles need concrete byte chunks.
            }
            return;
          }
          await writable.write(data as FileSystemWriteChunkType);
        },
      });
    } catch (writeError) {
      try {
        await writable.abort(); // Discard partial bytes so the previous file stays intact.
      } catch (abortError) {
        console.error(abortError); // Keep the original write failure as the user-facing cause.
      }
      throw writeError;
    }
    await writable.close(); // Closing is the commit point after every snapshot byte succeeds.
  }, []);

  const writeSnapshotToPrimaryTarget = useCallback(async (
    target: Exclude<AutosavePrimaryTarget, null>,
    snapshotBinary: SnapshotBinary,
  ): Promise<void> => {
    if (isDesktopAutosaveTarget(target)) {
      const beginAutosaveSnapshot = snapshotFileMenu?.beginAutosaveSnapshot;
      if (!beginAutosaveSnapshot) {
        throw new Error('Desktop snapshot autosave is unavailable.');
      }
      const session = await beginAutosaveSnapshot({ autosaveId: target.autosaveId });
      try {
        await writeSnapshotBinaryStreaming(snapshotBinary, createDesktopSnapshotWritable(session.writeId, snapshotFileMenu));
        await finishDesktopSnapshotWrite(session.writeId, snapshotFileMenu);
      } catch (error) {
        await abortDesktopSnapshotWrite(session.writeId, snapshotFileMenu);
        throw error;
      }
      return;
    }
    await writeSnapshotToHandle(target, snapshotBinary);
  }, [writeSnapshotToHandle]);

  const saveErrorRef = useRef<UiMessage | null>(null);
  const queueSnapshotSave = useCallback<QueueSnapshotSave>((session, stateOverride, manualPlace) => {
    const place = manualPlace ?? captureDocumentPlace();
    const snapshotState = prepareStateForSnapshot(stateOverride ?? {
      images: displayedImages,
      notes: displayedNotes,
      paths: displayedPaths,
      nodeGraph,
    });

    session.savedState = snapshotState;
    const queuedMedia = snapshotState.images.map(image => image.file); // Keep lazy media on disk while this captured state waits its turn.
    const heldOriginal = session.original?.holdOpen();
    const attempt = enqueueSnapshotAutosave(writeQueueRef.current, queuedMedia, async () => {
      if (!isWorkspaceOpen()) return; // Queued saves cannot start in a replacement workspace.
      const persistence = await persistAutosaveSnapshot({
        writeWithMediaFallbacks: writeAttempt => writeSnapshotWithMediaFallbacks(snapshotState, writeAttempt, undefined, place),
        writePrimary: session.primaryTarget
          ? async snapshotBinary => {
              assertWorkspaceOpen();
              await session.original?.keep();
              assertWorkspaceOpen();
              await writeSnapshotToPrimaryTarget(session.primaryTarget, snapshotBinary);
            }
          : undefined,
        writeBackup: snapshotBinary => { assertWorkspaceOpen(); return saveBackupSessionBinary({
          id: session.id,
          createdAt: session.createdAt,
          updatedAt: Date.now(),
          fileName: session.fileName,
          size: getSnapshotBinaryByteLength(snapshotBinary),
        }, snapshotBinary); },
        pruneBackups: () => { assertWorkspaceOpen(); return pruneBackupSessions(3); },
      });
      const savedTo: SnapshotSaveTarget = session.primaryTarget ? (persistence.backup.status === 'failed' ? 'file_only' : 'file_and_backups') : 'backups_only';
      if (autosaveSessionRef.current?.id !== session.id) return savedTo;
      const resolvedError = saveErrorRef.current;
      saveErrorRef.current = null;
      if (resolvedError) dismissError?.(resolvedError);
      const { fallbackCount } = persistence.writeResult;
      const backupUnavailable = persistence.backup.status === 'failed';
      if (persistence.backup.status === 'failed') {
        console.warn('Primary snapshot autosave succeeded, but its backup could not be stored.', persistence.backup.error); // Backup quota cannot invalidate the user-selected file.
      }
      if (persistence.maintenanceError) {
        console.warn('Snapshot autosave succeeded, but old backups could not be pruned.', persistence.maintenanceError); // Cleanup stays independent from persistence success.
      }
      const maintenanceUnavailable = persistence.maintenanceError !== undefined;
      if (fallbackCount > 0 || backupUnavailable || maintenanceUnavailable) {
        const warning = backupUnavailable ? 'backup' : maintenanceUnavailable ? 'cleanup' : 'preview';
        setToastMessage(fallbackCount > 0
          ? { key: autosavePreviewWarningKeys[warning][fallbackCount === 1 ? 0 : 1], values: { count: fallbackCount } }
          : { key: backupUnavailable ? 'snapshot.autosaveNoBackup' : 'snapshot.autosaveNoCleanup' });
        setTimeout(() => setToastMessage(null), 2000);
      }
      return savedTo;
    }).finally(async () => (await heldOriginal)?.());
    const result = attempt.catch(err => {
      console.error(err);
      if (autosaveSessionRef.current?.id !== session.id) return;
      const message = describeSnapshotFailure(err, manualPlace ? { fileName: session.fileName } : 'autosave');
      saveErrorRef.current = message;
      setError(message);
    });
    writeQueueRef.current = result.then(() => {});
    return result.then((savedTo): SnapshotSaveNowOutcome => savedTo ? { status: 'saved', savedTo } : { status: 'failed' });
  }, [
    buildSnapshotBinary,
    captureDocumentPlace,
    displayedImages,
    displayedNotes,
    displayedPaths,
    nodeGraph,
    dismissError,
    setError,
    setToastMessage,
    writeSnapshotWithMediaFallbacks,
    writeSnapshotToPrimaryTarget,
  ]);

  const autosaveSnapshot = useCallback((stateOverride?: AppState) => {
    const session = autosaveSessionRef.current;
    if (autosaveEnabled && session) void queueSnapshotSave(session, stateOverride);
  }, [autosaveEnabled, queueSnapshotSave]);

  const saveFileWhileClosing = async (): Promise<boolean> => {
    const session = autosaveSessionRef.current;
    const content: AppState = { images: displayedImages, notes: displayedNotes, paths: displayedPaths, nodeGraph };
    if (!session?.primaryTarget) return true;
    const pending = autosaveEnabled && !hasLostContent(session.savedState, content)
      ? queueSnapshotSave(session)
      : session.pendingSave?.outcome;
    const saved = !pending || (await pending).status === 'saved';
    if (!saved) setError({ key: 'snapshot.closeSaveFailed', values: { name: session.fileName } });
    return saved;
  };
  const latestSaveWhileClosing = useRef(saveFileWhileClosing);
  useLayoutEffect(() => { latestSaveWhileClosing.current = saveFileWhileClosing; });

  const saveSnapshotNow = useCallback((): Promise<SnapshotSaveNowOutcome> => {
    const session = autosaveSessionRef.current;
    if (!session) return Promise.resolve({ status: 'no_target' });
    const place = captureDocumentPlace();
    const running = session.pendingSave;
    if (running?.queueSave === queueSnapshotSave && samePlace(running.place, place)) return running.outcome;
    const outcome = queueSnapshotSave(session, undefined, place).finally(() => {
      if (session.pendingSave?.outcome === outcome) session.pendingSave = undefined;
    });
    session.pendingSave = { queueSave: queueSnapshotSave, place, outcome };
    return outcome;
  }, [captureDocumentPlace, queueSnapshotSave]);

  const rememberExportedSnapshot = useCallback(async (
    fileName: string,
    savedState: AppState,
    snapshotBinary: SnapshotBinary,
    primaryTarget: AutosavePrimaryTarget,
    operationId: number,
    snapshotBlob?: Blob,
  ): Promise<boolean> => {
    if (!isSnapshotOperationCurrent(operationId)) return false;
    const sessionId = crypto.randomUUID();
    const sessionCreatedAt = Date.now();
    const backupSize = snapshotBlob?.size ?? getSnapshotBinaryByteLength(snapshotBinary);
    if (isSnapshotOperationCurrent(operationId)) {
      autosaveSessionRef.current = { id: sessionId, createdAt: sessionCreatedAt, fileName, primaryTarget, savedState };
      setActiveSnapshotFileName(fileName); // Adopt the destination only after its write succeeds.
    }

    try {
      // Persist the initial backup so it shows up in the Backups dialog.
      await saveBackupSessionBinary({
        id: sessionId,
        createdAt: sessionCreatedAt,
        updatedAt: sessionCreatedAt,
        fileName,
        size: backupSize,
        ...(snapshotBlob ? { blob: snapshotBlob } : {}),
      }, snapshotBinary);
      if (isWorkspaceOpen()) await pruneBackupSessions(3);
      return true;
    } catch (backupError) {
      console.error(backupError);
      return false;
    }
  }, []);

  const keepOriginalBeforeReplacing = useCallback(async (fileName: string): Promise<void> => {
    const original = originalSnapshotRef.current;
    if (original && isSameSnapshotFileName(original.fileName, fileName)) await original.keep();
  }, []);

  const performExport = useCallback(async (previousWrite: Promise<void>, options?: SnapshotExportOptions): Promise<SnapshotExportOutcome> => {
    const operationId = reserveSnapshotOperation();
    let destinationName: string | undefined;
    let shouldClearError = true;
    let fallbackCount = 0;
    let outcome: SnapshotExportOutcome = { status: 'failed' };
    try {
      const snapshotState = prepareStateForSnapshot({
        images: displayedImages,
        notes: displayedNotes,
        paths: displayedPaths,
        nodeGraph,
      });
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const suggestedName = `banana-canvas-snapshot-${timestamp}.bcsnap`;
      const desktopBeginSaveSnapshot = snapshotFileMenu?.beginSaveSnapshot;

      if (desktopBeginSaveSnapshot) {
        const result = await desktopBeginSaveSnapshot({ suggestedName });
        if (result.canceled === true) {
          return { status: 'cancelled' };
        }
        destinationName = result.fileName;
        await previousWrite;
        const beginAutosaveSnapshot = snapshotFileMenu?.beginAutosaveSnapshot;
        let writeId = result.writeId;
        const writeResult = await writeSnapshotWithMediaFallbacks(
          snapshotState,
          async (nextSnapshotBinary) => {
            try {
              await keepOriginalBeforeReplacing(result.fileName);
              await writeSnapshotBinaryStreaming(nextSnapshotBinary, createDesktopSnapshotWritable(writeId, snapshotFileMenu));
              await finishDesktopSnapshotWrite(writeId, snapshotFileMenu);
            } catch (error) {
              await abortDesktopSnapshotWrite(writeId, snapshotFileMenu);
              throw error;
            }
          },
          async () => {
            if (typeof result.autosaveId !== 'string' || !beginAutosaveSnapshot) {
              throw new Error('Desktop snapshot retry is unavailable.');
            }
            await abortDesktopSnapshotWrite(writeId, snapshotFileMenu); // Preflight fallbacks replace the picker-created empty session too.
            const retrySession = await beginAutosaveSnapshot({ autosaveId: result.autosaveId });
            writeId = retrySession.writeId;
          },
        );
        fallbackCount = writeResult.fallbackCount;
        const desktopAutosaveTarget = typeof result.autosaveId === 'string'
          ? { kind: 'desktop' as const, autosaveId: result.autosaveId }
          : null;
        shouldClearError = await rememberExportedSnapshot(result.fileName, snapshotState, writeResult.snapshotBinary, desktopAutosaveTarget, operationId, writeResult.snapshotBlob);
        outcome = { status: 'exported', fileName: result.fileName, via: 'dialog', savesToFile: desktopAutosaveTarget !== null };
      } else {
        const win = window as unknown as { showSaveFilePicker?: (options?: unknown) => Promise<any> };
        if (typeof win.showSaveFilePicker === 'function' && options?.allowPicker !== false) {
          const saveHandle = await win.showSaveFilePicker({
            suggestedName,
            types: [
              {
                description: 'Canvas Snapshot',
                accept: { 'application/octet-stream': ['.bcsnap'] },
              },
            ],
          }).catch((error: unknown) => {
            if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return null;
            throw error;
          });
          if (!saveHandle) return { status: 'cancelled' };
          destinationName = saveHandle.name ?? suggestedName;
          await previousWrite;
          const writeResult = await writeSnapshotWithMediaFallbacks(
            snapshotState,
            async (nextSnapshotBinary) => {
              await keepOriginalBeforeReplacing(saveHandle.name ?? suggestedName);
              await writeSnapshotToHandle(saveHandle as FileSystemFileHandle, nextSnapshotBinary);
            },
          );
          fallbackCount = writeResult.fallbackCount;

          shouldClearError = await rememberExportedSnapshot(destinationName, snapshotState, writeResult.snapshotBinary, saveHandle as FileSystemFileHandle, operationId, writeResult.snapshotBlob);
          outcome = { status: 'exported', fileName: destinationName, via: 'dialog', savesToFile: true };
        } else {
          await previousWrite;
          const writeResult = await writeSnapshotWithMediaFallbacks(
            snapshotState,
            async (nextSnapshotBinary, getSnapshotBlob) => {
              await assertSnapshotBinaryMediaReadable(nextSnapshotBinary);
              const nextSnapshotBlob = await getSnapshotBlob();
              const url = URL.createObjectURL(nextSnapshotBlob);
              const link = document.createElement('a');
              link.href = url;
              link.download = suggestedName;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            },
          );
          fallbackCount = writeResult.fallbackCount;

          const keepsWritableTarget = options?.allowPicker === false && Boolean(autosaveSessionRef.current?.primaryTarget);
          if (!keepsWritableTarget) {
            shouldClearError = await rememberExportedSnapshot(suggestedName, snapshotState, writeResult.snapshotBinary, null, operationId, writeResult.snapshotBlob);
          }
          outcome = { status: 'exported', fileName: suggestedName, via: 'download', savesToFile: keepsWritableTarget };
        }
      }

      if (isSnapshotOperationCurrent(operationId)) {
        setError(shouldClearError ? null : { key: 'snapshot.exportPartial' });
        setToastMessage(getSnapshotExportToast(fallbackCount));
        setTimeout(() => setToastMessage(null), 2000);
      }
      return outcome;
    } catch (err) {
      console.error(err);
      if (isSnapshotOperationCurrent(operationId)) {
        setError(describeSnapshotFailure(err, options?.intent === 'save' ? { fileName: destinationName } : 'export'));
      }
      return { status: 'failed', ...(err instanceof Error ? { message: err.message.slice(0, 200) } : {}) };
    } finally {
      if (isSnapshotOperationCurrent(operationId)) {
        setIsFileMenuOpen(false);
      }
    }
  }, [
    displayedImages,
    displayedNotes,
    displayedPaths,
    nodeGraph,
    isSnapshotOperationCurrent,
    keepOriginalBeforeReplacing,
    rememberExportedSnapshot,
    reserveSnapshotOperation,
    setError,
    setIsFileMenuOpen,
    setToastMessage,
    writeSnapshotToHandle,
    writeSnapshotWithMediaFallbacks,
  ]);

  const exportSnapshot = useCallback((options?: SnapshotExportOptions) => {
    if (pendingExport.current) return pendingExport.current;
    const previousWrite = writeQueueRef.current;
    const outcome = performExport(previousWrite, options).finally(() => { pendingExport.current = null; });
    pendingExport.current = outcome;
    writeQueueRef.current = Promise.all([previousWrite, outcome]).then(() => {});
    return outcome;
  }, [performExport]);

  const clearDocumentSelection = useCallback(() => {
    setSelectedImageIds([]);
    setReferenceImageIds([]);
    setReferenceVideoIds([]);
    setReferenceAudioIds([]);
    setSeedanceReferenceOrderIds([]);
    setElementImageIds([]);
    setVideoLastFrameImageId(null);
  }, [
    setSelectedImageIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setReferenceAudioIds,
    setSeedanceReferenceOrderIds,
    setElementImageIds,
    setVideoLastFrameImageId,
  ]);

  const retainSnapshotSourceForImport = useCallback(async (file: SnapshotByteSource): Promise<(() => Promise<void>) | null> => {
    if (!('retain' in file) || typeof file.retain !== 'function' || typeof file.close !== 'function') {
      return null;
    }
    await file.retain(); // Retain before restore so large lazy media cannot expire during import.
    return file.close.bind(file);
  }, []);

  // Restore a snapshot file into state, validating each option before applying it.
  const importSnapshotFromFileForOperation = useCallback(async (
    file: SnapshotByteSource,
    operationId: SnapshotOperationId,
    options?: SnapshotImportOptions,
  ): Promise<boolean> => {
    activeImportCountRef.current += 1;
    let activationRefused = false;
    let retainedSourceCloser: (() => Promise<void>) | null = null;
    let sourceActivated = false;
    let sourceClosed = false;
    const closeUnactivatedSource = async (): Promise<void> => {
      if (sourceClosed) return;
      sourceClosed = true;
      const closeSource = retainedSourceCloser ?? (() => closeSnapshotByteSource(file));
      await closeSource().catch(error => console.error(error));
      retainedSourceCloser = null;
    }; // One cleanup path covers retained, unretained, staged, and desktop sources.
    try {
      if (!isSnapshotOperationCurrent(operationId)) {
        await closeUnactivatedSource();
        if (options?.throwOnError) throw new Error('Snapshot import was superseded or the workspace closed.');
        return true;
      }
      retainedSourceCloser = await retainSnapshotSourceForImport(file);
      if (!isSnapshotOperationCurrent(operationId)) {
        await closeUnactivatedSource();
        if (options?.throwOnError) throw new Error('Snapshot import was superseded or the workspace closed.');
        return true;
      }
      const restored = await restoreSnapshotFromFile(file, {
        brushSize,
        eraserSize,
        brushColor,
      });
      if (!isSnapshotOperationCurrent(operationId)) {
        await closeUnactivatedSource();
        if (options?.throwOnError) throw new Error('Snapshot import was superseded or the workspace closed.');
        return true;
      }

      const nextState: AppState = {
        images: restored.images,
        paths: restored.paths,
        notes: restored.notes,
        nodeGraph: restored.nodeGraph,
        fluxImageLayout: restored.meta?.fluxImageBoundingBoxes?.length
          ? { anchor: restored.meta.fluxImageLayoutAnchor, regions: restored.meta.fluxImageBoundingBoxes } : undefined,
      };

      if (options?.beforeActivate) {
        let shouldActivate: boolean | void;
        try {
          shouldActivate = await options.beforeActivate(() => isSnapshotOperationCurrent(operationId));
        } catch (refusal) {
          activationRefused = true;
          throw refusal;
        }
        const isSuperseded = !isSnapshotOperationCurrent(operationId);
        if (isSuperseded || shouldActivate === false) {
          await closeUnactivatedSource();
          if (isSuperseded && options.throwOnError) throw new Error('Snapshot import was superseded or the workspace closed.');
          return isSuperseded;
        }
      }

      resetHistory(nextState);

      const meta = restored.meta;
      nodeViewPlace?.restore(meta?.nodeView);
      storedContentRef.current = !options?.hostManagedPersistence && typeof meta?.prompt === 'string'
        ? { content: { ...nextState, prompt: meta.prompt }, backup: options?.backup } : null;
      const fluxImageSettings = resolveFlux3ImageSettings(meta);
      setFlux3ImageAspectRatio?.(fluxImageSettings.flux3ImageAspectRatio);
      setFlux3ImageResolution?.(fluxImageSettings.flux3ImageResolution);
      const restoredSourceVideoId = typeof meta?.sourceVideoId === 'string'
        && restored.images.some(image => image.id === meta.sourceVideoId && image.mediaType === 'video')
        ? meta.sourceVideoId
        : null;
      setSourceVideoId(restoredSourceVideoId); // Restore only a source role backed by a video in this snapshot.
      const maxRestoredNoteLabel = restored.notes.reduce((max, note) => Math.max(max, note.label ?? 0), 0);
      const restoredNoteLabelCounter = typeof meta?.noteLabelCounter === 'number' && Number.isFinite(meta.noteLabelCounter)
        ? Math.floor(meta.noteLabelCounter)
        : 1;
      noteLabelCounterRef.current = Math.max(restoredNoteLabelCounter, maxRestoredNoteLabel + 1, 1);
      setJimengSessionId(
        typeof meta?.jimengSessionId === 'number' && Number.isInteger(meta.jimengSessionId) && meta.jimengSessionId >= 0
          ? meta.jimengSessionId
          : 0,
      ); // Every imported document owns its Jimeng session; legacy and metadata-free snapshots use zero.
      setSeedanceArkSettings(normalizeVolcengineSettings(meta?.seedanceArkSettings));
      setFlux3Variant('smart');
      setFlux3AspectRatio('auto');
      setFlux3Resolution('720p');
      setFlux3Duration('auto');
      setFlux3GenerateAudio(true);
      setFlux3KeyframeTimings([]); // Snapshots created before Flux 3 use safe family defaults.
      const restoredHappyWan = resolveHappyWanSettings(meta?.happyWan, meta?.falModelId);
      setHappyWan(restoredHappyWan);
      setRestoredHappyWan?.(meta && isHappyWanVideoModel(meta.falModelId) && typeof meta.prompt === 'string'
        && restoredSourceVideoId && restoredHappyWan.action === 'extend'
        ? { prompt: meta.prompt, modelId: normalizeFalModelId(meta.falModelId), sourceVideoId: restoredSourceVideoId } : undefined);
      const restoredKlingV4 = resolveKlingV4RunSettings({
        modelId: isKlingV4Variant(meta?.klingV4Variant) ? undefined : meta?.falModelId,
        variant: meta?.klingV4Variant,
        resolution: meta?.klingV4Resolution,
        aspectRatio: meta?.klingV4AspectRatio,
        duration: meta?.klingV4Duration,
      });
      setKlingV4Variant(restoredKlingV4.variant);
      setKlingV4Resolution(restoredKlingV4.resolution);
      setKlingV4AspectRatio(restoredKlingV4.aspectRatio);
      setKlingV4Duration(restoredKlingV4.duration);
      const restoredKlingV45 = resolveKlingV45RunSettings({
        resolution: meta?.klingV45Resolution,
        aspectRatio: meta?.klingV45AspectRatio,
        duration: meta?.klingV45Duration,
      });
      setKlingV45Resolution(restoredKlingV45.resolution);
      setKlingV45AspectRatio(restoredKlingV45.aspectRatio);
      setKlingV45Duration(restoredKlingV45.duration);
      const restoredMuseVideo2 = resolveMuseVideo2RunSettings({
        modelId: isMuseVideo2Variant(meta?.museVideo2Variant) ? undefined : meta?.falModelId,
        variant: meta?.museVideo2Variant,
        resolution: meta?.museVideo2Resolution,
        aspectRatio: meta?.museVideo2AspectRatio,
        duration: meta?.museVideo2Duration,
      });
      setMuseVideo2Variant(restoredMuseVideo2.variant);
      setMuseVideo2Resolution(restoredMuseVideo2.resolution);
      setMuseVideo2AspectRatio(restoredMuseVideo2.aspectRatio);
      setMuseVideo2Duration(restoredMuseVideo2.duration);
      if (meta) {
        const validAppMode: AppMode =
          meta.appMode === 'CANVAS'
            ? 'CANVAS'
            : (meta.appMode === 'ANNOTATE' || meta.appMode === 'INPAINT')
              ? 'ANNOTATE'
              : 'CANVAS';
        setAppMode(validAppMode);

        const validTool = Object.values(Tool).includes(meta.tool) ? meta.tool : Tool.PAN;
        setTool(validTool);

        if (typeof meta.brushSize === 'number' && Number.isFinite(meta.brushSize) && meta.brushSize > 0) {
          setBrushSize(meta.brushSize);
        }
        if (typeof meta.eraserSize === 'number' && Number.isFinite(meta.eraserSize) && meta.eraserSize > 0) {
          setEraserSize(meta.eraserSize);
        }
        if (typeof meta.brushColor === 'string' && meta.brushColor.length > 0) {
          setBrushColor(meta.brushColor);
        }
        if (typeof meta.prompt === 'string') {
          setPrompt(meta.prompt);
        }
        if (meta.apiProvider === 'google' || meta.apiProvider === 'fal') {
          if (providerAvailability[meta.apiProvider]) {
            setApiProvider(meta.apiProvider);
          } else if (availableProviders.length > 0) {
            setApiProvider(availableProviders[0]);
          }
        }
        const normalizedFalModelId = validAppMode === 'ANNOTATE' && isRetiredImageModelId(meta.falModelId)
          ? DEFAULT_FAL_IMAGE_MODEL_ID
          : normalizeFalModelId(meta.falModelId);
        if (normalizedFalModelId) {
          if (isFalVideoModelId(normalizedFalModelId)) {
            setFalModelMode('video');
            setFalVideoModelId(normalizedFalModelId);
          } else if (isFalImageModelId(normalizedFalModelId)) {
            setFalModelMode('image');
            setFalImageModelId(normalizedFalModelId);
          }
        }
        if (isFalImageSizeSelectionValue(meta.falImageSizeSelection)) {
          setFalImageSizeSelection(meta.falImageSizeSelection);
        }
        if (isFalAspectRatioSelectionValue(meta.falAspectRatioSelection)) {
          setFalAspectRatioSelection(meta.falAspectRatioSelection);
        }
        if (isFalResolutionSelectionValue(meta.falResolutionSelection)) {
          setFalResolutionSelection(meta.falResolutionSelection);
        }
        if (typeof meta.falNumImages === 'number') {
          const maxFalNumImages = getFalNumImageMaxForModel(normalizedFalModelId); // Respect model-specific output cap on restore.
          setFalNumImages(Math.min(maxFalNumImages, Math.max(1, Math.floor(meta.falNumImages))));
        }
        if (typeof meta.falScaleFactor === 'number') {
          setFalScaleFactor(Math.min(10, Math.max(1, Math.round(meta.falScaleFactor))));
        }
        if (typeof meta.falNoiseScale === 'number') {
          const normalizedNoise = Number.isFinite(meta.falNoiseScale) ? meta.falNoiseScale : 0.1;
          const roundedNoise = Math.round(normalizedNoise * 10) / 10;
          setFalNoiseScale(Math.min(1, Math.max(0.1, roundedNoise)));
        }
        if (typeof meta.falCreativity === 'number') {
          const normalizedCreativity = Number.isFinite(meta.falCreativity)
            ? Math.round(meta.falCreativity * 2) / 2
            : 0;
          setFalCreativity(Math.min(10, Math.max(0, normalizedCreativity)));
        }
        if (meta.wanTargetResolution === '720p' || meta.wanTargetResolution === '1080p') {
          setWanTargetResolution(meta.wanTargetResolution);
        }
        if (typeof meta.wanCreativity === 'number') {
          const normalizedWanCreativity = Number.isFinite(meta.wanCreativity)
            ? Math.round(meta.wanCreativity)
            : 1;
          setWanCreativity(Math.min(4, Math.max(0, normalizedWanCreativity)) as WanCreativity);
        }
        if (meta.wanAnimateVariant === 'replace' || meta.wanAnimateVariant === 'move') {
          setWanAnimateVariant(meta.wanAnimateVariant);
        }
        if (meta.wanAnimateSteps === '10' || meta.wanAnimateSteps === '20' || meta.wanAnimateSteps === '30' || meta.wanAnimateSteps === '40') {
          setWanAnimateSteps(meta.wanAnimateSteps);
        }
        if (meta.wanAnimateResolution === '480p' || meta.wanAnimateResolution === '580p' || meta.wanAnimateResolution === '720p') {
          setWanAnimateResolution(meta.wanAnimateResolution);
        }
        if (meta.wanAnimateShift === '5.0' || meta.wanAnimateShift === '6.0' || meta.wanAnimateShift === '7.0' || meta.wanAnimateShift === '8.0' || meta.wanAnimateShift === '9.0' || meta.wanAnimateShift === '10.0') {
          setWanAnimateShift(meta.wanAnimateShift);
        }
        if (meta.wanAnimateQuality === 'high' || meta.wanAnimateQuality === 'maximum') {
          setWanAnimateQuality(meta.wanAnimateQuality);
        }
        if (typeof meta.wanAnimateUseTurbo === 'boolean') {
          setWanAnimateUseTurbo(meta.wanAnimateUseTurbo);
        }
        if (typeof meta.heygenEnableCaption === 'boolean') {
          setHeygenEnableCaption(meta.heygenEnableCaption);
        }
        if (typeof meta.heygenEnableDynamicDuration === 'boolean') {
          setHeygenEnableDynamicDuration(meta.heygenEnableDynamicDuration);
        }
        if (typeof meta.heygenDisableMusicTrack === 'boolean') {
          setHeygenDisableMusicTrack(meta.heygenDisableMusicTrack);
        }
        if (typeof meta.heygenEnableSpeechEnhancement === 'boolean') {
          setHeygenEnableSpeechEnhancement(meta.heygenEnableSpeechEnhancement);
        }
        if (isGrokImagineVideoDurationSelectionValue(meta.grokImagineVideoDuration)) {
          setGrokImagineVideoDuration(meta.grokImagineVideoDuration);
        }
        if (isGrokImagineVideoResolutionSelectionValue(meta.grokImagineVideoResolution)) {
          setGrokImagineVideoResolution(meta.grokImagineVideoResolution);
        }
        if (isGrokImagineVideoAspectRatioSelectionValue(meta.grokImagineVideoAspectRatio)) {
          setGrokImagineVideoAspectRatio(meta.grokImagineVideoAspectRatio);
        }
        const normalizedVeoVariant = normalizeVeo31Variant(meta.veo31Variant);
        if (normalizedVeoVariant) {
          setVeo31Variant(normalizedVeoVariant);
        }
        if (isVeo31DurationSelectionValue(meta.veo31Duration)) {
          setVeo31Duration(meta.veo31Duration);
        }
        if (isVeo31ResolutionSelectionValue(meta.veo31Resolution)) {
          setVeo31Resolution(meta.veo31Resolution);
        }
        if (isVeo31AspectRatioSelectionValue(meta.veo31AspectRatio)) {
          setVeo31AspectRatio(meta.veo31AspectRatio);
        }
        if (typeof meta.veo31GenerateAudio === 'boolean') {
          setVeo31GenerateAudio(meta.veo31GenerateAudio);
        }
        if (isWan27VideoResolutionSelectionValue(meta.wan27VideoResolution)) {
          setWan27VideoResolution(meta.wan27VideoResolution);
        }
        if (isWan27VideoDurationSelectionValue(meta.wan27VideoDuration)) {
          setWan27VideoDuration(meta.wan27VideoDuration);
        }
        if (isWan27VideoAspectRatioSelectionValue(meta.wan27VideoAspectRatio)) {
          setWan27VideoAspectRatio(meta.wan27VideoAspectRatio);
        }
        if (typeof meta.wan27VideoPromptExpansion === 'boolean') {
          setWan27VideoPromptExpansion(meta.wan27VideoPromptExpansion);
        }
        setWan27VideoVariant(isWan27VideoVariant(meta.wan27VideoVariant) ? meta.wan27VideoVariant : 'smart');
        if (meta.wan27VideoAudioSetting === 'auto' || meta.wan27VideoAudioSetting === 'origin') {
          setWan27VideoAudioSetting(meta.wan27VideoAudioSetting);
        }
        if (isSeedance2Variant(meta.seedance2Variant)) {
          setSeedance2Variant(meta.seedance2Variant);
        }
        if (isJimengSeedance2ModelVersion(meta.seedance2JimengModelVersion)) {
          handleSeedance2JimengModelVersionChange(meta.seedance2JimengModelVersion);
        }
        handleSeedance2VolcengineModelChange(
          isSeedance2VolcengineModel(meta.seedance2VolcengineModel) ? meta.seedance2VolcengineModel : 'standard',
        ); // Snapshots created before sub-model persistence used Volcengine Standard.
        if (isSeedance2AspectRatioSelectionValue(meta.seedance2AspectRatio)) {
          setSeedance2AspectRatio(meta.seedance2AspectRatio);
        }
        if (isSeedance2ResolutionSelectionValue(meta.seedance2Resolution)) {
          setSeedance2Resolution(meta.seedance2Resolution);
        }
        if (isSeedance2VolcengineDurationSelectionValue(meta.seedance2Duration)) {
          setSeedance2Duration(meta.seedance2Duration); // 2.5 snapshots may restore Auto or 16-30s; the model-change clamp narrows 2.0 picks.
        }
        if (typeof meta.seedance2GenerateAudio === 'boolean') {
          setSeedance2GenerateAudio(meta.seedance2GenerateAudio);
        }
        if (typeof meta.seedance2CameraFixed === 'boolean') {
          setSeedance2CameraFixed(meta.seedance2CameraFixed);
        }
        if (isSeedance2OutputFormatSelectionValue(meta.seedance2OutputFormat)) {
          setSeedance2OutputFormat(meta.seedance2OutputFormat);
        }
        if (isSeedance25Variant(meta.seedance25Variant)) {
          setSeedance25Variant(meta.seedance25Variant);
        }
        if (isSeedance25AspectRatioSelectionValue(meta.seedance25AspectRatio)) {
          setSeedance25AspectRatio(meta.seedance25AspectRatio);
        }
        if (isSeedance25ResolutionSelectionValue(meta.seedance25Resolution)) {
          setSeedance25Resolution(meta.seedance25Resolution);
        }
        if (isSeedance25DurationSelectionValue(meta.seedance25Duration)) {
          setSeedance25Duration(meta.seedance25Duration);
        }
        if (typeof meta.seedance25GenerateAudio === 'boolean') {
          setSeedance25GenerateAudio(meta.seedance25GenerateAudio);
        }
        setSeedance25Draft(meta.seedance25Draft === true);
        const restoredFlux3 = resolveFlux3Settings({
          flux3Variant: isFlux3Variant(meta.flux3Variant) ? meta.flux3Variant : undefined,
          flux3AspectRatio: isFlux3AspectRatio(meta.flux3AspectRatio) ? meta.flux3AspectRatio : undefined,
          flux3Resolution: isFlux3Resolution(meta.flux3Resolution) ? meta.flux3Resolution : undefined,
          flux3Duration: isFlux3Duration(meta.flux3Duration) ? meta.flux3Duration : undefined,
          flux3GenerateAudio: typeof meta.flux3GenerateAudio === 'boolean' ? meta.flux3GenerateAudio : undefined,
          flux3KeyframeTimings: parseFlux3KeyframeTimings(meta.flux3KeyframeTimings),
        }); // Keyframes and First & Last Frame cannot keep `auto` after restore.
        setFlux3Variant(restoredFlux3.flux3Variant);
        setFlux3AspectRatio(restoredFlux3.flux3AspectRatio);
        setFlux3Resolution(restoredFlux3.flux3Resolution);
        setFlux3Duration(restoredFlux3.flux3Duration);
        setFlux3GenerateAudio(restoredFlux3.flux3GenerateAudio);
        setFlux3KeyframeTimings(restoredFlux3.flux3KeyframeTimings);
        if (isJimengMultiframeDurationSelectionValue(meta.jimengMultiframeDuration)) {
          setJimengMultiframeDuration(meta.jimengMultiframeDuration);
        }
        if (isJimengMultiframeResolutionSelectionValue(meta.jimengMultiframeResolution)) {
          setJimengMultiframeResolution(meta.jimengMultiframeResolution);
        }
        if (isKlingV3DurationSelectionValue(meta.klingV3Duration)) {
          setKlingV3Duration(meta.klingV3Duration);
        }
        if (typeof meta.klingV3GenerateAudio === 'boolean') {
          setKlingV3GenerateAudio(meta.klingV3GenerateAudio);
        }
        if (isKlingV3CfgScaleSelectionValue(meta.klingV3CfgScale)) {
          setKlingV3CfgScale(meta.klingV3CfgScale);
        }
        if (typeof meta.klingV3MultiPromptEnabled === 'boolean') {
          setKlingV3MultiPromptEnabled(meta.klingV3MultiPromptEnabled);
        }
        if (typeof meta.klingV3MultiPrompt === 'string') {
          setKlingV3MultiPrompt(meta.klingV3MultiPrompt);
        }
        if (isKlingV3ShotDurationSelectionValue(meta.klingV3Shot1Duration)) {
          setKlingV3Shot1Duration(meta.klingV3Shot1Duration);
        }
        if (isKlingV3ShotDurationSelectionValue(meta.klingV3Shot2Duration)) {
          setKlingV3Shot2Duration(meta.klingV3Shot2Duration);
        }
        setSelectedImageIds(Array.isArray(meta.selectedImageIds) ? [...meta.selectedImageIds] : []);
        setReferenceImageIds(Array.isArray(meta.referenceImageIds) ? [...meta.referenceImageIds] : []);
        setReferenceVideoIds(Array.isArray(meta.referenceVideoIds) ? [...meta.referenceVideoIds] : []);
        setReferenceAudioIds(Array.isArray(meta.referenceAudioIds) ? [...meta.referenceAudioIds] : []);
        setSeedanceReferenceOrderIds(Array.isArray(meta.seedanceReferenceOrderIds) ? [...meta.seedanceReferenceOrderIds] : []); // Older snapshots safely fall back to rebuilding the order.
        setElementImageIds(Array.isArray(meta.elementImageIds) ? [...meta.elementImageIds] : []);
        if (typeof meta.videoLastFrameImageId === 'string' && meta.videoLastFrameImageId.length > 0) {
          setVideoLastFrameImageId(meta.videoLastFrameImageId);
        } else {
          setVideoLastFrameImageId(null);
        }
      } else {
        clearDocumentSelection();
      }

      const hasMigratedAreas = restored.migratedVideoAreaCount > 0;
      if (restored.sourceRetention === 'not-required' && retainedSourceCloser && !hasMigratedAreas) {
        void retainedSourceCloser().catch(error => console.error(error)); // Legacy JSON media is fully materialized after restore.
        retainedSourceCloser = null;
      }
      const previousClosers = retainedSnapshotSourceClosersRef.current;
      retainedSnapshotSourceClosersRef.current = retainedSourceCloser ? [retainedSourceCloser] : [];
      const importedFileName = getSnapshotSourceFileName(file);
      const original = hasMigratedAreas ? trackOriginalSnapshot(file, importedFileName) : undefined;
      originalSnapshotRef.current = original ?? null;
      const importedAutosaveTarget = restored.sourceFormat === 'binary-v2' && isCurrentSnapshotFileName(importedFileName)
        ? options?.autosaveTarget ?? null
        : null; // Only content verified as the current binary format may be overwritten in place.
      autosaveSessionRef.current = importedAutosaveTarget
        ? {
            id: crypto.randomUUID(),
            createdAt: Date.now(),
            fileName: importedFileName,
            primaryTarget: importedAutosaveTarget,
            original,
            savedState: nextState,
          }
        : null; // Read-only and legacy imports must not inherit the previous file destination.
      setActiveSnapshotFileName(importedFileName);
      sourceActivated = true;
      setError(!options?.hostManagedPersistence && isCurrentSnapshotFileName(importedFileName) && !importedAutosaveTarget
        ? { key: 'snapshot.readOnly' }
        : null); // Keep every targetless .bcsnap import visibly read-only, regardless of its detected format.
      showImportToasts(getImportToasts(restored), setToastMessage, () => isSnapshotOperationCurrent(operationId));
      void Promise.all(previousClosers.map(close => close().catch(error => console.error(error)))); // Cleanup cannot delay document activation.
      return true;
    } catch (err) {
      if (!activationRefused) console.error(err);
      if (!activationRefused && isSnapshotOperationCurrent(operationId)) {
        setError(err instanceof Error ? err.message : { key: 'snapshot.importFailed' });
      }
      if (!sourceActivated) {
        await closeUnactivatedSource(); // Failed imports should not keep staged or desktop handles open.
      }
      if (options?.throwOnError) throw err;
      return true;
    } finally {
      activeImportCountRef.current -= 1;
      if (isSnapshotOperationCurrent(operationId)) {
        setIsFileMenuOpen(false);
      }
    }
  }, [
    availableProviders,
    brushColor,
    brushSize,
    eraserSize,
    providerAvailability,
    isSnapshotOperationCurrent,
    retainSnapshotSourceForImport,
    resetHistory,
    setRestoredHappyWan,
    handleSeedance2JimengModelVersionChange,
    handleSeedance2VolcengineModelChange,
    setApiProvider,
    setAppMode,
    setBrushColor,
    setBrushSize,
    setEraserSize,
    setFalAspectRatioSelection,
    setFalCreativity,
    setWanTargetResolution,
    setWanCreativity,
    setWanAnimateVariant,
    setWanAnimateSteps,
    setWanAnimateResolution,
    setWanAnimateShift,
    setWanAnimateQuality,
    setWanAnimateUseTurbo,
    setGrokImagineVideoDuration,
    setGrokImagineVideoResolution,
    setGrokImagineVideoAspectRatio,
    setVeo31Variant,
    setVeo31Duration,
    setVeo31Resolution,
    setVeo31AspectRatio,
    setVeo31GenerateAudio,
    setSeedance2Variant,
    setSeedance2AspectRatio,
    setSeedance2Resolution,
    setSeedance2Duration,
    setSeedance2GenerateAudio,
    setSeedance2CameraFixed,
    setSeedance2OutputFormat,
    setSeedanceArkSettings,
    setSeedance25Variant,
    setSeedance25AspectRatio,
    setSeedance25Resolution,
    setSeedance25Duration,
    setSeedance25GenerateAudio,
    setSeedance25Draft,
    setHappyWan,
    setKlingV4Variant,
    setKlingV4Resolution,
    setKlingV4AspectRatio,
    setKlingV4Duration,
    setKlingV45Resolution,
    setKlingV45AspectRatio,
    setKlingV45Duration,
    setMuseVideo2Variant,
    setMuseVideo2Resolution,
    setMuseVideo2AspectRatio,
    setMuseVideo2Duration,
    setJimengMultiframeDuration,
    setJimengMultiframeResolution,
    setJimengSessionId,
    setFalImageModelId,
    setFalImageSizeSelection,
    setFalModelMode,
    setFalNoiseScale,
    setFalNumImages,
    setFalResolutionSelection,
    setFalScaleFactor,
    setFalVideoModelId,
    setPrompt,
    setFlux3ImageAspectRatio,
    setFlux3ImageResolution,
    setReferenceAudioIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setElementImageIds,
    setSelectedImageIds,
    setSourceVideoId,
    noteLabelCounterRef,
    setTool,
    setVideoLastFrameImageId,
    setError,
    setToastMessage,
    setIsFileMenuOpen,
  ]);

  const detachSnapshotTarget = (): void => {
    autosaveSessionRef.current = null;
    originalSnapshotRef.current = null;
    setActiveSnapshotFileName(null);
  };

  const performClose = async ({ beforeActivate }: SnapshotCloseOptions, onFileSave: (saved: Promise<boolean>) => void): Promise<SnapshotCloseOutcome> => {
    const isEmpty = isCanvasContentEmpty({ images: displayedImages, notes: displayedNotes, paths: displayedPaths, nodeGraph });
    if (isEmpty && activeSnapshotFileName === null) return { status: 'nothing_open' };
    if (pendingExport.current) return { status: 'exporting' };
    const operationId = reserveSnapshotOperation();
    const isCurrent = () => isSnapshotOperationCurrent(operationId);
    const shouldClose = await beforeActivate?.(isCurrent);
    if (!isCurrent()) return { status: 'superseded' };
    if (shouldClose === false) return { status: 'cancelled' };

    onFileSave(latestSaveWhileClosing.current());
    detachSnapshotTarget();
    resetHistory({ images: [], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH });
    nodeViewPlace?.restore(undefined);
    storedContentRef.current = null;
    noteLabelCounterRef.current = 1;
    clearDocumentSelection();
    setSourceVideoId(null);
    setRestoredHappyWan?.(undefined);
    setJimengSessionId(0);
    setFlux3KeyframeTimings([]);
    setPrompt('');
    setError(null);
    const previousClosers = retainedSnapshotSourceClosersRef.current;
    retainedSnapshotSourceClosersRef.current = [];
    void Promise.all(previousClosers.map(close => close().catch(error => console.error(error))));
    return { status: 'closed', fileName: activeSnapshotFileName };
  };

  const closeSnapshot = (options: SnapshotCloseOptions = {}): Promise<SnapshotCloseOutcome> => {
    let fileSave = Promise.resolve(true);
    const outcome = performClose(options, saved => { fileSave = saved; });
    if (activeSnapshotFileName === null) return outcome;
    const closed = outcome.then(() => {}, () => {});
    const closingFile: ClosingFile = { fileName: activeSnapshotFileName, closed, saved: closed.then(() => fileSave) };
    closingFilesRef.current.add(closingFile);
    void closingFile.saved.finally(() => closingFilesRef.current.delete(closingFile));
    return outcome;
  };

  const findClosingFiles = useCallback((fileName: string): ClosingFile[] => {
    const files = [...closingFilesRef.current].filter(file => isSameSnapshotFileName(file.fileName, fileName));
    const session = autosaveSessionRef.current;
    if (session?.primaryTarget && session.pendingSave && isSameSnapshotFileName(session.fileName, fileName)) {
      const saved = session.pendingSave.outcome.then(outcome => outcome.status === 'saved');
      files.push({ fileName, closed: Promise.resolve(), saved });
    }
    return files;
  }, []);

  const waitForClosingFiles = useCallback(async (files: readonly ClosingFile[], claimOpen: () => boolean): Promise<boolean> => {
    await Promise.all(files.map(file => file.closed));
    if (!claimOpen()) return true;
    const notice: UiMessage = { key: 'snapshot.finishingSave', values: { name: files[0].fileName } };
    const noticeTimer = setTimeout(() => setToastMessage(notice), SAVE_NOTICE_DELAY_MS);
    const dropNotice = () => {
      clearTimeout(noticeTimer);
      setToastMessage(current => (current === notice ? null : current));
    };
    dropSaveNoticeRef.current = dropNotice;
    const saved = await Promise.all(files.map(file => file.saved));
    dropNotice();
    return saved.every(Boolean);
  }, [setToastMessage]);

  const runBeforeImport = useCallback(async (source: SnapshotByteSource, beforeImport?: SnapshotBeforeImport): Promise<void> => {
    if (beforeImport) await prepareSnapshotSource(source, () => beforeImport(getSnapshotSourceFileName(source)));
  }, []);

  const importSnapshotFromFile = useCallback((file: SnapshotByteSource, options?: SnapshotImportOptions): Promise<boolean> => (
    importSnapshotFromFileForOperation(file, reserveSnapshotOperation(), options)
  ), [importSnapshotFromFileForOperation, reserveSnapshotOperation]);

  // Use File System Access API when available; fall back to hidden input for older browsers.
  const importSnapshotWithPicker = useCallback(async (onFallback: () => void, pickerOptions?: SnapshotPickerOptions): Promise<SnapshotPickerOutcome> => {
    const pickerStartOperationId = latestSnapshotOperationIdRef.current;
    let operationId: SnapshotOperationId | null = null;
    const forAgent = pickerOptions?.forAgent === true;
    const canPublishPickerFeedback = (): boolean => !forAgent && (operationId === null
      ? isWorkspaceOpen() && latestSnapshotOperationIdRef.current === pickerStartOperationId
      : isSnapshotOperationCurrent(operationId)); // Older picker failures cannot overwrite feedback from newer work.
    const importOptions = { throwOnError: forAgent, beforeActivate: pickerOptions?.beforeActivate };
    const reserveForUser = () => {
      if (!forAgent) operationId = reserveSnapshotOperation();
    };
    const reserveForAgent = (): SnapshotOperationId => {
      if (operationId === null) operationId = reserveSnapshotOperation();
      return operationId;
    };
    const isPickerOperationStale = () => operationId !== null && !isSnapshotOperationCurrent(operationId);
    const canReopen = async (closingFiles: readonly ClosingFile[]): Promise<boolean> => {
      let claimedOperationId = latestSnapshotOperationIdRef.current;
      const isLatest = () => isSnapshotOperationCurrent(claimedOperationId);
      const isSaved = await waitForClosingFiles(closingFiles, () => {
        if (!isLatest()) return false;
        reserveForUser();
        claimedOperationId = latestSnapshotOperationIdRef.current;
        return true;
      });
      if (!isLatest()) return false;
      if (!isSaved && forAgent) throw new Error('The latest changes could not be saved to this file, so it was not opened. Look for a copy in Backups.');
      return isSaved;
    };
    const desktopOpenSnapshotFile = snapshotFileMenu?.openSnapshotFile;
    if (desktopOpenSnapshotFile) {
      try {
        const picked = await desktopOpenSnapshotFile();
        if (picked.canceled === true) {
          return { status: 'cancelled' };
        }
        const { autosaveId } = picked;
        const reopenSnapshotFile = snapshotFileMenu?.reopenSnapshotFile;
        const closingFiles = autosaveId && reopenSnapshotFile ? findClosingFiles(picked.fileName) : [];
        let result = picked;
        if (autosaveId && reopenSnapshotFile && closingFiles.length > 0) {
          await closeSnapshotByteSource(createDesktopSnapshotSource(picked, snapshotFileMenu));
          if (!await canReopen(closingFiles)) return { status: 'failed' };
          const reopened = await reopenSnapshotFile({ autosaveId });
          if (reopened.canceled === true) return { status: 'cancelled' };
          result = reopened;
        } else {
          reserveForUser();
        }
        const source = createDesktopSnapshotSource(result, snapshotFileMenu);
        await runBeforeImport(source, pickerOptions?.beforeImport);
        const autosaveTarget = typeof result.autosaveId === 'string'
          ? { kind: 'desktop' as const, autosaveId: result.autosaveId }
          : undefined;
        if (!await importSnapshotFromFileForOperation(source, reserveForAgent(), { ...importOptions, autosaveTarget })) return { status: 'cancelled' };
        return { status: 'imported', fileName: getSnapshotSourceFileName(source) };
      } catch (err) {
        if (forAgent) throw err;
        if (!canPublishPickerFeedback()) return { status: 'failed' };
        console.error(err);
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError({ key: 'snapshot.importFailed' });
        }
        return { status: 'failed' };
      }
    }

    const win = window as unknown as { showOpenFilePicker?: (options?: unknown) => Promise<unknown[]> };
    if (typeof win.showOpenFilePicker === 'function') {
      try {
        const [pickerResult] = await win.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'Canvas Snapshot',
              accept: {
                'application/octet-stream': ['.bcsnap'],
                'application/json': ['.json'],
              },
            },
          ],
        });
        if (!pickerResult) return { status: 'cancelled' };
        if (!isFileSystemFileHandle(pickerResult)) {
          throw new Error('Selected snapshot file handle is unavailable.');
        }
        const fileHandle = pickerResult;
        const closingFiles = findClosingFiles(fileHandle.name);
        if (closingFiles.length === 0) reserveForUser();
        const approvedAutosaveTarget = isCurrentSnapshotFileName(fileHandle.name)
          ? await getAutosaveApprovedFileHandle(fileHandle)
          : null; // Ask while picker activation is current; denied imports remain read-only.
        if (closingFiles.length > 0 && !await canReopen(closingFiles)) return { status: 'failed' };
        if (isPickerOperationStale()) return { status: 'failed' };
        const file = await fileHandle.getFile();
        if (isPickerOperationStale()) return { status: 'failed' };
        await runBeforeImport(file, pickerOptions?.beforeImport);
        if (isPickerOperationStale()) return { status: 'failed' };
        const importOperationId = reserveForAgent();
        let importSource: SnapshotByteSource = file;
        let autosaveTarget: FileSystemFileHandle | undefined;
        if (approvedAutosaveTarget) {
          try {
            importSource = await createBrowserSnapshotWorkingSource(file); // Keep lazy media stable while autosave replaces the selected file.
            autosaveTarget = approvedAutosaveTarget;
          } catch (workingSourceError) {
            if (!isSnapshotOperationCurrent(importOperationId)) return { status: 'failed' };
            console.warn('Writable snapshot import could not create a stable browser working copy.', workingSourceError); // Safe fallback keeps the import read-only.
          }
        }
        if (!await importSnapshotFromFileForOperation(importSource, importOperationId, { ...importOptions, autosaveTarget })) return { status: 'cancelled' };
        return { status: 'imported', fileName: fileHandle.name };
      } catch (err) {
        const errorName = err && typeof err === 'object' && 'name' in err ? err.name : null;
        if (errorName === 'AbortError') return { status: 'cancelled' };
        if (forAgent && (errorName === 'SecurityError' || errorName === 'NotAllowedError') && operationId === null) return { status: 'needs_user_click' };
        if (forAgent) throw err;
        if (!canPublishPickerFeedback()) return { status: 'failed' };
        console.error(err);
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError({ key: 'snapshot.importFailed' });
        }
        return { status: 'failed' };
      }
    }
    if (forAgent) return { status: 'unavailable' };
    onFallback();
    return { status: 'fallback' };
  }, [importSnapshotFromFileForOperation, isSnapshotOperationCurrent, reserveSnapshotOperation, runBeforeImport, setError, findClosingFiles, waitForClosingFiles]);

  const saveSafetyBackup = useCallback(async (keepIds: readonly string[] = []): Promise<SafetyBackupOutcome> => {
    const snapshotState = prepareStateForSnapshot({
      images: displayedImages,
      notes: displayedNotes,
      paths: displayedPaths,
      nodeGraph,
    });
    if (isCanvasContentEmpty(snapshotState)) return 'skipped_empty';
    const content: CanvasContent = {
      images: displayedImages,
      paths: displayedPaths,
      notes: displayedNotes,
      nodeGraph,
      fluxImageLayout,
      prompt,
    };
    const stored = storedContentRef.current;
    if (stored && isSameCanvasContent(stored.content, content)) {
      const { backup } = stored;
      if (!backup) return 'skipped_unchanged';
      const current = (await listBackupSessions()).find(session => session.id === backup.id);
      if (current && (!('fileName' in backup) || matchesBackupSelection(current, backup))) return 'skipped_unchanged';
    }
    assertWorkspaceOpen();
    const id = crypto.randomUUID();
    const savedAt = Date.now();
    const fileName = autosaveSessionRef.current?.fileName ?? `banana-canvas-snapshot-${new Date(savedAt).toISOString().replace(/[:.]/g, '-')}.bcsnap`;
    const { fallbackCount } = await writeSnapshotWithMediaFallbacks(snapshotState, async snapshotBinary => {
      await saveBackupSessionBinary({
        id,
        createdAt: savedAt,
        updatedAt: savedAt,
        fileName,
        size: getSnapshotBinaryByteLength(snapshotBinary),
        kind: 'safety',
      }, snapshotBinary);
    });
    await pruneSafetyBackups(SAFETY_BACKUP_LIMIT, [id, ...keepIds]).catch(error => console.warn('Old safety backups could not be pruned.', error));
    if (fallbackCount > 0) {
      throw new Error(`${fallbackCount} media file${fallbackCount === 1 ? '' : 's'} could not be read, so the safety copy is incomplete.`);
    }
    storedContentRef.current = { content, backup: { id } };
    return 'saved';
  }, [
    assertWorkspaceOpen,
    displayedImages,
    displayedNotes,
    displayedPaths,
    nodeGraph,
    fluxImageLayout,
    prompt,
    writeSnapshotWithMediaFallbacks,
  ]);

  const writeSnapshot = useCallback((destination: SnapshotStreamingWritable): Promise<void> =>
    withSnapshotMediaLeases(displayedImages.map(image => image.file), async () => {
      await originalSnapshotRef.current?.keep().catch(error => console.warn('The original snapshot could not be backed up.', error));
      await writeSnapshotBinaryStreaming(await buildSnapshotBinary(), destination);
    }), [displayedImages, buildSnapshotBinary]); // Host persistence uses the same bounded writer as native exports.

  return {
    detachSnapshotTarget: () => {
      reserveSnapshotOperation();
      detachSnapshotTarget();
    }, // Host edits must never autosave into a previously opened document.
    writeSnapshot,
    activeSnapshotFileName,
    getPendingExport: () => pendingExport.current,
    exportSnapshot,
    importSnapshotFromFile,
    importSnapshotWithPicker,
    closeSnapshot,
    autosaveSnapshot,
    saveSnapshotNow,
    isSnapshotImporting: () => activeImportCountRef.current > 0,
    snapshotPickerNeedsClick: () => !snapshotFileMenu?.openSnapshotFile && 'showOpenFilePicker' in window && navigator.userActivation?.isActive === false,
    saveSafetyBackup,
    hasSnapshotFileTarget: () => Boolean(autosaveSessionRef.current?.primaryTarget),
  };
}
