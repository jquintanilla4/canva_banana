import { cleanBrowserStorageAtStartup } from './services/storage';
import { useSeedanceDraftFinalization } from './hooks/useSeedanceDraftFinalization';
import { useLocale } from './localization/LocaleProvider';
import { renderUiMessage, type UiMessage } from './localization/uiMessage';
import { localizeModelStatus } from './localization/modelUiCopy';
import { getActiveVolcengineSettings, getVolcengineAssetCounts, getVolcengineAssetMentions } from './services/volcengineSettings';
import { SvgLayerEditor } from './components/canvas/SvgLayerEditor';
import { useSvgLayerEditor } from './hooks/useSvgLayerEditor';
import { useWorkspaceApi } from './hooks/useWorkspaceApi';
import type { WorkspaceHandle, WorkspaceProps } from './workspaceTypes';
import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Toolbar } from './components/Toolbar';
import { Canvas, type CanvasEditApi } from './components/Canvas';
import type { AgentChrome, AgentViewOption } from './services/canvasAgent/types';
import { useAgentFiles } from './hooks/useAgentFiles';
import { useCanvasContent } from './hooks/useCanvasContent';
import { useCanvasAutosave } from './hooks/useCanvasAutosave';
import { useCanvasLoadGuard } from './hooks/useCanvasLoadGuard';
import { useCloseSnapshot } from './hooks/useCloseSnapshot';
import { useSaveSnapshot } from './hooks/useSaveSnapshot';
import { SaveProgressLine } from './components/SaveProgressLine';
import { useSnapshotShortcuts } from './hooks/useSnapshotShortcuts';
import type { BackupSessionSummary } from './services/backupService';
import type { SnapshotByteSource } from './services/snapshotService';
import { KEYBOARD_SHORTCUT_LABELS } from './utils/keyboardShortcutLabels';
import { localeOptions, normalizeLocale } from '../../localization/index.mjs';
import { MIN_STROKE_SIZE, MAX_STROKE_SIZE, KEYBOARD_STROKE_STEP } from './components/canvas/constants';
import { RecordingOverlay } from './components/RecordingOverlay';
import {
  Tool,
  AppMode,
  ApiProviderId,
  type CanvasImage,
  type CanvasNote,
  type CanvasRect,
  type GenerationInputs,
  type GenerationPlacedPayload,
} from './types';
import { FalQueuePanel } from './components/FalQueuePanel';
import { JimengCanvasApproval } from './components/JimengCanvasApproval';
import { JimengCanvasSetup } from './components/JimengCanvasSetup';
import { useJimengCanvas } from './hooks/useJimengCanvas';
import { JIMENG_CANVAS_VIDEO_CATALOG_PENDING } from './services/jimengCanvasVideoModels';
import { getJimengCanvasResumeId } from './services/jimengCanvasRecovery';
import { findJimengCanvasAttempt } from './services/jimengCanvasGeneration';
import { PromptChatPanel } from './components/PromptChatPanel';
import { NotesPanel } from './components/NotesPanel';
import {
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  getFalModelLabel,
} from './services/modelConfig';
import {
  buildPromptBarModelControls,
  getPromptBarModelOptions,
} from './services/promptBarConfig';
import { getSeedanceVideoPickerModelId, withSelectedSeedanceVideoPickerOption } from './services/seedanceVideoPicker';
import { getModelUiCapabilities, type ModelUiCapabilityContext } from './services/modelCapabilities';
import { getVideoFrameRoles } from './utils/videoFrameRoles';
import { hasImageOrVideoPromptMentions } from './utils/seedancePromptMentions';
import { hasMuseVideo2PromptMentions } from './services/museVideo2Config';
import { PromptFrameInputs } from './components/app/PromptFrameInputs';
import { getFlux3ImageLayoutWidthLimit } from './services/flux3ImageConfig';
import {
  getDefaultIdeogram46ContextWindowBox,
  isIdeogram46Model,
  isIdeogram46Over2kSize,
  validateIdeogram46ContextWindowBox,
} from './services/ideogram46Config';
import { hasIdeogram46MaskPaths } from './services/fal/ideogram46';
import { hasAnnotationPaths } from './services/fal/media';
import { getNanoBanana3StillInputs } from './services/nanoBanana3Config';
import { getSeedream55ModelProvider, SEEDREAM_55_JIMENG_CANVAS_MODEL_ID } from './services/seedream55Config';
import { buildFooterPromptBarControlsInput } from './services/promptBarSettingsView';
import { useBlindTestMode } from './hooks/useBlindTestMode';
import { isOverlapping } from './utils/canvasGeometry';
import { FileMenu } from './components/FileMenu';
import { WindowsTitleBar, WINDOWS_TITLE_BAR_HEIGHT } from './components/WindowsTitleBar';
import { ViewToolbar } from './components/ViewToolbar';
import { StatusBanner } from './components/StatusBanner';
import { StatusBanners } from './components/app/StatusBanners';
import { ImageResizeToast } from './components/ImageResizeToast';
import { GenerationCanvasNotifications, GenerationNoticePill } from './components/GenerationCanvasNotifications';
import { SnapshotFileName } from './components/SnapshotFileName';
import { useGeneration, type GenerationRunObserver } from './hooks/useGeneration';
import { getHappyWanAction, getHappyWanInputConflict, HAPPY_WAN_SUBMIT_LABELS, isHappyWanVideoModel, usesHappyWanReferences } from './services/happyWanConfig';
import { useCanvasReferenceLabels } from './hooks/useCanvasReferenceLabels';
import { useCanvasHistory } from './hooks/useCanvasHistory';
import { useSelectionState } from './hooks/useSelectionState';
import { useFalSettings } from './hooks/useFalSettings';
import { useSnapshotIO } from './hooks/useSnapshotIO';
import { useCanvasMediaActions } from './hooks/useCanvasMediaActions';
import { useFluxBatchCanvasPlacement } from './hooks/useFluxBatchCanvasPlacement';
import { useCanvasAgentHost } from './hooks/useCanvasAgentHost';
import { digestPaths, digestSentStrokes } from './services/canvasAgent/runInputsDigest';
import { blindModelNames, blindTestKeyOf } from './services/canvasAgent/modelNames';
import { scrubPromptBarControl } from './components/promptBarControls';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useAudioRecordingToCanvas } from './hooks/useAudioRecordingToCanvas';
import { useNotesPanel } from './hooks/useNotesPanel';
import { buildGenerationGuardArgs, useGenerationGuards } from './hooks/useGenerationGuards';
import { useBlockedReasonToast } from './hooks/useBlockedReasonToast';
import { useImageResize } from './hooks/useImageResize';
import { useDuplicateCanvasMedia } from './hooks/useDuplicateCanvasMedia';
import { useKlingPromptMentions } from './hooks/useKlingPromptMentions';
import { useFluxImageLayout } from './hooks/useFluxImageLayout';
import { useFlux3PromptState } from './hooks/useFlux3PromptState';
import { useVideoNegativePrompt } from './hooks/useVideoNegativePrompt';
import { useFalQueueJobs } from './hooks/useFalQueueJobs';
import { useRepeatClickGuard } from './hooks/useRepeatClickGuard';
import { useBlockingOverlays } from './hooks/useBlockingOverlays';
import { useGenerationCanvasNotifications, type GenerationCanvasNotification } from './hooks/useGenerationCanvasNotifications';
import { useGenerationPromptBarTransfer } from './hooks/useGenerationPromptBarTransfer';
import { useFileNameVisibility } from './hooks/useFileNameVisibility';
import { useTrackpadMode } from './hooks/useTrackpadMode';
import { useSoundCaptions } from './hooks/useSoundCaptions';
import { useSoundItems } from './hooks/useSoundItems';
import { useItemTranscription } from './hooks/useItemTranscription';
import { describeStemError, useStemSeparation } from './hooks/useStemSeparation';
import type { StemSeparationSettings } from './services/stemSeparationConfig';
import { getFalApiErrorMessage } from './services/fal/errors';
import { useCanvasStressHarness } from './hooks/useCanvasStressHarness';
import { AppModals } from './components/app/AppModals';
import { AppFooter } from './components/app/AppFooter';
import { useDesktopIntegration } from './hooks/useDesktopIntegration';
import { useMapLift } from './hooks/useMapLift';
import { useZoomControls } from './hooks/useZoomControls';
import { createNodeEditors } from './services/nodeGraph/nodeEditors';
import { createNodeRunStore } from './services/nodeGraph/runStore';
import { createNodeViewPlace } from './services/nodeGraph/nodeViewPlace';
import { useCanvasItemActions } from './hooks/useCanvasItemActions';
import { useNodeModels } from './hooks/useNodeModels';
import { useNodeEditSession } from './hooks/useNodeEditSession';
import { useFilePaste } from './hooks/useFilePaste';
import { useNodeWorkspace } from './hooks/useNodeWorkspace';
import { BackToNodeChip } from './components/app/BackToNodeChip';
import { useTopRailFit } from './hooks/useTopRailFit';
import { TopRail } from './components/app/TopRail';
import { useWorkspaceView } from './hooks/useWorkspaceView';
import { CanvasMap } from './components/app/CanvasMap';
import { getPlaceAboveMap } from './components/app/WorkspaceMap';
import { ZoomLevelBadge } from './components/app/ZoomLevelBadge';
import { NodeToolbar } from './components/app/NodeToolbar';
import { WorkspaceSplit, getFooterFrame, getWorkspaceLayoutStyle } from './components/app/WorkspaceSplit';
import { ViewSwitcher } from './components/app/ViewSwitcher';
import { NodeSettingsScratch, type NodeSettingsScratchHandle } from './components/nodes/NodeSettingsScratch';
import { NodeView } from './components/nodes/NodeView';
import { writeClipboardText } from './services/clipboardService';
import type { FalModelMode } from './services/modelConfig';
import { buildEffectiveSeedanceReferenceIds } from './utils/seedanceReferences';
import type { SeedanceFinalResolution } from './services/seedanceDraft/draft';
import { getUnavailableVideoModelOption, usesJimengVideoModel } from './services/nodeGraph/recipeModel';
import { isProducingNode } from './services/nodeGraph/types';
import { markCanvasMediaStoppedByIds, stopCanvasMediaPlaybackByIds } from './utils/canvasMediaPlayback';
import { getCanvasImagePrompt } from './utils/canvasImagePrompt';
import { applyGenerationPlacementSelection } from './utils/generationPlacementSelection';
import { getGenerationTransferBlockReason } from './utils/generationPromptBarTransfer';
import { OVERLAY_LAYER_CLASS_NAMES } from './utils/overlayLayers';
import {
  EMPTY_CAMERA_SELECTION,
  buildCameraPromptPrefix,
  cloneCameraSelection,
  hasCameraSettings,
  type CameraSettingsSelection,
} from './utils/cameraSettings';
import { getDesktopBridge, getRuntimeConfig, hasRuntimeConfigValue } from './services/runtimeConfig';

// Type alias for API providers
type ApiProvider = ApiProviderId;
// Defines preferred order of API providers
const PROVIDER_ORDER: ReadonlyArray<ApiProviderId> = ['google', 'fal'];
const PROVIDER_LABELS: Record<ApiProvider, string> = { google: 'Google', fal: 'FAL' }; // Mapping of provider IDs to display names
const clampStrokeSize = (value: number) => Math.min(MAX_STROKE_SIZE, Math.max(MIN_STROKE_SIZE, value));
// Root component wires up canvas state, generation controls, and provider-specific settings.
const PRESENTATION_HINT_MS = 6000;
const COMPACT_FOOTER_WIDTH = 560;

export default function App({ editorRef, standalone = true, onStateChange }: { editorRef?: React.Ref<WorkspaceHandle>; standalone?: boolean; onStateChange?: WorkspaceProps['onStateChange'] } = {}) {
  const { locale, t, setBrowserLocale } = useLocale();
  const displayMessage = (message: UiMessage) => (
    typeof message === 'string' && locale !== 'en' ? localizeModelStatus(message, t) : renderUiMessage(message, t)
  );
  useEffect(cleanBrowserStorageAtStartup, []);
  const [runtimeConfig] = useState(getRuntimeConfig); // Shared Vite/Electron configuration snapshot.
  const [batchCapabilities] = useState(() => ({
    batches: Boolean(runtimeConfig.secureBackendAuthToken),
    pickCsv: Boolean(getDesktopBridge()?.canvasAgent?.openCsv),
  }));
  // Detect which API providers are usable based on available API keys in env.
  const providerAvailability: Record<ApiProvider, boolean> = {
    google: hasRuntimeConfigValue(runtimeConfig.geminiApiKey ?? runtimeConfig.apiKey),
    fal: true,
  };

  // Determine available API providers based on environment, assign user-friendly labels, and set default provider.
  const AVAILABLE_PROVIDERS = PROVIDER_ORDER.filter(provider => providerAvailability[provider]) as ApiProvider[]; // List of enabled providers
  const DEFAULT_API_PROVIDER: ApiProvider = AVAILABLE_PROVIDERS[0] ?? 'google'; // Default provider (first available or fallback)

  const [appMode, setAppMode] = useState<AppMode>('CANVAS');
  const [tool, setTool] = useState<Tool>(Tool.PAN);
  const [brushSize, setBrushSize] = useState(20);
  const [eraserSize, setEraserSize] = useState(20);
  const [brushColor, setBrushColor] = useState('#ff0000');
  const [cameraSettings, setCameraSettings] = useState<CameraSettingsSelection>(
    () => cloneCameraSelection(EMPTY_CAMERA_SELECTION),
  );

  // Canvas state/history: manages undo/redo, staged edits, and exposes current media slices
  const {
    prompt,
    setPrompt,
    fluxImageLayout,
    images,                // Committed canvas images
    paths,                 // Committed drawing paths (brush/annotate)
    nodeGraph,
    displayedImages,       // Images currently displayed (may include live edits)
    displayedPaths,        // Paths currently displayed (may include live edits)
    displayedNotes,        // Notes currently displayed (may include live edits)
    setState,              // Update state with undo/redo support
    setLiveImages,         // Stage in-progress edits to images
    setLivePaths,          // Stage in-progress edits to paths
    setLiveNotes,          // Stage in-progress edits to notes
    commit: handleCommit,  // Commit staged (live) edits as a new history entry
    replaceState,          // Replace current snapshot without adding undo depth
    updateImagesMetadata,
    getCanvasDocument,
    undo,                  // Undo last committed action
    redo,                  // Redo last undone action
    getHistoryNeighbors,
    canUndo,               // Whether undo is currently possible
    canRedo,               // Whether redo is currently possible
    retainedStates,
    historyStatesRef,
    resetHistory,          // Reset canvas state and undo/redo stack
  } = useCanvasHistory();
  const placeFluxBatchImage = useFluxBatchCanvasPlacement(getCanvasDocument, setState);
  const canvasDocumentVersion = getCanvasDocument().version;
  const [nodeViewPlace] = useState(() => createNodeViewPlace(() => getCanvasDocument().version));
  const handleDeleteFluxImageLayout = useCallback(() => {
    setTool(current => current === Tool.BOUNDING_BOXES ? Tool.SELECTION : current);
  }, []);
  const {
    fluxImageBoundingBoxes, fluxImageLayoutAnchor, transferFluxImageLayout, setFluxImageLayoutAnchor,
    saveBoundingBox, deleteBoundingBox, updateBoundingBoxes, changeBoundingBoxBounds, moveBoundingBoxLayout, deleteBoundingBoxLayout,
  } = useFluxImageLayout({
    fluxImageLayout, setState, replaceState, canvasDocumentVersion,
    isToolActive: tool === Tool.BOUNDING_BOXES, onDeleteLayout: handleDeleteFluxImageLayout,
  });

  // Brush/annotate layers (paths) are the only things we clear with the eraser button.
  const hasClearablePaths = displayedPaths.some(
    path =>
      path.tool === Tool.ANNOTATE &&
      path.points.length > 0
  );
  // Notes side panel: open/close, focus requests, pan-to-pin requests, note CRUD.
  const {
    isNotesPanelOpen,
    setIsNotesPanelOpen,
    notesPanelFocusRequest,
    panToAnchorRequest,
    noteLabelCounterRef,
    handleNoteTextChange,
    focusNoteInPanel,
    createNote, createPin,
    handleAddPanelNote,
    handleDeleteNote,
    handleJumpToAnchor,
    toggleNotesPanel,
  } = useNotesPanel({ displayedNotes, setLiveNotes, handleCommit });

  // State to track if the app is currently performing a loading operation
  const [isLoading, setIsLoading] = useState(false);

  // State for error message display (null if no error)
  const [statusError, setStatusError] = useState<{ message: UiMessage; modelId?: string } | null>(null);
  const setError = useCallback((message: UiMessage | null, modelId?: string) => {
    setStatusError(message === null ? null : { message, modelId });
  }, []);
  const dismissError = useCallback((message: UiMessage) => {
    setStatusError(current => (current?.message === message ? null : current));
  }, []);

  const { showFileName, toggleFileName, setFileNameVisible } = useFileNameVisibility();
  const { trackpadMode, toggleTrackpadMode, setTrackpadModeEnabled } = useTrackpadMode();
  const { soundCaptions, setSoundCaptions, toggleSoundCaptions } = useSoundCaptions();
  const soundItemIds = useSoundItems(soundCaptions, displayedImages);
  const { transcribeItem, transcribingIds } = useItemTranscription({ getCanvasDocument, updateImagesMetadata });
  const handleTranscribeItem = useCallback((imageId: string) => {
    transcribeItem(imageId).catch((error: unknown) => setError(getFalApiErrorMessage(error)));
  }, [setError, transcribeItem]);
  const { falJobs, setFalJobs, dismissFalJob: handleDismissFalJob } = useFalQueueJobs();
  const { separateItemStems, separatingIds: separatingStemIds, stemProgressByItemId } = useStemSeparation({ getCanvasDocument, setState, setFalJobs });
  const handleSeparateStems = useCallback((imageId: string, settings: StemSeparationSettings) => (
    separateItemStems(imageId, { settings })
      .then(() => ({ ok: true as const }))
      .catch((error: unknown) => {
        const message = describeStemError(error);
        setError(message);
        return { ok: false as const, error: message };
      })
  ), [separateItemStems, setError]);
  const [isPresentationMode, setIsPresentationMode] = useState(false);
  const [isQueueCollapsed, setIsQueueCollapsed] = useState(false);
  const [showPresentationHint, setShowPresentationHint] = useState(false);
  const presentationHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryingFalJobIdsRef = useRef(new Set<string>());

  // State for transient toast message notifications
  const [toastMessage, setToastMessage] = useState<UiMessage | null>(null);
  const [isPromptChatOpen, setIsPromptChatOpen] = useState(false);
  const {
    notifications: generationCanvasNotifications,
    notifyGenerationPlaced,
    dismissGenerationNotification,
  } = useGenerationCanvasNotifications();

  // State for currently selected API provider (e.g., 'google', 'fal')
  const [apiProvider, setApiProvider] = useState<ApiProvider>(DEFAULT_API_PROVIDER);

  // FAL model and option state/handlers (image/video mode, variants, sliders, etc.)
  const fal = useFalSettings({ apiProvider });
  const jimengCanvas = useJimengCanvas();
  const isJimengNodePresent = nodeGraph.nodes.some(node => isProducingNode(node) && usesJimengVideoModel(node.recipe));
  const isJimengSeedanceModelSelected = apiProvider === 'fal' && fal.isJimengSeedance2VideoModel;
  const [isJimengCanvasSetupOpen, setIsJimengCanvasSetupOpen] = useState(false);
  const isJimengCanvasImageSelected = apiProvider === 'fal' && fal.falModelId === SEEDREAM_55_JIMENG_CANVAS_MODEL_ID;
  const isJimengCanvasVideoCatalogPending = isJimengSeedanceModelSelected
    && fal.falVideoModelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID
    && jimengCanvas.resolveVideoModel(fal.seedance2JimengModelVersion) === null;

  const {
    videoNegativePrompt,
    setVideoNegativePrompt,
    setVideoNegativePromptForModel,
  } = useVideoNegativePrompt({ isVideoMode: fal.isVideoMode, falVideoModelId: fal.falVideoModelId });

  // Toggles display of metadata overlays on canvas images
  const [showMetadataOverlay, setShowMetadataOverlay] = useState(false);

  // Blind test mode: anonymizes model names in dropdowns with random codenames
  const {
    blindTestEnabled,
    openSourceAliasEnabled,
    handleBlindTestClick,
    mapModelOptions,
    blindTestMapping,
  } = useBlindTestMode();
  const rawError = blindTestEnabled && getSeedream55ModelProvider(statusError?.modelId)
    ? t('queue.blindImageFailed') : statusError ? displayMessage(statusError.message) : null;
  const error = rawError && blindTestEnabled ? blindModelNames(blindTestMapping).scrub(rawError) : rawError;

  // App-owned blocking overlays (file menu, backups, desktop settings, app icon, debug log).
  const {
    isFileMenuOpen,
    closeFileMenu,
    toggleFileMenu,
    setIsFileMenuOpen,
    isBackupsOpen,
    setIsBackupsOpen,
    isDesktopSettingsOpen,
    setIsDesktopSettingsOpen,
    isDesktopAppIconOpen,
    setIsDesktopAppIconOpen,
    isStorageOpen,
    setIsStorageOpen,
    isAboutOpen,
    setIsAboutOpen,
    desktopSettingsMode,
    setDesktopSettingsMode,
    openAppOwnedBlockingOverlay,
    hasBlockingOverlay: hasAppOverlay,
    isDebugLogOpen,
    debugLogEntries,
    debugLogView,
    openDebugLogPanel,
    showDebugLog,
    closeDebugLogPanel,
    copyLastEntry,
    isImageExportOpen, requestSvgExportFormat, resolveSvgExportFormat, cancelSvgExportFormat,
  } = useBlockingOverlays();
  const svgEditor = useSvgLayerEditor(getCanvasDocument, setState);
  const hasBlockingOverlay = hasAppOverlay || svgEditor.image !== null;
  // Autosave is opt-out; user can disable it in the file menu.
  const [autosaveEnabled, setAutosaveEnabled] = useState(true);
  // Increment after each successful generation to trigger autosave.
  const [generationTick, setGenerationTick] = useState(0);

  const handleAdjustStrokeSize = useCallback((delta: number, activeTool: Tool) => {
    const adjustedDelta = delta * KEYBOARD_STROKE_STEP;
    if (activeTool === Tool.BRUSH) {
      setBrushSize(prev => clampStrokeSize(prev + adjustedDelta));
      return;
    }
    if (activeTool === Tool.ERASE) {
      setEraserSize(prev => clampStrokeSize(prev + adjustedDelta));
    }
  }, []);

  // Shows a toast when the reference image limit is reached for the current model.
  // Copy lives in the model capability registry; unknown models get the generic line.
  const showReferenceLimitToast = useCallback((maxReferenceImages: number) => {
    const usingFalProvider = apiProvider === 'fal'; // Fal-only messages require active Fal provider.
    if (usingFalProvider) {
      const toast = getModelUiCapabilities(fal.falModelId, {
        klingO3Variant: fal.klingO3Variant,
        klingV4Variant: fal.klingV4Variant,
        museVideo2Variant: fal.museVideo2Variant,
        miniMaxH3Variant: fal.miniMaxH3Variant,
        seedance2Variant: fal.seedance2Variant,
        seedance25Variant: fal.seedance25Variant,
      }, t).referenceLimitToast?.(maxReferenceImages);
      if (toast) {
        setToastMessage(toast.message);
        setTimeout(() => setToastMessage(null), toast.durationMs);
        return;
      }
    }
    const totalLimit = maxReferenceImages + 1;
    const referenceLimitLabel = usingFalProvider ? getFalModelLabel(fal.falModelId) : PROVIDER_LABELS.google; // Match label to active provider.
    setToastMessage(`${referenceLimitLabel} supports up to ${maxReferenceImages} reference images (${totalLimit} total including the primary).`);
    setTimeout(() => setToastMessage(null), 2000);
  }, [apiProvider, fal.falModelId, fal.klingO3Variant, fal.klingV4Variant, fal.miniMaxH3Variant, fal.museVideo2Variant, fal.seedance2Variant, fal.seedance25Variant, setToastMessage, t]);

  // Tracks which images/notes are selected and enforces model-specific selection rules (reference limits, primary frames).
  const selection = useSelectionState({
    images,
    apiProvider,
    fal,
    tool,
    onError: setError,
    onReferenceLimit: showReferenceLimitToast,
  });

  const [isVideoTimelineOpen, setIsVideoTimelineOpen] = useState(false);
  const {
    selectedImageIds,
    referenceImageIds,
    referenceVideoIds,
    referenceAudioIds,
    seedanceReferenceOrderIds,
    elementImageIds,
    videoLastFrameImageId,
    sourceVideoId,
    sourceAudioId,
    primaryImageId,
    primarySelectionMediaType,
    activePrimaryImage,
    hasSingleImageSelected,
    setSelectedImageIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setReferenceAudioIds,
    setElementImageIds,
    setVideoLastFrameImageId,
    setSourceVideoId,
    setSourceAudioId,
    handleImageSelection,
    assignVideoFrame,
    removeVideoFrame,
    replaceCanvasSelection,
  } = selection;

  const resetMetadataEditContext = useCallback(() => {
    setAppMode('CANVAS'); // Loaded edits use the normal canvas workflow.
    setTool(Tool.SELECTION); // A neutral selection avoids reusing the current brush tool.
  }, []); // Existing strokes belong to the user, so loading metadata never erases them.
  const { handleMetadataToPromptBar, promptFocusRequestToken, restoredHappyWanAction, setRestoredHappyWan } = useGenerationPromptBarTransfer({
    displayedImages,
    providerAvailability,
    applyGenerationSettings: fal.applyGenerationSettings,
    selection,
    setApiProvider,
    setPrompt,
    transferFluxImageLayout,
    setCameraSettings,
    setVideoNegativePromptForModel,
    setToastMessage,
    resetEditContext: resetMetadataEditContext,
    happyWanContext: { prompt, modelId: fal.falModelId, sourceVideoId },
  });

  // Model-conditional UI behavior comes from the capability registry; the ctx carries
  // the variant state that refines it. Derived locals keep their historical names.
  const inferredHappyWanAction = fal.isVideoMode && apiProvider === 'fal' && isHappyWanVideoModel(fal.falModelId)
    ? getHappyWanAction(prompt, Boolean(sourceVideoId), restoredHappyWanAction) : undefined;
  const modelCapabilityContext = useMemo<ModelUiCapabilityContext>(() => ({
    klingVariant: fal.klingVariant,
    klingO3Variant: fal.klingO3Variant,
    happyWanAction: inferredHappyWanAction,
    klingV4Variant: fal.klingV4Variant,
    museVideo2Variant: fal.museVideo2Variant,
    veo31Variant: fal.veo31Variant,
    wan27VideoVariant: fal.wan27VideoVariant,
    miniMaxH3Variant: fal.miniMaxH3Variant,
    flux3Variant: fal.flux3Variant,
    seedance2Variant: fal.seedance2Variant,
    seedance25Variant: fal.seedance25Variant,
    seedance2VolcengineModel: fal.seedance2VolcengineModel,
    nanoBanana3Mode: fal.nanoBanana3?.mode,
    hasActivePrimaryImage: Boolean(activePrimaryImage),
    hasPrimarySelection: primarySelectionMediaType !== null,
  }), [
    activePrimaryImage,
    fal.flux3Variant,
    fal.klingO3Variant,
    inferredHappyWanAction,
    fal.klingV4Variant,
    fal.museVideo2Variant,
    fal.klingVariant,
    fal.miniMaxH3Variant,
    fal.nanoBanana3?.mode,
    fal.seedance25Variant,
    fal.seedance2Variant,
    fal.seedance2VolcengineModel,
    fal.veo31Variant,
    fal.wan27VideoVariant,
    primarySelectionMediaType,
  ]);
  const modelCapabilities = useMemo(() => getModelUiCapabilities(fal.falModelId, modelCapabilityContext, t), [fal.falModelId, modelCapabilityContext, t]);
  const capabilitySelection = modelCapabilities.selection;
  const isKlingO3VideoInputMode = capabilitySelection.klingO3VideoInputMode;
  const isKlingO3ReferenceMode = capabilitySelection.klingO3ReferenceMode;
  const isVeo31ExtendMode = capabilitySelection.veo31ExtendMode;
  const supportsTailFrameSelection = modelCapabilities.supportsTailFrame; // End-frame capable modes.

  const getMetadataTransferBlockReason = useCallback((imageId: string): string | null => (
    getGenerationTransferBlockReason(displayedImages.find(image => image.id === imageId)?.metadata?.generation, providerAvailability)
  ), [displayedImages]); // The toolbar disables the action instead of letting it replace the prompt and fail.
  // Zoom triggers, scale store, and badge visibility.
  const {
    zoomToFitTrigger,
    zoomToSelectionTrigger,
    zoomInTrigger,
    zoomOutTrigger,
    canvasScaleStore,
    canvasViewStore,
    showZoomLevelBadge,
    setShowZoomLevelBadge,
    requestZoomIn,
    requestZoomOut,
    handleZoomToFit,
    triggerZoomToSelection,
    requestZoomToSelection,
    handleToggleZoomLevelBadge,
  } = useZoomControls({ hasSelection: selectedImageIds.length > 0 });
  const canvasViewApiRef = useRef<CanvasEditApi | null>(null);

  const selectedStillImageCount = useMemo(
    () => selectedImageIds.filter(id => images.find(img => img.id === id)?.mediaType === 'image').length,
    [images, selectedImageIds],
  );
  const hasSelectedStillImage = selectedStillImageCount > 0;
  // Handles snapshot import/export so canvases can be saved, loaded, or shared.
  const {
    activeSnapshotFileName,
    writeSnapshot,
    detachSnapshotTarget,
    getPendingExport,
    exportSnapshot,
    importSnapshotFromFile: handleImportSnapshotFromFile,
    importSnapshotWithPicker,
    closeSnapshot,
    autosaveSnapshot,
    saveSnapshotNow,
    saveSafetyBackup,
    isSnapshotImporting,
    snapshotPickerNeedsClick,
    hasSnapshotFileTarget,
  } = useSnapshotIO({
    ui: {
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
    },
    fal,
    selection,
    noteLabelCounterRef, nodeViewPlace,
    displayedImages, displayedNotes, displayedPaths,
    nodeGraph,
    resetHistory,
    providerAvailability,
    availableProviders: AVAILABLE_PROVIDERS,
    autosaveEnabled,
    happyWanAction: inferredHappyWanAction,
    setRestoredHappyWan,
  });
  const [nodeEditors] = useState(createNodeEditors);
  const getCanvasContent = useCanvasContent({
    images: displayedImages,
    paths: displayedPaths,
    notes: displayedNotes,
    nodeGraph,
    fluxImageLayout,
    prompt,
  });
  const [nodeRunStore] = useState(createNodeRunStore);
  const protectCanvas = useCanvasLoadGuard({ getCanvasContent, saveSafetyBackup, setToastMessage, areNodesRunning: nodeRunStore.hasUnfinishedWork });
  const restoreBackupSource = useCallback((source: SnapshotByteSource, backup: BackupSessionSummary) => (
    handleImportSnapshotFromFile(source, { backup, throwOnError: true, beforeActivate: isCurrent => protectCanvas(isCurrent, [backup.id]) })
  ), [handleImportSnapshotFromFile, protectCanvas]);

  // Canvas media utilities: uploads, cropping, transforms, downloads, and background removal.
  const {
    cropMode,
    transformMode,
    isRemovingBackground,
    downloadProgress,
    handleFilesDrop,
    refuseLink,
    handleFileChange,
    handleDownload,
    downloadItems,
    handleBackgroundRemoval, addWithoutBackground,
    handleStartCrop,
    handleCropRectChange,
    handleConfirmCrop,
    handleCancelCrop,
    handleStartTransform,
    handleExitTransform,
  } = useCanvasMediaActions({
    requestSvgExportFormat, cancelSvgExportFormat,
    images,
    displayedImages,
    hasSingleImageSelected,
    primaryImageId,
    selectedImageIds,
    getCanvasDocument,
    setState,
    setSelectedImageIds,
    setReferenceImageIds,
    setTool,
    setError,
    setToastMessage,
    setLiveImages,
    handleCommit,
  });

  useCanvasStressHarness(handleCommit); // Dev-only synthetic media command lives outside App wiring.

  const {
    isOpen: isResizeToastOpen,
    width: resizeWidth,
    sourceSizeHint: resizeSourceSizeHint,
    height: resizeHeight,
    keepAspect: resizeKeepAspect,
    isProcessing: isResizing,
    canResize,
    open: openResizeToast,
    cancel: cancelResizeToast,
    setWidth: setResizeWidth,
    setHeight: setResizeHeight,
    setKeepAspect: setResizeKeepAspect,
    confirm: confirmResize,
  } = useImageResize({
    images,
    selectedImageIds,
    setState,
    handleCommit,
    setToastMessage,
    setError,
  });

  const {
    duplicateImage: handleDuplicateImage,
    duplicateImages,
  } = useDuplicateCanvasMedia({
    displayedImages,
    setState,
    setSelectedImageIds,
    setReferenceImageIds,
    setVideoLastFrameImageId,
  });

  // Clear video last frame selection if not in a first/last-frame capable mode
  useEffect(() => {
    if (!supportsTailFrameSelection && videoLastFrameImageId) { // Drop last-frame selection when not supported.
      setVideoLastFrameImageId(null);
    }
  }, [supportsTailFrameSelection, videoLastFrameImageId]); // Sync end-frame selection with capabilities.

  const handleModelModeChange = useCallback((mode: FalModelMode) => {
    fal.handleModelModeChange(mode);
    // Model mode changes can invalidate reference selections, so reset them.
    setReferenceImageIds([]);
  }, [fal.handleModelModeChange, setReferenceImageIds]);
  const canUseBoundingBoxes = apiProvider === 'fal' && fal.isFlux3ImageModel && appMode === 'CANVAS';
  const hasCanvasVisualContent = displayedImages.length > 0 || displayedNotes.some(note => note.anchor)
    || (canUseBoundingBoxes && Boolean(fluxImageLayout?.regions.length));
  const fluxAspectRatio = fal.flux3ImageAspectRatio ?? 'auto';
  const [fluxRatioWidth, fluxRatioHeight] = fluxAspectRatio.split(':').map(Number);
  const fluxReferenceRatio = activePrimaryImage?.naturalWidth && activePrimaryImage.naturalHeight
    ? activePrimaryImage.naturalWidth / activePrimaryImage.naturalHeight : undefined;
  const fluxGuideRatio = fluxAspectRatio === 'auto' ? fluxReferenceRatio ?? 1 : fluxRatioWidth / fluxRatioHeight;
  const fluxGuideRatioLabel = fluxAspectRatio === 'auto'
    ? fluxReferenceRatio ? t('picker.auto') : '1:1'
    : fluxAspectRatio;
  const fluxGuideMaxWidth = getFlux3ImageLayoutWidthLimit(fal.flux3ImageResolution ?? '1k', fluxGuideRatio);
  const fluxImageLayoutFrame = useMemo<CanvasRect | undefined>(() => {
    if (!fluxImageLayoutAnchor) return undefined;
    const { x, y } = fluxImageLayoutAnchor;
    const width = Math.min(fluxImageLayoutAnchor.width, fluxGuideMaxWidth);
    return { x, y, width, height: width / fluxGuideRatio };
  }, [fluxImageLayoutAnchor, fluxGuideMaxWidth, fluxGuideRatio]);
  const boundingBoxesControls = canUseBoundingBoxes ? {
    ratio: fluxGuideRatio, ratioLabel: fluxGuideRatioLabel, regions: fluxImageBoundingBoxes,
    frame: fluxImageLayoutFrame, maxWidth: fluxGuideMaxWidth, onChangeFrame: setFluxImageLayoutAnchor,
    onMoveFrame: moveBoundingBoxLayout,
    onSave: saveBoundingBox, onDelete: deleteBoundingBox,
    onChangeBounds: changeBoundingBoxBounds, onDeleteLayout: deleteBoundingBoxLayout,
  } : undefined;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const snapshotInputRef = useRef<HTMLInputElement>(null);
  const promptFooterRef = useRef<HTMLElement>(null);

  const handleClear = useCallback(() => {
    setState(prevState => ({ ...prevState, paths: [] }));
  }, [setState]);

  const handleModeChange = useCallback((newMode: AppMode) => {
    if (newMode === appMode) return;

    setAppMode(newMode);
    // Switching modes discards existing brush/annotate strokes so tools stay scoped to the active mode.
    handleClear();
    if (newMode === 'CANVAS') {
      setTool(Tool.PAN);
    } else { // ANNOTATE
      setTool(Tool.BRUSH);
    }
  }, [appMode, handleClear]);

  const removeCanvasItems = useCallback((ids: readonly string[]) => {
    if (ids.length === 0) return;
    const removed = new Set(ids);
    stopCanvasMediaPlaybackByIds(images, [...ids]); // Stop videos/audio before their canvas nodes disappear.
    setState(prevState => ({
      ...prevState,
      images: prevState.images.filter(img => !removed.has(img.id)),
    }));
  }, [images, setState]);

  const handleDelete = useCallback(() => {
    if (selectedImageIds.length === 0) {
      return;
    }
    removeCanvasItems(selectedImageIds);
    setSelectedImageIds([]);
    setReferenceImageIds([]);
    setElementImageIds([]);
    setVideoLastFrameImageId(null);
  }, [removeCanvasItems, selectedImageIds]);

  const deleteCanvasItems = useCallback((ids: readonly string[]) => {
    const removed = new Set(ids);
    removeCanvasItems(ids);
    const keep = (current: string[]) => (current.some(id => removed.has(id)) ? current.filter(id => !removed.has(id)) : current);
    setSelectedImageIds(keep);
    setReferenceImageIds(keep);
    setElementImageIds(keep);
    setVideoLastFrameImageId(current => (current && removed.has(current) ? null : current));
  }, [removeCanvasItems]);

  const ensureSelectionTool = useCallback(() => {
    setTool(current => (current === Tool.SELECTION || current === Tool.FREE_SELECTION || current === Tool.BOUNDING_BOXES ? current : Tool.SELECTION));
  }, []);

  const handleMediaPlaybackRejected = useCallback((imageId: string) => {
    setLiveImages((currentImages: CanvasImage[] | null) =>
      currentImages ? markCanvasMediaStoppedByIds(currentImages, [imageId]) : currentImages
    ); // Keep any staged image slice consistent with the paused DOM element.
    replaceState(prevState => ({
      ...prevState,
      images: markCanvasMediaStoppedByIds(prevState.images, [imageId]),
    })); // Repair the active history snapshot without creating an undo step.
  }, [replaceState, setLiveImages]);

  const handleMediaSeek = useCallback((imageId: string, seconds: number) => {
    const moveTo = (image: CanvasImage) => (image.id === imageId ? { ...image, currentPlaybackTime: seconds } : image);
    setLiveImages((currentImages: CanvasImage[] | null) => currentImages?.map(moveTo) ?? currentImages);
    replaceState(previous => ({ ...previous, images: previous.images.map(moveTo) }));
  }, [replaceState, setLiveImages]);

  // Voice recording -> waveform card on the canvas.
  const {
    isRecording,
    recordingDuration,
    handleRecordToggle,
  } = useAudioRecordingToCanvas({
    setState,
    setSelectedImageIds,
    setReferenceImageIds,
    setTool,
    setToastMessage,
    setError,
  });

  // Allow stacking order tweaks without re-rendering everything else.
  const handleImageOrderChange = useCallback((imageId: string, direction: 'up' | 'down') => {
    setState(prevState => {
      const newImages = [...prevState.images];
      const index = newImages.findIndex(img => img.id === imageId);

      if (direction === 'up' && index < newImages.length - 1) {
        [newImages[index], newImages[index + 1]] = [newImages[index + 1], newImages[index]];
      } else if (direction === 'down' && index > 0) {
        [newImages[index], newImages[index - 1]] = [newImages[index - 1], newImages[index]];
      }

      return { ...prevState, images: newImages };
    });
  }, [setState]);

  const showBriefToast = useCallback((message: UiMessage, durationMs = 2000) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(current => (current === message ? null : current)), durationMs);
  }, [setToastMessage]);

  const copyPromptText = useCallback((text: string) => {
    writeClipboardText(text)
      .then(() => showBriefToast({ key: 'canvas.promptCopied' }))
      .catch(err => {
        console.error('Failed to copy prompt: ', err);
        showBriefToast({ key: 'canvas.promptCopyFailed' });
      });
  }, [showBriefToast]);

  const handleImagePromptCopy = useCallback((imageId: string) => {
    const image = displayedImages.find(img => img.id === imageId);
    const promptText = getCanvasImagePrompt(image);

    if (!promptText) {
      setToastMessage({ key: 'canvas.noMediaPrompt' });
      setTimeout(() => setToastMessage(null), 2000);
      return;
    }

    copyPromptText(promptText);
  }, [copyPromptText, displayedImages]);

  const handleSnapshotFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImportSnapshotFromFile(file, { beforeActivate: isCurrent => protectCanvas(isCurrent) }).catch(err => {
        console.error(err);
        if (err instanceof Error) {
          setError(err.message);
        } else {
          setError({ key: 'snapshot.importFailed' });
        }
      });
    }
    e.target.value = '';
  }, [handleImportSnapshotFromFile, protectCanvas, setError]);

  // Toggle autosave setting from the hamburger menu.
  const handleToggleAutosave = useCallback(() => {
    setAutosaveEnabled(prev => !prev);
  }, []);

  const handleTogglePresentationMode = useCallback(() => {
    setIsPresentationMode(prev => !prev);
  }, []);

  const handleGenerationComplete = useCallback(() => {
    setGenerationTick(prev => prev + 1);
  }, []);

  const handleGenerationNotificationActivate = useCallback((notification: GenerationCanvasNotification) => {
    const targetIds = new Set(notification.mediaIds);
    const existingTargetIds = images.filter(image => targetIds.has(image.id)).map(image => image.id);
    dismissGenerationNotification(notification.id);
    if (existingTargetIds.length === 0) {
      setToastMessage({ key: 'canvas.generationGone' });
      setTimeout(() => setToastMessage(null), 2000);
      return;
    }
    applyGenerationPlacementSelection(notification, {
      setSelectedImageIds,
      setReferenceImageIds,
      setReferenceVideoIds,
      setReferenceAudioIds,
      setElementImageIds,
      setVideoLastFrameImageId,
      setSourceVideoId,
      setSourceAudioId,
      setTool, // Click-to-view returns the canvas to direct selection.
    }, { mediaIds: existingTargetIds, preserveVideoSourceState: notification.mediaType === 'video' });
    triggerZoomToSelection();
  }, [
    dismissGenerationNotification,
    images,
    triggerZoomToSelection,
    setElementImageIds,
    setReferenceAudioIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setSelectedImageIds,
    setSourceAudioId,
    setSourceVideoId,
    setTool,
    setVideoLastFrameImageId,
  ]);

  const handleGenerationPlaced = useCallback((payload: GenerationPlacedPayload) => {
    notifyGenerationPlaced(payload); // Arrival only announces the media; selection changes after an explicit user action.
  }, [notifyGenerationPlaced]);

  const openBackupsModal = useCallback(() => {
    openAppOwnedBlockingOverlay('backups');
  }, [openAppOwnedBlockingOverlay]); // Backup listing/restore state lives inside AppModals.

  const openStorage = useCallback(() => openAppOwnedBlockingOverlay('storage'), [openAppOwnedBlockingOverlay]);
  const openAbout = useCallback(() => openAppOwnedBlockingOverlay('about'), [openAppOwnedBlockingOverlay]);
  const closeAbout = useCallback(() => setIsAboutOpen(false), [setIsAboutOpen]);

  const openJimengCanvasSetup = useCallback(() => {
    closeFileMenu();
    setIsJimengCanvasSetupOpen(true);
  }, [closeFileMenu]);

  const handleImportSnapshot = useCallback(() => {
    closeFileMenu();
    importSnapshotWithPicker(() => {
      snapshotInputRef.current?.click();
    }, { beforeActivate: isCurrent => protectCanvas(isCurrent) });
  }, [closeFileMenu, importSnapshotWithPicker, protectCanvas]);

  const hasOpenWindow = hasBlockingOverlay && !isFileMenuOpen;
  const { saveNow, handleSaveSnapshot, handleExportSnapshot, saveProgress } = useSaveSnapshot({
    isBlocked: hasOpenWindow || isVideoTimelineOpen || Boolean(jimengCanvas.approval),
    documentVersion: canvasDocumentVersion,
    saveSnapshotNow,
    getPendingExport,
    exportSnapshot,
    hasSnapshotFileTarget,
    isSnapshotImporting,
    flushEditors: nodeEditors.flush,
    closeFileMenu,
  });

  const { handleCloseSnapshot, closeCanvas } = useCloseSnapshot({
    isBlocked: hasOpenWindow,
    closeSnapshot,
    protectCanvas,
    closeFileMenu,
    flushEditors: nodeEditors.flush,
    endEditSessions: () => {
      handleCancelCrop();
      handleExitTransform();
      cancelResizeToast();
      svgEditor.close();
    },
    showToast: showBriefToast,
  });

  // Electron-only integration: settings status, native file-menu commands, macOS chrome.
  const {
    desktopSettingsStatus,
    setDesktopSettingsStatus,
    hasDesktopSettingsBridge,
    hasDesktopAppIconBridge,
    openDesktopSettings,
    openDesktopAppIcon,
    isMacDesktop,
    usesNativeFileMenu,
    showTitleBarMenu,
    leadingRailJustificationClass,
    topControlRailStyle,
    windowDragRegionStyle,
  } = useDesktopIntegration({
    runtimeConfig,
    standalone,
    setDesktopSettingsMode,
    setIsDesktopSettingsOpen,
    openAppOwnedBlockingOverlay,
    menuCommands: {
      importSnapshot: handleImportSnapshot,
      saveSnapshot: handleSaveSnapshot,
      exportSnapshot: handleExportSnapshot,
      closeSnapshot: handleCloseSnapshot,
      openBackups: openBackupsModal,
      toggleAutosave: handleToggleAutosave,
      toggleZoomLevelBadge: handleToggleZoomLevelBadge,
      toggleFileName,
      toggleTrackpadMode,
      toggleSoundCaptions,
      openDebugLog: openDebugLogPanel,
      openJimengCanvasSetup,
    },
    fileMenuState: {
      autosaveEnabled,
      showZoomLevelBadge,
      showFileName,
      trackpadMode,
      soundCaptions,
    },
  });

  const ownsSnapshotShortcuts = standalone && !usesNativeFileMenu;
  const canUseCloseShortcut = ownsSnapshotShortcuts && runtimeConfig.isDesktop;
  useSnapshotShortcuts({
    isBlocked: hasOpenWindow,
    actions: ownsSnapshotShortcuts ? {
      import: handleImportSnapshot,
      save: () => void handleSaveSnapshot(),
      export: () => void handleExportSnapshot(),
      ...(canUseCloseShortcut ? { close: () => void handleCloseSnapshot() } : {}),
    } : {},
  });

  useEffect(() => {
    if (!isResizeToastOpen) return;
    if (cropMode || transformMode) {
      cancelResizeToast();
    }
  }, [cancelResizeToast, cropMode, isResizeToastOpen, transformMode]);

  const handleToolChange = useCallback((newTool: Tool) => {
    if (newTool === Tool.BOUNDING_BOXES && !canUseBoundingBoxes) return;
    // Changing tools finalizes any in-progress crop sessions to keep state consistent.
    setTool(newTool);
    if (cropMode) {
      handleCancelCrop();
    }
  }, [canUseBoundingBoxes, cropMode, handleCancelCrop]);

  useEffect(() => {
    if (!canUseBoundingBoxes && tool === Tool.BOUNDING_BOXES) {
      handleToolChange(Tool.SELECTION);
    }
  }, [canUseBoundingBoxes, handleToolChange, tool]);

  const isCameraSettingsEnabled = modelCapabilities.supportsCameraSettings;

  const cameraPromptPrefix = useMemo(() => (
    isCameraSettingsEnabled ? buildCameraPromptPrefix(cameraSettings) : ''
  ), [cameraSettings, isCameraSettingsEnabled]);

  // Centralized generation handler that calls provider APIs and writes results back to canvas state.
  const {
    handleGenerate,
  } = useGeneration({
    appMode,
    tool,
    prompt,
    fluxImageBoundingBoxes: canUseBoundingBoxes && !isPresentationMode ? fluxImageBoundingBoxes : undefined,
    promptPrefix: cameraPromptPrefix,
    happyWanAction: inferredHappyWanAction,
    apiProvider,
    tokenHubSeedanceEnabled: runtimeConfig.tokenHubSeedanceEnabled,
    fal,
    selection,
    images,
    paths,
    videoNegativePrompt,
    setError,
    setIsLoading,
    setFalJobs,
    setState,
    getCanvasDocument,
    setToastMessage,
    setTool,
    onGenerationComplete: handleGenerationComplete,
    onGenerationPlaced: handleGenerationPlaced,
    resolveJimengCanvasVideoModel: jimengCanvas.resolveVideoModel,
    requestJimengCanvasApproval: jimengCanvas.requestApproval,
    jimengCanvasDocumentName: activeSnapshotFileName ?? undefined,
  });

  const { renderDraft: handleRenderSeedanceDraft, clearUnconfirmedRender, retryLastFrame, downloadingLastFrames } = useSeedanceDraftFinalization({
    getCanvasDocument, setState, updateImagesMetadata, setFalJobs, setError, onGenerationPlaced: handleGenerationPlaced,
  });

  const acceptsRepeatClick = useRepeatClickGuard();
  const submitPromptBar = useCallback((runObserver?: GenerationRunObserver) => {
    const layoutFrame = canUseBoundingBoxes && !isPresentationMode && fluxImageBoundingBoxes.length ? fluxImageLayoutFrame : undefined;
    if (!layoutFrame && !runObserver) return handleGenerate();
    return handleGenerate(undefined, { ...(layoutFrame ? { fluxImageLayoutFrame: layoutFrame } : {}), ...(runObserver ? { runObserver } : {}) });
  }, [canUseBoundingBoxes, fluxImageBoundingBoxes.length, fluxImageLayoutFrame, handleGenerate, isPresentationMode]);
  const handlePromptSubmit = useCallback(() => {
    if (isJimengCanvasVideoCatalogPending) return;
    if (!acceptsRepeatClick('prompt-submit')) return;
    void submitPromptBar();
  }, [acceptsRepeatClick, isJimengCanvasVideoCatalogPending, submitPromptBar]);

  const seedreamProvider = getSeedream55ModelProvider(fal.falModelId);
  const layerizeProvider = seedreamProvider === 'jimeng' ? undefined : seedreamProvider;
  const layerizeSourceId = apiProvider === 'fal' && !fal.isVideoMode && layerizeProvider
    && hasSingleImageSelected && referenceImageIds.length + referenceVideoIds.length + referenceAudioIds.length === 0
    ? activePrimaryImage?.id : undefined;
  const handleLayerize = useCallback(() => {
    if (!layerizeSourceId || !layerizeProvider) return;
    void handleGenerate({
      kind: 'layerize',
      prompt,
      provider: layerizeProvider,
      modelId: fal.falModelId,
      modelMode: 'image',
      primaryImageId: layerizeSourceId,
    });
  }, [fal.falModelId, handleGenerate, layerizeProvider, layerizeSourceId, prompt]);

  useCanvasAutosave({ autosaveSnapshot, generationTick, images, nodeGraph, documentVersion: canvasDocumentVersion });

  const { fit: railFit, secondRowHeight, attachRail } = useTopRailFit();
  const isRailStacked = railFit.isStacked;
  const isCanvasEditSession = cropMode !== null || transformMode !== null;
  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };
  const openUploadPicker = useCallback((): 'opened' | 'needs_user_click' => {
    if (navigator.userActivation && !navigator.userActivation.isActive) return 'needs_user_click';
    if (!fileInputRef.current) return 'needs_user_click';
    fileInputRef.current.click();
    return 'opened';
  }, []);

  // Re-run a past generation using the saved metadata on the selected image.
  const handleRerunGeneration = useCallback((imageId: string) => {
    const targetImage = images.find(img => img.id === imageId);
    const generation = targetImage?.metadata?.generation;
    if (!generation) {
      setToastMessage({ key: 'canvas.noRerunData' });
      setTimeout(() => setToastMessage(null), 2000);
      return;
    }
    if (!acceptsRepeatClick(`rerun:${imageId}`)) return;
    void handleGenerate(generation);
  }, [acceptsRepeatClick, handleGenerate, images, setToastMessage]);

  const handleRetryFalJob = useCallback(async (jobId: string, runObserver?: GenerationRunObserver) => {
    if (retryingFalJobIdsRef.current.has(jobId)) {
      return true;
    }
    const job = falJobs.find(candidate => candidate.id === jobId);
    const resumeId = job && getJimengCanvasResumeId(job);
    if (!job?.retryInputs || (job.status !== 'FAILED' && !(job.status === 'COMPLETED' && resumeId))) {
      setToastMessage({ key: 'queue.noRetryData' });
      setTimeout(() => setToastMessage(null), 2000);
      return false;
    }
    let resumeJimengCanvasJobId = resumeId;
    let jimengCanvasAttemptId = job.jimengCanvasAttemptId;
    if ((resumeJimengCanvasJobId || jimengCanvasAttemptId) && !window.confirm(job.jimengCanvasDocumentName
      ? `This job started on "${job.jimengCanvasDocumentName}". Continue in the current canvas?`
      : 'Continue this Jimeng Canvas job in the current canvas?')) {
      return false;
    }
    retryingFalJobIdsRef.current.add(jobId); // Blocks duplicate retries while this attempt runs.
    try {
      if (!resumeJimengCanvasJobId && jimengCanvasAttemptId) {
        const retryDocument = getCanvasDocument().version;
        try {
          const attempt = await findJimengCanvasAttempt(jimengCanvasAttemptId);
          if (getCanvasDocument().version !== retryDocument) return false;
          if (attempt?.phase === 'failed' || attempt?.phase === 'cancelled') jimengCanvasAttemptId = undefined;
          else resumeJimengCanvasJobId = attempt?.id;
        } catch (error) {
          setError(error instanceof Error ? error.message : { key: 'jimeng.checkExisting' });
          return false;
        }
      }
      await handleGenerate(job.retryInputs, {
        retryJobId: job.id,
        ...(resumeJimengCanvasJobId ? { resumeJimengCanvasJobId } : {}),
        ...(jimengCanvasAttemptId ? { jimengCanvasAttemptId } : {}),
        ...(resumeJimengCanvasJobId
          ? { originalJimengCanvasDocumentName: job.jimengCanvasDocumentName ?? null } : {}),
        ...(job.provider === 'volcengine' && job.providerJobId ? { resumeSeedanceJobId: job.providerJobId } : {}),
        ...(runObserver ? { runObserver } : {}),
        ...(job.provider === 'qianwen' && job.providerJobId ? { resumeQianwenTaskId: job.providerJobId } : {}),
      });
      return true;
    } finally {
      retryingFalJobIdsRef.current.delete(jobId);
    }
  }, [falJobs, getCanvasDocument, handleGenerate, setError, setToastMessage]);

  const workspaceView = useWorkspaceView({ presentation: isPresentationMode });
  const workspaceMode = workspaceView.layout.effectiveMode;
  const canvasItemActions = useCanvasItemActions({
    images, setLiveImages, commit: handleCommit,
    onImageOrderChange: handleImageOrderChange,
    onEditSvg: svgEditor.open,
    onStartCrop: handleStartCrop,
    onStartTransform: handleStartTransform,
    onImagePromptCopy: handleImagePromptCopy,
    onMetadataToPromptBar: handleMetadataToPromptBar,
    getMetadataTransferBlockReason,
    onImageDuplicate: handleDuplicateImage,
    onOpenInNodes: workspaceView.focusItem,
    onRerunGeneration: handleRerunGeneration,
    onRenderSeedanceDraft: handleRenderSeedanceDraft,
    onClearUnconfirmedSeedanceRender: clearUnconfirmedRender,
    onRetryVolcengineLastFrame: retryLastFrame,
    downloadingLastFrames,
    transcribingIds,
    onTranscribeItem: handleTranscribeItem,
    separatingStemIds,
    stemProgressByItemId,
    onSeparateStems: handleSeparateStems,
    mapStemModels: mapModelOptions,
  });
  const showItemOnCanvas = (itemId: string) => {
    setSelectedImageIds([itemId]);
    requestAnimationFrame(() => canvasViewApiRef.current?.zoomToItems([itemId]));
  };
  const nodeModels = useNodeModels({
    nodes: nodeGraph.nodes,
    mapModelOptions, blindTestMapping: blindTestEnabled ? blindTestMapping : undefined,
    tokenHubSeedanceEnabled: runtimeConfig.tokenHubSeedanceEnabled, hasJimengSeedream55: jimengCanvas.hasSeedream55,
    hasGoogle: providerAvailability.google, imageModelId: fal.falImageModelId, videoModelId: fal.falVideoModelId,
    seedance2VolcengineModel: fal.seedance2VolcengineModel, t,
  });
  const nodeSettingsScratchRef = useRef<NodeSettingsScratchHandle>(null);
  const nodeWorkspace = useNodeWorkspace({
    view: workspaceView, getCanvasDocument, setState, replaceState, handleGenerate, retryFalJob: handleRetryFalJob, falJobs,
    editors: nodeEditors, runStore: nodeRunStore, projectName: activeSnapshotFileName, models: nodeModels, itemActions: canvasItemActions,
    downloadItems: handleDownload, resizeItems: openResizeToast, removeBackground: itemId => { void handleBackgroundRemoval(itemId); }, addWithoutBackground, transcribeItem, separateItemStems,
    deleteItems: deleteCanvasItems, showItemOnCanvas, canvasViewApiRef, onFilesDrop: handleFilesDrop, refuseLink, copyText: copyPromptText, showMessage: showBriefToast,
    isItemBusy: isRemovingBackground || isResizing, showsDetails: showMetadataOverlay,
    images, nodeGraph, selectedImageIds, soundItemIds, notes: displayedNotes, createNote, openNote: focusNoteInPanel, panCanvasTo: handleJumpToAnchor,
    presentation: isPresentationMode, trackpadMode,
    locked: isCanvasEditSession,
    onSplitUnavailable: () => showBriefToast({ key: 'view.splitNoRoom' }),
    canvasZoom: {
      zoomIn: requestZoomIn, zoomOut: requestZoomOut, zoomToFit: handleZoomToFit, zoomToSelection: requestZoomToSelection,
      scaleStore: canvasScaleStore, hasContent: hasCanvasVisualContent,
    },
    viewPlace: nodeViewPlace, settingsScratchRef: nodeSettingsScratchRef, openKeys: hasDesktopSettingsBridge ? openDesktopSettings : undefined,
    t, locale,
  });
  const { showAnchor, showGenerated, showNode } = nodeWorkspace;
  const visibleMap = isPresentationMode ? 'off' : nodeWorkspace.shownMap;
  const mapLift = useMapLift(promptFooterRef, visibleMap);
  const openGenerationNotice = (notice: GenerationCanvasNotification) => showGenerated(
    notice.mediaIds, () => handleGenerationNotificationActivate(notice), () => dismissGenerationNotification(notice.id),
  );
  const nodeEdit = useNodeEditSession({
    view: workspaceView,
    chat: { isOpen: isPromptChatOpen, setOpen: setIsPromptChatOpen },
    notes: { isOpen: isNotesPanelOpen, setOpen: setIsNotesPanelOpen },
    presentation: isPresentationMode, isSuspended: hasBlockingOverlay,
    edits: nodeWorkspace.nodeViewProps.edits, images: displayedImages, nodeGraph, documentVersion: canvasDocumentVersion,
    canvasViewApiRef, nodeViewApiRef: nodeWorkspace.nodeViewApiRef, openingViewportRef: nodeWorkspace.nodeViewProps.openingViewportRef,
    selectedItemIds: selectedImageIds, selectItems: setSelectedImageIds,
    editors: {
      crop: { itemId: cropMode?.imageId, start: handleStartCrop, confirm: () => { void handleConfirmCrop(); }, cancel: handleCancelCrop },
      transform: { itemId: transformMode?.imageId, start: handleStartTransform, finish: handleExitTransform },
      svg: { itemId: svgEditor.image?.id, start: svgEditor.open, close: svgEditor.close },
      timeline: { isOpen: isVideoTimelineOpen },
    },
    setState, onCommit: handleCommit, notify: key => showBriefToast({ key }), t,
  });

  useFilePaste({
    disabled: hasBlockingOverlay || isPresentationMode || isCanvasEditSession || nodeEdit.isDrawing, isNodePaneActive: nodeWorkspace.isNodePaneActive,
    canvasViewApiRef, addToNodes: nodeWorkspace.pasteFiles, addToCanvas: handleFilesDrop,
  });

  useKeyboardShortcuts({
    disabled: hasBlockingOverlay,
    onGenerate: nodeEdit.isDrawing ? () => {} : handlePromptSubmit,
    appMode: nodeEdit.appMode ?? appMode,
    onToolChange: nodeEdit.tool === null ? handleToolChange : nodeEdit.changeTool,
    requestZoomIn: nodeWorkspace.zoom.zoomIn,
    requestZoomOut: nodeWorkspace.zoom.zoomOut,
    onZoomToFit: nodeWorkspace.zoom.zoomToFit,
    onZoomToSelection: nodeWorkspace.zoom.zoomToSelection,
    onDelete: nodeEdit.isDrawing ? undefined : handleDelete,
    onRecordToggle: handleRecordToggle,
    onAdjustStrokeSize: delta => handleAdjustStrokeSize(delta, nodeEdit.tool ?? tool),
    onUndo: undo,
    onRedo: redo,
    onTogglePresentationMode: handleTogglePresentationMode,
    isPresentationMode,
    isNodePaneActive: nodeWorkspace.isNodePaneActive,
    onViewModeChange: nodeWorkspace.changeMode,
    onRunNode: nodeWorkspace.runSelected,
  });

  const selectedImageIndex = primaryImageId ? images.findIndex(img => img.id === primaryImageId) : -1;
  const isImageOverlapping = primaryImageId && selectedImageIndex !== -1 ? images.some(other => other.id !== primaryImageId && isOverlapping(images[selectedImageIndex], other)) : false;
  const canMoveUp = selectedImageIndex > -1 && selectedImageIndex < images.length - 1;
  const canMoveDown = selectedImageIndex > -1 && selectedImageIndex > 0;

  const isAnnotateModeDisabled = !modelCapabilities.supportsAnnotate;

  useEffect(() => {
    if (appMode === 'ANNOTATE' && isAnnotateModeDisabled) {
      handleModeChange('CANVAS');
    }
  }, [appMode, handleModeChange, isAnnotateModeDisabled]);

  const happyWanAction = capabilitySelection.happyWanAction;
  const happyWanHasReferences = happyWanAction === 'generate' && usesHappyWanReferences(
    selectedImageIds.length, Boolean(activePrimaryImage),
    referenceImageIds.length + referenceVideoIds.length + referenceAudioIds.length,
  );
  const isMultimodalReferenceMode = capabilitySelection.multimodalReferenceMode; // Modes that label the merged selected and tagged refs.
  const usesMergedMuseContinueReferences = capabilitySelection.museVideo2ContinueMode;
  const {
    referenceImageIds: effectiveSeedanceReferenceImageIds,
    referenceVideoIds: effectiveSeedanceReferenceVideoIds,
    referenceAudioIds: effectiveSeedanceReferenceAudioIds,
  } = useMemo(() => buildEffectiveSeedanceReferenceIds({
    enabled: isMultimodalReferenceMode || usesMergedMuseContinueReferences,
    images,
    selectedImageIds: usesMergedMuseContinueReferences
      ? selectedImageIds.filter(id => id !== sourceVideoId)
      : !happyWanAction || happyWanHasReferences ? selectedImageIds : [],
    referenceImageIds,
    referenceVideoIds: (happyWanAction || usesMergedMuseContinueReferences) && sourceVideoId
      ? referenceVideoIds.filter(id => id !== sourceVideoId)
      : referenceVideoIds,
    referenceAudioIds,
    orderedReferenceIds: seedanceReferenceOrderIds,
  }), [happyWanAction, happyWanHasReferences, sourceVideoId, images, isMultimodalReferenceMode, referenceAudioIds, referenceImageIds, referenceVideoIds, seedanceReferenceOrderIds, selectedImageIds, usesMergedMuseContinueReferences]);
  const {
    runPlan: flux3RunPlan,
    keyframeError: flux3KeyframeError,
    canvasLabels: flux3CanvasLabels,
    promptMentions: flux3PromptMentions,
    handleDurationChange: handleFlux3DurationChange,
    handleKeyframeTimingChange: handleFlux3KeyframeTimingChange,
  } = useFlux3PromptState({
    settings: fal,
    prompt,
    primaryImageId: activePrimaryImage?.id ?? null,
    lastFrameImageId: videoLastFrameImageId,
    referenceImageIds: effectiveSeedanceReferenceImageIds,
    sourceVideoId,
    selectedMediaIds: selectedImageIds,
  });
  // Reference/element @-labels and the merged id lists Canvas renders.
  const {
    klingReferenceOrderLabels,
    klingElementOrderLabels,
    hasKlingV4ReferenceInputs,
    seedance2ReferenceAssetCount,
    canvasElementImageIds,
    canvasReferenceOrderLabels,
    canvasElementOrderLabels,
    canvasReferenceImageIds,
    canvasReferenceVideoIds,
    canvasReferenceAudioIds,
  } = useCanvasReferenceLabels({
    capabilitySelection,
    klingSuggestionsEnabled: modelCapabilities.klingSuggestionsEnabled,
    isKlingO3VideoModel: fal.isKlingO3VideoModel,
    prompt,
    effectiveSeedanceReferenceImageIds,
    effectiveSeedanceReferenceVideoIds,
    effectiveSeedanceReferenceAudioIds,
    referenceImageIds,
    referenceVideoIds,
    referenceAudioIds,
    elementImageIds,
    primaryImageId,
    primarySelectionMediaType,
    sourceVideoId,
    videoLastFrameImageId,
    flux3CanvasLabels,
  });
  const videoFrameRoles = getVideoFrameRoles({
    enabled: apiProvider === 'fal' && fal.isVideoMode,
    model: modelCapabilities,
    context: modelCapabilityContext,
    hasFrameConflictingReferences: happyWanHasReferences || (capabilitySelection.klingV4GenerateMode && (
      referenceImageIds.length > 0 || referenceVideoIds.length > 0
      || effectiveSeedanceReferenceImageIds.length > 1 || hasImageOrVideoPromptMentions(prompt)
    )) || (capabilitySelection.museVideo2GenerateMode && (
      referenceImageIds.length > 0 || referenceVideoIds.length > 0 || referenceAudioIds.length > 0
      || effectiveSeedanceReferenceImageIds.length > 1 || effectiveSeedanceReferenceVideoIds.length > 0
      || effectiveSeedanceReferenceAudioIds.length > 0 || hasMuseVideo2PromptMentions(prompt)
    )),
  });

  const renderSeedanceDraftForAgent = useCallback((id: string, resolution: SeedanceFinalResolution, runObserver: GenerationRunObserver) => (
    handleRenderSeedanceDraft(id, resolution, undefined, runObserver)
  ), [handleRenderSeedanceDraft]);
  const runSavedGeneration = useCallback((inputs: GenerationInputs, runObserver: GenerationRunObserver) => (
    handleGenerate(inputs, { runObserver })
  ), [handleGenerate]);

  const hasSourceVideoSelected = Boolean(sourceVideoId);
  const hasSourceAudioSelected = Boolean(sourceAudioId);
  const arkAssets = fal.isVideoMode && fal.falVideoModelId === SEEDANCE_2_VIDEO_MODEL_ID
    ? getActiveVolcengineSettings(fal.seedance2VolcengineModel, fal.seedance2Variant, fal.seedanceArkSettings).assets
    : undefined;
  const arkAssetMentions = getVolcengineAssetMentions(arkAssets, {
    image: effectiveSeedanceReferenceImageIds.length,
    video: effectiveSeedanceReferenceVideoIds.length,
    audio: effectiveSeedanceReferenceAudioIds.length,
  });
  const arkAssetCounts = getVolcengineAssetCounts(arkAssets);

  // Build prompt mention suggestions for Kling/Wan based on current reference/element selections.
  const { klingPromptMentions, klingReferenceCount } = useKlingPromptMentions({
    isKlingO3VideoModel: fal.isKlingO3VideoModel,
    isKlingO3EditMode: fal.isKlingO3EditMode,
    isKlingV4VideoModel: fal.isKlingV4VideoModel,
    isKlingV45VideoModel: fal.isKlingV45VideoModel,
    isMuseVideo2Model: fal.isMuseVideo2Model,
    isMultimodalReferenceMode,
    isFlux3ImageModel: fal.isFlux3ImageModel,
    referenceOrderLabels: klingReferenceOrderLabels,
    elementOrderLabels: klingElementOrderLabels,
    referenceImageIds: effectiveSeedanceReferenceImageIds,
    hasSingleImageSelected,
    primarySelectionMediaType,
  });

  // Validation layer for prompt submission that enforces provider/model-specific rules.
  const ideogram46PrimaryImage = useMemo(
    () => (activePrimaryImage && activePrimaryImage.mediaType === 'image' ? activePrimaryImage : null),
    [activePrimaryImage],
  );
  const ideogram46SourceDimensions = useMemo(
    () => (ideogram46PrimaryImage
      ? {
          width: ideogram46PrimaryImage.naturalWidth || ideogram46PrimaryImage.width,
          height: ideogram46PrimaryImage.naturalHeight || ideogram46PrimaryImage.height,
        }
      : undefined),
    [ideogram46PrimaryImage],
  );
  const isIdeogram46ImageModelActive = apiProvider === 'fal' && !fal.isVideoMode && isIdeogram46Model(fal.falModelId);
  const ideogram46HasMask = useMemo(
    () => isIdeogram46ImageModelActive
      && Boolean(ideogram46PrimaryImage)
      && hasIdeogram46MaskPaths(appMode === 'ANNOTATE' ? Tool.ANNOTATE : tool, displayedPaths, fal.ideogram46AnnotationMode),
    [appMode, displayedPaths, fal.ideogram46AnnotationMode, ideogram46PrimaryImage, isIdeogram46ImageModelActive, tool],
  );
  const ideogram46BoxImageIdRef = useRef<string | null>(null);
  const ideogram46PrevBoxRef = useRef(fal.ideogram46ContextWindowBox);
  const { handleIdeogram46ContextWindowBoxChange, handleIdeogram46QualityChange } = fal;
  const ideogram46PreserveSourceSize = Boolean(ideogram46PrimaryImage)
    && (fal.ideogram46EditPrecision === 'high' || ideogram46HasMask);

  useEffect(() => {
    if (
      isIdeogram46ImageModelActive
      && !ideogram46PreserveSourceSize
      && isIdeogram46Over2kSize(fal.falImageSizeSelection)
      && fal.ideogram46Quality === 'very_low'
    ) {
      handleIdeogram46QualityChange('medium');
    }
  }, [
    fal.falImageSizeSelection,
    fal.ideogram46Quality,
    handleIdeogram46QualityChange,
    ideogram46PreserveSourceSize,
    isIdeogram46ImageModelActive,
  ]);
  const handleResetIdeogram46ContextWindowBox = useCallback(() => {
    if (!ideogram46SourceDimensions) {
      handleIdeogram46ContextWindowBoxChange(undefined);
      return;
    }
    handleIdeogram46ContextWindowBoxChange(getDefaultIdeogram46ContextWindowBox(ideogram46SourceDimensions));
  }, [handleIdeogram46ContextWindowBoxChange, ideogram46SourceDimensions]);

  useEffect(() => {
    const prevBox = ideogram46PrevBoxRef.current;
    ideogram46PrevBoxRef.current = fal.ideogram46ContextWindowBox;
    if (!isIdeogram46ImageModelActive || !ideogram46PrimaryImage || !ideogram46SourceDimensions) {
      return;
    }
    const imageChanged = ideogram46BoxImageIdRef.current !== null && ideogram46BoxImageIdRef.current !== ideogram46PrimaryImage.id;
    ideogram46BoxImageIdRef.current = ideogram46PrimaryImage.id;
    const boxChangedThisRender = fal.ideogram46ContextWindowBox !== prevBox;
    if (fal.ideogram46EditPrecision !== 'high' || fal.ideogram46ContextWindow !== 'box') {
      if (imageChanged && !boxChangedThisRender && fal.ideogram46ContextWindowBox) {
        handleIdeogram46ContextWindowBoxChange(undefined);
      }
      return;
    }
    const boxCheck = validateIdeogram46ContextWindowBox(fal.ideogram46ContextWindowBox, ideogram46SourceDimensions);
    if ((imageChanged && !boxChangedThisRender) || !boxCheck.valid) {
      const defaultBox = getDefaultIdeogram46ContextWindowBox(ideogram46SourceDimensions);
      if (defaultBox) {
        handleIdeogram46ContextWindowBoxChange(defaultBox);
      } else if (fal.ideogram46ContextWindowBox) {
        handleIdeogram46ContextWindowBoxChange(undefined);
      }
    }
  }, [
    fal.ideogram46ContextWindow,
    fal.ideogram46ContextWindowBox,
    fal.ideogram46EditPrecision,
    handleIdeogram46ContextWindowBoxChange,
    ideogram46PrimaryImage,
    ideogram46SourceDimensions,
    isIdeogram46ImageModelActive,
  ]);

  const ideogram46OverlayBox = useMemo(() => {
    if (
      !isIdeogram46ImageModelActive
      || !ideogram46PrimaryImage
      || !ideogram46SourceDimensions
      || fal.ideogram46EditPrecision !== 'high'
      || fal.ideogram46ContextWindow !== 'box'
    ) {
      return undefined;
    }
    const check = validateIdeogram46ContextWindowBox(fal.ideogram46ContextWindowBox, ideogram46SourceDimensions);
    return check.valid ? check.box : undefined;
  }, [
    fal.ideogram46ContextWindow,
    fal.ideogram46ContextWindowBox,
    fal.ideogram46EditPrecision,
    ideogram46PrimaryImage,
    ideogram46SourceDimensions,
    isIdeogram46ImageModelActive,
  ]);

  const nanoBanana3HasStrokes = useMemo(
    () => hasAnnotationPaths(appMode === 'ANNOTATE' ? Tool.ANNOTATE : tool, displayedPaths),
    [appMode, displayedPaths, tool],
  );
  const nanoBanana3StillInputs = useMemo(
    () => getNanoBanana3StillInputs([...selectedImageIds, ...referenceImageIds], displayedImages),
    [displayedImages, referenceImageIds, selectedImageIds],
  );

  const {
    submitDisabled,
    submitDisabledReason,
    generationBlockedReason,
    promptPlaceholderText,
    disablePromptInput,
    shouldValidateFalOptions,
    isNumImagesInvalid,
  } = useGenerationGuards({ ...buildGenerationGuardArgs({
    apiProvider,
    appMode,
    tool,
    prompt,
    fal,
    capabilities: modelCapabilities,
    flux3RunPlan,
    hasSourceVideo: hasSourceVideoSelected,
    hasSourceAudio: hasSourceAudioSelected,
    seedance2ReferenceAssetCount: seedance2ReferenceAssetCount + arkAssetMentions.length,
    seedance2ReferenceVideoCount: effectiveSeedanceReferenceVideoIds.length + arkAssetCounts.video,
    taggedReferenceImageCount: referenceImageIds.length,
    taggedReferenceVideoCount: referenceVideoIds.length,
    activePrimaryImage,
    hasVideoLastFrameImage: Boolean(videoLastFrameImageId),
    primarySelectionMediaType,
    hasSelectedStillImage,
    selectedMediaCount: selectedImageIds.length,
    selectedStillImageCount,
    ideogram46HasMask,
    ideogram46SourceDimensions,
    nanoBanana3HasStrokes,
    nanoBanana3StillInputs,
  }),
    happyWanInputConflict: happyWanAction ? getHappyWanInputConflict(happyWanAction, {
      hasSource: Boolean(sourceVideoId),
      hasEndFrame: Boolean(videoLastFrameImageId),
      imageCount: effectiveSeedanceReferenceImageIds.length,
      videoCount: effectiveSeedanceReferenceVideoIds.length,
      audioCount: effectiveSeedanceReferenceAudioIds.length,
    }) : null,
  }, t);

  // Derive UI controls for the prompt bar based on provider, model, and mode selections.
  const promptBarModelControls = buildPromptBarModelControls(buildFooterPromptBarControlsInput({
    apiProvider,
    tokenHubSeedanceEnabled: runtimeConfig.tokenHubSeedanceEnabled,
    fal,
    flux3: {
      keyframeError: flux3KeyframeError ?? undefined,
      onFlux3DurationChange: handleFlux3DurationChange,
      onFlux3KeyframeTimingChange: handleFlux3KeyframeTimingChange,
    },
    hasFirstFrameImage: Boolean(activePrimaryImage),
    hasLastFrameImage: Boolean(videoLastFrameImageId),
    nanoBanana3Prompt: prompt,
    nanoBanana3HasCanvasVideo: hasSourceVideoSelected,
    ideogram46HasMask,
    ideogram46SourceDimensions,
    onIdeogram46ContextWindowBoxReset: handleResetIdeogram46ContextWindowBox,
    happyWanAction,
    isLoading,
    shouldValidateFalOptions,
    isNumImagesInvalid,
  }), arkAssetMentions) ?? [];
  const selectedPromptBarModel = getSeedanceVideoPickerModelId(fal.falModelId, fal.seedance2VolcengineModel);
  const getAvailableModelOptions = (mode: FalModelMode) => getPromptBarModelOptions(mode, runtimeConfig.tokenHubSeedanceEnabled).filter(option => (
    option.value !== SEEDREAM_55_JIMENG_CANVAS_MODEL_ID || jimengCanvas.hasSeedream55 || isJimengCanvasImageSelected
  ));
  const availableOptions = getAvailableModelOptions(fal.falModelMode);
  const unavailableOption = getUnavailableVideoModelOption(selectedPromptBarModel, t);
  const promptBarModelOptions = mapModelOptions(unavailableOption
    ? [unavailableOption, ...availableOptions]
    : withSelectedSeedanceVideoPickerOption(availableOptions, selectedPromptBarModel));
  const agentStrokes = useMemo(() => (appMode === 'ANNOTATE' ? digestSentStrokes(paths, activePrimaryImage) : null), [activePrimaryImage, appMode, paths]);
  const agentEditInputs = useMemo(() => (
    !fal.isVideoMode && activePrimaryImage ? { appMode, strokes: agentStrokes } : null
  ), [activePrimaryImage, agentStrokes, appMode, fal.isVideoMode]);
  const agentViewOptions = useMemo(() => ({
    values: { metadataOverlay: showMetadataOverlay, fileNames: showFileName, trackpadMode, zoomBadge: showZoomLevelBadge },
    set: (option: AgentViewOption, enabled: boolean) => {
      if (option === 'metadataOverlay') setShowMetadataOverlay(enabled);
      else if (option === 'fileNames') setFileNameVisible(enabled);
      else if (option === 'trackpadMode') setTrackpadModeEnabled(enabled);
      else setShowZoomLevelBadge(enabled);
    },
  }), [setFileNameVisible, setShowZoomLevelBadge, setTrackpadModeEnabled, showFileName, showMetadataOverlay, showZoomLevelBadge, trackpadMode]);
  const agentNegativePrompt = useMemo(() => ({
    available: modelCapabilities.showNegativePrompt,
    value: videoNegativePrompt,
    set: setVideoNegativePrompt,
  }), [modelCapabilities.showNegativePrompt, setVideoNegativePrompt, videoNegativePrompt]);
  const agentNotes = useMemo(() => ({
    current: displayedNotes,
    commit: (update: (notes: readonly CanvasNote[]) => CanvasNote[]) => handleCommit({ notes: update(displayedNotes) }),
    nextLabel: () => noteLabelCounterRef.current++,
    show: (note: CanvasNote) => {
      focusNoteInPanel(note.id);
      if (note.anchor) showAnchor(note.anchor);
      else if (note.nodeId) showNode(note.nodeId);
    },
  }), [displayedNotes, focusNoteInPanel, handleCommit, noteLabelCounterRef, showAnchor, showNode]);
  const agentCamera = useMemo(() => ({
    available: isCameraSettingsEnabled,
    selection: cameraSettings,
    set: setCameraSettings,
  }), [cameraSettings, isCameraSettingsEnabled]);
  const agentLayerize = {
    sourceId: layerizeSourceId,
    modelIds: getAvailableModelOptions('image').map(option => option.value).filter(modelId => {
      const provider = getSeedream55ModelProvider(modelId);
      return Boolean(provider) && provider !== 'jimeng';
    }),
    run: (runObserver: GenerationRunObserver) => (layerizeSourceId && layerizeProvider ? handleGenerate({
      kind: 'layerize',
      prompt,
      provider: layerizeProvider,
      modelId: fal.falModelId,
      modelMode: 'image',
      primaryImageId: layerizeSourceId,
    }, { runObserver }) : Promise.resolve()),
  };
  const showPresentationExitHint = () => {
    if (presentationHintTimerRef.current) clearTimeout(presentationHintTimerRef.current);
    setShowPresentationHint(true);
    presentationHintTimerRef.current = setTimeout(() => setShowPresentationHint(false), PRESENTATION_HINT_MS);
  };
  const desktopLocale = getDesktopBridge()?.locale;
  const agentChrome: AgentChrome = {
    state: {
      panels: {
        notes: isNotesPanelOpen,
        queue: falJobs.length > 0 && !isQueueCollapsed,
        backups: isBackupsOpen,
        debug_log: isDebugLogOpen,
        manage_keys: isDesktopSettingsOpen,
        app_icon: isDesktopAppIconOpen,
        jimeng_setup: isJimengCanvasSetupOpen,
        storage: isStorageOpen,
        about: isAboutOpen,
      },
      availablePanels: [
        'notes',
        ...(falJobs.length > 0 ? ['queue' as const] : []),
        'backups',
        'debug_log',
        ...(hasDesktopSettingsBridge ? ['manage_keys' as const] : []),
        ...(hasDesktopAppIconBridge ? ['app_icon' as const] : []),
        'jimeng_setup',
        'storage',
        'about',
      ],
      blockingPanels: ['backups', 'debug_log', 'manage_keys', 'app_icon', 'storage', 'about'],
      presentation: isPresentationMode,
      language: locale,
      languages: localeOptions.map(option => ({ id: option.id, name: option.name })),
      canSetLanguage: Boolean(setBrowserLocale || desktopLocale?.set),
      drawing: {
        appMode,
        canAnnotate: !isAnnotateModeDisabled,
        tool,
        tools: [
          Tool.SELECTION, Tool.FREE_SELECTION, Tool.PAN, Tool.NOTE,
          ...(canUseBoundingBoxes ? [Tool.BOUNDING_BOXES] : []),
          ...(appMode === 'ANNOTATE' ? [Tool.BRUSH, Tool.ERASE] : []),
        ],
        brushSize,
        eraserSize,
        brushColor,
      },
    },
    setPanelOpen: (panel, open) => {
      if (panel === 'notes') setIsNotesPanelOpen(open);
      else if (panel === 'queue') setIsQueueCollapsed(!open);
      else if (panel === 'jimeng_setup') {
        if (open) openJimengCanvasSetup();
        else setIsJimengCanvasSetupOpen(false);
      } else if (panel === 'debug_log') {
        if (open) openDebugLogPanel();
        else closeDebugLogPanel();
      } else if (panel === 'backups') {
        if (open) openBackupsModal();
        else setIsBackupsOpen(false);
      } else if (panel === 'manage_keys') {
        if (open) openDesktopSettings();
        else setIsDesktopSettingsOpen(false);
      } else if (panel === 'storage') {
        if (open) openStorage();
        else setIsStorageOpen(false);
      } else if (panel === 'about') {
        if (open) openAbout();
        else closeAbout();
      } else if (open) openDesktopAppIcon();
      else setIsDesktopAppIconOpen(false);
    },
    setPresentationMode: enabled => {
      setIsPresentationMode(enabled);
      if (enabled && !isPresentationMode) showPresentationExitHint();
    },
    setLanguage: async language => {
      if (!localeOptions.some(option => option.id === language)) return false;
      if (setBrowserLocale) {
        setBrowserLocale(normalizeLocale(language));
        return true;
      }
      return desktopLocale?.set ? desktopLocale.set(language).then(Boolean, () => false) : false;
    },
    setDrawing: ({ appMode: nextMode, tool: nextTool, brushSize: nextBrush, eraserSize: nextEraser, brushColor: nextColor }) => {
      if (nextMode) handleModeChange(nextMode);
      if (nextTool) handleToolChange(nextTool as Tool);
      if (nextBrush !== undefined) setBrushSize(clampStrokeSize(nextBrush));
      if (nextEraser !== undefined) setEraserSize(clampStrokeSize(nextEraser));
      if (nextColor) setBrushColor(nextColor);
    },
  };
  const agentFiles = useAgentFiles({
    activeSnapshotFileName, hasSnapshotFileTarget, autosaveEnabled, setAutosaveEnabled, saveNow, exportSnapshot, saveSafetyBackup,
    isSnapshotImporting, getCanvasContent, snapshotPickerNeedsClick, importSnapshotWithPicker, importSnapshotFromFile: handleImportSnapshotFromFile, closeSnapshot: closeCanvas,
  });
  const canvasAgentHost = useCanvasAgentHost({
    getCanvasDocument, prompt, setPrompt, apiProvider, fal, selection, falJobs, videoFrameRoles,
    selectedModelId: selectedPromptBarModel,
    modelControls: promptBarModelControls,
    getModelOptions: mode => mapModelOptions(getAvailableModelOptions(mode)),
    blindTestMapping: blindTestEnabled ? blindTestMapping : undefined,
    onModeChange: handleModelModeChange,
    generationReady: !submitDisabled && !isJimengCanvasVideoCatalogPending && !nodeEdit.isDrawing,
    generationBlockedReason: nodeEdit.isDrawing ? t('nodes.edit.finishFirst') : isJimengCanvasVideoCatalogPending ? JIMENG_CANVAS_VIDEO_CATALOG_PENDING : generationBlockedReason,
    happyWanAction: inferredHappyWanAction,
    openDebugLog: showDebugLog,
    viewApiRef: canvasViewApiRef,
    workspace: nodeWorkspace.agentWorkspace,
    nodeEditing: nodeEdit,
    viewOptions: agentViewOptions,
    negativePrompt: agentNegativePrompt,
    soundCaptions,
    setSoundCaptions,
    transcribeItem,
    separateItemStems,
    submitPromptBar,
    deleteItems: deleteCanvasItems,
    ensureSelectionTool,
    retryJob: nodeWorkspace.retryJob,
    loadItemSettings: handleMetadataToPromptBar,
    mutateCanvas: setState,
    undoCanvas: undo,
    redoCanvas: redo,
    getHistoryNeighbors,
    duplicateImages,
    retryLastFrame,
    notes: agentNotes,
    boundingBoxes: {
      available: canUseBoundingBoxes && !isPresentationMode,
      aspectRatio: fluxAspectRatio,
      regions: fluxImageBoundingBoxes,
      update: updateBoundingBoxes,
    },
    camera: agentCamera,
    downloadItems,
    openUploadPicker,
    canvasBusy: svgEditor.image !== null || cropMode !== null || transformMode !== null || isResizing || nodeWorkspace.isDragging || isVideoTimelineOpen || displayedImages !== images || displayedPaths !== paths,
    runSavedGeneration,
    getSavedRunFallbacks: () => ({
      appMode,
      tool,
      paths: digestPaths(paths),
      picturePlaces: paths.length > 0 ? images.map(({ id, x, y, width, height, rotation }) => [id, x, y, width, height, rotation]) : [],
      promptPrefix: cameraPromptPrefix,
      happyWanAction: inferredHappyWanAction,
      videoNegativePrompt,
      fal: Object.fromEntries(Object.entries(fal).filter(([, value]) => typeof value !== 'function')),
    }),
    layerize: agentLayerize,
    chrome: agentChrome,
    files: agentFiles,
    renderSeedanceDraft: renderSeedanceDraftForAgent,
    dismissJob: handleDismissFalJob,
    placeBatchImage: placeFluxBatchImage,
    batchCapabilities,
    runInputs: {
      promptPrefix: cameraPromptPrefix,
      boundingBoxes: canUseBoundingBoxes && !isPresentationMode ? fluxImageBoundingBoxes : undefined,
      negativePrompt: modelCapabilities.showNegativePrompt ? videoNegativePrompt.trim() : '',
      secondShotPrompt: fal.isKlingV3VideoModel && fal.klingV3MultiPromptEnabled ? fal.klingV3MultiPrompt.trim() : '',
      referenceOrder: seedanceReferenceOrderIds,
      edit: agentEditInputs,
    },
    t,
    locale,
  });
  const providerLabels = useMemo<Record<ApiProviderId, string>>(() => ({
    google: PROVIDER_LABELS.google,
    fal: blindTestEnabled ? t(fal.isVideoMode ? 'prompt.blindProvider.video' : 'prompt.blindProvider.image')
      : modelCapabilities.provider === 'jimeng'
      ? 'JM CLI'
      : modelCapabilities.provider === 'volcengine' ? 'VOLCENGINE'
        : modelCapabilities.provider === 'tokenhub' ? 'TOKENHUB' : PROVIDER_LABELS.fal,
  }), [blindTestEnabled, fal.isVideoMode, modelCapabilities.provider, t]);
  const blindFooterNames = blindTestEnabled ? blindModelNames(blindTestMapping) : null;
  const blindSelectedModelLabel = promptBarModelOptions.find(option => option.value === selectedPromptBarModel)?.label;
  const footerText = (text: string) => (blindFooterNames ? blindFooterNames.scrub(text, blindSelectedModelLabel) : text);
  const localizeFooterReason = (text: string) => (locale === 'en' ? text : localizeModelStatus(text, t));
  const rawFooterBlockedReason = isJimengCanvasVideoCatalogPending ? JIMENG_CANVAS_VIDEO_CATALOG_PENDING : submitDisabledReason;
  const footerBlockedReason = rawFooterBlockedReason ? footerText(localizeFooterReason(rawFooterBlockedReason)) : null;
  const footerSubmitDisabledReason = nodeEdit.isDrawing ? t('nodes.edit.finishFirst') : footerBlockedReason;
  const blockedReasonToast = useBlockedReasonToast({
    reason: nodeEdit.isDrawing ? null : footerBlockedReason,
    rawReason: nodeEdit.isDrawing ? null : rawFooterBlockedReason,
    reshowReason: footerSubmitDisabledReason,
    attemptKey: `${selectedPromptBarModel}|${selectedImageIds.join(',')}`,
    isActive: !isPresentationMode && !isCanvasEditSession && workspaceView.layout.footerScope !== 'hidden',
  });
  const footerModelControls = blindFooterNames ? promptBarModelControls.map(control => scrubPromptBarControl(control, footerText, t)) : promptBarModelControls;
  const shouldShowNegativePrompt = modelCapabilities.showNegativePrompt;
  const isCameraPromptAccentActive = isCameraSettingsEnabled && hasCameraSettings(cameraSettings);
  const promptOutlineColor = isCameraPromptAccentActive
    ? '#f59e0b'
    : shouldShowNegativePrompt ? '#34d399' : undefined;
  const negativePromptOutlineColor = shouldShowNegativePrompt ? '#f87171' : undefined;
  const activeNegativePrompt = videoNegativePrompt;
  const activeNegativePromptSetter = setVideoNegativePrompt;
  const isTopToolbarSuppressed = isCanvasEditSession;

  useWorkspaceApi({ editorRef, state: { images: displayedImages, paths: displayedPaths, notes: displayedNotes,
    nodeGraph, fluxImageLayout }, prompt, busy: isLoading,
    error, setPrompt, replaceState: resetHistory, retainedStates, historyStatesRef, detachSnapshotTarget, writeSnapshot, importSnapshot: async source => { await handleImportSnapshotFromFile(source, { throwOnError: true, hostManagedPersistence: true }); },
    clearSelection: () => { setSelectedImageIds([]); setReferenceImageIds([]); }, zoomToFit: handleZoomToFit, onStateChange });

  const canvas = (
    <div
      className={`relative h-full w-full ${workspaceMode === 'canvas' ? 'bg-gray-800' : 'bg-gray-900'} text-white flex flex-col overflow-hidden`}
      style={{ ...(showTitleBarMenu ? { height: `calc(100% - ${WINDOWS_TITLE_BAR_HEIGHT})` } : {}), ...getWorkspaceLayoutStyle(workspaceView) }}
      data-workspace-layout={workspaceMode}
    >
      <SaveProgressLine progress={saveProgress} />
      {/* Hidden file input for image/video/audio uploads */}
      <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*,video/*,audio/*" className="hidden" />
      {/* Hidden file input for snapshot imports */}
      <input
        type="file"
        ref={snapshotInputRef}
        onChange={handleSnapshotFileChange}
        accept=".bcsnap,application/octet-stream,application/json,.json"
        className="hidden"
      />
      {isMacDesktop && (
        <div
          aria-hidden="true"
          className={`fixed inset-x-0 top-0 ${OVERLAY_LAYER_CLASS_NAMES.appBar} h-10`}
          data-testid="window-drag-region"
          style={windowDragRegionStyle}
        />
      )}
      {!isPresentationMode && (
        <TopRail
          railRef={attachRail}
          fit={railFit}
          view={workspaceView}
          isToolbarHidden={isTopToolbarSuppressed}
          leadingClassName={leadingRailJustificationClass}
          style={topControlRailStyle}
          leading={<>
            {!usesNativeFileMenu && (
              <FileMenu
                isOpen={isFileMenuOpen}
                onToggle={toggleFileMenu}
                onClose={closeFileMenu}
                onImportSnapshot={handleImportSnapshot}
                onSaveSnapshot={handleSaveSnapshot}
                onExportSnapshot={handleExportSnapshot}
                onCloseSnapshot={handleCloseSnapshot}
                shortcuts={{ import: ownsSnapshotShortcuts, save: ownsSnapshotShortcuts, export: ownsSnapshotShortcuts, close: canUseCloseShortcut }}
                onOpenBackups={openBackupsModal}
                autosaveEnabled={autosaveEnabled}
                onToggleAutosave={handleToggleAutosave}
                showZoomLevelBadge={showZoomLevelBadge}
                onToggleZoomLevelBadge={handleToggleZoomLevelBadge}
                trackpadMode={trackpadMode}
                onToggleTrackpadMode={toggleTrackpadMode}
                soundCaptions={soundCaptions}
                onToggleSoundCaptions={toggleSoundCaptions}
                onOpenDebugLog={openDebugLogPanel}
                onOpenDesktopSettings={hasDesktopSettingsBridge ? openDesktopSettings : undefined}
                onOpenJimengCanvasSetup={openJimengCanvasSetup}
                onOpenStorage={openStorage}
                onOpenAbout={openAbout}
              />
            )}
            {usesNativeFileMenu && showFileName && activeSnapshotFileName && (
              <SnapshotFileName fileName={activeSnapshotFileName} />
            )}
          </>}
          notice={workspaceView.layout.effectiveMode !== 'canvas' && (
            <GenerationNoticePill notifications={generationCanvasNotifications} onActivate={openGenerationNotice} onDismiss={dismissGenerationNotification} />
          )}
          nodeToolbar={(
            <NodeToolbar
              selection={nodeWorkspace.selection}
              isRecording={isRecording}
              downloadProgress={downloadProgress}
              canUndo={canUndo}
              canRedo={canRedo}
              onRecordToggle={handleRecordToggle}
              onUpload={nodeWorkspace.openUpload}
              onUndo={undo}
              onRedo={redo}
            />
          )}
          canvasToolbar={(
            <Toolbar
              activeTool={tool}
              onToolChange={handleToolChange}
              isBoundingBoxesToolEnabled={canUseBoundingBoxes} areModelNamesHidden={blindTestEnabled}
              appMode={appMode}
              onModeChange={handleModeChange}
              brushSize={brushSize}
              eraserSize={eraserSize}
              onBrushSizeChange={setBrushSize}
              onEraserSizeChange={setEraserSize}
              brushColor={brushColor}
              onBrushColorChange={setBrushColor}
              onClear={handleClear}
              hasClearablePaths={hasClearablePaths}
              onUploadClick={handleUploadClick}
              onUndo={undo}
              onRedo={redo}
              canUndo={canUndo}
              canRedo={canRedo}
              onDownload={() => handleDownload()}
              selectedMediaCount={selectedImageIds.length}
              downloadProgress={downloadProgress}
              isObjectSelected={selectedImageIds.length > 0}
              onDelete={handleDelete}
              onResize={() => openResizeToast()}
              isResizeDisabled={!canResize || isRemovingBackground || isResizing || isLoading}
              onRemoveBackground={() => { void handleBackgroundRemoval(); }}
              isBackgroundRemovalDisabled={!hasSingleImageSelected || isRemovingBackground || isLoading}
              isBackgroundRemovalLoading={isRemovingBackground}
              isAnnotateModeDisabled={isAnnotateModeDisabled}
              isRecording={isRecording}
              onRecordToggle={handleRecordToggle}
              cameraSettings={cameraSettings}
              onCameraSettingsChange={setCameraSettings}
              cameraSettingsEnabled={isCameraSettingsEnabled}
              {...nodeEdit.toolbarProps}
            />
          )}
          trailing={<>
            {showZoomLevelBadge && (
              <ZoomLevelBadge store={nodeWorkspace.zoom.scaleStore} trackpadMode={trackpadMode} forNodes={nodeWorkspace.isNodePaneActive} />
            )}
            {!isCanvasEditSession && (
              <ViewSwitcher
                mode={workspaceMode}
                onModeChange={nodeWorkspace.changeMode}
              />
            )}
          </>}
        />
      )}

      {/* Recording overlay */}
      <RecordingOverlay duration={recordingDuration} visible={isRecording} />

      {/* Main drawing area */}
      <main className="relative z-0 flex-1 min-h-0">
        <NodeSettingsScratch ref={nodeSettingsScratchRef} />
        <WorkspaceSplit
          view={workspaceView}
          canvasViewApiRef={canvasViewApiRef}
          nodes={<NodeView {...nodeWorkspace.nodeViewProps} editing={nodeEdit} topInset={secondRowHeight} />}
          canvas={<Canvas
          documentVersion={canvasDocumentVersion}
          promptFooterRef={promptFooterRef}
          images={displayedImages}
          onImagesChange={setLiveImages}
          notes={displayedNotes}
          onNotesChange={setLiveNotes}
          tool={tool}
          boundingBoxes={boundingBoxesControls}
          ideogramContextWindow={ideogram46PrimaryImage && ideogram46OverlayBox ? {
            image: ideogram46PrimaryImage,
            box: ideogram46OverlayBox,
            onChange: fal.handleIdeogram46ContextWindowBoxChange,
            onReset: handleResetIdeogram46ContextWindowBox,
          } : undefined}
          appMode={appMode}
          paths={displayedPaths}
          onPathsChange={setLivePaths}
          brushSize={brushSize}
          eraserSize={eraserSize}
          brushColor={brushColor}
          selectedImageIds={selectedImageIds}
          referenceImageIds={canvasReferenceImageIds}
          referenceVideoIds={canvasReferenceVideoIds}
          referenceAudioIds={canvasReferenceAudioIds}
          referenceImageOrderLabels={canvasReferenceOrderLabels}
          elementImageIds={canvasElementImageIds}
          elementImageOrderLabels={canvasElementOrderLabels}
          videoLastFrameImageId={videoLastFrameImageId}
          sourceVideoId={sourceVideoId}
          tailSelectionEnabled={supportsTailFrameSelection}
          frameRoleLabelsEnabled={supportsTailFrameSelection && !hasKlingV4ReferenceInputs && !happyWanHasReferences}
          isKlingO3VideoInputMode={isKlingO3VideoInputMode}
          isKlingO3ReferenceMode={isKlingO3ReferenceMode}
          isSeedance15FflfMode={capabilitySelection.seedance15FflfMode}
          isKlingV3ControlVideoInputMode={capabilitySelection.klingV3ControlVideoInputMode}
          isVeo31ExtendMode={isVeo31ExtendMode}
          isWanAnimateVideoInputMode={capabilitySelection.wanAnimateVideoInputMode}
          isWan27VideoMode={capabilitySelection.wan27VideoMode}
          onError={setError}
          onMediaPlaybackRejected={handleMediaPlaybackRejected}
          onMediaSeek={handleMediaSeek}
          onImageSelect={handleImageSelection}
          videoFrameRoles={videoFrameRoles}
          onVideoFrameAssign={assignVideoFrame}
          onTimelineOpenChange={setIsVideoTimelineOpen}
          onSelectionReplace={replaceCanvasSelection}
          onCommit={handleCommit}
          onFilesDrop={handleFilesDrop}
          onLinkDrop={refuseLink}
          zoomToFitTrigger={zoomToFitTrigger}
          zoomToSelectionTrigger={zoomToSelectionTrigger}
          zoomInTrigger={zoomInTrigger}
          zoomOutTrigger={zoomOutTrigger}
          trackpadMode={trackpadMode}
          panToAnchorRequest={panToAnchorRequest}
          onScaleChange={canvasScaleStore.set}
          viewStore={canvasViewStore}
          viewApiRef={canvasViewApiRef}
          onAnchorNoteCreate={createPin}
          onAnchorClick={focusNoteInPanel}
          itemActions={canvasItemActions}
          isImageOverlapping={isImageOverlapping}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          cropMode={cropMode}
          onCropRectChange={handleCropRectChange}
          onConfirmCrop={handleConfirmCrop}
          onCancelCrop={handleCancelCrop}
          outlinedItemIds={nodeWorkspace.graph.outlinedItemIds}
          showMetadataOverlay={showMetadataOverlay}
          soundItemIds={soundItemIds}
          blindTestMapping={blindTestEnabled ? blindTestMapping : undefined}
          transformMode={transformMode}
          onExitTransform={handleExitTransform}
          isPresentationMode={isPresentationMode}
          {...nodeEdit.canvasProps}
          />}
        />
        {nodeEdit.chip && <BackToNodeChip chip={nodeEdit.chip} isLowered={isRailStacked} />}
        {!isPresentationMode && (
          <ViewToolbar
            onZoomToFit={nodeWorkspace.zoom.zoomToFit}
            disabled={!nodeWorkspace.zoom.hasContent}
            metadataVisible={showMetadataOverlay}
            onToggleMetadata={() => setShowMetadataOverlay(prev => !prev)}
            blindTestEnabled={blindTestEnabled}
            openSourceAliasEnabled={openSourceAliasEnabled}
            onToggleBlindTest={handleBlindTestClick}
            isMapOpen={nodeWorkspace.shownMap === 'open'}
            onToggleMap={() => workspaceView.setMap(nodeWorkspace.shownMap === 'open' ? 'off' : 'open')}
          />
        )}
        {!isPresentationMode && !nodeWorkspace.isNodePaneActive && (
          <CanvasMap
            map={nodeWorkspace.shownMap}
            lift={mapLift}
            images={displayedImages}
            notes={displayedNotes}
            viewStore={canvasViewStore}
            viewApiRef={canvasViewApiRef}
          />
        )}
      </main>

      <PromptChatPanel
        isOpen={isPromptChatOpen}
        isSuppressed={hasBlockingOverlay || isPresentationMode}
        onToggle={() => setIsPromptChatOpen(prev => !prev)}
        agentHost={canvasAgentHost}
        blindTestKey={blindTestKeyOf(blindTestEnabled ? blindTestMapping : undefined)}
      />
      {isPresentationMode && showPresentationHint && (
        <StatusBanner message={t('agent.presentationExitHint', { shortcut: KEYBOARD_SHORTCUT_LABELS.presentationMode })} variant="success" isLowered={isRailStacked} />
      )}
      {/* App chrome: every overlay below hides in presentation mode. RecordingOverlay (above)
          deliberately stays visible so presentations can be recorded. */}
      {!isPresentationMode && (<>
        <NotesPanel
          isOpen={isNotesPanelOpen}
          isSuppressed={hasBlockingOverlay}
          notes={displayedNotes}
          focusRequest={notesPanelFocusRequest}
          onToggle={toggleNotesPanel}
          onTextChange={handleNoteTextChange}
          onTextCommit={handleCommit}
          onAddNote={handleAddPanelNote}
          onDeleteNote={handleDeleteNote}
          onJumpToAnchor={showAnchor} onJumpToNode={showNode} nodeNames={nodeWorkspace.noteNodeNames}
        />

      {/* Error/status banners */}
      <StatusBanners
        error={error}
        blockedReason={blockedReasonToast.message}
        toast={toastMessage}
        displayMessage={displayMessage}
        isLowered={isRailStacked}
        isBelowChip={nodeEdit.chip !== null}
        onDismissError={() => setError(null)}
        onDismissBlockedReason={blockedReasonToast.dismiss}
        onDismissToast={() => setToastMessage(null)}
        onOpenNodes={workspaceView.openNodes}
      />
      {workspaceView.layout.effectiveMode === 'canvas' && (
        <GenerationCanvasNotifications
          notifications={generationCanvasNotifications}
          blindTestMapping={blindTestEnabled ? blindTestMapping : undefined}
          onActivate={handleGenerationNotificationActivate}
          onDismiss={dismissGenerationNotification}
        />
      )}
      <AppModals
        isStorageOpen={isStorageOpen}
        setIsStorageOpen={setIsStorageOpen}
        openBackups={openBackupsModal}
        openStorage={openStorage}
        isAboutOpen={isAboutOpen}
        closeAbout={closeAbout}
        isImageExportOpen={isImageExportOpen}
        resolveSvgExportFormat={resolveSvgExportFormat}
        isBackupsOpen={isBackupsOpen}
        setIsBackupsOpen={setIsBackupsOpen}
        importSnapshotFromFile={restoreBackupSource}
        isDesktopSettingsOpen={isDesktopSettingsOpen}
        setIsDesktopSettingsOpen={setIsDesktopSettingsOpen}
        desktopSettingsStatus={desktopSettingsStatus}
        setDesktopSettingsStatus={setDesktopSettingsStatus}
        desktopSettingsMode={desktopSettingsMode}
        hasDesktopAppIconBridge={hasDesktopAppIconBridge}
        isDesktopAppIconOpen={isDesktopAppIconOpen}
        setIsDesktopAppIconOpen={setIsDesktopAppIconOpen}
        isDebugLogOpen={isDebugLogOpen}
        debugLogEntries={debugLogEntries}
        debugLogView={debugLogView}
        closeDebugLogPanel={closeDebugLogPanel}
        copyLastEntry={copyLastEntry}
      />
      {svgEditor.image && <SvgLayerEditor image={svgEditor.image} onClose={svgEditor.close} onApply={svgEditor.apply} />}
      {isResizeToastOpen && (
        <ImageResizeToast
          width={resizeWidth}
          sourceSizeHint={resizeSourceSizeHint}
          height={resizeHeight}
          onWidthChange={setResizeWidth}
          onHeightChange={setResizeHeight}
          keepAspect={resizeKeepAspect}
          onToggleKeepAspect={setResizeKeepAspect}
          isProcessing={isResizing}
          onCancel={cancelResizeToast}
          onConfirm={confirmResize}
        />
      )}

      {/* FAL job queue panel */}
      <FalQueuePanel
        jobs={falJobs}
        onDismiss={handleDismissFalJob}
        onRetry={nodeWorkspace.retryJob}
        blindTestEnabled={blindTestEnabled}
        openSourceAliasEnabled={openSourceAliasEnabled}
        blindTestMapping={blindTestMapping}
        collapsed={isQueueCollapsed}
        onCollapsedChange={setIsQueueCollapsed}
        isCompact={workspaceMode !== 'canvas'}
        place={workspaceMode === 'canvas' && visibleMap === 'off'
          ? undefined
          : getPlaceAboveMap({ map: visibleMap, lift: mapLift })}
      />

      {(isJimengSeedanceModelSelected || isJimengNodePresent || isJimengCanvasImageSelected) && !isJimengCanvasSetupOpen && (
        <button
          type="button"
          onClick={openJimengCanvasSetup}
          className={`fixed left-4 top-20 ${OVERLAY_LAYER_CLASS_NAMES.floatingPanel} rounded-md border border-cyan-300/25 bg-gray-950/92 px-3 py-2 text-xs font-semibold text-cyan-100 shadow-2xl shadow-black/40 transition-colors hover:bg-cyan-300/12`}
        >
          Jimeng Canvas Setup
        </button>
      )}

      {isJimengCanvasSetupOpen && (
        <JimengCanvasSetup
          onReadyChange={jimengCanvas.onReadyChange}
          onDismiss={() => setIsJimengCanvasSetupOpen(false)}
        />
      )}

      {jimengCanvas.approval && (
        <JimengCanvasApproval
          job={jimengCanvas.approval}
          onApprove={() => jimengCanvas.decideApproval('approve')}
          onCancel={() => jimengCanvas.decideApproval('cancel')}
        />
      )}

      {/* Provider switcher + prompt bar (hidden while cropping/transforming) */}
      <div
        {...getFooterFrame(workspaceView)}
        onPointerDownCapture={workspaceMode === 'split' ? () => workspaceView.setActivePane('canvas') : undefined}
        onFocusCapture={workspaceMode === 'split' ? () => workspaceView.setActivePane('canvas') : undefined}
      >
      <AppFooter
        footerRef={promptFooterRef}
        compact={workspaceMode === 'split' && workspaceView.availableWidth * workspaceView.splitRatio < COMPACT_FOOTER_WIDTH}
        hidden={isCanvasEditSession || workspaceView.layout.footerScope === 'hidden'}
        providers={AVAILABLE_PROVIDERS}
        apiProvider={apiProvider}
        providerLabels={providerLabels}
        onProviderSelect={setApiProvider}
        isLoading={isLoading}
        fal={fal}
        prompt={prompt}
        onPromptChange={setPrompt}
        promptAttachments={fal.isVideoMode && apiProvider === 'fal' ? (
          <PromptFrameInputs
            images={images}
            startId={videoFrameRoles.includes('start') ? activePrimaryImage?.id : undefined}
            endId={videoFrameRoles.includes('end') ? videoLastFrameImageId : null}
            referenceIds={videoFrameRoles.includes('reference') ? (isMultimodalReferenceMode || usesMergedMuseContinueReferences ? effectiveSeedanceReferenceImageIds : referenceImageIds)
              .filter(id => !videoFrameRoles.includes('start') || id !== activePrimaryImage?.id) : []}
            referenceLabels={klingReferenceOrderLabels}
            onRemove={removeVideoFrame}
          />
        ) : undefined}
        onSubmit={handlePromptSubmit}
        onBlockedSubmit={blockedReasonToast.reshow}
        onLayerize={layerizeSourceId ? handleLayerize : undefined}
        disablePromptInput={disablePromptInput}
        submitLabel={happyWanAction ? t(HAPPY_WAN_SUBMIT_LABELS[happyWanAction]) : undefined}
        submitDisabled={submitDisabled || isJimengCanvasVideoCatalogPending || nodeEdit.isDrawing}
        submitDisabledReason={footerSubmitDisabledReason}
        modelOptions={promptBarModelOptions}
        selectedModel={selectedPromptBarModel}
        onModelModeChange={handleModelModeChange}
        modelControls={footerModelControls}
        promptPlaceholder={footerText(modelCapabilities.promptPlaceholder ?? promptPlaceholderText)}
        multiPromptPlaceholder={blindFooterNames ? t('prompt.secondShot') : undefined}
        showNegativePrompt={shouldShowNegativePrompt}
        negativePrompt={activeNegativePrompt}
        onNegativePromptChange={activeNegativePromptSetter}
        promptOutlineColor={promptOutlineColor}
        negativePromptOutlineColor={negativePromptOutlineColor}
        cameraThemeActive={isCameraPromptAccentActive}
        klingSuggestionsEnabled={modelCapabilities.klingSuggestionsEnabled}
        klingReferenceCount={Math.max(klingReferenceCount + arkAssetMentions.length, flux3PromptMentions.length)}
        klingSuggestionOptions={flux3PromptMentions.length ? flux3PromptMentions : [
          ...klingPromptMentions,
          ...arkAssetMentions.map(({ mention }) => mention),
          ...(canUseBoundingBoxes ? fluxImageBoundingBoxes.map(({ label }) => `@${label}`) : []),
        ]}
        focusRequestToken={promptFocusRequestToken}
      />
      </div>
      </>)}
    </div>
  );

  return showTitleBarMenu ? (
    <>
      <WindowsTitleBar showMenu={showTitleBarMenu} hideMenus={isPresentationMode} />
      {canvas}
    </>
  ) : canvas;
}
