import type { CanvasItemActions } from '../hooks/useCanvasItemActions';
import type React from 'react';
import { useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import App from '../App';
import { installChatGPTWriter } from './chatGPTWriter';
import { getBackupSession, listBackupSessions } from '../services/backupService';
import type { CanvasAgentHost } from '../services/canvasAgent/types';
import { WindowsTitleBar } from '../components/WindowsTitleBar';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../services/nodeGraph/types';
import type { RequestJimengCanvasApproval } from '../services/jimengCanvasGeneration';
import { getJimengCanvasCatalog } from '../services/jimengCanvasService';
import { SEEDREAM_55_MODEL_ID, SEEDREAM_55_VOLCENGINE_MODEL_ID } from '../services/seedream55Config';
import type { DesktopAppIconState, DesktopFileMenuCommand, DesktopSettingsKey, DesktopSettingsStatus } from '../services/runtimeConfig';
import { Tool, type CanvasImage, type GenerationPlacedPayload } from '../types';
import { FLOATING_EDGE_CONTROL_SIDE_OFFSET } from '../utils/promptBarFooterLayout';

const originalNavigatorPlatform = navigator.platform;

const desktopSettingsKeys: DesktopSettingsKey[] = [
  'GEMINI_API_KEY',
  'FAL_API_KEY',
  'MOONSHOT_API_KEY',
  'OPENROUTER_API_KEY',
  'DEEPSEEK_API_KEY',
  'ARK_API_KEY',
  'VOLCENGINE_ACCESS_KEY',
  'VOLCENGINE_SECRET_KEY',
  'TOS_BUCKET_NAME',
  'TOS_REGION',
  'JIMENG_CANVAS_CLI_PATH',
];

const buildDesktopSettingsStatus = (presentKeys: DesktopSettingsKey[] = desktopSettingsKeys): DesktopSettingsStatus => ({
  configPath: '/Users/qa/Library/Application Support/The Institute/.env.local',
  profiles: { FAL_API_KEY: { activeId: '', entries: [], fields: ['FAL_API_KEY'] } },
  fields: Object.fromEntries(desktopSettingsKeys.map(key => [key, {
    present: presentKeys.includes(key),
    required: key !== 'JIMENG_CANVAS_CLI_PATH' && key !== 'OPENROUTER_API_KEY' && key !== 'DEEPSEEK_API_KEY',
    secret: key.endsWith('_KEY') || key.includes('API_KEY'),
  }])) as DesktopSettingsStatus['fields'],
  missingKeys: desktopSettingsKeys.filter(key => key !== 'JIMENG_CANVAS_CLI_PATH' && key !== 'OPENROUTER_API_KEY' && key !== 'DEEPSEEK_API_KEY' && !presentKeys.includes(key)),
  isPackaged: true,
  serviceStatus: {
    secureBackend: { state: 'ready', url: 'http://localhost:8787' },
    pythonBackend: { state: 'ready', url: 'http://localhost:8000' },
  },
}); // Keep desktop modal tests focused on bridge behavior, not missing-key startup.

const buildDesktopAppIconState = (): DesktopAppIconState => ({
  selectedIconId: 'institute',
  supportsDockIcon: true,
  options: [
    {
      id: 'institute',
      label: 'The Institute',
      description: 'Original icon',
      previewDataUrl: 'data:image/png;base64,',
    },
  ],
}); // The App test only needs enough icon state for the modal to render.

const buildCanvasMedia = (id: string, mediaType: CanvasImage['mediaType']): CanvasImage => ({
  id,
  element: document.createElement(mediaType === 'video' ? 'video' : 'img'),
  mediaType,
  x: 0,
  y: 0,
  width: 320,
  height: 180,
  rotation: 0,
  naturalWidth: 320,
  naturalHeight: 180,
  file: new File(['test'], `${id}.${mediaType === 'audio' ? 'mp3' : mediaType === 'video' ? 'mp4' : 'png'}`, {
    type: mediaType === 'audio' ? 'audio/mpeg' : mediaType === 'video' ? 'video/mp4' : 'image/png',
  }),
});

type FalStateMock = Record<string, unknown> & Record<'handleFalModelChange' | 'handleSeedance2VolcengineModelChange' | 'handleModelModeChange' | 'applyGenerationSettings', Mock>;

const mockState = vi.hoisted(() => {
  const handleGenerate = vi.fn();
  const importSnapshotWithPicker = vi.fn((callback: () => void) => callback());
  const setSelectedImageIds = vi.fn();
  const setReferenceImageIds = vi.fn();
  const setReferenceVideoIds = vi.fn();
  const setReferenceAudioIds = vi.fn();
  const setSeedanceReferenceOrderIds = vi.fn();
  const setElementImageIds = vi.fn();
  const setVideoLastFrameImageId = vi.fn();
  const setSourceVideoId = vi.fn();
  const setSourceAudioId = vi.fn();
  const runtimeConfig = { isDesktop: false, tokenHubSeedanceEnabled: false };
  const getRuntimeConfig = vi.fn(() => runtimeConfig);
  const falState: FalStateMock = {
    handleFalModelChange: vi.fn(),
    handleSeedance2VolcengineModelChange: vi.fn(),
    handleModelModeChange: vi.fn(),
    applyGenerationSettings: vi.fn(() => true),
    falModelMode: 'video',
    falModelId: 'volcengine/seedance-2',
    falImageModelId: 'fal-ai/flux/dev',
    falVideoModelId: 'volcengine/seedance-2',
    isVideoMode: true,
    isKlingVideoModel: false,
    isKlingV3VideoModel: false,
    isKlingO3VideoModel: false,
    isKlingV3ControlVideoModel: false,
    isWanAnimateVideoModel: false,
    isLipsyncVideoModel: false,
    isHeygenV3LipsyncVideoModel: false,
    isGrokImagineVideoModel: false,
    isWan27VideoModel: false,
    isSeedance15VideoModel: false,
    isSeedance2VideoModel: true,
    isFalSeedance2VideoModel: false,
    isVolcengineSeedance2VideoModel: true,
    isJimengSeedance2VideoModel: false,
    isVeo31VideoModel: false,
    isFlux3ImageModel: false,
    isUpscaleModel: false,
    isKlingProVideoSelection: false,
    isKlingO3EditMode: false,
        falImageSizeSelection: 'default',
    falAspectRatioSelection: 'default',
    falResolutionSelection: '720p',
    falNumImages: 1,
    falScaleFactor: 2,
    falNoiseScale: 0.5,
    falCreativity: 0.5,
    falVideoDuration: '5',
    klingVariant: 'standard',
    klingV3Duration: '5',
    klingV3GenerateAudio: true,
    klingV3CfgScale: '0.5',
    klingV3MultiPromptEnabled: false,
    klingV3MultiPrompt: '',
    klingV3Shot1Duration: '5',
    klingV3Shot2Duration: '5',
    klingO3Variant: 'reference',
    klingO3KeepAudio: true,
    klingV3ControlKeepSound: false,
    klingV3ControlOrientation: 'video',
    wanTargetResolution: '720p',
    wanCreativity: 0,
    wanAnimateVariant: 'replace',
    wanAnimateSteps: '10',
    wanAnimateResolution: '480p',
    wanAnimateShift: '5.0',
    wanAnimateQuality: 'high',
    wanAnimateUseTurbo: false,
    lipsyncSyncMode: 'cut_off',
    heygenEnableCaption: false,
    heygenEnableDynamicDuration: true,
    heygenDisableMusicTrack: false,
    heygenEnableSpeechEnhancement: false,
    grokImagineVideoDuration: '5',
    grokImagineVideoResolution: '720p',
    grokImagineVideoAspectRatio: '16:9',
    veo31Variant: 'i2v-fflf',
    veo31Duration: '4s',
    veo31Resolution: '720p',
    veo31AspectRatio: 'auto',
    veo31GenerateAudio: false,
    wan27VideoResolution: '720p',
    wan27VideoDuration: '5',
    wan27VideoAspectRatio: '16:9',
    wan27VideoPromptExpansion: false,
    wan27VideoVariant: 'smart',
    seedance15AspectRatio: '16:9',
    seedance15Resolution: '720p',
    seedance15Duration: '5',
    seedance15CameraFixed: false,
    seedance15Audio: false,
    seedance2Variant: 'reference',
    seedance2JimengModelVersion: 'seedance2.0fast',
    seedance2AspectRatio: '16:9',
    seedance2Resolution: '720p',
    seedance2Duration: '5',
    seedance2GenerateAudio: false,
    seedance2CameraFixed: false,
    flux3ImageAspectRatio: 'auto',
    flux3ImageResolution: '1k',
  };

  falState.handleModelModeChange = vi.fn((mode: 'image' | 'video') => {
    falState.falModelMode = mode;
    falState.isVideoMode = mode === 'video';
    falState.falModelId = mode === 'video' ? 'volcengine/seedance-2' : 'fal-ai/flux/dev';
    falState.isSeedance2VideoModel = mode === 'video';
    falState.isFalSeedance2VideoModel = false;
    falState.isVolcengineSeedance2VideoModel = mode === 'video';
  });
  falState.handleFalVideoDurationChange = vi.fn();
  falState.handleKlingVariantChange = vi.fn();
  falState.handleKlingV3DurationChange = vi.fn();
  falState.handleKlingV3GenerateAudioChange = vi.fn();
  falState.handleKlingV3CfgScaleChange = vi.fn();
  falState.handleKlingV3MultiPromptEnabledChange = vi.fn();
  falState.handleKlingV3MultiPromptChange = vi.fn();
  falState.handleKlingV3Shot1DurationChange = vi.fn();
  falState.handleKlingV3Shot2DurationChange = vi.fn();
  falState.handleKlingO3VariantChange = vi.fn();
  falState.handleKlingO3KeepAudioChange = vi.fn();
  falState.handleKlingV3ControlKeepSoundChange = vi.fn();
  falState.handleKlingV3ControlOrientationChange = vi.fn();
  falState.handleWanTargetResolutionChange = vi.fn();
  falState.handleWanCreativityChange = vi.fn();
  falState.handleWanAnimateVariantChange = vi.fn();
  falState.handleWanAnimateStepsChange = vi.fn();
  falState.handleWanAnimateResolutionChange = vi.fn();
  falState.handleWanAnimateShiftChange = vi.fn();
  falState.handleWanAnimateQualityChange = vi.fn();
  falState.handleWanAnimateTurboChange = vi.fn();
  falState.handleLipsyncSyncModeChange = vi.fn();
  falState.handleHeygenEnableCaptionChange = vi.fn();
  falState.handleHeygenEnableDynamicDurationChange = vi.fn();
  falState.handleHeygenDisableMusicTrackChange = vi.fn();
  falState.handleHeygenEnableSpeechEnhancementChange = vi.fn();
  falState.handleGrokImagineVideoDurationChange = vi.fn();
  falState.handleGrokImagineVideoResolutionChange = vi.fn();
  falState.handleGrokImagineVideoAspectRatioChange = vi.fn();
  falState.handleVeo31VariantChange = vi.fn();
  falState.handleVeo31DurationChange = vi.fn();
  falState.handleVeo31ResolutionChange = vi.fn();
  falState.handleVeo31AspectRatioChange = vi.fn();
  falState.handleVeo31GenerateAudioChange = vi.fn();
  falState.handleWan27VideoResolutionChange = vi.fn();
  falState.handleWan27VideoDurationChange = vi.fn();
  falState.handleWan27VideoPromptExpansionChange = vi.fn();
  falState.handleWan27VideoVariantChange = vi.fn();
  falState.handleWan27VideoAspectRatioChange = vi.fn();
  falState.handleSeedance15AspectRatioChange = vi.fn();
  falState.handleSeedance15ResolutionChange = vi.fn();
  falState.handleSeedance15DurationChange = vi.fn();
  falState.handleSeedance15CameraFixedChange = vi.fn();
  falState.handleSeedance15AudioChange = vi.fn();
  falState.handleSeedance2VariantChange = vi.fn();
  falState.handleSeedance2JimengModelVersionChange = vi.fn();
  falState.handleSeedance2AspectRatioChange = vi.fn();
  falState.handleSeedance2ResolutionChange = vi.fn();
  falState.handleSeedance2DurationChange = vi.fn();
  falState.handleSeedance2GenerateAudioChange = vi.fn();
  falState.handleSeedance2CameraFixedChange = vi.fn();
  falState.handleFlux3ImageAspectRatioChange = vi.fn();
  falState.handleFlux3ImageResolutionChange = vi.fn();
  falState.handleFalImageSizeChange = vi.fn();
  falState.handleFalAspectRatioChange = vi.fn();
  falState.handleFalResolutionChange = vi.fn();
  falState.handleFalNumImagesChange = vi.fn();
  falState.handleFalScaleFactorChange = vi.fn();
  falState.handleFalNoiseScaleChange = vi.fn();
  falState.handleFalCreativityChange = vi.fn();

  return {
    handleGenerate,
    importSnapshotWithPicker,
    closeSnapshot: vi.fn(async () => ({ status: 'nothing_open' })),
    exportSnapshot: vi.fn(async () => {}),
    saveSnapshotNow: vi.fn(async () => ({ status: 'saved', savedTo: 'file_and_backups' })),
    hasSnapshotFileTarget: vi.fn(() => false),
    activeSnapshotFileName: null as string | null,
    onGenerationPlaced: null as ((payload: GenerationPlacedPayload) => void) | null,
    selectedImageIds: [] as string[],
    activePrimaryImage: null as CanvasImage | null,
    primaryImageId: null as string | null,
    videoLastFrameImageId: null as string | null,
    setSelectedImageIds,
    setReferenceImageIds,
    setReferenceVideoIds,
    setReferenceAudioIds,
    setSeedanceReferenceOrderIds,
    setElementImageIds,
    setVideoLastFrameImageId,
    setSourceVideoId,
    setSourceAudioId,
    falState,
    images: [] as CanvasImage[],
    displayedImages: [] as CanvasImage[],
    requestApproval: null as RequestJimengCanvasApproval | null,
    lastCanvasProps: null as Record<string, unknown> | null,
    lastPromptBarProps: null as Record<string, unknown> | null,
    lastToolbarProps: null as Record<string, unknown> | null,
    lastViewToolbarProps: null as Record<string, unknown> | null,
    lastBannerMessage: null as string | null,
    submitDisabledReason: null as string | null,
    importSnapshotFromFile: vi.fn(async () => {}),
    saveSafetyBackup: vi.fn(async (_keepIds?: readonly string[]) => 'saved' as const),
    lastChatPanelProps: null as { agentHost: CanvasAgentHost; isSuppressed?: boolean } | null,
    lastProviderLabels: null as Record<string, string> | null,
    keyboardShortcuts: null as { onGenerate: () => void; onTogglePresentationMode?: () => void; isPresentationMode?: boolean } | null,
    cropMode: null as { imageId: string; rect: { x: number; y: number; width: number; height: number } } | null,
    transformMode: null as { imageId: string } | null,
    nodeGraph: null as NodeGraphState | null,
    runtimeConfig,
    getRuntimeConfig,
  };
});

vi.mock('../services/runtimeConfig', async () => {
  const actual = await vi.importActual<typeof import('../services/runtimeConfig')>('../services/runtimeConfig');
  return {
    ...actual,
    getRuntimeConfig: mockState.getRuntimeConfig,
  };
});

vi.mock('../components/Toolbar', () => ({
  Toolbar: (props: { activeTool: Tool; onToolChange: (tool: Tool) => void }) => {
    mockState.lastToolbarProps = props;
    return (
      <div>
        <span data-testid="active-tool">{props.activeTool}</span>
      </div>
    );
  },
}));

vi.mock('../components/PromptBar', () => ({
  PromptBar: (props: { prompt: string; onSubmit: () => void; onModelModeChange: (mode: 'image' | 'video') => void; promptPlaceholder?: string; submitDisabled?: boolean; submitAccessory?: ReactNode; focusRequestToken?: number }) => {
    mockState.lastPromptBarProps = props;
    return (
      <div>
        <span data-testid="footer-prompt">{props.prompt}</span>
        {props.submitAccessory}
        <button type="button" onClick={props.onSubmit} disabled={props.submitDisabled}>
          Generate
        </button>
        <button type="button" onClick={() => props.onModelModeChange('image')}>
          Switch To Image
        </button>
      </div>
    );
  },
}));

vi.mock('../components/Canvas', () => ({
  Canvas: (props: Record<string, unknown>) => {
    mockState.lastCanvasProps = props;
    return null;
  },
}));

vi.mock('../components/RecordingOverlay', () => ({ RecordingOverlay: () => null }));
vi.mock('../components/BackupsModal', () => ({
  BackupsModal: ({ isOpen, onRestore }: { isOpen: boolean; onRestore: (id: string) => void }) => (
    isOpen ? <div role="dialog" aria-label="Autosave Backups"><button type="button" onClick={() => onRestore('backup-1')}>Load</button></div> : null
  ),
}));
vi.mock('../components/FalQueuePanel', () => ({ FalQueuePanel: () => null }));
vi.mock('../components/DebugLogPanel', () => ({ DebugLogPanel: () => null }));
vi.mock('../components/FileMenu', () => ({
  FileMenu: ({ isOpen, onToggle, onImportSnapshot, onOpenJimengCanvasSetup }: { isOpen: boolean; onToggle: () => void; onImportSnapshot: () => void; onOpenJimengCanvasSetup: () => void }) => (
    <div>
      <button type="button" aria-label="Snapshot menu" onClick={onToggle}>
        Menu
      </button>
      {isOpen && (
        <div role="menu">
          <span>Snapshot actions</span>
          <button type="button" onClick={onImportSnapshot}>
            Import Snapshot
          </button>
          <button type="button" onClick={onOpenJimengCanvasSetup}>Jimeng Canvas Setup</button>
        </div>
      )}
    </div>
  ),
}));
vi.mock('../components/ViewToolbar', () => ({
  ViewToolbar: (props: Record<string, unknown>) => {
    mockState.lastViewToolbarProps = props;
    return null;
  },
}));
vi.mock('../components/ProviderSwitcher', () => ({
  ProviderSwitcher: ({ onSelect, labels }: { onSelect: (provider: 'fal') => void; labels?: Record<string, string> }) => {
    mockState.lastProviderLabels = labels ?? null;
    return (
      <button type="button" onClick={() => onSelect('fal')}>
        Switch To Fal
      </button>
    );
  },
}));
vi.mock('../components/StatusBanner', () => ({
  StatusBannerStack: ({ children }: { children: ReactNode }) => <>{children}</>,
  StatusBanner: ({ message }: { message: string }) => {
    mockState.lastBannerMessage = message;
    return null;
  },
  StatusMessage: ({ message }: { message: string }) => {
    mockState.lastBannerMessage = message;
    return null;
  },
}));
vi.mock('../components/PromptChatPanel', async importOriginal => {
  const actual = await importOriginal<typeof import('../components/PromptChatPanel')>();
  return {
    PromptChatPanel: (props: React.ComponentProps<typeof actual.PromptChatPanel>) => {
      mockState.lastChatPanelProps = props;
      return <actual.PromptChatPanel {...props} />;
    },
  };
});
vi.mock('../components/ImageResizeToast', () => ({ ImageResizeToast: () => null }));

vi.mock('../hooks/useCanvasHistory', () => ({
  useCanvasHistory: () => {
    const [prompt, setPrompt] = useState('');
    return {
      prompt,
      setPrompt,
      getCanvasDocument: () => ({ version: 0 }),
      images: mockState.images,
      paths: [],
      notes: [],
      nodeGraph: mockState.nodeGraph ?? EMPTY_NODE_GRAPH,
      displayedNodeGraph: mockState.nodeGraph ?? EMPTY_NODE_GRAPH,
      displayedImages: mockState.displayedImages,
      displayedPaths: [],
      displayedNotes: [],
      setState: vi.fn(),
      setLiveImages: vi.fn(),
      setLivePaths: vi.fn(),
      setLiveNotes: vi.fn(),
      commit: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
      canUndo: false,
      canRedo: false,
      resetHistory: vi.fn(),
      retainedStates: { current: new Set() },
      historyStatesRef: { current: [] },
    };
  },
}));

vi.mock('../hooks/useSelectionState', () => ({
  useSelectionState: () => ({
    selectedImageIds: mockState.selectedImageIds,
    referenceImageIds: [],
    referenceVideoIds: [],
    referenceAudioIds: [],
    seedanceReferenceOrderIds: [],
    elementImageIds: [],
    videoLastFrameImageId: mockState.videoLastFrameImageId,
    sourceVideoId: null,
    sourceAudioId: null,
    primaryImageId: mockState.primaryImageId ?? mockState.activePrimaryImage?.id ?? null,
    primarySelectionMediaType: mockState.activePrimaryImage?.mediaType ?? null,
    activePrimaryImage: mockState.activePrimaryImage,
    hasSingleImageSelected: mockState.selectedImageIds.length === 1,
    setSelectedImageIds: mockState.setSelectedImageIds,
    setReferenceImageIds: mockState.setReferenceImageIds,
    setReferenceVideoIds: mockState.setReferenceVideoIds,
    setReferenceAudioIds: mockState.setReferenceAudioIds,
    setSeedanceReferenceOrderIds: mockState.setSeedanceReferenceOrderIds,
    setElementImageIds: mockState.setElementImageIds,
    setVideoLastFrameImageId: mockState.setVideoLastFrameImageId,
    setSourceVideoId: mockState.setSourceVideoId,
    setSourceAudioId: mockState.setSourceAudioId,
    handleImageSelection: vi.fn(),
    replaceCanvasSelection: vi.fn(),
  }),
}));

vi.mock('../hooks/useFalSettings', () => ({
  useFalSettings: () => mockState.falState,
}));

vi.mock('../hooks/useGeneration', () => ({
  useGeneration: (options: { onGenerationPlaced?: (payload: GenerationPlacedPayload) => void; requestJimengCanvasApproval: RequestJimengCanvasApproval }) => {
    mockState.requestApproval = options.requestJimengCanvasApproval;
    mockState.onGenerationPlaced = options.onGenerationPlaced ?? null; // Expose completion so App selection behavior can be tested.
    return { handleGenerate: mockState.handleGenerate };
  },
}));

vi.mock('../hooks/useSnapshotIO', () => ({
  useSnapshotIO: () => ({
    activeSnapshotFileName: mockState.activeSnapshotFileName,
    getPendingExport: () => null,
    exportSnapshot: mockState.exportSnapshot,
    importSnapshotFromFile: mockState.importSnapshotFromFile,
    importSnapshotWithPicker: mockState.importSnapshotWithPicker,
    closeSnapshot: mockState.closeSnapshot,
    saveSafetyBackup: mockState.saveSafetyBackup,
    autosaveSnapshot: vi.fn(),
    saveSnapshotNow: mockState.saveSnapshotNow,
    isSnapshotImporting: () => false,
    snapshotPickerNeedsClick: () => true,
    hasSnapshotFileTarget: mockState.hasSnapshotFileTarget,
  }),
}));

vi.mock('../hooks/useCanvasMediaActions', () => ({
  useCanvasMediaActions: () => ({
    cropMode: mockState.cropMode,
    transformMode: mockState.transformMode,
    isRemovingBackground: false,
    handleFilesDrop: vi.fn(),
    handleFileChange: vi.fn(),
    handleDownload: vi.fn(),
    handleBackgroundRemoval: vi.fn(),
    handleStartCrop: vi.fn(),
    handleCropRectChange: vi.fn(),
    handleConfirmCrop: vi.fn(),
    handleCancelCrop: vi.fn(),
    handleStartTransform: vi.fn(),
    handleExitTransform: vi.fn(),
  }),
}));

vi.mock('../hooks/useKeyboardShortcuts', () => ({
  useKeyboardShortcuts: (args: { onGenerate: () => void; onTogglePresentationMode?: () => void; isPresentationMode?: boolean }) => {
    mockState.keyboardShortcuts = args;
  },
}));

vi.mock('../hooks/useAudioRecording', () => ({
  useAudioRecording: () => ({
    isRecording: false,
    recordingDuration: 0,
    startRecording: vi.fn(),
    stopRecording: vi.fn(),
    error: null,
  }),
}));

vi.mock('../hooks/useGenerationGuards', async (importOriginal) => ({
  // Keep the real args assembler so App can build the guard args; only the guard
  // evaluation itself is stubbed.
  buildGenerationGuardArgs: (await importOriginal<typeof import('../hooks/useGenerationGuards')>()).buildGenerationGuardArgs,
  useGenerationGuards: ({ isFlux3VideoModel, flux3ValidationError }: { isFlux3VideoModel?: boolean; flux3ValidationError?: string | null }) => ({
    submitDisabled: Boolean((isFlux3VideoModel && flux3ValidationError) || mockState.submitDisabledReason),
    submitDisabledReason: mockState.submitDisabledReason,
    generationBlockedReason: mockState.submitDisabledReason,
    promptPlaceholderText: 'Describe your generation',
    disablePromptInput: false,
    shouldValidateFalOptions: false,
    isNumImagesInvalid: false,
    isTextToImage: false,
  }),
}));

vi.mock('../hooks/useImageResize', () => ({
  useImageResize: () => ({
    isOpen: false,
    width: 0,
    height: 0,
    keepAspect: true,
    isProcessing: false,
    canResize: false,
    open: vi.fn(),
    cancel: vi.fn(),
    setWidth: vi.fn(),
    setHeight: vi.fn(),
    setKeepAspect: vi.fn(),
    confirm: vi.fn(),
  }),
}));

vi.mock('../hooks/useDuplicateCanvasMedia', () => ({
  useDuplicateCanvasMedia: () => ({
    duplicateNote: vi.fn(),
    duplicateImage: vi.fn(),
  }),
}));

vi.mock('../hooks/useKlingReferenceHelpers', () => ({
  useKlingReferenceHelpers: () => ({
    referenceOrderLabels: {},
    elementOrderLabels: {},
  }),
}));

vi.mock('../hooks/useKlingPromptMentions', () => ({
  useKlingPromptMentions: () => ({
    klingPromptMentions: [],
    klingReferenceCount: 0,
  }),
}));

vi.mock('../hooks/useVideoNegativePrompt', () => ({
  useVideoNegativePrompt: () => ({
    videoNegativePrompt: '',
    setVideoNegativePrompt: vi.fn(),
    setVideoNegativePromptForModel: vi.fn(),
    shouldShowVideoNegativePrompt: false,
  }),
}));

vi.mock('../hooks/useFalQueueJobs', () => ({
  useFalQueueJobs: () => ({
    falJobs: [],
    setFalJobs: vi.fn(),
    dismissFalJob: vi.fn(),
  }),
}));

vi.mock('../hooks/useDebugLogState', () => ({
  useDebugLogState: () => ({
    isDebugLogOpen: false,
    debugLogEntries: [],
    openDebugLogPanel: vi.fn(),
    closeDebugLogPanel: vi.fn(),
    copyLastEntry: vi.fn(),
  }),
}));

vi.mock('../services/backupService', () => ({
  pruneBackupSessions: vi.fn(),
  saveBackupSessionBinary: vi.fn(),
  listBackupSessions: vi.fn(),
  getBackupSession: vi.fn(),
}));

vi.mock('../services/audioService', () => ({
  convertAudioBlobToWav: vi.fn(),
  generateWaveformImage: vi.fn(),
  loadAudioFromBlob: vi.fn(),
}));

vi.mock('../services/debugLog', () => ({
  clearDebugLogs: vi.fn(),
  getDebugLogs: vi.fn(() => []),
}));

vi.mock('../services/jimengCanvasService', () => ({
  getJimengCanvasCatalog: vi.fn(async () => []),
  getJimengCanvasSetupStatus: vi.fn(async () => ({ cliAvailable: false, authenticated: false })),
  installJimengCanvasCli: vi.fn(),
  startJimengCanvasLogin: vi.fn(),
  checkJimengCanvasLogin: vi.fn(),
}));

afterEach(() => {
  cleanup();
  delete window.canvaBananaDesktop;
  Object.defineProperty(navigator, 'platform', {
    configurable: true,
    value: originalNavigatorPlatform,
  });
  mockState.runtimeConfig.isDesktop = false;
  mockState.runtimeConfig.tokenHubSeedanceEnabled = false;
  mockState.falState.handleFalModelChange.mockClear();
  mockState.falState.handleSeedance2VolcengineModelChange.mockClear();
  mockState.getRuntimeConfig.mockClear();
  mockState.handleGenerate.mockClear();
  mockState.onGenerationPlaced = null;
  mockState.selectedImageIds = [];
  mockState.activePrimaryImage = null;
  mockState.primaryImageId = null;
  mockState.videoLastFrameImageId = null;
  mockState.setSelectedImageIds.mockClear();
  mockState.closeSnapshot.mockClear();
  mockState.exportSnapshot.mockClear();
  mockState.saveSnapshotNow.mockClear();
  mockState.hasSnapshotFileTarget.mockReset().mockReturnValue(false);
  mockState.importSnapshotWithPicker.mockReset();
  mockState.importSnapshotWithPicker.mockImplementation((callback: () => void) => callback()); // Default tests use the hidden-input fallback path.
  mockState.activeSnapshotFileName = null;
  mockState.setReferenceImageIds.mockClear();
  mockState.setReferenceVideoIds.mockClear();
  mockState.setReferenceAudioIds.mockClear();
  mockState.setSeedanceReferenceOrderIds.mockClear();
  mockState.setElementImageIds.mockClear();
  mockState.setVideoLastFrameImageId.mockClear();
  mockState.setSourceVideoId.mockClear();
  mockState.setSourceAudioId.mockClear();
  mockState.images = [];
  mockState.displayedImages = [];
  mockState.lastCanvasProps = null;
  mockState.lastPromptBarProps = null;
  mockState.lastToolbarProps = null;
  mockState.lastBannerMessage = null;
  mockState.submitDisabledReason = null;
  mockState.saveSafetyBackup.mockClear();
  mockState.importSnapshotFromFile.mockReset();
  mockState.importSnapshotFromFile.mockResolvedValue(undefined);
  mockState.lastChatPanelProps = null;
  mockState.keyboardShortcuts = null;
  mockState.cropMode = null;
  mockState.transformMode = null;
  mockState.nodeGraph = null;
  window.localStorage.clear();
  vi.mocked(getJimengCanvasCatalog).mockResolvedValue([]);
  Object.assign(mockState.falState, {
    falModelMode: 'video',
    falModelId: 'volcengine/seedance-2',
    falVideoModelId: 'volcengine/seedance-2',
    isVideoMode: true,
    isSeedance2VideoModel: true,
    isFalSeedance2VideoModel: false,
    isFlux3VideoModel: false,
    flux3Variant: 'smart',
    flux3Duration: 'auto',
    flux3KeyframeTimings: [],
    isVolcengineSeedance2VideoModel: true,
    isJimengSeedance2VideoModel: false,
    isSeedance25VideoModel: false,
    isWan27VideoModel: false,
    wan27VideoVariant: 'smart',
    seedance2VolcengineModel: 'standard',
    seedance2JimengModelVersion: 'seedance2.0fast',
    seedance25Variant: 'reference',
    seedance25AspectRatio: 'adaptive',
    seedance25Resolution: '720p',
    seedance25Duration: 'auto',
    seedance25GenerateAudio: true,
  });
  mockState.falState.handleModelModeChange.mockClear();
  mockState.falState.applyGenerationSettings.mockReset();
  mockState.falState.applyGenerationSettings.mockReturnValue(true);
});

describe('App Flux 3 footer gating', () => {
  it('rejects a non-image primary in First & Last Frame mode', () => {
    const video = buildCanvasMedia('flux-video-primary', 'video');
    const lastFrame = buildCanvasMedia('flux-last-frame', 'image');
    mockState.selectedImageIds = [video.id];
    mockState.primaryImageId = video.id;
    mockState.videoLastFrameImageId = lastFrame.id;
    mockState.activePrimaryImage = null;
    mockState.images = [video, lastFrame];
    mockState.displayedImages = [video, lastFrame];
    Object.assign(mockState.falState, {
      falModelId: 'blackforestlabs/flux-3',
      falVideoModelId: 'blackforestlabs/flux-3',
      isFlux3VideoModel: true,
      flux3Variant: 'first-last-frame',
      flux3Duration: '5',
      flux3KeyframeTimings: [],
    });

    render(<App />);

    expect(mockState.lastPromptBarProps?.submitDisabled).toBe(true);
  });

  it('rejects extra selected media in First & Last Frame mode', () => {
    const firstFrame = buildCanvasMedia('flux-first-frame', 'image');
    const lastFrame = buildCanvasMedia('flux-last-frame', 'image');
    const extraFrame = buildCanvasMedia('flux-extra-frame', 'image');
    mockState.selectedImageIds = [firstFrame.id, extraFrame.id];
    mockState.primaryImageId = firstFrame.id;
    mockState.videoLastFrameImageId = lastFrame.id;
    mockState.activePrimaryImage = firstFrame;
    mockState.images = [firstFrame, lastFrame, extraFrame];
    mockState.displayedImages = [firstFrame, lastFrame, extraFrame];
    Object.assign(mockState.falState, {
      falModelId: 'blackforestlabs/flux-3',
      falVideoModelId: 'blackforestlabs/flux-3',
      isFlux3VideoModel: true,
      flux3Variant: 'first-last-frame',
      flux3Duration: '5',
      flux3KeyframeTimings: [],
    });

    render(<App />);

    expect(mockState.lastPromptBarProps?.submitDisabled).toBe(true);
  });
});

describe('App Seedream 5.5 footer actions', () => {
  it.each([
    { modelId: SEEDREAM_55_MODEL_ID, provider: 'fal' },
    { modelId: SEEDREAM_55_VOLCENGINE_MODEL_ID, provider: 'volcengine' },
  ])('offers Layerize for one still image on $modelId and keeps Generate independent', ({ modelId, provider }) => {
    const image = buildCanvasMedia('seedream-source', 'image');
    const video = buildCanvasMedia('other-media', 'video');
    mockState.images = [image, video];
    mockState.displayedImages = mockState.images;
    Object.assign(mockState.falState, {
      falModelMode: 'image',
      falModelId: modelId,
      falImageModelId: modelId,
      isVideoMode: false,
    });
    const { rerender } = render(<App />);
    expect(screen.queryByRole('button', { name: 'Layerize Image' })).toBeNull();

    mockState.selectedImageIds = [image.id];
    mockState.activePrimaryImage = image;
    rerender(<App />);
    const layerizeButton = screen.getByRole('button', { name: 'Layerize Image' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(layerizeButton);
    expect(screen.getByRole('tooltip').textContent).toBe('Layerize Image');
    fireEvent.click(layerizeButton);
    expect(mockState.handleGenerate).toHaveBeenLastCalledWith({
      kind: 'layerize', prompt: '', provider, modelId, modelMode: 'image', primaryImageId: image.id,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(mockState.handleGenerate).toHaveBeenLastCalledWith();

    mockState.selectedImageIds = [image.id, video.id];
    rerender(<App />);
    expect(screen.queryByRole('button', { name: 'Layerize Image' })).toBeNull();

    mockState.selectedImageIds = [video.id];
    mockState.activePrimaryImage = null;
    rerender(<App />);
    expect(screen.queryByRole('button', { name: 'Layerize Image' })).toBeNull();
  });
});

describe('App footer, menus and panels', () => {
  it('hides model and provider names in the footer prompt bar during a blind test', () => {
    render(<App />);
    const footerText = () => JSON.stringify([
      mockState.lastPromptBarProps?.promptPlaceholder,
      mockState.lastPromptBarProps?.multiPromptPlaceholder,
      mockState.lastPromptBarProps?.submitDisabledReason,
      mockState.lastProviderLabels?.fal,
      (mockState.lastPromptBarProps?.modelOptions as Array<Record<string, unknown>>).map(({ label, tooltip }) => ({ label, tooltip })),
      (mockState.lastPromptBarProps?.modelControls as Array<Record<string, unknown>>).map(({ prefixLabel, ariaLabel, tooltip, options }) => ({ prefixLabel, ariaLabel, tooltip, options })),
    ]);
    expect(footerText()).toMatch(/Seedance|VOLCENGINE/);

    const toggle = mockState.lastViewToolbarProps?.onToggleBlindTest as (event: { altKey: boolean }) => void;
    act(() => toggle({ altKey: false }));

    expect(footerText()).not.toMatch(/Seedance|Volcengine|VOLCENGINE|Jimeng/);
    expect(mockState.lastProviderLabels?.fal).toBe('VIDEO MODELS');
    const codename = (mockState.lastPromptBarProps?.modelOptions as Array<{ value: string; label: string }>)
      .find(option => option.value === mockState.lastPromptBarProps?.selectedModel)?.label ?? '';
    expect(footerText()).toContain(codename);
  });

  it('masks a restored Infinitalk selection without making it selectable', () => {
    const modelId = 'fal-ai/infinitalk/video-to-video';
    Object.assign(mockState.falState, {
      falModelId: modelId, falVideoModelId: modelId, isSeedance2VideoModel: false, isVolcengineSeedance2VideoModel: false,
    });
    render(<App />);
    const savedOption = () => (mockState.lastPromptBarProps?.modelOptions as Array<{ value: string; label: string }>)
      .find(option => option.value === modelId);
    expect(savedOption()).toMatchObject({ label: 'Infinitalk v2v (Unavailable)', disabled: true });
    const toggle = mockState.lastViewToolbarProps?.onToggleBlindTest as (event: { altKey: boolean }) => void;
    act(() => toggle({ altKey: false }));
    expect(savedOption()).toMatchObject({ label: expect.not.stringMatching(/infinitalk/i), disabled: true });
    expect(mockState.lastChatPanelProps!.agentHost.getSnapshot()).toMatchObject({
      selectedModelId: savedOption()?.label, settings: [],
    });
    act(() => toggle({ altKey: true }));
    expect(savedOption()).toMatchObject({ label: 'Lipsync v2v 01', disabled: true });
  });

  it('switches Seedance providers in the footer without changing the saved model ID', () => {
    mockState.runtimeConfig.tokenHubSeedanceEnabled = true;
    mockState.falState.seedance2VolcengineModel = 'seedance25';
    const { rerender } = render(<App />);

    expect(mockState.lastPromptBarProps?.selectedModel).toBe('volcengine/seedance-2');
    const chooseModel = (id: string) => {
      const onModelChange = mockState.lastPromptBarProps?.onModelChange;
      if (typeof onModelChange === 'function') onModelChange(id);
    };
    chooseModel('tokenhub/seedance-2');
    expect(mockState.falState.handleSeedance2VolcengineModelChange).toHaveBeenLastCalledWith('tokenhub25');
    expect(mockState.falState.handleFalModelChange).toHaveBeenLastCalledWith('volcengine/seedance-2');

    mockState.falState.seedance2VolcengineModel = 'tokenhub25';
    rerender(<App />);
    expect(mockState.lastPromptBarProps?.selectedModel).toBe('tokenhub/seedance-2');
    chooseModel('volcengine/seedance-2');
    expect(mockState.falState.handleSeedance2VolcengineModelChange).toHaveBeenLastCalledWith('seedance25');
    expect(mockState.falState.handleFalModelChange).toHaveBeenLastCalledWith('volcengine/seedance-2');
  });

  it('keeps a saved TokenHub choice identifiable while the gateway is unconfigured', () => {
    mockState.falState.seedance2VolcengineModel = 'tokenhub25';
    render(<App />);
    expect(mockState.lastPromptBarProps?.selectedModel).toBe('tokenhub/seedance-2');
    expect(mockState.lastPromptBarProps?.modelOptions).toContainEqual({
      value: 'tokenhub/seedance-2', label: 'Seedance 2/2.5 (TokenHub)', disabled: true,
    });
  });

  it('does not reread desktop runtime config while App rerenders', () => {
    mockState.getRuntimeConfig.mockClear();

    const { rerender } = render(<App />);
    rerender(<App />);

    expect(mockState.getRuntimeConfig).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: 'an existing multi-item selection', selectedImageIds: ['existing-image-1', 'existing-image-2'] },
    { label: 'no existing selection', selectedImageIds: [] },
  ])('keeps $label and the active tool until Click to view selects the generation', ({ selectedImageIds }) => {
    mockState.selectedImageIds = selectedImageIds;
    mockState.images = [
      buildCanvasMedia('existing-image-1', 'image'),
      buildCanvasMedia('existing-image-2', 'image'),
      buildCanvasMedia('generated-image', 'image'),
    ];
    mockState.displayedImages = mockState.images;

    render(<App />);

    act(() => {
      mockState.onGenerationPlaced?.({
        mediaIds: ['generated-image'],
        mediaType: 'image',
        modelLabel: 'Test Model',
      });
    });

    expect(mockState.setSelectedImageIds).not.toHaveBeenCalled();
    expect(screen.getByTestId('active-tool').textContent).toBe(Tool.PAN);

    fireEvent.click(screen.getByRole('button', { name: /image added to canvas.*test model.*click to view/i }));

    expect(mockState.setSelectedImageIds).toHaveBeenCalledWith(['generated-image']);
    expect(screen.getByTestId('active-tool').textContent).toBe(Tool.FREE_SELECTION);
  });

  it('opens the Manage Keys modal from the native menu command', async () => {
    let fileMenuCommand: ((command: DesktopFileMenuCommand) => void) | null = null;
    Object.defineProperty(navigator, 'platform', {
      configurable: true,
      value: 'MacIntel',
    });
    mockState.runtimeConfig.isDesktop = true;
    const getSettingsStatus = vi.fn(async () => buildDesktopSettingsStatus());
    const onCommand = vi.fn((callback: (command: DesktopFileMenuCommand) => void) => {
      fileMenuCommand = callback; // Store the main-process File menu callback for the test.
      return vi.fn();
    });
    window.canvaBananaDesktop = {
      getSettingsStatus,
      fileMenu: {
        onCommand,
        setState: vi.fn(),
      },
    };

    render(<App />);

    await waitFor(() => expect(onCommand).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Open canvas assistant' })).toBeTruthy();

    await act(async () => {
      fileMenuCommand?.('openManageKeys');
    });

    expect(await screen.findByRole('dialog', { name: /manage keys/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open canvas assistant' })).toBeNull();
    await waitFor(() => expect(getSettingsStatus).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(screen.getByLabelText('Jimeng Canvas CLI Path', { selector: 'input' })).toBeTruthy();
  });

  it('opens the Change Icon modal from the native menu command', async () => {
    let fileMenuCommand: ((command: DesktopFileMenuCommand) => void) | null = null;
    Object.defineProperty(navigator, 'platform', {
      configurable: true,
      value: 'MacIntel',
    });
    mockState.runtimeConfig.isDesktop = true;
    const getState = vi.fn(async () => buildDesktopAppIconState());
    const onCommand = vi.fn((callback: (command: DesktopFileMenuCommand) => void) => {
      fileMenuCommand = callback; // Store the main-process File menu callback for the test.
      return vi.fn();
    });
    window.canvaBananaDesktop = {
      appIcon: {
        getState,
        setSelected: vi.fn(),
      },
      fileMenu: {
        onCommand,
        setState: vi.fn(),
      },
    };

    render(<App />);

    await waitFor(() => expect(onCommand).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Open canvas assistant' })).toBeTruthy();

    await act(async () => {
      fileMenuCommand?.('openChangeIcon');
    });

    expect(await screen.findByRole('dialog', { name: /change icon/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open canvas assistant' })).toBeNull();
    expect(screen.getByRole('radio', { name: /the institute/i })).toBeTruthy();
    await waitFor(() => expect(getState).toHaveBeenCalledTimes(1));
  });

  it('replaces the active blocking modal when native menu commands switch dialogs', async () => {
    let fileMenuCommand: ((command: DesktopFileMenuCommand) => void) | null = null;
    Object.defineProperty(navigator, 'platform', {
      configurable: true,
      value: 'MacIntel',
    });
    mockState.runtimeConfig.isDesktop = true;
    const getSettingsStatus = vi.fn(async () => buildDesktopSettingsStatus());
    const getState = vi.fn(async () => buildDesktopAppIconState());
    const onCommand = vi.fn((callback: (command: DesktopFileMenuCommand) => void) => {
      fileMenuCommand = callback; // Store the main-process File menu callback for the test.
      return vi.fn();
    });
    window.canvaBananaDesktop = {
      getSettingsStatus,
      appIcon: {
        getState,
        setSelected: vi.fn(),
      },
      fileMenu: {
        onCommand,
        setState: vi.fn(),
      },
    };

    render(<App />);

    await waitFor(() => expect(onCommand).toHaveBeenCalledTimes(1));

    await act(async () => {
      fileMenuCommand?.('openChangeIcon');
    });

    expect(await screen.findByRole('dialog', { name: /change icon/i })).toBeTruthy();

    await act(async () => {
      fileMenuCommand?.('openManageKeys');
    });

    expect(await screen.findByRole('dialog', { name: /manage keys/i })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: /change icon/i })).toBeNull();

    await act(async () => {
      fileMenuCommand?.('openChangeIcon');
    });

    expect(await screen.findByRole('dialog', { name: /change icon/i })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: /manage keys/i })).toBeNull();
  });

  it('hides the Jimeng CLI path during automatic desktop onboarding when the Fal key is missing', async () => {
    const missingFalStatus = buildDesktopSettingsStatus(desktopSettingsKeys.filter(key => key !== 'FAL_API_KEY'));
    const getSettingsStatus = vi.fn(async () => missingFalStatus);
    window.canvaBananaDesktop = { getSettingsStatus };

    render(<App />);

    expect(await screen.findByRole('dialog', { name: /manage keys/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add FAL key' }));
    expect(screen.getByLabelText('FAL API Key', { selector: 'input' })).toBeTruthy();
    expect(screen.queryByLabelText('Jimeng Canvas CLI Path', { selector: 'input' })).toBeNull();
  });

  it('does not auto-open desktop onboarding when the Fal key is saved', async () => {
    const missingNonFalStatus = buildDesktopSettingsStatus(desktopSettingsKeys.filter(key => key !== 'GEMINI_API_KEY'));
    const getSettingsStatus = vi.fn(async () => missingNonFalStatus);
    window.canvaBananaDesktop = { getSettingsStatus };

    render(<App />);

    await waitFor(() => expect(getSettingsStatus).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog', { name: /manage keys/i })).toBeNull();
  });

  it('renders the top control rail that centers the menu button and zoom badge with the toolbar row', () => {
    render(<App />);

    const rail = screen.getByTestId('top-control-rail');

    expect(rail.classList.contains('top-4')).toBe(true);
    expect(rail.classList.contains('z-30')).toBe(true);
    expect(rail.classList.contains('h-12')).toBe(true);
    expect(rail.classList.contains('items-center')).toBe(true);
    expect(rail.style.paddingInline).toBe(FLOATING_EDGE_CONTROL_SIDE_OFFSET);
    expect(screen.getByLabelText('Snapshot menu').closest('[data-testid="top-control-rail"]')).toBe(rail);
    expect(screen.getByTestId('top-control-rail-leading').classList.contains('justify-start')).toBe(true);
    expect(screen.getByTestId('top-control-rail-leading').classList.contains('justify-center')).toBe(false);
    expect(screen.getByLabelText('Canvas zoom 100%').closest('[data-testid="top-control-rail"]')).toBe(rail);
  });

  it('retains the toolbar grid track while crop and transform modes suppress its controls', () => {
    const { rerender } = render(<App />);

    let toolbarSlot = screen.getByTestId('top-control-rail-toolbar');
    expect(toolbarSlot.classList.contains('invisible')).toBe(false);
    expect(toolbarSlot.hasAttribute('inert')).toBe(false);

    mockState.cropMode = { imageId: 'image-1', rect: { x: 0, y: 0, width: 100, height: 100 } };
    rerender(<App />);

    toolbarSlot = screen.getByTestId('top-control-rail-toolbar');
    expect(toolbarSlot.classList.contains('invisible')).toBe(true);
    expect(toolbarSlot.getAttribute('aria-hidden')).toBe('true');
    expect(toolbarSlot.hasAttribute('inert')).toBe(true);
    expect(screen.getByTestId('active-tool').closest('[data-testid="top-control-rail-toolbar"]')).toBe(toolbarSlot);

    mockState.cropMode = null;
    mockState.transformMode = { imageId: 'image-1' };
    rerender(<App />);

    toolbarSlot = screen.getByTestId('top-control-rail-toolbar');
    expect(toolbarSlot.classList.contains('invisible')).toBe(true);
    expect(toolbarSlot.hasAttribute('inert')).toBe(true);

    mockState.transformMode = null;
    rerender(<App />);

    toolbarSlot = screen.getByTestId('top-control-rail-toolbar');
    expect(toolbarSlot.classList.contains('invisible')).toBe(false);
    expect(toolbarSlot.hasAttribute('inert')).toBe(false);
  });

  it.each([true, false])('uses the Windows native menu when the bridge advertises it (%s)', async (isNativeWindowsMenu) => {
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'Win32' });
    mockState.runtimeConfig.isDesktop = true;
    mockState.activeSnapshotFileName = 'windows-scene.bcsnap';
    let menuCommand: ((command: DesktopFileMenuCommand) => void) | undefined;
    const onCommand = vi.fn((callback: (command: DesktopFileMenuCommand) => void) => {
      menuCommand = callback;
      return vi.fn();
    });
    const setState = vi.fn();
    const showTitleBarMenu = vi.fn(async (): Promise<boolean | void> => {});
    window.canvaBananaDesktop = { fileMenu: { isNativeWindowsMenu, onCommand, setState, showTitleBarMenu } };

    render(<><textarea aria-label="Edit target" /><App /></>);

    if (isNativeWindowsMenu) {
      const titleBar = screen.getByRole('navigation', { name: 'Application menus' });
      expect(Array.from(titleBar.querySelectorAll('button'), button => button.textContent)).toEqual(['File', 'Edit', 'View', 'History', 'Window', 'Help']);
      fireEvent.click(screen.getByRole('button', { name: 'File' }));
      await waitFor(() => expect(showTitleBarMenu).toHaveBeenCalledWith('file', 0));
      const editor = screen.getByRole('textbox', { name: 'Edit target' });
      const edit = screen.getByRole('button', { name: 'Edit' });
      act(() => {
        editor.focus();
        screen.getByRole('button', { name: 'File' }).focus();
        edit.focus();
      });
      showTitleBarMenu.mockResolvedValueOnce(true);
      fireEvent.keyDown(edit, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(editor);
      expect(showTitleBarMenu).toHaveBeenCalledWith('edit', 0, undefined, true);
      await waitFor(() => expect(document.activeElement).toBe(edit));
      showTitleBarMenu.mockResolvedValueOnce(false);
      fireEvent.keyDown(edit, { key: 'ArrowDown' });
      await waitFor(() => expect(edit.getAttribute('aria-expanded')).toBe('false'));
      expect(document.activeElement).toBe(editor);
      act(() => screen.getByRole('button', { name: 'File' }).focus());
      expect(fireEvent.mouseDown(edit)).toBe(false);
      fireEvent.click(edit);
      expect(document.activeElement).toBe(editor);
      await waitFor(() => expect(showTitleBarMenu).toHaveBeenCalledTimes(4));
      expect(screen.queryByLabelText('Snapshot menu')).toBeNull();
      expect(screen.getByLabelText('Current snapshot file: windows-scene.bcsnap')).toBeTruthy();
      act(() => menuCommand?.('toggleFileName'));
      expect(screen.queryByTestId('snapshot-file-name')).toBeNull();
      await waitFor(() => expect(setState).toHaveBeenCalledWith(expect.objectContaining({ showFileName: false })));
    } else {
      expect(screen.queryByRole('navigation', { name: 'Application menus' })).toBeNull();
      expect(screen.getByLabelText('Snapshot menu')).toBeTruthy();
      expect(onCommand).not.toHaveBeenCalled();
    }
  });

  it('moves menus into the Windows title-bar overflow and restores them when space returns', async () => {
    let available = 160;
    let resize: (() => void) | undefined;
    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => available);
    const bounds = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 48, 32));
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    try {
      const showMenu = vi.fn(async () => {});
      render(<WindowsTitleBar showMenu={showMenu} hideMenus={false} />);
      expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label') ?? button.textContent)).toEqual(['File', 'Edit', 'More menus']);
      fireEvent.click(screen.getByRole('button', { name: 'More menus' }));
      await waitFor(() => expect(showMenu).toHaveBeenCalledWith('more', 0, 2));
      available = 400;
      act(() => resize?.());
      expect(screen.queryByRole('button', { name: 'More menus' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Help' })).toBeTruthy();
    } finally {
      clientWidth.mockRestore();
      bounds.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('handles persisted View menu toggles and shows the active trackpad status beside zoom', async () => {
    let fileMenuCommand: ((command: DesktopFileMenuCommand) => void) | null = null;
    Object.defineProperty(navigator, 'platform', {
      configurable: true,
      value: 'MacIntel',
    });
    mockState.runtimeConfig.isDesktop = true;
    mockState.activeSnapshotFileName = 'client-concept-v12.bcsnap';
    const setState = vi.fn();
    window.canvaBananaDesktop = {
      fileMenu: {
        onCommand: vi.fn((callback: (command: DesktopFileMenuCommand) => void) => {
          fileMenuCommand = callback; // Capture the native command so the checkbox behavior can be exercised.
          return vi.fn();
        }),
        setState,
      },
    };

    render(<App />);

    const fileName = screen.getByLabelText('Current snapshot file: client-concept-v12.bcsnap');
    expect(fileName.textContent).toBe('client-concept-v12.bcsnap');
    expect(screen.getByTestId('top-control-rail-leading').classList.contains('justify-center')).toBe(true);
    expect(screen.getByTestId('top-control-rail-leading').classList.contains('justify-start')).toBe(false);
    expect(fileName.classList.contains('text-[15px]')).toBe(true);
    expect(fileName.classList.contains('border')).toBe(false);
    expect([...fileName.classList].some(className => className.startsWith('bg-'))).toBe(false);
    const fileNameText = fileName.querySelector('span');
    expect(fileNameText?.classList.contains('truncate')).toBe(true);
    expect(fileNameText?.style.webkitTextStroke).toBe('2px rgba(3, 7, 18, 0.92)');
    expect(['stroke fill', 'stroke']).toContain(fileNameText?.style.paintOrder);
    expect(fileNameText?.style.textShadow).toContain('rgba(0, 0, 0, 0.95)');
    await waitFor(() => expect(setState).toHaveBeenCalledWith(expect.objectContaining({ showFileName: true })));
    expect(mockState.lastCanvasProps?.trackpadMode).toBe(false);

    act(() => {
      fileMenuCommand?.('toggleFileName');
    });

    expect(screen.queryByTestId('snapshot-file-name')).toBeNull();
    await waitFor(() => expect(setState).toHaveBeenCalledWith(expect.objectContaining({ showFileName: false })));

    act(() => {
      fileMenuCommand?.('toggleTrackpadMode');
    });

    expect(screen.getByLabelText('Canvas zoom 100%, Trackpad mode on')).toBeTruthy();
    expect(screen.getByText('Trackpad')).toBeTruthy();
    expect(screen.getByLabelText('Canvas zoom 100%, Trackpad mode on').nextElementSibling).toBe(screen.getByRole('group', { name: 'View' }));
    expect(mockState.lastCanvasProps?.trackpadMode).toBe(true);
    await waitFor(() => expect(setState).toHaveBeenCalledWith(expect.objectContaining({ trackpadMode: true })));

    act(() => {
      fileMenuCommand?.('toggleZoomLevelBadge');
    });

    expect(screen.queryByLabelText('Canvas zoom 100%, Trackpad mode on')).toBeNull();
    expect(screen.queryByText('Trackpad')).toBeNull();
  });

  it('lets the agent open panels, enter presentation mode and set up the drawing tool', async () => {
    render(<App />);
    const host = () => mockState.lastChatPanelProps!.agentHost;

    expect(host().getChromeState().panels.notes).toBe(false);
    act(() => { host().setPanelOpen('notes', true); });
    expect(host().getChromeState().panels.notes).toBe(true);

    act(() => { host().setDrawing({ tool: 'NOTE', brushSize: 250, brushColor: '#00ff00' }); });
    expect(mockState.lastToolbarProps?.activeTool).toBe(Tool.NOTE);
    expect(mockState.lastToolbarProps?.brushSize).toBe(100);
    expect(host().getChromeState().drawing).toMatchObject({ tool: 'NOTE', brushSize: 100, brushColor: '#00ff00' });

    act(() => { host().setPresentationMode(true); });
    expect(mockState.lastCanvasProps?.isPresentationMode).toBe(true);
    expect(mockState.lastChatPanelProps?.isSuppressed).toBe(true);
    expect(mockState.lastBannerMessage).toBe('Presentation mode is on. Press Cmd/Ctrl+Shift+P to leave it.');
    act(() => { host().setPresentationMode(false); });
    expect(mockState.lastCanvasProps?.isPresentationMode).toBe(false);
  });

  it('runs the agent check right before restoring a backup and imports nothing when it fails', async () => {
    vi.mocked(listBackupSessions).mockResolvedValue([{ id: 'backup-1', createdAt: 1, updatedAt: 2, fileName: 'scene.bcsnap', size: 3 }]);
    vi.mocked(getBackupSession).mockResolvedValue({ id: 'backup-1', createdAt: 1, updatedAt: 2, fileName: 'scene.bcsnap', size: 3, blob: new Blob(['x']) });
    render(<App />);
    const host = mockState.lastChatPanelProps!.agentHost;

    const refused = new Error('safety copy failed');
    await expect(host.replaceCanvas({ source: 'backup', backupId: 'backup-1' }, async () => { throw refused; }, () => {})).rejects.toBe(refused);
    expect(mockState.importSnapshotFromFile).not.toHaveBeenCalled();

    const beforeReplace = vi.fn(async () => {});
    const assertUnchanged = vi.fn();
    await expect(host.replaceCanvas({ source: 'backup', backupId: 'backup-1' }, beforeReplace, assertUnchanged)).resolves.toEqual({ status: 'replaced', fileName: 'scene.bcsnap' });
    expect(beforeReplace).toHaveBeenCalledWith('scene.bcsnap');
    expect(mockState.importSnapshotFromFile).toHaveBeenCalledWith(expect.any(File), { backup: expect.objectContaining({ id: 'backup-1' }), throwOnError: true, beforeActivate: assertUnchanged });
    await expect(host.replaceCanvas({ source: 'backup', backupId: 'gone' }, beforeReplace, assertUnchanged)).resolves.toEqual({ status: 'not_found' });
  });

  it('closes the snapshot for the assistant through the same function as the menu, after its check', async () => {
    render(<App />);
    const beforeReplace = vi.fn(async () => {});
    const assertUnchanged = vi.fn();
    await expect(mockState.lastChatPanelProps!.agentHost.replaceCanvas({ source: 'empty' }, beforeReplace, assertUnchanged)).resolves.toEqual({ status: 'nothing_open' });
    const [{ beforeActivate }] = mockState.closeSnapshot.mock.calls[0] as unknown as [{ beforeActivate: () => Promise<void> }];
    await beforeActivate();
    expect(beforeReplace).toHaveBeenCalledBefore(assertUnchanged);
  });

  it.each([
    ['the web app', { isDesktop: false, platform: 'Win32', native: false }, [1, 1, 0]],
    ['the Linux app', { isDesktop: true, platform: 'Linux x86_64', native: false }, [1, 1, 1]],
    ['the Windows app, where the native menu owns them', { isDesktop: true, platform: 'Win32', native: true }, [0, 0, 0]],
    ['the Mac app, where the native menu owns them', { isDesktop: true, platform: 'MacIntel', native: true }, [0, 0, 0]],
  ])('handles the snapshot shortcuts once in %s', async (_label, { isDesktop, platform, native }, calls) => {
    Object.defineProperty(navigator, 'platform', { configurable: true, value: platform });
    mockState.runtimeConfig.isDesktop = isDesktop;
    let sendCommand: ((command: DesktopFileMenuCommand) => void) | undefined;
    if (native) {
      window.canvaBananaDesktop = { fileMenu: { isNativeWindowsMenu: platform === 'Win32', onCommand: callback => { sendCommand = callback; return vi.fn(); }, setState: vi.fn() } };
    }
    render(<App />);
    const modifier = platform === 'MacIntel' ? { metaKey: true } : { ctrlKey: true };
    const countCalls = () => [mockState.importSnapshotWithPicker, mockState.exportSnapshot, mockState.closeSnapshot].map(action => action.mock.calls.length);
    await act(async () => {
      fireEvent.keyDown(window, { key: 'o', ...modifier });
      fireEvent.keyDown(window, { key: 'S', shiftKey: true, ...modifier });
      fireEvent.keyDown(window, { key: 'w', ...modifier });
    });
    expect(countCalls()).toEqual(calls);
    if (!native) return;
    await act(async () => { sendCommand?.('importSnapshot'); sendCommand?.('exportSnapshot'); sendCommand?.('closeSnapshot'); });
    expect(countCalls()).toEqual([1, 1, 1]);
    act(() => { mockState.lastChatPanelProps!.agentHost.setPanelOpen('backups', true); });
    mockState.hasSnapshotFileTarget.mockReturnValue(true);
    await act(async () => { sendCommand?.('closeSnapshot'); sendCommand?.('saveSnapshot'); });
    expect(mockState.saveSnapshotNow).not.toHaveBeenCalled();
    expect(countCalls()).toEqual([1, 1, 1]);
  });

  it('blocks Save behind the video timeline and the generation approval dialog', async () => {
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'Win32' });
    render(<App />);
    const timeline = mockState.lastCanvasProps!.onTimelineOpenChange as (open: boolean) => void;
    const pressSave = () => act(async () => { fireEvent.keyDown(window, { key: 's', ctrlKey: true }); });
    act(() => timeline(true));
    await pressSave();
    act(() => {
      timeline(false);
      void mockState.requestApproval!({ id: 'job', phase: 'awaiting_approval', mediaType: 'image', assets: [], quote: { revision: 'r1', credits: 1 } });
    });
    await pressSave();
    expect(mockState.exportSnapshot).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await pressSave();
    expect(mockState.exportSnapshot).toHaveBeenCalledWith({ intent: 'save' });
  });

  it('saves to the open file with the shortcut and the assistant, and exports when there is no file', async () => {
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'Win32' });
    render(<App />);
    const pressSave = () => act(async () => { fireEvent.keyDown(window, { key: 's', ctrlKey: true }); });
    await pressSave();
    expect(mockState.exportSnapshot).toHaveBeenCalledOnce();
    expect(mockState.saveSnapshotNow).not.toHaveBeenCalled();
    mockState.hasSnapshotFileTarget.mockReturnValue(true);
    await pressSave();
    expect(mockState.exportSnapshot).toHaveBeenCalledOnce();
    expect(mockState.saveSnapshotNow).toHaveBeenCalledOnce();
    expect(screen.getByTestId('save-progress-line').dataset.phase).toBe('saving');
    await act(async () => { await mockState.lastChatPanelProps!.agentHost.saveSnapshotNow(); });
    expect(mockState.saveSnapshotNow).toHaveBeenCalledTimes(2);
  });

  it('tells the assistant whether the canvas is empty and the file picker needs a click', () => {
    render(<App />);
    expect(mockState.lastChatPanelProps!.agentHost.isCanvasEmpty()).toBe(true);
    expect(mockState.lastChatPanelProps!.agentHost.canvasFilePickerNeedsClick()).toBe(true);
    mockState.nodeGraph = { ...EMPTY_NODE_GRAPH, nodes: [{ id: 'draft', kind: 'text', text: '' }] };
    render(<App />);
    expect(mockState.lastChatPanelProps!.agentHost.isCanvasEmpty()).toBe(false);
  });

  it('protects the canvas on every load the user starts', async () => {
    vi.mocked(listBackupSessions).mockResolvedValue([]);
    vi.mocked(getBackupSession).mockResolvedValue({ id: 'backup-1', createdAt: 1, updatedAt: 2, fileName: 'scene.bcsnap', size: 3, blob: new Blob(['x']) });
    const { container } = render(<App />);
    type LoadOptions = { beforeActivate?: (isCurrent: () => boolean) => Promise<boolean> };
    const expectProtected = async (call: unknown[], keepIds: string[]) => {
      const options = call[1] as LoadOptions;
      mockState.saveSafetyBackup.mockClear();
      expect(await options.beforeActivate?.(() => true)).toBe(true);
      expect(mockState.saveSafetyBackup).toHaveBeenCalledWith(keepIds);
    };

    fireEvent.click(screen.getByLabelText('Snapshot menu'));
    fireEvent.click(screen.getByRole('button', { name: 'Import Snapshot' }));
    await expectProtected(mockState.importSnapshotWithPicker.mock.calls[0], []);

    fireEvent.change(container.querySelector('input[type=file][accept*="bcsnap"]')!, { target: { files: [new File(['x'], 'scene.bcsnap')] } });
    await expectProtected(mockState.importSnapshotFromFile.mock.calls[0], []);

    act(() => { mockState.lastChatPanelProps!.agentHost.setPanelOpen('backups', true); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load' })); });
    await expectProtected(mockState.importSnapshotFromFile.mock.calls[1], ['backup-1']);
  });

  it('toggles presentation mode from the shortcut handler and hides app chrome', () => {
    render(<App />);

    expect(screen.getByTestId('top-control-rail')).toBeTruthy();
    expect(screen.getByTestId('active-tool')).toBeTruthy();
    expect(screen.getByText('Generate')).toBeTruthy();
    expect(screen.getByText('Switch To Fal')).toBeTruthy();
    expect(mockState.lastCanvasProps?.isPresentationMode).toBe(false);
    expect(screen.getByRole('button', { name: 'Open canvas assistant' })).toBeTruthy();

    act(() => {
      mockState.keyboardShortcuts?.onTogglePresentationMode?.();
    });

    expect(screen.queryByTestId('top-control-rail')).toBeNull();
    expect(screen.queryByTestId('active-tool')).toBeNull();
    expect(screen.queryByText('Generate')).toBeNull();
    expect(screen.queryByText('Switch To Fal')).toBeNull();
    expect(mockState.lastCanvasProps?.isPresentationMode).toBe(true);
    expect(screen.queryByRole('button', { name: 'Open canvas assistant' })).toBeNull();
    expect(mockState.keyboardShortcuts?.isPresentationMode).toBe(true);
  });

  it('hides the hamburger menu on macOS desktop', () => {
    Object.defineProperty(navigator, 'platform', {
      configurable: true,
      value: 'MacIntel',
    });
    mockState.runtimeConfig.isDesktop = true;
    window.canvaBananaDesktop = {
      fileMenu: {
        onCommand: vi.fn(() => vi.fn()),
        setState: vi.fn(),
      },
    };

    render(<App />);

    expect(screen.queryByLabelText('Snapshot menu')).toBeNull();
    expect(screen.getByLabelText('Canvas zoom 100%').closest('[data-testid="top-control-rail"]')).toBe(screen.getByTestId('top-control-rail'));
  });

  it('hides the hamburger menu on macOS desktop when the native file menu bridge is missing', () => {
    Object.defineProperty(navigator, 'platform', {
      configurable: true,
      value: 'MacIntel',
    });
    mockState.runtimeConfig.isDesktop = true;
    window.canvaBananaDesktop = {};

    render(<App />);

    expect(screen.queryByLabelText('Snapshot menu')).toBeNull();
  });

  it('leaves ChatGPT idle when opening other assistant providers', () => {
    const bridge = installChatGPTWriter();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Open canvas assistant' }));
    fireEvent.click(screen.getByRole('button', { name: 'DeepSeek' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close canvas assistant' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open canvas assistant' }));
    expect(bridge.account).not.toHaveBeenCalled();
    expect(bridge.models).not.toHaveBeenCalled();
  });

  it('suppresses prompt chat while the snapshot menu is open', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Open canvas assistant' }));
    expect(screen.getByRole('button', { name: 'Close canvas assistant' })).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Snapshot menu'));

    expect(screen.queryByRole('button', { name: 'Close canvas assistant' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open canvas assistant' })).toBeNull();

    fireEvent.click(screen.getByLabelText('Snapshot menu'));

    expect(screen.getByRole('button', { name: 'Close canvas assistant' })).toBeTruthy();
  });

  it('closes the snapshot menu before opening the import picker', () => {
    mockState.importSnapshotWithPicker.mockImplementation(() => undefined);

    render(<App />);

    fireEvent.click(screen.getByLabelText('Snapshot menu'));
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Import Snapshot' }));

    expect(mockState.importSnapshotWithPicker).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('shows the larger Seedance 2.5 reference limits for the Volcengine 2.5 sub-model', () => {
    mockState.falState.seedance2VolcengineModel = 'seedance25';

    render(<App />);

    expect(mockState.lastPromptBarProps?.promptPlaceholder).toContain('Seedance 2.5 Reference');
    expect(mockState.lastPromptBarProps?.promptPlaceholder).toContain('up to 30 images, 10 videos, and 10 audio clips');
  });

  it('disables tail-frame selection for Wan 2.7 Reference mode', () => {
    Object.assign(mockState.falState, {
      falModelId: 'fal-ai/wan/v2.7',
      falVideoModelId: 'fal-ai/wan/v2.7',
      isSeedance2VideoModel: false,
      isVolcengineSeedance2VideoModel: false,
      isWan27VideoModel: true,
      wan27VideoVariant: 'reference',
    });

    render(<App />);

    expect(mockState.lastCanvasProps?.tailSelectionEnabled).toBe(false);
  });

  it('keeps tail-frame selection enabled for Wan 2.7 Smart mode', () => {
    Object.assign(mockState.falState, {
      falModelId: 'fal-ai/wan/v2.7',
      falVideoModelId: 'fal-ai/wan/v2.7',
      isSeedance2VideoModel: false,
      isVolcengineSeedance2VideoModel: false,
      isWan27VideoModel: true,
      wan27VideoVariant: 'smart',
    });

    render(<App />);

    expect(mockState.lastCanvasProps?.tailSelectionEnabled).toBe(true);
  });

  it('disables tail-frame selection for Wan 2.7 Edit mode', () => {
    Object.assign(mockState.falState, {
      falModelId: 'fal-ai/wan/v2.7',
      falVideoModelId: 'fal-ai/wan/v2.7',
      isSeedance2VideoModel: false,
      isVolcengineSeedance2VideoModel: false,
      isWan27VideoModel: true,
      wan27VideoVariant: 'edit',
    });

    render(<App />);

    expect(mockState.lastCanvasProps?.tailSelectionEnabled).toBe(false);
  });

  it('opens Jimeng Canvas setup from the file menu before a model is selected', async () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Snapshot menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Jimeng Canvas Setup' }));
    expect(await screen.findByText('Sign-in required')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Jimeng Canvas setup' })).toBeNull();
  });

  it('blocks the footer and shortcut while the Standard Fast catalog lookup is pending', () => {
    vi.mocked(getJimengCanvasCatalog).mockReturnValue(new Promise(() => undefined));
    Object.assign(mockState.falState, {
      falModelId: 'jimeng-cli/seedance-2',
      falVideoModelId: 'jimeng-cli/seedance-2',
      isFalSeedance2VideoModel: false,
      isJimengSeedance2VideoModel: true,
      isVolcengineSeedance2VideoModel: false,
      seedance2JimengModelVersion: 'seedance2.0fast',
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch To Fal' }));

    expect((screen.getByRole('button', { name: 'Generate' }) as HTMLButtonElement).disabled).toBe(true);
    mockState.keyboardShortcuts?.onGenerate();
    expect(mockState.handleGenerate).not.toHaveBeenCalled();
  });

  it('reruns saved Jimeng generations with their stored provider and tier', async () => {
    mockState.images = [{
      ...buildCanvasMedia('jimeng-output', 'video'),
      metadata: {
        source: 'generated',
        generation: {
          kind: 'video',
          prompt: 'Rerun the saved Jimeng job',
          provider: 'jimeng',
          modelId: 'jimeng-cli/seedance-2',
          modelMode: 'video',
          jimengOptions: { seedance2JimengModelVersion: 'seedance2.0fast' },
        },
      },
    }];
    mockState.displayedImages = [...mockState.images];

    render(<App />);

    await act(async () => {
      (mockState.lastCanvasProps?.itemActions as CanvasItemActions).onRerunGeneration?.('jimeng-output');
    });

    expect(mockState.handleGenerate).toHaveBeenCalledWith(mockState.images[0]?.metadata?.generation);
  });

  it('replaces the prompt and restores saved generation settings and canvas inputs', () => {
    const output = buildCanvasMedia('generated-output', 'video');
    output.metadata = {
      source: 'generated',
      generation: {
        kind: 'video',
        prompt: 'Restored generation prompt',
        provider: 'fal',
        modelId: 'kling/v4',
        modelMode: 'video',
        primaryImageId: 'primary-image',
        referenceImageIds: ['reference-image'],
        referenceVideoIds: ['reference-video'],
        referenceAudioIds: ['reference-audio'],
        elementImageIds: ['element-image'],
        videoLastFrameImageId: 'tail-image',
        sourceVideoId: 'source-video',
        sourceAudioId: 'source-audio',
        falOptions: {
          negativePrompt: 'No camera shake',
          klingV4Duration: '8',
        },
      },
    };
    mockState.images = [
      output,
      buildCanvasMedia('primary-image', 'image'),
      buildCanvasMedia('reference-image', 'image'),
      buildCanvasMedia('reference-video', 'video'),
      buildCanvasMedia('reference-audio', 'audio'),
      buildCanvasMedia('element-image', 'image'),
      buildCanvasMedia('tail-image', 'image'),
      buildCanvasMedia('source-video', 'video'),
      buildCanvasMedia('source-audio', 'audio'),
    ];
    mockState.displayedImages = [...mockState.images];

    render(<App />);
    act(() => {
      (mockState.lastPromptBarProps?.onPromptChange as ((prompt: string) => void) | undefined)?.('Existing prompt');
      (mockState.lastToolbarProps?.onCameraSettingsChange as ((selection: unknown) => void) | undefined)?.({
        cameraId: 'imax-camera',
        lensId: 'hawk-v-lite',
        focalLengthIds: ['35mm'],
      });
    });
    act(() => {
      (mockState.lastCanvasProps?.itemActions as CanvasItemActions).onMetadataToPromptBar?.('generated-output');
    });

    expect(screen.getByTestId('footer-prompt').textContent).toBe('Restored generation prompt');
    expect(mockState.falState.applyGenerationSettings).toHaveBeenCalledWith(output.metadata.generation);
    expect(mockState.setSelectedImageIds).toHaveBeenCalledWith(['primary-image', 'source-video', 'source-audio']);
    expect(mockState.setReferenceImageIds).toHaveBeenCalledWith(['reference-image']);
    expect(mockState.setReferenceVideoIds).toHaveBeenCalledWith(['reference-video']);
    expect(mockState.setReferenceAudioIds).toHaveBeenCalledWith(['reference-audio']);
    expect(mockState.setSeedanceReferenceOrderIds).toHaveBeenCalledWith(['reference-image', 'reference-video', 'reference-audio']);
    expect(mockState.setElementImageIds).toHaveBeenCalledWith(['element-image']);
    expect(mockState.setVideoLastFrameImageId).toHaveBeenCalledWith('tail-image');
    expect(mockState.setSourceVideoId).toHaveBeenCalledWith('source-video');
    expect(mockState.setSourceAudioId).toHaveBeenCalledWith('source-audio');
    expect(mockState.lastToolbarProps?.cameraSettings).toEqual({ cameraId: null, lensId: null, focalLengthIds: [] });
    expect(mockState.lastPromptBarProps?.focusRequestToken).toBe(1);
    expect(mockState.handleGenerate).not.toHaveBeenCalled();
  });

  it('loads only the prompt when the saved model is unavailable', () => {
    const output = buildCanvasMedia('retired-output', 'image');
    output.metadata = {
      source: 'generated',
      generation: {
        kind: 'text_to_image',
        prompt: 'Prompt from a retired model',
        provider: 'fal',
        modelId: 'retired/model',
        modelMode: 'image',
        primaryImageId: 'source-image',
      },
    };
    mockState.images = [output, buildCanvasMedia('source-image', 'image')];
    mockState.displayedImages = [...mockState.images];
    mockState.falState.applyGenerationSettings.mockReturnValue(false);

    render(<App />);
    act(() => {
      (mockState.lastCanvasProps?.itemActions as CanvasItemActions).onMetadataToPromptBar?.('retired-output');
    });

    expect(screen.getByTestId('footer-prompt').textContent).toBe('Prompt from a retired model');
    expect(mockState.setSelectedImageIds).not.toHaveBeenCalled();
    expect(mockState.setReferenceImageIds).not.toHaveBeenCalled();
    expect(mockState.lastPromptBarProps?.focusRequestToken).toBe(1);
    expect(mockState.handleGenerate).not.toHaveBeenCalled();
  });



  it('offers Canvas aspect ratios for Jimeng Seedance 2.5 Smart with a first frame', () => {
    const firstFrame = buildCanvasMedia('first-frame', 'image');
    mockState.images = [firstFrame];
    mockState.displayedImages = [firstFrame];
    mockState.selectedImageIds = [firstFrame.id];
    mockState.activePrimaryImage = firstFrame;
    Object.assign(mockState.falState, {
      falModelId: 'jimeng-cli/seedance-2.5',
      falVideoModelId: 'jimeng-cli/seedance-2.5',
      isSeedance2VideoModel: false,
      isVolcengineSeedance2VideoModel: false,
      isJimengSeedance2VideoModel: true,
      isSeedance25VideoModel: true,
      seedance25Variant: 'smart',
      seedance25AspectRatio: '9:16',
      seedance25Resolution: '720p',
      seedance25Duration: '5',
      seedance25GenerateAudio: false,
    });

    render(<App />);

    const controls = mockState.lastPromptBarProps?.modelControls as
      | Array<{ id: string; kind: string; options?: Array<{ value: string }>; value?: string }>
      | undefined;
    const aspectRatio = controls?.find(control => control.id === 'seedance25-aspect-ratio-select');
    expect(aspectRatio?.options?.map(option => option.value)).toContain('9:16');
    expect(aspectRatio?.value).toBe('9:16');
  });

  it('waits to show blocked prompt reasons until submit or repeated triggers and scrubs model names during blind test', () => {
    const reason = 'Seedance 2 Smart uses a still image as the first frame. Clear the current video or audio selection to run text-to-video...';
    mockState.submitDisabledReason = reason;

    const { rerender } = render(<App />);
    expect(mockState.lastBannerMessage).toBeNull();

    act(() => {
      (mockState.lastPromptBarProps?.onBlockedSubmit as (() => void) | undefined)?.();
    });
    expect(mockState.lastBannerMessage).toBe(reason);

    const toggle = mockState.lastViewToolbarProps?.onToggleBlindTest as (event: { altKey: boolean }) => void;
    act(() => toggle({ altKey: false }));
    expect(mockState.lastBannerMessage).not.toContain('Seedance');

    mockState.lastBannerMessage = null;
    mockState.submitDisabledReason = null;
    rerender(<App />);
    expect(mockState.lastBannerMessage).toBeNull();
  });

});
