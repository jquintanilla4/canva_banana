import type { DesktopStorageResult, StorageAction } from './storage';
import { beginWorkspaceSession } from './workspaceSession';
export type RuntimeConfig = {
  isDesktop: boolean;
  apiKey?: string;
  geminiApiKey?: string;
  secureBackendApiBaseUrl?: string;
  secureBackendMode?: SecureBackendMode;
  secureBackendAuthToken?: string;
  pythonBackendAuthToken?: string;
  pythonBackendAuthOrigin?: string;
  falApiUrl?: string;
  falModelId?: string;
  volcengineApiBaseUrl?: string;
  tokenHubSeedanceEnabled?: boolean;
  jimengApiBaseUrl?: string;
};

export type SecureBackendMode = 'managed' | 'external' | 'devExternal';

export type DesktopServiceState = 'stopped' | 'starting' | 'stopping' | 'ready' | 'external' | 'unavailable';

export type DesktopFolderStatus = 'ready' | 'missing' | 'unknown';
type DesktopChosenFolder = { status: 'cancelled' } | { status: 'chosen'; folder: { id: string; name: string } };

export type DesktopServiceStatus = {
  secureBackend: {
    state: DesktopServiceState;
    url?: string;
    mode?: SecureBackendMode;
    urlSource?: 'managed' | 'env' | 'default' | 'ignoredEnv';
    authTokenActive?: boolean;
    error?: string;
    updatedAt?: string;
  };
  pythonBackend: {
    state: DesktopServiceState;
    url?: string;
    error?: string;
    updatedAt?: string;
  };
};

export type DesktopSettingsKey =
  | 'GEMINI_API_KEY'
  | 'FAL_API_KEY'
  | 'QIANWEN_API_KEY'
  | 'MOONSHOT_API_KEY'
  | 'OPENROUTER_API_KEY'
  | 'DEEPSEEK_API_KEY'
  | 'TOKENHUB_API_KEY'
  | 'TOKENHUB_BASE_URL'
  | 'ARK_API_KEY'
  | 'VOLCENGINE_ACCESS_KEY'
  | 'VOLCENGINE_SECRET_KEY'
  | 'TOS_BUCKET_NAME'
  | 'TOS_REGION'
  | 'JIMENG_CANVAS_CLI_PATH';

export type DesktopSettingsFieldStatus = {
  present: boolean;
  required: boolean;
  secret: boolean;
};

export type DesktopSecretStorageStatus = {
  state: 'encrypted' | 'sessionOnly' | 'plaintextFile';
  encryptionAvailable?: boolean;
  sessionOnlyKeys?: DesktopSettingsKey[];
  unreadableKeys: DesktopSettingsKey[];
  lockedKeys?: DesktopSettingsKey[];
  migrationPending: boolean;
  storeReadFailed?: boolean;
};

export type DesktopKeyService = Extract<DesktopSettingsKey, `${string}_API_KEY`>;
export type DesktopKeyProfile = {
  id: string;
  name: string;
  fields: DesktopSettingsKey[];
  suffix: string;
};

export type DesktopKeyGroup = {
  activeId: string;
  entries: DesktopKeyProfile[];
  fields: DesktopSettingsKey[];
  mode?: 'shell' | 'locked' | 'unreadable' | 'session';
};

export type DesktopSettingsStatus = {
  configPath: string;
  profiles: Partial<Record<DesktopKeyService, DesktopKeyGroup>>;
  fields: Record<DesktopSettingsKey, DesktopSettingsFieldStatus>;
  missingKeys: DesktopSettingsKey[];
  isPackaged: boolean;
  serviceStatus: DesktopServiceStatus;
  secretStorage?: DesktopSecretStorageStatus;
};

type DesktopSettingsChange = DesktopSettingsStatus & { notApplied?: true };

export type DesktopSettingValues = Partial<Record<DesktopSettingsKey, string>>;
export type DesktopAdvancedKey = Exclude<DesktopSettingsKey, `${string}_KEY`>;
export type DesktopSettingsPayload = Pick<DesktopSettingValues, DesktopAdvancedKey> & {
  keyChanges?: {
    service: DesktopKeyService;
    activeId: string;
    entries: { id: string; name: string; values?: DesktopSettingValues; clearFields?: DesktopSettingsKey[] }[];
    removed: string[];
    temporary?: true;
    reset?: true;
  }[];
  clearFields?: DesktopSettingsKey[];
};

export type DesktopFileMenuCommand =
  | 'importSnapshot'
  | 'saveSnapshot'
  | 'exportSnapshot'
  | 'closeSnapshot'
  | 'openBackups'
  | 'toggleAutosave'
  | 'toggleZoomLevelBadge'
  | 'toggleFileName'
  | 'toggleTrackpadMode'
  | 'toggleSoundCaptions'
  | 'openDebugLog'
  | 'openStorage'
  | 'openManageKeys'
  | 'openChangeIcon'
  | 'openJimengCanvasSetup';

export type DesktopAppIconOption = {
  id: string;
  label: string;
  description: string;
  previewDataUrl: string;
};

export type DesktopAppIconState = {
  selectedIconId: string;
  options: DesktopAppIconOption[];
  supportsDockIcon: boolean;
  supportsWindowIcon?: boolean;
};

export type DesktopFileMenuState = {
  autosaveEnabled: boolean;
  showZoomLevelBadge: boolean;
  showFileName: boolean;
  trackpadMode: boolean;
  soundCaptions: boolean;
};

export type DesktopOpenSnapshotResult =
  | { canceled: true }
  | { canceled: false; sourceId: string; fileName: string; size: number; type: string; mediaUrlBase?: string; autosaveId?: string };

export type DesktopBeginSaveSnapshotPayload = {
  suggestedName: string;
};

export type DesktopBeginSnapshotWriteResult =
  | { canceled: true }
  | { canceled: false; writeId: string; fileName: string; autosaveId?: string };

export type DesktopSnapshotWriteSession = {
  writeId: string;
  fileName: string;
  autosaveId?: string;
};

export type DesktopBeginAutosaveSnapshotPayload = {
  autosaveId: string;
};

export type DesktopBeginBackupSnapshotPayload = {
  id: string;
  createdAt: number;
  updatedAt: number;
  fileName: string;
  size: number;
  kind?: 'safety' | 'original';
};

export type DesktopSnapshotWritePayload = {
  writeId: string;
  data: ArrayBuffer;
};

export type DesktopSnapshotWriteIdPayload = {
  writeId: string;
};

export type DesktopSnapshotReadRangePayload = {
  sourceId: string;
  offset: number;
  length: number;
};

export type DesktopSnapshotReadSource = {
  sourceId: string;
  fileName: string;
  size: number;
  type: string;
  mediaUrlBase?: string; // New desktop sources build lazy media URLs without per-item IPC.
};

export type DesktopSnapshotMediaUrlPayload = {
  sourceId: string;
  offset: number;
  length: number;
  type: string;
  fileName: string;
};

export type DesktopSnapshotBackupSummary = {
  revision?: string;
  id: string;
  createdAt: number;
  updatedAt: number;
  fileName: string;
  size: number;
  kind?: 'safety' | 'original';
};

export type DesktopSnapshotWriteResult = {
  saved: boolean;
};

export type DesktopBeginMediaArchiveWriteResult =
  | { canceled: true }
  | { canceled: false; writeId: string; fileName: string };

export type DesktopMediaArchiveWritePayload = {
  writeId: string;
  data: ArrayBuffer;
};

export type DesktopMediaArchiveWriteIdPayload = {
  writeId: string;
};

export type DesktopChatHistoryClearedPayload = {
  revision?: number;
};

export type ChatGPTAction = 'status' | 'login' | 'logout' | 'cancel' | 'reset';
export type ChatGPTIssue = 'failed' | 'denied' | 'limit' | 'restricted' | 'incomplete' | 'revoked' | 'reconnect' | 'noModels' | 'localOnly' | 'storage' | 'unreadable';
export type ChatGPTStatus = {
  accounts: { id: string; label: string }[];
  active: string | null;
  warning?: ChatGPTIssue;
  firstLogin?: boolean;
};

export interface ChatGPTBridge {
  account(action: ChatGPTAction, id?: string): Promise<ChatGPTStatus | { error: ChatGPTIssue } & Partial<ChatGPTStatus>>;
  usage(): void;
  models(): Promise<{ models: { id: string; name: string }[] } | { error: ChatGPTIssue }>;
  stream(request: { requestId: string; accountId: string; modelId: string; context: unknown; sessionId?: string }, onEvent: (event: unknown) => void): Promise<'done' | 'aborted' | ChatGPTIssue>;
  stop(id: string): Promise<void>;
}

declare global {
  interface Window {
    canvaBananaDesktop?: {
      getRuntimeConfig?: () => Partial<RuntimeConfig>;
      getServiceStatus?: () => Promise<DesktopServiceStatus>;
      chatGPT?: ChatGPTBridge;
      manageStorage?: (action: StorageAction) => Promise<DesktopStorageResult>;
      getSettingsStatus?: () => Promise<DesktopSettingsStatus>;
      saveSettings?: (payload: DesktopSettingsPayload) => Promise<DesktopSettingsChange>;
      restartServices?: () => Promise<DesktopSettingsChange>;
      onOpenManageKeys?: (callback: () => void) => () => void;
      locale?: {
        get: () => Promise<string>;
        set?: (locale: string) => Promise<boolean>;
        onChange: (callback: (locale: string) => void) => () => void;
      };
      clipboard?: {
        writeText?: (text: string) => Promise<unknown>;
      };
      appIcon?: {
        getState?: () => Promise<DesktopAppIconState>;
        setSelected?: (iconId: string) => Promise<DesktopAppIconState>;
      };
      canvasAgent?: {
        openCsv?: () => Promise<{ canceled: true } | ({ canceled: false } & DesktopSnapshotReadSource)>;
      };
      fileMenu?: {
        isNativeWindowsMenu?: boolean;
        showTitleBarMenu?: (menuId: string, x: number, overflowFrom?: number, keyboard?: boolean) => Promise<boolean | void>;
        onCommand?: (callback: (command: DesktopFileMenuCommand) => void) => () => void;
        onMediaDownloadFinished?: (callback: (payload: { url: string; state: 'completed' | 'cancelled' | 'interrupted' }) => void) => () => void;
        setState?: (state: DesktopFileMenuState) => Promise<unknown>;
        openSnapshotFile?: () => Promise<DesktopOpenSnapshotResult>;
        reopenSnapshotFile?: (payload: DesktopBeginAutosaveSnapshotPayload) => Promise<DesktopOpenSnapshotResult>;
        beginSaveSnapshot?: (payload: DesktopBeginSaveSnapshotPayload) => Promise<DesktopBeginSnapshotWriteResult>;
        beginAutosaveSnapshot?: (payload: DesktopBeginAutosaveSnapshotPayload) => Promise<DesktopSnapshotWriteSession>;
        beginBackupSnapshot?: (payload: DesktopBeginBackupSnapshotPayload) => Promise<DesktopSnapshotWriteSession>;
        writeSnapshotChunk?: (payload: DesktopSnapshotWritePayload) => Promise<{ written: number }>;
        finishSnapshotWrite?: (payload: DesktopSnapshotWriteIdPayload) => Promise<DesktopSnapshotWriteResult>;
        abortSnapshotWrite?: (payload: DesktopSnapshotWriteIdPayload) => Promise<{ aborted: boolean }>;
        readSnapshotRange?: (payload: DesktopSnapshotReadRangePayload) => Promise<ArrayBuffer>;
        getSnapshotMediaUrl?: (payload: DesktopSnapshotMediaUrlPayload) => Promise<string>;
        downloadSnapshotMedia?: (payload: { url: string }) => Promise<{ started: boolean }>;
        beginMediaArchiveWrite?: (payload: { suggestedName: string }) => Promise<DesktopBeginMediaArchiveWriteResult>;
        writeMediaArchiveChunk?: (payload: DesktopMediaArchiveWritePayload) => Promise<{ written: number }>;
        finishMediaArchiveWrite?: (payload: DesktopMediaArchiveWriteIdPayload) => Promise<{ saved: boolean; fileName?: string }>;
        abortMediaArchiveWrite?: (payload: DesktopMediaArchiveWriteIdPayload) => Promise<{ aborted: boolean }>;
        retainSnapshotRead?: (payload: { sourceId: string }) => Promise<{ retained: boolean }>;
        closeSnapshotRead?: (payload: { sourceId: string }) => Promise<{ closed: boolean }>;
        listSnapshotBackups?: () => Promise<DesktopSnapshotBackupSummary[]>;
        openBackupSnapshot?: (payload: { id: string }) => Promise<DesktopSnapshotReadSource>;
        deleteBackupSnapshot?: (payload: { id: string; expected?: Omit<DesktopSnapshotBackupSummary, 'createdAt'> }) => Promise<{ deleted: boolean }>;
      };
      chatHistory?: {
        load?: () => Promise<unknown>;
        save?: (snapshot: unknown) => Promise<unknown>;
        onCleared?: (callback: (payload?: DesktopChatHistoryClearedPayload) => void) => () => void;
      };
      nodeRuns?: {
        setRunning?: (isRunning: boolean) => void;
        isLeaving?: () => Promise<boolean>;
      };
      autoDownload?: {
        chooseFolder?: () => Promise<DesktopChosenFolder>;
        checkFolder?: (payload: { folderId: string }) => Promise<{ status: DesktopFolderStatus }>;
        beginWrite?: (payload: { folderId: string; fileName: string }) => Promise<{ status: 'missing' | 'unknown' } | { status: 'ready'; writeId: string }>;
      };
      nodeTemplates?: {
        load?: () => Promise<unknown>;
        save?: (templates: unknown) => Promise<unknown>;
      };
    };
  }
}

export type DesktopBridge = NonNullable<Window['canvaBananaDesktop']>;

export interface WorkspaceRuntimeOptions {
  config?: Partial<RuntimeConfig>;
  desktopBridge?: DesktopBridge;
  storageNamespace?: string;
  standalone?: boolean;
}

// shortcut: One workspace per window; introduce instance contexts when a host needs simultaneous editors.
let activeRuntime: (WorkspaceRuntimeOptions & { root: HTMLElement; portal: HTMLElement }) | null = null;

export const mountWorkspaceRuntime = (options: WorkspaceRuntimeOptions, root: HTMLElement, portal: HTMLElement): (() => void) => {
  if (activeRuntime) throw new Error('Only one workspace can be mounted per browser window.');
  const runtime = { ...options, root, portal };
  const endSession = beginWorkspaceSession();
  activeRuntime = runtime; // Separate Electron windows have separate renderer modules and ownership.
  return () => {
    endSession();
    if (activeRuntime === runtime) activeRuntime = null;
  };
};

export const getDesktopBridge = (): DesktopBridge | undefined => activeRuntime
  ? activeRuntime.desktopBridge
  : typeof window === 'undefined' ? undefined : window.canvaBananaDesktop;

export const getRuntimeConfig = (): RuntimeConfig => ({
  isDesktop: false,
  ...activeRuntime?.config,
  ...getDesktopBridge()?.getRuntimeConfig?.(),
}); // Explicit host settings replace build-tool environment substitutions.

export const workspaceStorageKey = (key: string): string => activeRuntime?.storageNamespace
  ? `canva-banana:${activeRuntime.storageNamespace}:${key}`
  : key; // Standalone keeps existing storage and backups; embedded hosts choose a project namespace.

export const getWorkspaceRoot = (): HTMLElement | undefined => activeRuntime?.root;
export const getWorkspacePortal = (): HTMLElement => activeRuntime?.portal ?? document.body;
export const getWorkspaceSize = (): { width: number; height: number } => ({
  width: activeRuntime?.root.clientWidth ?? window.innerWidth,
  height: activeRuntime?.root.clientHeight ?? window.innerHeight,
});

export const isWorkspaceEventTarget = (target: EventTarget | null): boolean => !activeRuntime || activeRuntime.standalone === true || (
  target instanceof Node && (activeRuntime.root.contains(target) || activeRuntime.portal.contains(target))
); // Host controls outside the embedded editor retain their keyboard shortcuts.

export const hasRuntimeConfigValue = (value: string | undefined): boolean =>
  typeof value === 'string' && value.trim().length > 0;
