import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, MenuItem, nativeImage, powerMonitor, protocol, safeStorage, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  DESKTOP_SETTING_KEYS,
  REQUIRED_DESKTOP_SETTING_KEYS,
  SECRET_DESKTOP_SETTING_KEYS,
  NON_SECRET_DESKTOP_SETTING_KEYS,
  clearDesktopSettingLines,
  createDesktopSettingsMutationQueue,
  extractPlaintextSecrets,
  parseDotenvEntry,
  readDesktopSettingsFile,
  resolveDesktopSettingsPath,
  splitDesktopSettingUpdates,
  splitDotenvRecords,
  updateDesktopSettingLines,
  writeDesktopSettingsFileAtomic,
} from './settings-env.mjs';
import { describeKeyProfiles, keyGroups, mergeProfiles, planDevProfiles, planKeyChanges, profileValues, readDevProfiles, writeDevProfiles } from './settings-key-profiles.mjs';
import { createChatGPTStorage, registerChatGPT } from './chatgpt-bridge.mjs';
import { SecretStorageUnavailableError, createSecretCipher } from './secret-cipher.mjs';
import {
  createSecretStorageState,
  describeSecretStorageState,
  withMigrationPending,
  withReloadedSecrets,
  withSavedSecrets,
} from './secret-storage-state.mjs';
import { SecretStoreReadError, createSettingsSecretStore, resolveDesktopSecretsPath } from './settings-secret-store.mjs';
import { discardStaleSettingsCopies, migratePlaintextSecrets, removeOrphanedSettingsTempFiles } from './settings-secret-migration.mjs';
import { createDesktopStorage } from './storage.mjs';
import { buildAboutPanelOptions } from './about-panel.mjs';
import { APPLICATION_MENU_ITEM_IDS, FILE_MENU_COMMANDS, buildApplicationMenuTemplate } from './application-menu.mjs';
import { readLocalePreference, writeLocalePreference } from './locale-preference.mjs';
import { buildPromptContextMenuTemplate, isTextEntryContextMenuTarget } from './prompt-context-menu.mjs';
import { createAppQuitBarrier } from './app-quit-barrier.mjs';
import { createLeaveGuard, createSettingsChange } from './leave-guard.mjs';
import { createBoundedHttpServerShutdown } from './bounded-http-server-shutdown.mjs';
import { createManagedServiceLifecycle } from './managed-service-lifecycle.mjs';
import { buildPythonBackendEnv } from './python-backend-env.mjs';
import {
  assertKnownAppIconId,
  buildAppIconState,
  fitMacDockIcon,
  getAppIconPreferencePath,
  getRuntimeAppIconOptions,
  readSelectedAppIconId,
  writeSelectedAppIconId,
} from './app-icon-store.mjs';
import { createChatHistoryStore } from './chat-history-store.mjs';
import { claimFreeFile, cleanAutoDownloadFileName, createAutoDownloadFolders } from './auto-download-folders.mjs';
import { createNodeTemplateStore } from './node-template-store.mjs';
import { writeClipboardText } from './clipboard-service.mjs';
import { createSnapshotBackupCoordinator } from './snapshot-backup-coordinator.mjs';
import { openSnapshotBackupSource } from './snapshot-backup-open.mjs';
import { reconcileSnapshotBackupDirectory } from './snapshot-backup-recovery.mjs';
import { commitSnapshotBackup } from './snapshot-backup-commit.mjs';
import { deleteBackupFiles, matchesBackupVersion, settleAllBackupTasks } from './snapshot-backup-files.mjs';
import { retryWhileFileIsShared } from './file-sharing-retry.mjs';
import { createSnapshotMediaStreamController, isSnapshotMediaStreamBusyError } from './snapshot-media-stream-controller.mjs';
import { createFileHandleRangeStream } from './file-handle-range-stream.mjs';
import { createDeferredCloseLease } from './deferred-close-lease.mjs';
import { SNAPSHOT_DOWNLOAD_TOKEN_PARAM, createSnapshotDownloadCoordinator } from './snapshot-download-coordinator.mjs';
import { attachBlobDownloadCompletionNotifier } from './blob-download-lifecycle.mjs';
import { canReplaceSnapshotAutosaveTarget } from './snapshot-autosave-target.mjs';
import {
  replaceFile,
  retryPendingStaleDeletions,
  settleTargetStaleFiles,
} from './replace-file.mjs';
import { REPLACE_JOURNAL_FILE_NAME, configureReplaceJournal } from './replace-journal.mjs';
import { settleStartupStaleFiles } from './startup-stale-recovery.mjs';
import { createRendererResourceEpochs } from './renderer-resource-epochs.mjs';
import { createMediaArchiveWriteController, sanitizeMediaArchiveFileName } from './media-archive-write-controller.mjs';
import snapshotOperationBudget from './snapshot-operation-budget.cjs';
import {
  MAX_SNAPSHOT_SAFETY_BACKUP_COUNT,
  MAX_SNAPSHOT_CHUNK_BYTES,
  MAX_SNAPSHOT_WRITE_BYTES,
  assertSnapshotBackupSizeCanBeWritten,
  assertSnapshotDataCanBeWritten,
  assertSnapshotFileCanBeOpened,
  getAttachmentContentDisposition,
  getSnapshotBackupKind,
  getSnapshotBackupKindLimits,
  MAX_SNAPSHOT_ORIGINAL_BACKUP_COUNT,
  getSnapshotBackupTransactionBaseBytes,
  selectSnapshotBackupsToPrune,
  isAutosaveEligibleSnapshotFileName,
  sanitizeSnapshotFileName,
} from './file-menu-utils.mjs';
import { resolveSecureBackendRuntime, shouldUseExternalSecureBackend } from './secure-backend-runtime.mjs';
import {
  SNAPSHOT_MEDIA_PROTOCOL,
  SNAPSHOT_MEDIA_PROTOCOL_PRIVILEGES,
  getDevRendererUrl,
  isAllowedAudioPermissionRequest,
  isFileUrlInsideDirectory,
} from './security.mjs';
import { createDesktopTrialGate } from './desktop-trial-gate.mjs';
import { getPythonBackendExecutableName, isMac, isWindows } from './platform.mjs';
import { terminateProcessTree } from './process-tree.mjs';
import { WINDOWS_APP_USER_MODEL_ID, handleSquirrelStartupEvent } from './squirrel-startup.mjs';

const { createSnapshotOperationBudget } = snapshotOperationBudget;
const runDesktopSettingsMutation = createDesktopSettingsMutationQueue();
const runLocaleMutation = createDesktopSettingsMutationQueue();

const isHandlingSquirrelStartupEvent = handleSquirrelStartupEvent({ app });
if (isWindows()) {
  app.setAppUserModelId(WINDOWS_APP_USER_MODEL_ID);
}

app.setName('The Institute');
protocol.registerSchemesAsPrivileged([{
  scheme: SNAPSHOT_MEDIA_PROTOCOL,
  privileges: SNAPSHOT_MEDIA_PROTOCOL_PRIVILEGES,
}]);

const hasSingleInstanceLock = !isHandlingSquirrelStartupEvent && app.requestSingleInstanceLock();
if (!hasSingleInstanceLock && !isHandlingSquirrelStartupEvent) {
  app.quit(); // A running instance already owns the chat history file.
}

const currentFilePath = fileURLToPath(import.meta.url);
const desktopDir = dirname(currentFilePath);
const repoRoot = resolve(desktopDir, '../..');
const webDistDir = resolve(repoRoot, 'apps/web/dist');
const preloadPath = join(desktopDir, 'preload.cjs');
const devRendererUrl = getDevRendererUrl(process.env, app.isPackaged);
const externalDevServices = devRendererUrl && process.env.CANVA_BANANA_DEV_TOKENHUB_ENV === '1';
const devFileSettings = app.isPackaged ? [] : [
  ...SECRET_DESKTOP_SETTING_KEYS,
  ...(externalDevServices ? ['TOKENHUB_BASE_URL', 'TOKENHUB_VIDEO_ENABLED', 'TOS_BUCKET_NAME', 'TOS_REGION'] : []),
];
const devShellSettings = new Set(devFileSettings.filter(key => externalDevServices ? process.env[key] !== undefined : process.env[key]?.trim()));
const shellSecrets = new Set(SECRET_DESKTOP_SETTING_KEYS.filter(key => devShellSettings.has(key) || process.env[key]?.trim()));
const fileMenuCommandChannel = 'canva-banana:file-menu-command';
const localeChangeChannel = 'canva-banana:locale-change';
const chatHistoryClearedChannel = 'canva-banana:chat-history-cleared';
const canvasMediaDownloadFinishedChannel = 'canva-banana:canvas-media-download-finished';
const desktopAuthToken = randomBytes(32).toString('base64url'); // Per-launch secret for desktop-only backend calls.
const serviceStatus = {
  secureBackend: { state: 'stopped' },
  pythonBackend: { state: 'stopped' },
};
const managedChildren = new Set();
let managedSecureBackendServer = null;
let managedSecureBackendShutdown = null; // Owns the socket tracker and bounded server close.
let managedServicesStopPromise = null; // Makes concurrent restart and quit cleanup share one stop.
let mainWindow = null;
let mainWindowPromise = null;
let runtimeConfig = null;
let startupPromise = null;
let localization;
let appLocale;
const t = (key, values) => localization.formatMessage(appLocale, key, values);
let fileMenuState = {
  autosaveEnabled: true,
  showZoomLevelBadge: true,
  showFileName: true,
  trackpadMode: false,
  soundCaptions: false,
};

const normalizeBaseUrl = (value) => value.replace(/\/+$/, ''); // Renderer URL builders expect no trailing slash.

const getUrlOrigin = (value) => {
  try {
    return new URL(value).origin;
  } catch {
    return undefined; // Invalid runtime URLs must not receive managed backend tokens.
  }
};

const setServiceStatus = (serviceName, patch) => {
  serviceStatus[serviceName] = {
    ...serviceStatus[serviceName],
    ...patch,
    updatedAt: new Date().toISOString(),
  }; // Keep diagnostics cheap to expose through preload.
};

const getServiceStatusSnapshot = () => JSON.parse(JSON.stringify(serviceStatus)); // Avoid leaking mutable main-process objects.

const getDesktopSettingsPath = () => resolveDesktopSettingsPath({
  isPackaged: app.isPackaged,
  userDataPath: app.getPath('userData'),
  repoRoot,
});

const getLegacyDesktopSettingsPath = () => join(app.getPath('appData'), 'Canva Banana', '.env.local');

const getDesktopSecretsPath = () => resolveDesktopSecretsPath(app.getPath('userData'));

const secretCipher = createSecretCipher({ safeStorage });
const settingsSecretStore = createSettingsSecretStore({ getStorePath: getDesktopSecretsPath, cipher: secretCipher });
let secretStorageState = createSecretStorageState();
let storedProfiles = {};
let sessionProfiles = {};

const currentKeyGroups = () => keyGroups({
  values: process.env,
  profiles: storedProfiles,
  sessions: sessionProfiles,
  storage: secretStorageState,
  shell: shellSecrets,
});

const getChatHistoryPath = () => join(app.getPath('userData'), 'chat-history.json'); // App-level prompt chat history lives in App Support.

const getAppIconRuntimeContext = () => ({
  isPackaged: app.isPackaged,
  resourcesPath: process.resourcesPath,
  desktopDir,
}); // Runtime paths differ between dev assets and packaged resources.

const getAppIconPath = () => getAppIconPreferencePath(app.getPath('userData')); // Persist only the selected registry id.

const nativeWindowsMenu = isWindows();
const windowsTitleBarHeight = 32;
const getLocalePreferencePath = () => join(app.getPath('userData'), 'locale.json');

const supportsDockIcon = () => isMac() && typeof app.dock?.setIcon === 'function';

const getSelectedAppIconId = () => readSelectedAppIconId(getAppIconPath());

const desktopTrialGate = createDesktopTrialGate({
  isPackaged: app.isPackaged,
  desktopDir,
  getUserDataPath: () => app.getPath('userData'),
  showMessageBox: options => dialog.showMessageBox(options),
  hideApp: () => {
    BrowserWindow.getAllWindows().forEach(window => window.hide()); // Hide app content before the blocking dialog appears.
    Menu.setApplicationMenu(null);
  },
  quit: () => {
    leaveGuard.reset();
    app.quit();
  },
});

const chatHistoryStore = createChatHistoryStore({ getHistoryPath: getChatHistoryPath });
const autoDownloadFolders = createAutoDownloadFolders({
  getStorePath: () => join(app.getPath('userData'), 'auto-download-folders.json'),
  pickFolder: async () => {
    const options = { title: t('desktop.autoDownload.chooseFolder'), buttonLabel: t('desktop.autoDownload.useFolder'), properties: ['openDirectory', 'createDirectory'] };
    const result = mainWindow && !mainWindow.isDestroyed() ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
    return result.canceled ? undefined : result.filePaths[0];
  },
});
const nodeTemplateStore = createNodeTemplateStore({ getStorePath: () => join(app.getPath('userData'), 'node-templates.json') });
const LEAVE_BUTTON = 1;
const leaveGuard = createLeaveGuard({
  ask: reason => {
    const isSettingsChange = reason === 'settings';
    const options = {
      type: 'warning',
      buttons: [t('desktop.leaveRunning.stay'), t(isSettingsChange ? 'desktop.leaveRunning.apply' : 'desktop.leaveRunning.leave')],
      defaultId: 0,
      cancelId: 0,
      message: t('desktop.leaveRunning.message'),
      detail: t(isSettingsChange ? 'desktop.leaveRunning.applyDetail' : 'desktop.leaveRunning.detail'),
    };
    const answer = mainWindow && !mainWindow.isDestroyed() ? dialog.showMessageBoxSync(mainWindow, options) : dialog.showMessageBoxSync(options);
    return answer === LEAVE_BUTTON;
  },
});
const snapshotAutosaveTargets = new Map();
const snapshotWriteSessions = new Map();
const snapshotWriteOperations = new Set();
const snapshotReadSources = new Map();
const rendererResourceEpochs = createRendererResourceEpochs();
const mediaArchiveWriteController = createMediaArchiveWriteController({
  isOwnerCurrent: owner => rendererResourceEpochs.isCurrent(owner),
  isSameOwner: (left, right) => rendererResourceEpochs.isSame(left, right),
});
let pendingSnapshotWriteSessions = 0;
let pendingSnapshotReadSources = 0;
let reservedSnapshotBackupBytes = 0; // Tracks active backup temp-file reservations.
let snapshotWriteShutdownStarted = false; // Prevents new temp files once quit cleanup begins.
const maxSnapshotAutosaveTargets = 20;
const maxSnapshotWriteSessions = 4; // Limit concurrent renderer-owned temp files.
const maxSnapshotReadSources = 8; // Limit concurrent open snapshot import handles.
const maxSnapshotChunkOperations = 4; // Normal writers use one operation; bursts stay bounded.
const maxSnapshotChunkOperationBytes = MAX_SNAPSHOT_CHUNK_BYTES * 2; // Preserve large streams while bounding concurrent memory.
const maxSnapshotMediaStreams = 32; // Large media stays unlimited while simultaneous streams stay bounded.
const maxSnapshotPendingMediaStreams = maxSnapshotMediaStreams * 2; // Renderer scheduling keeps normal restores below this main-process backstop.
const maxSnapshotPendingBackupOperations = 8; // Normal autosave and backup UI flows stay below this count-only backstop.
const snapshotWriteSessionTimeoutMs = 5 * 60 * 1000; // Abandon stale snapshot writes after five minutes.
const snapshotReadSourceTimeoutMs = 5 * 60 * 1000; // Release stale snapshot import handles after five minutes.
const snapshotBackupDirName = 'snapshot-backups';
const snapshotBackupCoordinator = createSnapshotBackupCoordinator({
  maxPending: maxSnapshotPendingBackupOperations,
  busyErrorMessage: 'Too many snapshot backup operations are waiting.',
}); // Serializes backup state changes without buffering snapshot bytes.
const snapshotDownloadCoordinator = createSnapshotDownloadCoordinator({
  createToken: () => randomBytes(18).toString('base64url'),
}); // Download tokens keep exact retained ranges alive beyond their renderer document.

const toBinaryBuffer = (data) => {
  assertSnapshotDataCanBeWritten(data);
  return data instanceof ArrayBuffer
    ? Buffer.from(data)
    : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
};

const assertNonEmptyString = (value, message) => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(message);
  }
  return value.trim();
};

const assertSnapshotSessionId = (value, message) => {
  const id = assertNonEmptyString(value, message);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new Error(message);
  }
  return id;
};

const getSnapshotBackupDir = () => join(app.getPath('userData'), snapshotBackupDirName);

const getSnapshotBackupDataPath = id => join(getSnapshotBackupDir(), `${id}.bcsnap`);

const getSnapshotBackupMetaPath = id => join(getSnapshotBackupDir(), `${id}.json`);

const getSnapshotMediaProtocolBaseUrl = (sourceId) => {
  const id = assertSnapshotSessionId(sourceId, 'Snapshot read source is invalid.');
  return `${SNAPSHOT_MEDIA_PROTOCOL}://media/${encodeURIComponent(id)}/`; // One source capability replaces per-media URL IPC.
};

const getSnapshotMediaProtocolUrl = ({ sourceId, offset, length, type, fileName }) => {
  const id = assertSnapshotSessionId(sourceId, 'Snapshot read source is invalid.');
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length <= 0) {
    throw new Error('Snapshot media range is invalid.');
  }
  const url = new URL(`${SNAPSHOT_MEDIA_PROTOCOL}://media/${encodeURIComponent(id)}/${offset}/${length}/${encodeURIComponent(sanitizeSnapshotFileName(fileName))}`);
  url.searchParams.set('type', typeof type === 'string' && type.trim() ? type.trim() : 'application/octet-stream');
  return url.toString();
};

const parseSnapshotMediaProtocolUrl = (requestUrl) => {
  const parsedUrl = new URL(requestUrl);
  if (parsedUrl.protocol !== `${SNAPSHOT_MEDIA_PROTOCOL}:` || parsedUrl.hostname !== 'media') {
    throw new Error('Snapshot media URL is invalid.');
  }
  const [, rawSourceId, rawOffset, rawLength] = parsedUrl.pathname.split('/');
  const sourceId = assertSnapshotSessionId(decodeURIComponent(rawSourceId ?? ''), 'Snapshot read source is invalid.');
  const offset = Number(rawOffset);
  const length = Number(rawLength);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length <= 0) {
    throw new Error('Snapshot media range is invalid.');
  }
  return {
    sourceId,
    offset,
    length,
    type: parsedUrl.searchParams.get('type') || 'application/octet-stream',
    downloadFileName: parsedUrl.searchParams.get('download') === '1'
      ? parsedUrl.searchParams.get('fileName')
      : null,
    downloadToken: parsedUrl.searchParams.get(SNAPSHOT_DOWNLOAD_TOKEN_PARAM),
  };
};

const parseHttpRangeHeader = (value, size) => {
  if (typeof value !== 'string' || !value.startsWith('bytes=')) {
    return { start: 0, end: size - 1, partial: false };
  }
  const [startText, endText] = value.slice('bytes='.length).split('-', 2);
  const start = startText === '' ? Math.max(0, size - Number(endText)) : Number(startText);
  const end = endText === '' || startText === '' ? size - 1 : Number(endText);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) {
    return null;
  }
  return { start, end: Math.min(end, size - 1), partial: true };
};

const handleSnapshotMediaProtocolRequest = async (request) => {
  const media = parseSnapshotMediaProtocolUrl(request.url);
  const source = getSnapshotReadSourceForProtocol(media);
  if (media.offset + media.length > source.size) {
    return new Response('Snapshot media range is invalid.', { status: 416 });
  }
  const byteRange = parseHttpRangeHeader(request.headers.get('range'), media.length);
  if (!byteRange) {
    return new Response('Snapshot media range is invalid.', { status: 416 });
  }
  const fileStart = media.offset + byteRange.start;
  const fileEnd = media.offset + byteRange.end;
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    // The renderer origin (file:// packaged, http://localhost in dev) is cross-origin to this
    // scheme; without CORS, restored media taints every canvas it is drawn into.
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
    'Content-Length': String(fileEnd - fileStart + 1),
    'Content-Type': media.type,
  });
  if (byteRange.partial) {
    headers.set('Content-Range', `bytes ${byteRange.start}-${byteRange.end}/${media.length}`);
  }
  if (media.downloadFileName) {
    headers.set('Content-Disposition', getAttachmentContentDisposition(media.downloadFileName));
  }
  let body;
  try {
    body = await source.mediaStreamController.open({
      signal: request.signal,
      createStream: () => createFileHandleRangeStream({ handle: source.handle, start: fileStart, end: fileEnd }),
    }); // Excess range requests wait without limiting the media byte length.
  } catch (error) {
    if (isSnapshotMediaStreamBusyError(error)) {
      return new Response('Snapshot media streams are busy.', {
        status: 503,
        headers: { 'Access-Control-Allow-Origin': '*', 'Retry-After': '1' },
      }); // Scheduled restores should not reach this hostile-request backstop.
    }
    throw error;
  }
  refreshSnapshotReadSourceTimeout(media.sourceId, source);
  try {
    return new Response(body, {
      status: byteRange.partial ? 206 : 200,
      headers,
    });
  } catch (error) {
    await body.cancel(error).catch(() => {});
    throw error;
  }
};

const normalizeBackupSummary = (payload, size = payload?.size) => {
  const id = assertSnapshotSessionId(payload?.id, 'Backup id is invalid.');
  const createdAt = Number.isFinite(payload?.createdAt) ? payload.createdAt : Date.now();
  const updatedAt = Number.isFinite(payload?.updatedAt) ? payload.updatedAt : Date.now();
  const kind = getSnapshotBackupKind(payload);
  return {
    id,
    createdAt,
    updatedAt,
    fileName: sanitizeSnapshotFileName(payload?.fileName),
    size: Number.isSafeInteger(size) && size >= 0 ? size : 0,
    ...(kind ? { kind } : {}),
  };
};

const listSnapshotBackupSummariesUnlocked = async () => {
  await mkdir(getSnapshotBackupDir(), { recursive: true });
  const entries = await readdir(getSnapshotBackupDir(), { withFileTypes: true });
  const summaries = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) {
      continue;
    }
    try {
      const metaPath = join(getSnapshotBackupDir(), entry.name);
      const raw = await retryWhileFileIsShared(() => readFile(metaPath, 'utf8'));
      const summary = JSON.parse(raw);
      const id = assertSnapshotSessionId(summary?.id, 'Backup id is invalid.');
      const dataStats = await stat(getSnapshotBackupDataPath(id));
      if (!dataStats.isFile()) {
        continue;
      }
      summaries.push({ ...normalizeBackupSummary(summary, dataStats.size), revision: `desktop:${summary.commitId ?? 'legacy'}` });
    } catch {
      continue;
    }
  }
  return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
};

const listSnapshotBackupSummaries = () => snapshotBackupCoordinator.runExclusive(listSnapshotBackupSummariesUnlocked); // UI reads see one stable committed backup state.

const deleteSnapshotBackupFiles = async (id) => {
  const backupId = assertSnapshotSessionId(id, 'Backup id is invalid.');
  await deleteBackupFiles({ dataPath: getSnapshotBackupDataPath(backupId), metaPath: getSnapshotBackupMetaPath(backupId) });
};

const deleteSnapshotBackup = (id, expected) => snapshotBackupCoordinator.runExclusive(async () => {
  if (expected !== undefined) {
    const current = (await listSnapshotBackupSummariesUnlocked()).find(backup => backup.id === id);
    if (!matchesBackupVersion(current, expected)) return { deleted: false };
  }
  await deleteSnapshotBackupFiles(id);
  return { deleted: true };
});

const pruneSnapshotBackupsUnlocked = async (limits) => {
  const summaries = await listSnapshotBackupSummariesUnlocked();
  await settleAllBackupTasks(selectSnapshotBackupsToPrune(summaries, limits).map(summary => deleteSnapshotBackupFiles(summary.id)));
};

const pruneSnapshotBackups = limits => snapshotBackupCoordinator.runExclusive(() => pruneSnapshotBackupsUnlocked(limits)); // Retention reads and deletes one stable committed backup state.

const reserveSnapshotBackupBytes = async (summary) => {
  const summaries = await listSnapshotBackupSummariesUnlocked();
  const currentBytes = getSnapshotBackupTransactionBaseBytes({ summaries, summary });
  assertSnapshotBackupSizeCanBeWritten({ size: summary.size, currentBytes, reservedBytes: reservedSnapshotBackupBytes, maxStoreBytes: getSnapshotBackupKindLimits(summary).maxStoreBytes });
  reservedSnapshotBackupBytes += summary.size;
};

const releaseSnapshotBackupBytes = (bytes) => {
  if (bytes > 0) {
    reservedSnapshotBackupBytes = Math.max(0, reservedSnapshotBackupBytes - bytes);
  }
};

const refreshSnapshotWriteSessionTimeout = (writeId, session) => {
  if (session.closing) return;
  if (session.timeout) {
    clearTimeout(session.timeout);
  }
  session.timeout = setTimeout(() => {
    void abortSnapshotWriteSession(writeId);
  }, snapshotWriteSessionTimeoutMs);
  session.timeout.unref?.();
};

const trackSnapshotWriteOperation = (operation) => {
  snapshotWriteOperations.add(operation);
  operation.then(
    () => snapshotWriteOperations.delete(operation),
    () => snapshotWriteOperations.delete(operation),
  ); // Shutdown can await sessions already finishing outside the session map.
  return operation;
};

const beginSnapshotWriteSession = ({
  targetPath,
  owner,
  backupSummary,
  maxBytes = MAX_SNAPSHOT_WRITE_BYTES,
  backupReservedBytes = 0,
  releaseBackupLease = null,
}) => trackSnapshotWriteOperation((async () => {
  if (snapshotWriteShutdownStarted) {
    throw new Error('Snapshot writes are unavailable while the app is quitting.');
  }
  if (!rendererResourceEpochs.isCurrent(owner)) {
    throw new Error('Snapshot write owner is no longer available.');
  }
  if (snapshotWriteSessions.size + pendingSnapshotWriteSessions >= maxSnapshotWriteSessions) {
    throw new Error('Too many snapshot writes are already in progress.');
  }
  pendingSnapshotWriteSessions += 1;
  try {
    await mkdir(dirname(targetPath), { recursive: true });
    const writeId = randomBytes(18).toString('base64url');
    const tempPath = join(dirname(targetPath), `.${basename(targetPath)}.${writeId}.tmp`);
    const handle = await open(tempPath, 'w', 0o600);
    if (snapshotWriteShutdownStarted || !rendererResourceEpochs.isCurrent(owner)) {
      await handle.close().catch(() => {});
      await rm(tempPath, { force: true }).catch(() => {});
      throw new Error(snapshotWriteShutdownStarted
        ? 'Snapshot writes are unavailable while the app is quitting.'
        : 'Snapshot write owner is no longer available.');
    }
    const session = {
      handle,
      tempPath,
      targetPath,
      owner, // Reload and crash cleanup target only the renderer document that began this write.
      backupSummary,
      maxBytes, // Per-session write cap; backups use their declared size.
      backupReservedBytes, // Releases reserved backup quota on finish or abort.
      releaseBackupLease, // Holds deletion and pruning until this streamed backup settles.
      closing: false, // Stops completed chunks from rearming a closing session timeout.
      bytesWritten: 0,
      writeError: null,
      writeChain: Promise.resolve(),
      operationBudget: createSnapshotOperationBudget({
        maxOperations: maxSnapshotChunkOperations,
        maxBytes: maxSnapshotChunkOperationBytes,
        errorMessage: 'Too many snapshot write chunks are already in progress.',
      }),
    };
    refreshSnapshotWriteSessionTimeout(writeId, session);
    snapshotWriteSessions.set(writeId, session);
    return writeId;
  } finally {
    pendingSnapshotWriteSessions -= 1;
  }
})());

const getSnapshotWriteSession = (writeId, owner) => {
  const session = snapshotWriteSessions.get(assertSnapshotSessionId(writeId, 'Snapshot write session is invalid.'));
  if (!session) {
    throw new Error('Snapshot write session is no longer available.');
  }
  if (owner && !rendererResourceEpochs.isSame(session.owner, owner)) {
    throw new Error('Snapshot write session belongs to another renderer.');
  }
  return session;
};

const writeSnapshotSessionChunk = async ({ writeId, data, owner }) => {
  const session = getSnapshotWriteSession(writeId, owner);
  const chunk = toBinaryBuffer(data);
  const releaseOperation = session.operationBudget.reserve(chunk.byteLength); // Reserve before the queued closure retains the chunk.
  const writeChunk = async () => {
    let countedBytes = 0;
    try {
      if (session.writeError) {
        throw session.writeError;
      }
      if (session.bytesWritten + chunk.byteLength > session.maxBytes) {
        throw new Error('Snapshot data is too large to write safely.');
      }
      session.bytesWritten += chunk.byteLength;
      countedBytes = chunk.byteLength;
      let offset = 0;
      while (offset < chunk.byteLength) {
        const { bytesWritten } = await session.handle.write(chunk, offset, chunk.byteLength - offset);
        if (bytesWritten <= 0) {
          throw new Error('Snapshot data could not be written safely.');
        }
        offset += bytesWritten;
      }
      refreshSnapshotWriteSessionTimeout(writeId, session);
      return { written: chunk.byteLength };
    } catch (error) {
      if (countedBytes > 0) {
        session.bytesWritten -= countedBytes;
      }
      session.writeError ??= error;
      throw error;
    } finally {
      releaseOperation();
    }
  };
  const result = session.writeChain.then(writeChunk, writeChunk);
  session.writeChain = result.catch(() => {});
  return result;
};

const finishSnapshotWriteSession = (writeId, owner) => {
  const id = assertSnapshotSessionId(writeId, 'Snapshot write session is invalid.');
  const session = getSnapshotWriteSession(id, owner);
  session.closing = true;
  snapshotWriteSessions.delete(id);
  return trackSnapshotWriteOperation((async () => {
    try {
      if (session.timeout) {
        clearTimeout(session.timeout);
      }
      await session.writeChain;
      if (session.writeError) {
        throw session.writeError;
      }
      if (session.backupSummary && session.bytesWritten !== session.backupSummary.size) {
        throw new Error('Snapshot backup size did not match the declared size.');
      }
      await session.handle.sync(); // Flush large streamed snapshots before exposing the completed file.
      await session.handle.close();
      if (session.backupSummary) {
        await commitSnapshotBackup({
          tempPath: session.tempPath,
          dataPath: session.targetPath,
          metaPath: getSnapshotBackupMetaPath(session.backupSummary.id),
          summary: session.backupSummary,
          writeId: id,
        });
        await pruneSnapshotBackupsUnlocked().catch(error => console.error('Snapshot backup pruning failed.', error));
      } else {
        await replaceFile(session.tempPath, session.targetPath);
      }
      return { saved: true };
    } catch (error) {
      await session.handle.close().catch(() => {});
      await rm(session.tempPath, { force: true }).catch(cleanupError => console.error('Snapshot temp file cleanup failed.', cleanupError));
      throw error;
    } finally {
      releaseSnapshotBackupBytes(session.backupReservedBytes);
      session.releaseBackupLease?.(); // The next backup mutation sees only committed or fully aborted state.
    }
  })());
};

const abortSnapshotWriteSession = (writeId, owner) => {
  const id = assertSnapshotSessionId(writeId, 'Snapshot write session is invalid.');
  const session = snapshotWriteSessions.get(id);
  if (!session) {
    return Promise.resolve({ aborted: true });
  }
  if (owner && !rendererResourceEpochs.isSame(session.owner, owner)) {
    throw new Error('Snapshot write session belongs to another renderer.');
  }
  session.closing = true;
  snapshotWriteSessions.delete(id);
  return trackSnapshotWriteOperation((async () => {
    try {
      if (session.timeout) {
        clearTimeout(session.timeout);
      }
      await session.writeChain.catch(() => {});
      await session.handle.close().catch(() => {});
      await rm(session.tempPath, { force: true }).catch(cleanupError => console.error('Snapshot temp file cleanup failed.', cleanupError));
      return { aborted: true };
    } finally {
      releaseSnapshotBackupBytes(session.backupReservedBytes);
      session.releaseBackupLease?.(); // Timeout and renderer cleanup release queued deletes and backups too.
    }
  })());
};

const abortAllSnapshotWriteSessions = async () => {
  snapshotWriteShutdownStarted = true;
  do {
    const aborts = [...snapshotWriteSessions.keys()].map(id => abortSnapshotWriteSession(id));
    await Promise.allSettled([...aborts, ...snapshotWriteOperations]);
  } while (snapshotWriteSessions.size > 0 || snapshotWriteOperations.size > 0);
};

const abortInvalidatedSnapshotWriteSessions = async (invalidation) => {
  const aborts = [...snapshotWriteSessions.entries()]
    .filter(([, session]) => rendererResourceEpochs.wasInvalidated(session.owner, invalidation))
    .map(([id]) => abortSnapshotWriteSession(id));
  await Promise.allSettled(aborts); // Lifecycle cleanup must continue even if one temp file removal fails.
};

const closeInvalidatedSnapshotReadSources = async (invalidation) => {
  const closes = [...snapshotReadSources.entries()]
    .filter(([, source]) => rendererResourceEpochs.wasInvalidated(source.owner, invalidation))
    .map(([id]) => closeSnapshotReadSource(id));
  await Promise.allSettled(closes); // Close only handles owned by the replaced renderer document.
};

const releaseRendererSnapshotResources = async (ownerId) => {
  const invalidation = rendererResourceEpochs.invalidate(ownerId);
  await Promise.allSettled([
    abortInvalidatedSnapshotWriteSessions(invalidation),
    closeInvalidatedSnapshotReadSources(invalidation),
    mediaArchiveWriteController.abortWhere(owner => rendererResourceEpochs.wasInvalidated(owner, invalidation)),
  ]); // Reloads release renderer-owned resources without disabling future writes.
};

const refreshSnapshotReadSourceTimeout = (sourceId, source) => {
  if (source?.retained) {
    if (source.timeout) {
      clearTimeout(source.timeout);
      source.timeout = null;
    }
    return;
  }
  if (source.timeout) {
    clearTimeout(source.timeout);
  }
  source.timeout = setTimeout(() => {
    void closeSnapshotReadSource(sourceId);
  }, snapshotReadSourceTimeoutMs);
  source.timeout.unref?.();
};

const rememberSnapshotReadSource = async (filePath, owner, kind = 'snapshot') => {
  rendererResourceEpochs.assertCurrent(owner, 'Snapshot read request is no longer active.');
  if (snapshotReadSources.size + pendingSnapshotReadSources >= maxSnapshotReadSources) {
    throw new Error('Too many snapshot reads are already in progress.');
  }
  pendingSnapshotReadSources += 1;
  let handle;
  try {
    logStaleReplacedFileFailures(await settleTargetStaleFiles(filePath));
    handle = await retryWhileFileIsShared(() => open(filePath, 'r'));
    const fileStats = await handle.stat();
    if (!fileStats.isFile()) {
      throw new Error('Snapshot import requires a regular file.');
    }
    const fileName = basename(filePath);
    if (kind === 'snapshot') assertSnapshotFileCanBeOpened({ fileName, size: fileStats.size });
    const type = kind === 'csv' ? 'text/csv' : fileName.endsWith('.json') ? 'application/json' : 'application/octet-stream';
    rendererResourceEpochs.assertCurrent(owner, 'Snapshot read request is no longer active.');
    const sourceId = randomBytes(18).toString('base64url');
    const source = {
      handle,
      owner,
      filePath,
      fileName,
      size: fileStats.size,
      type,
      ...(kind === 'csv' ? { csvModifiedAt: fileStats.mtimeMs, csvChangedAt: fileStats.ctimeMs } : {}),
      retained: false,
      operationBudget: createSnapshotOperationBudget({
        maxOperations: maxSnapshotChunkOperations,
        maxBytes: maxSnapshotChunkOperationBytes,
        errorMessage: 'Too many snapshot read ranges are already in progress.',
      }),
      mediaStreamController: createSnapshotMediaStreamController({
        maxActive: maxSnapshotMediaStreams,
        maxPending: maxSnapshotPendingMediaStreams,
        closedErrorMessage: 'Snapshot read source is no longer available.',
        busyErrorMessage: 'Too many snapshot media streams are waiting.',
      }),
      closeLease: null,
    };
    source.closeLease = createDeferredCloseLease({
      close: async () => {
        if (snapshotReadSources.get(sourceId) === source) {
          snapshotReadSources.delete(sourceId);
        }
        source.mediaStreamController.close();
        await source.handle.close().catch(() => {});
        await retryPendingStaleDeletions();
      },
    }); // Active native downloads defer handle closure without keeping renderer access alive.
    snapshotReadSources.set(sourceId, source);
    refreshSnapshotReadSourceTimeout(sourceId, source);
    return {
      sourceId,
      fileName,
      size: fileStats.size,
      type,
      mediaUrlBase: getSnapshotMediaProtocolBaseUrl(sourceId), // The random source id scopes every lazy media URL.
    };
  } catch (error) {
    await handle?.close().catch(() => {});
    throw error;
  } finally {
    pendingSnapshotReadSources -= 1;
  }
};

const getSnapshotReadSource = (sourceId, owner) => {
  const source = snapshotReadSources.get(assertSnapshotSessionId(sourceId, 'Snapshot read source is invalid.'));
  if (!source || source.closeLease.isClosing()) {
    throw new Error('Snapshot read source is no longer available.');
  }
  if (!rendererResourceEpochs.isCurrent(source.owner) || (owner && !rendererResourceEpochs.isSame(source.owner, owner))) {
    throw new Error('Snapshot read source belongs to an inactive renderer document.');
  }
  return source;
};

const getSnapshotReadSourceForProtocol = (media) => {
  if (snapshotDownloadCoordinator.isAuthorized({
    token: media.downloadToken,
    sourceId: media.sourceId,
    offset: media.offset,
    length: media.length,
  })) {
    const source = snapshotReadSources.get(media.sourceId);
    if (source) return source;
  }
  return getSnapshotReadSource(media.sourceId);
}; // A reserved download may finish after its renderer generation is invalidated.

const readSnapshotSourceRange = async ({ sourceId, offset, length, owner }) => {
  const id = assertSnapshotSessionId(sourceId, 'Snapshot read source is invalid.');
  const source = getSnapshotReadSource(id, owner);
  if (!Number.isFinite(offset) || offset < 0 || !Number.isFinite(length) || length < 0) {
    throw new Error('Snapshot byte range is invalid.');
  }
  if (length > MAX_SNAPSHOT_CHUNK_BYTES) {
    throw new Error('Snapshot read range is too large.');
  }
  if (offset + length > source.size) {
    throw new Error('Snapshot byte range is outside the file.');
  }
  const releaseOperation = source.operationBudget.reserve(length); // Reserve before allocating the main-process buffer.
  try {
    const assertUnchangedCsv = async () => {
      const stats = await source.handle.stat();
      if (stats.size !== source.size || stats.mtimeMs !== source.csvModifiedAt || stats.ctimeMs !== source.csvChangedAt) {
        throw new Error('The CSV changed after selection. Choose the file again.');
      }
    };
    if (source.type === 'text/csv') await assertUnchangedCsv();
    const buffer = Buffer.allocUnsafe(length);
    let totalBytesRead = 0;
    while (totalBytesRead < length) {
      const { bytesRead } = await source.handle.read(buffer, totalBytesRead, length - totalBytesRead, offset + totalBytesRead);
      if (bytesRead === 0) {
        throw new Error('Snapshot byte range could not be read completely.');
      }
      totalBytesRead += bytesRead;
    }
    if (source.type === 'text/csv') await assertUnchangedCsv();
    refreshSnapshotReadSourceTimeout(id, source);
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + totalBytesRead);
  } finally {
    releaseOperation();
  }
};

const closeSnapshotReadSource = async (sourceId, owner) => {
  const id = assertSnapshotSessionId(sourceId, 'Snapshot read source is invalid.');
  const source = snapshotReadSources.get(id);
  if (owner && source && !rendererResourceEpochs.isSame(source.owner, owner)) {
    throw new Error('Snapshot read source belongs to an inactive renderer document.');
  }
  if (source?.timeout) {
    clearTimeout(source.timeout);
    source.timeout = null;
  }
  await source?.closeLease.requestClose(); // Physical closure waits for native downloads but blocks new renderer work now.
  return { closed: true };
};

const retainSnapshotReadSource = async (sourceId, owner) => {
  const id = assertSnapshotSessionId(sourceId, 'Snapshot read source is invalid.');
  const source = getSnapshotReadSource(id, owner);
  source.retained = true;
  refreshSnapshotReadSourceTimeout(id, source);
  return { retained: true };
};

const closeAllSnapshotReadSources = async () => {
  await Promise.all([...snapshotReadSources.keys()].map(id => closeSnapshotReadSource(id)));
};

const rememberSnapshotAutosaveTarget = (filePath) => {
  const autosaveId = randomBytes(18).toString('base64url');
  snapshotAutosaveTargets.set(autosaveId, filePath);
  while (snapshotAutosaveTargets.size > maxSnapshotAutosaveTargets) {
    const oldestId = snapshotAutosaveTargets.keys().next().value;
    snapshotAutosaveTargets.delete(oldestId);
  }
  return autosaveId;
};

const hasEnvValue = (key) => typeof process.env[key] === 'string' && process.env[key].trim().length > 0;

const buildSettingsStatus = () => {
  const fields = Object.fromEntries(DESKTOP_SETTING_KEYS.map(key => ([
    key,
    {
      present: hasEnvValue(key),
      required: REQUIRED_DESKTOP_SETTING_KEYS.includes(key),
      secret: SECRET_DESKTOP_SETTING_KEYS.includes(key),
    },
  ])));
  const profiles = describeKeyProfiles(currentKeyGroups());
  const missingKeys = REQUIRED_DESKTOP_SETTING_KEYS.filter(key => !hasEnvValue(key));
  return {
    configPath: getDesktopSettingsPath(),
    profiles,
    fields,
    missingKeys,
    isPackaged: app.isPackaged,
    serviceStatus: getServiceStatusSnapshot(),
    secretStorage: describeSecretStorageState({ ...secretStorageState, sessionOnlyKeys: Object.keys(sessionProfiles) }),
  };
};

const loadAppIconImage = (iconId) => {
  if (!supportsDockIcon() && !nativeWindowsMenu) {
    return null;
  }
  const selectedIconId = assertKnownAppIconId(iconId);
  const option = getRuntimeAppIconOptions(getAppIconRuntimeContext()).find(candidate => candidate.id === selectedIconId);
  const image = nativeImage.createFromPath(option?.dockIconPath ?? '');
  if (image.isEmpty()) {
    throw new Error(`Could not load app icon asset for "${selectedIconId}".`);
  }
  return image;
};

const applyDockIconImage = (image) => {
  if (!image) {
    return false; // The platform does not support runtime Dock icon changes.
  }
  app.dock.setIcon(fitMacDockIcon(image));
  return true;
};

const applySavedDockIcon = async () => {
  try {
    applyDockIconImage(loadAppIconImage(await getSelectedAppIconId()));
  } catch (error) {
    console.warn(error instanceof Error ? error.message : String(error));
  }
};

const loadSavedWindowsIconImage = async () => {
  try {
    return loadAppIconImage(await getSelectedAppIconId());
  } catch (error) {
    console.warn(error instanceof Error ? error.message : String(error));
    return null;
  }
};

const buildCurrentAppIconState = async () => ({
  ...await buildAppIconState({
    selectedIconId: await getSelectedAppIconId(),
    supportsDockIcon: supportsDockIcon(),
    runtimeContext: getAppIconRuntimeContext(),
  }),
  ...(nativeWindowsMenu ? { supportsWindowIcon: true } : {}),
});

const refreshRuntimeConfig = (serviceUrls) => {
  runtimeConfig = buildRuntimeConfig(serviceUrls); // Keep preload sync reads aligned with restarted services.
  return runtimeConfig;
};

const loadEnvFile = (envPath, keys) => {
  if (!existsSync(envPath)) {
    return;
  }
  for (const record of splitDotenvRecords(readFileSync(envPath, 'utf8'))) {
    const parsed = parseDotenvEntry(record);
    if (parsed && (!keys || keys.has(parsed.key)) && process.env[parsed.key] === undefined) {
      process.env[parsed.key] = parsed.value; // Exported shell values should always win over dotenv files.
    }
  }
};

const describeErrorSafely = (error) => (error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error');

const restoreSecretValues = values => {
  const named = profileValues(storedProfiles);
  const temporary = profileValues(sessionProfiles);
  for (const [key, value] of Object.entries(values)) {
    if (shellSecrets.has(key) || Object.hasOwn(temporary, key)) continue;
    if (process.env[key] === undefined || Object.hasOwn(named, key)) process.env[key] = value;
  }
};

const runPlaintextSecretMigration = async () => {
  try {
    return await migratePlaintextSecrets({
      envPath: getDesktopSettingsPath(),
      legacyEnvPaths: [getLegacyDesktopSettingsPath()],
      allowLegacyImport: !existsSync(getDesktopSecretsPath()),
      store: settingsSecretStore,
      cipher: secretCipher,
      onLegacyScrubError: (_legacyPath, error) => console.error('Could not remove API keys from the legacy settings file.', describeErrorSafely(error)),
    });
  } catch (error) {
    console.error('Moving API keys to secure storage failed.', describeErrorSafely(error));
    return { state: 'failed' };
  }
};

const isMigrationIncomplete = (migration) => migration.state === 'pending' || migration.state === 'failed' || migration.state === 'deferred';

const loadStoredSecrets = async () => {
  try {
    const loaded = await settingsSecretStore.load();
    storedProfiles = loaded.profiles ?? {};
    return loaded;
  } catch (error) {
    console.error('Could not read securely stored API keys.', describeErrorSafely(error));
    return { values: {}, unreadableKeys: [], lockedKeys: [], storeReadFailed: true };
  }
};

const loadPackagedDesktopEnv = async () => {
  const envPath = getDesktopSettingsPath();
  await Promise.all([
    removeOrphanedSettingsTempFiles(envPath),
    removeOrphanedSettingsTempFiles(getLegacyDesktopSettingsPath()),
  ]);
  const migration = await runPlaintextSecretMigration();
  loadEnvFile(envPath);
  const { values, unreadableKeys, lockedKeys, storeReadFailed } = await loadStoredSecrets();
  restoreSecretValues(values);
  secretStorageState = createSecretStorageState({
    managed: true,
    encryptionAvailable: await secretCipher.isAvailable(),
    unreadableKeys,
    lockedKeys,
    storeReadFailed,
    migrationPending: isMigrationIncomplete(migration),
  });
};

const reloadDevProfiles = async () => {
  try {
    storedProfiles = readDevProfiles(await readDesktopSettingsFile(getDesktopSettingsPath()));
    secretStorageState.storeReadFailed = false;
  } catch {
    secretStorageState.storeReadFailed = true;
  }
};

const loadDesktopEnv = async () => {
  if (app.isPackaged) {
    await runDesktopSettingsMutation(loadPackagedDesktopEnv);
    return;
  }
  await reloadDevProfiles();
  loadEnvFile(resolve(repoRoot, '.env.local'));
  loadEnvFile(resolve(repoRoot, '.env'));
};

const getAvailablePort = (host) => new Promise((resolvePort, rejectPort) => {
  const server = createServer();
  server.unref();
  server.on('error', rejectPort);
  server.listen(0, host, () => {
    const address = server.address();
    server.close(() => {
      if (address && typeof address === 'object') {
        resolvePort(address.port);
        return;
      }
      rejectPort(new Error('Could not resolve an available local port'));
    });
  });
});

const getConfiguredOrAvailablePort = async (envKey, host) => {
  const configuredPort = Number(process.env[envKey]);
  return Number.isInteger(configuredPort) && configuredPort > 0
    ? configuredPort
    : getAvailablePort(host); // Packaged services avoid fixed localhost ports by default.
};

const waitForHealth = async (label, healthUrl, timeoutMs, signal) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    signal?.throwIfAborted();
    try {
      const response = await fetch(healthUrl, { signal });
      if (response.ok) {
        return;
      }
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error;
      // Retry until the backend binds or the timeout expires.
    }
    await delay(350, undefined, signal ? { signal } : undefined);
  }
  signal?.throwIfAborted();
  throw new Error(`${label} did not become healthy at ${healthUrl}`);
};

const getRendererRootDir = () => (
  app.isPackaged ? join(process.resourcesPath, 'web') : webDistDir
);

const getRendererUrl = () => {
  if (devRendererUrl) {
    return devRendererUrl; // Dev mode loads Vite for fast iteration.
  }
  const indexPath = join(getRendererRootDir(), 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error('Missing web build. Run `npm run build:web` before desktop production start.');
  }
  return pathToFileURL(indexPath).toString(); // Packaged mode can load built local assets.
};

const isAllowedNavigationUrl = (targetUrl) => {
  try {
    const parsedTargetUrl = new URL(targetUrl);
    if (devRendererUrl) {
      const parsedDevUrl = new URL(devRendererUrl);
      return parsedTargetUrl.origin === parsedDevUrl.origin; // Dev renderer trust is origin-based, not prefix-based.
    }
    return isFileUrlInsideDirectory(targetUrl, getRendererRootDir());
  } catch {
    return false; // Malformed URLs should never navigate the privileged window.
  }
};

const isExternalOpenUrl = (targetUrl) => {
  try {
    const parsedUrl = new URL(targetUrl);
    return parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:'; // Only normal browser links leave Electron.
  } catch {
    return false;
  }
};

const getSecureBackendModuleUrl = () => (
  app.isPackaged
    ? pathToFileURL(join(app.getAppPath(), 'generated/secure-backend/server.mjs')).toString()
    : pathToFileURL(resolve(repoRoot, 'packages/runtime/node/server.mjs')).toString()
);

const startSecureBackend = async (signal) => {
  signal?.throwIfAborted();
  const host = process.env.NODE_BACKEND_HOST?.trim() || '127.0.0.1';
  const port = await getConfiguredOrAvailablePort('NODE_BACKEND_PORT', host);
  signal?.throwIfAborted();
  const url = normalizeBaseUrl(`http://${host === '127.0.0.1' ? 'localhost' : host}:${port}`);
  setServiceStatus('secureBackend', { state: 'starting', url, mode: 'managed', urlSource: 'managed', authTokenActive: true });
  try {
    const { createSecureBackendServer } = await import(getSecureBackendModuleUrl());
    signal?.throwIfAborted();
    const env = {
      ...process.env,
      NODE_BACKEND_HOST: host,
      NODE_BACKEND_PORT: String(port),
      CANVA_BANANA_DESKTOP_AUTH_TOKEN: desktopAuthToken,
    };
    const server = createSecureBackendServer({
      env,
      fluxImageBatchDirectory: join(app.getPath('userData'), 'flux-image-batches'),
    });
    managedSecureBackendServer = server;
    managedSecureBackendShutdown = createBoundedHttpServerShutdown(server);
    await new Promise((resolveListen, rejectListen) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        server.off('error', onError);
        signal?.removeEventListener('abort', onAbort);
        callback(value);
      };
      const onError = error => finish(rejectListen, error);
      const onAbort = () => finish(rejectListen, signal.reason);
      server.once('error', onError);
      signal?.addEventListener('abort', onAbort, { once: true });
      server.listen(port, host, () => finish(resolveListen));
    });
    await waitForHealth('secure backend', `${url}/health`, 10000, signal);
    signal?.throwIfAborted();
    setServiceStatus('secureBackend', { state: 'ready', url, mode: 'managed', urlSource: 'managed', authTokenActive: true });
  } catch (error) {
    if (signal?.aborted) return url;
    setServiceStatus('secureBackend', {
      state: 'unavailable',
      url,
      mode: 'managed',
      urlSource: 'managed',
      authTokenActive: true,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return url;
};

const getPackagedPythonExecutablePath = () => join(
  process.resourcesPath,
  'python-backend',
  getPythonBackendExecutableName(),
);

const startPythonBackend = async (signal) => {
  signal?.throwIfAborted();
  const host = process.env.CANVA_BANANA_PYTHON_HOST?.trim() || '127.0.0.1';
  const port = await getConfiguredOrAvailablePort('CANVA_BANANA_PYTHON_PORT', host);
  signal?.throwIfAborted();
  const url = normalizeBaseUrl(`http://${host === '127.0.0.1' ? 'localhost' : host}:${port}`);
  const userDataDir = app.getPath('userData');
  const env = buildPythonBackendEnv({
    env: process.env,
    userDataDir,
    desktopAuthToken,
    host,
    port,
  });
  const command = app.isPackaged ? getPackagedPythonExecutablePath() : 'uv';
  const args = app.isPackaged
    ? []
    : [
        'run',
        '--project',
        resolve(repoRoot, 'packages/runtime/python'),
        'uvicorn',
        'uvpython_service.main:app',
        '--app-dir',
        resolve(repoRoot, 'packages/runtime/python/src'),
        '--host',
        host,
        '--port',
        String(port),
      ];
  setServiceStatus('pythonBackend', { state: 'starting', url });
  if (app.isPackaged && !existsSync(command)) {
    setServiceStatus('pythonBackend', { state: 'unavailable', url, error: `Missing executable at ${command}` });
    return url;
  }
  try {
    signal?.throwIfAborted();
    const child = spawn(command, args, {
      cwd: app.isPackaged ? userDataDir : repoRoot,
      env,
      stdio: app.isPackaged ? 'ignore' : 'inherit',
      windowsHide: true,
    });
    managedChildren.add(child);
    child.on('exit', code => {
      managedChildren.delete(child);
      if (serviceStatus.pythonBackend.state === 'ready') {
        setServiceStatus('pythonBackend', { state: 'unavailable', url, error: `Exited with code ${code ?? 'unknown'}` });
      }
    });
    child.on('error', error => {
      managedChildren.delete(child);
      setServiceStatus('pythonBackend', { state: 'unavailable', url, error: error.message });
    });
    await waitForHealth('python backend', `${url}/health`, app.isPackaged ? 45000 : 60000, signal);
    signal?.throwIfAborted();
    setServiceStatus('pythonBackend', { state: 'ready', url });
  } catch (error) {
    if (signal?.aborted) return url;
    setServiceStatus('pythonBackend', {
      state: 'unavailable',
      url,
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return url;
};

const startManagedServices = async (signal) => {
  signal?.throwIfAborted();
  if (devRendererUrl) {
    const secureBackendRuntime = resolveSecureBackendRuntime({
      isPackaged: app.isPackaged,
      hasDevRenderer: true,
      env: process.env,
      managedUrl: 'http://localhost:8787',
      desktopAuthToken,
    });
    setServiceStatus('secureBackend', {
      state: 'external',
      url: secureBackendRuntime.url,
      mode: secureBackendRuntime.mode,
      urlSource: secureBackendRuntime.urlSource,
      authTokenActive: secureBackendRuntime.authTokenActive,
    });
    setServiceStatus('pythonBackend', { state: 'external', url: normalizeBaseUrl(process.env.VOLCENGINE_API_BASE_URL || 'http://localhost:8000') });
    return {
      secureBackendUrl: secureBackendRuntime.url,
      pythonBackendUrl: normalizeBaseUrl(process.env.VOLCENGINE_API_BASE_URL || 'http://localhost:8000'),
      pythonBackendAuthOrigin: undefined,
    };
  }
  if (shouldUseExternalSecureBackend({ isPackaged: app.isPackaged, hasDevRenderer: false, env: process.env })) {
    const secureBackendRuntime = resolveSecureBackendRuntime({
      isPackaged: app.isPackaged,
      hasDevRenderer: false,
      env: process.env,
      managedUrl: 'http://localhost:8787',
      desktopAuthToken,
    });
    const pythonBackendUrl = await startPythonBackend(signal);
    setServiceStatus('secureBackend', {
      state: 'external',
      url: secureBackendRuntime.url,
      mode: secureBackendRuntime.mode,
      urlSource: secureBackendRuntime.urlSource,
      authTokenActive: secureBackendRuntime.authTokenActive,
    });
    return { secureBackendUrl: secureBackendRuntime.url, pythonBackendUrl, pythonBackendAuthOrigin: getUrlOrigin(pythonBackendUrl) };
  }
  const [secureBackendUrl, pythonBackendUrl] = await Promise.all([
    startSecureBackend(signal),
    startPythonBackend(signal),
  ]);
  return { secureBackendUrl, pythonBackendUrl, pythonBackendAuthOrigin: getUrlOrigin(pythonBackendUrl) };
};

const buildRuntimeConfig = ({ secureBackendUrl, pythonBackendUrl, pythonBackendAuthOrigin }) => {
  const secureBackendRuntime = resolveSecureBackendRuntime({
    isPackaged: app.isPackaged,
    hasDevRenderer: Boolean(devRendererUrl),
    env: process.env,
    managedUrl: secureBackendUrl,
    desktopAuthToken,
  });
  return {
    isDesktop: true,
    apiKey: process.env.GEMINI_API_KEY || process.env.API_KEY,
    geminiApiKey: process.env.GEMINI_API_KEY || process.env.API_KEY,
    secureBackendApiBaseUrl: secureBackendRuntime.url,
    secureBackendMode: secureBackendRuntime.mode,
    falApiUrl: process.env.FAL_API_URL,
    falModelId: process.env.FAL_MODEL_ID,
    secureBackendAuthToken: secureBackendRuntime.authToken,
    pythonBackendAuthToken: pythonBackendAuthOrigin ? desktopAuthToken : undefined,
    pythonBackendAuthOrigin,
    volcengineApiBaseUrl: normalizeBaseUrl(process.env.VOLCENGINE_API_BASE_URL || pythonBackendUrl),
    tokenHubSeedanceEnabled: process.env.TOKENHUB_VIDEO_ENABLED === undefined
      ? Boolean(process.env.TOKENHUB_API_KEY?.trim())
      : process.env.TOKENHUB_VIDEO_ENABLED === 'true',
    jimengApiBaseUrl: normalizeBaseUrl(process.env.JIMENG_API_BASE_URL || pythonBackendUrl),
  };
};

const buildRuntimeConfigLaunchArgument = () => ({
  isDesktop: runtimeConfig?.isDesktop,
  secureBackendApiBaseUrl: runtimeConfig?.secureBackendApiBaseUrl,
  secureBackendMode: runtimeConfig?.secureBackendMode,
  falApiUrl: runtimeConfig?.falApiUrl,
  falModelId: runtimeConfig?.falModelId,
  volcengineApiBaseUrl: runtimeConfig?.volcengineApiBaseUrl,
  tokenHubSeedanceEnabled: runtimeConfig?.tokenHubSeedanceEnabled,
  jimengApiBaseUrl: runtimeConfig?.jimengApiBaseUrl,
}); // Keep process arguments free of API keys and auth tokens.

const encodeRuntimeConfigArgument = () => {
  const encoded = Buffer.from(JSON.stringify(buildRuntimeConfigLaunchArgument()), 'utf8').toString('base64');
  return `--canva-banana-runtime-config=${encoded}`; // Preload uses this only as a non-secret fallback.
};

const waitForChildExit = (child) => new Promise(resolveExit => {
  let settled = false;
  const finish = () => {
    if (!settled) {
      settled = true;
      resolveExit();
    }
  };
  child.once('exit', finish);
  setTimeout(finish, 2500).unref();
});

const stopManagedServices = () => {
  if (managedServicesStopPromise) return managedServicesStopPromise;
  managedServicesStopPromise = (async () => {
    setServiceStatus('secureBackend', { state: 'stopping' });
    setServiceStatus('pythonBackend', { state: 'stopping' });
    const serviceStops = [];
    for (const child of managedChildren) {
      serviceStops.push(waitForChildExit(child));
      terminateProcessTree(child);
    }
    managedChildren.clear();
    const secureBackendShutdown = managedSecureBackendShutdown;
    managedSecureBackendServer = null;
    managedSecureBackendShutdown = null;
    if (secureBackendShutdown) {
      serviceStops.push(secureBackendShutdown()); // Graceful close becomes forced and bounded for hung requests.
    }
    await Promise.all(serviceStops);
    setServiceStatus('secureBackend', { state: 'stopped' });
    setServiceStatus('pythonBackend', { state: 'stopped' });
  })().finally(() => {
    managedServicesStopPromise = null;
  });
  return managedServicesStopPromise;
};

const restartManagedServices = async () => {
  const fileSettings = new Set(devFileSettings.filter(key => !devShellSettings.has(key)));
  if (fileSettings.size > 0) {
    for (const key of fileSettings) delete process.env[key];
    loadEnvFile(resolve(repoRoot, '.env.local'), fileSettings);
    loadEnvFile(resolve(repoRoot, '.env'), fileSettings);
  }
  const serviceUrls = await managedServiceLifecycle.restart();
  if (serviceUrls) {
    refreshRuntimeConfig(serviceUrls); // A shutdown-blocked restart must not replace the last runtime config.
  }
  return getServiceStatusSnapshot();
};

const managedServiceLifecycle = createManagedServiceLifecycle({
  start: startManagedServices,
  stop: stopManagedServices,
});

const focusMainWindowForMenuCommand = async () => {
  if (managedServiceLifecycle.isShutdownRequested() || !await desktopTrialGate.check()) return null;
  const targetWindow = await ensureMainWindow();
  if (managedServiceLifecycle.isShutdownRequested() || !await desktopTrialGate.check() || targetWindow.isDestroyed()) return null;
  if (targetWindow.isMinimized()) {
    targetWindow.restore(); // Native menu commands should work after the app is minimized.
  }
  targetWindow.show();
  targetWindow.focus();
  return targetWindow;
};

const sendFileMenuCommand = async (command) => {
  const targetWindow = await focusMainWindowForMenuCommand();
  if (!targetWindow) return;
  const send = () => {
    if (!targetWindow.isDestroyed() && !targetWindow.webContents.isDestroyed()) {
      targetWindow.webContents.send(fileMenuCommandChannel, command); // React owns the actual app behavior.
    }
  };
  if (targetWindow.webContents.isLoading()) {
    targetWindow.webContents.once('did-finish-load', () => setTimeout(send, 100).unref()); // Wait for preload subscriptions.
    return;
  }
  send();
};

const closeSnapshotFromMenu = (_item, focusedWindow, event) => {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoadingMainFrame()) return;
  if (event?.triggeredByAccelerator && focusedWindow !== mainWindow) return;
  void sendFileMenuCommand(FILE_MENU_COMMANDS.CLOSE_SNAPSHOT);
};

const updateFileMenuItems = () => {
  if (!isMac() && !nativeWindowsMenu) {
    return;
  }
  const menu = Menu.getApplicationMenu();
  const autosaveItem = menu?.getMenuItemById(APPLICATION_MENU_ITEM_IDS.AUTOSAVE);
  const zoomItem = menu?.getMenuItemById(APPLICATION_MENU_ITEM_IDS.ZOOM_LEVEL_BADGE);
  const fileNameItem = menu?.getMenuItemById(APPLICATION_MENU_ITEM_IDS.FILE_NAME);
  const trackpadModeItem = menu?.getMenuItemById(APPLICATION_MENU_ITEM_IDS.TRACKPAD_MODE);
  const soundCaptionsItem = menu?.getMenuItemById(APPLICATION_MENU_ITEM_IDS.SOUND_CAPTIONS);
  if (autosaveItem) {
    autosaveItem.checked = fileMenuState.autosaveEnabled;
  }
  if (zoomItem) {
    zoomItem.checked = fileMenuState.showZoomLevelBadge;
  }
  if (fileNameItem) {
    fileNameItem.checked = fileMenuState.showFileName;
  }
  if (trackpadModeItem) {
    trackpadModeItem.checked = fileMenuState.trackpadMode;
  }
  if (soundCaptionsItem) {
    soundCaptionsItem.checked = fileMenuState.soundCaptions;
  }
};

const sendChatHistoryCleared = (targetWindow, revision) => {
  if (targetWindow && !targetWindow.isDestroyed() && !targetWindow.webContents.isDestroyed()) {
    targetWindow.webContents.send(chatHistoryClearedChannel, { revision }); // Let the open panel drop its cached list immediately.
  }
};

const clearChatHistoryFromMenu = async () => {
  const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  const dialogOptions = {
    type: 'warning',
    buttons: [t('desktop.clearHistory'), t('common.cancel')],
    defaultId: 1,
    cancelId: 1,
    message: t('desktop.chatClearMessage'),
    detail: t('desktop.chatClearDetail'),
  };
  const { response } = targetWindow
    ? await dialog.showMessageBox(targetWindow, dialogOptions)
    : await dialog.showMessageBox(dialogOptions);
  if (response !== 0) {
    return; // Destructive action stays opt-in.
  }
  const { revision } = await chatHistoryStore.clear();
  sendChatHistoryCleared(targetWindow, revision);
};

const installApplicationMenu = () => {
  app.setAboutPanelOptions(buildAboutPanelOptions({ appName: app.name, version: app.getVersion(), appInfo: localization.appInfo, t }));
  const template = buildApplicationMenuTemplate({
    platform: process.platform,
    appName: app.name,
    fileMenuState,
    locale: appLocale,
    localeOptions: localization.localeOptions,
    t,
    handlers: {
      setLocale: locale => void changeAppLocale(locale),
      importSnapshot: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.IMPORT_SNAPSHOT),
      saveSnapshot: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.SAVE_SNAPSHOT),
      exportSnapshot: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.EXPORT_SNAPSHOT),
      closeSnapshot: closeSnapshotFromMenu,
      openBackups: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.OPEN_BACKUPS),
      toggleAutosave: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.TOGGLE_AUTOSAVE),
      toggleZoomLevelBadge: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.TOGGLE_ZOOM_LEVEL_BADGE),
      toggleFileName: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.TOGGLE_FILE_NAME),
      toggleTrackpadMode: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.TOGGLE_TRACKPAD_MODE),
      toggleSoundCaptions: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.TOGGLE_SOUND_CAPTIONS),
      openDebugLog: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.OPEN_DEBUG_LOG),
      openStorage: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.OPEN_STORAGE),
      openManageKeys: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.OPEN_MANAGE_KEYS),
      openChangeIcon: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.OPEN_CHANGE_ICON),
      openJimengCanvasSetup: () => void sendFileMenuCommand(FILE_MENU_COMMANDS.OPEN_JIMENG_CANVAS_SETUP),
      clearChatHistory: () => void clearChatHistoryFromMenu(),
    },
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template)); // Replace Electron's default with the QA key entry.
};

const changeAppLocale = locale => runLocaleMutation(async () => {
  if (locale === appLocale) return;
  try {
    await writeLocalePreference(getLocalePreferencePath(), locale);
    appLocale = locale;
    installApplicationMenu();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(localeChangeChannel, appLocale);
  } catch (error) {
    installApplicationMenu();
    console.error('Could not change the app language.', error);
    await dialog.showMessageBox({ type: 'error', message: t('desktop.languageSaveError') });
  }
});

const createMainWindow = async () => {
  const icon = nativeWindowsMenu ? await loadSavedWindowsIconImage() : null;
  const createdWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 720,
    title: 'The Institute',
    backgroundColor: '#1f2937',
    ...(isMac() ? {
      titleBarStyle: 'hidden',
      trafficLightPosition: { x: 18, y: 18 },
    } : {}),
    ...(isWindows() ? { autoHideMenuBar: !nativeWindowsMenu } : {}),
    ...(nativeWindowsMenu ? {
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#202020', symbolColor: '#f4f4f5', height: windowsTitleBarHeight },
    } : {}),
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      additionalArguments: [
        encodeRuntimeConfigArgument(),
        ...(nativeWindowsMenu ? ['--canva-banana-native-windows-menu'] : []),
      ],
    },
  });
  if (nativeWindowsMenu) createdWindow.setMenuBarVisibility(false);
  mainWindow = createdWindow;
  const rendererOwnerId = createdWindow.webContents.id;

  createdWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalOpenUrl(url)) {
      void shell.openExternal(url); // External auth/help links should leave the app sandbox.
    }
    return { action: 'deny' };
  });

  createdWindow.webContents.on('context-menu', (_event, params) => {
    if (!isTextEntryContextMenuTarget(params) || createdWindow.isDestroyed() || createdWindow.webContents.isDestroyed()) {
      return;
    }

    const template = buildPromptContextMenuTemplate(params, {
      t,
      replaceMisspelling: suggestion => {
        if (!createdWindow.isDestroyed() && !createdWindow.webContents.isDestroyed()) {
          createdWindow.webContents.replaceMisspelling(suggestion); // Chromium replaces the word selected by the native context-menu event.
        }
      },
      addWordToDictionary: word => {
        if (!createdWindow.isDestroyed() && !createdWindow.webContents.isDestroyed()) {
          createdWindow.webContents.session.addWordToSpellCheckerDictionary(word);
        }
      },
    });

    try {
      Menu.buildFromTemplate(template).popup({
        window: createdWindow,
        frame: params.frame,
        sourceType: params.menuSourceType,
        x: params.x,
        y: params.y,
      });
    } catch {
      // The originating frame can detach before the native menu opens.
    }
  });

  createdWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigationUrl(url)) {
      event.preventDefault(); // Prevent unexpected renderer-initiated top-level navigation.
    }
  });

  createdWindow.webContents.on('will-prevent-unload', leaveGuard.handleUnload);
  createdWindow.webContents.on('render-process-gone', () => {
    closeChatGPT();
    leaveGuard.reset();
    void releaseRendererSnapshotResources(rendererOwnerId); // A crash destroys the document that owns open snapshot resources.
  });
  createdWindow.webContents.on('did-navigate', () => {
    closeChatGPT();
    leaveGuard.reset();
    void releaseRendererSnapshotResources(rendererOwnerId); // A reload replaces the document and its resource closer list.
  });

  await createdWindow.loadURL(getRendererUrl());
  createdWindow.on('closed', () => {
    leaveGuard.reset();
    void releaseRendererSnapshotResources(rendererOwnerId); // A reopened window must not inherit resources from the old one.
    if (mainWindow === createdWindow) {
      closeChatGPT();
      mainWindow = null; // Avoid clearing a newer window if an older one closes late.
    }
  });
  return createdWindow;
};

const ensureMainWindow = async () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow; // Reuse the existing renderer instead of opening duplicates.
  }
  if (!mainWindowPromise) {
    mainWindowPromise = createMainWindow().finally(() => {
      mainWindowPromise = null; // Let a later reopen retry after success or failure.
    });
  }
  return mainWindowPromise;
};

const describeStaleReplacedFileFailure = (failure) => (
  failure.targetPath
    ? `Could not settle stale copies of ${failure.targetPath}${failure.stalePath ? ` (${failure.stalePath})` : ''}.`
    : `Could not check ${failure.directoryPath ?? 'the replace journal'} for stale copies.`
);

const logStaleReplacedFileFailures = (failures) => {
  failures.forEach(failure => console.error(describeStaleReplacedFileFailure(failure), failure.error));
};

const getStartupStaleFileDirectories = () => [
  ...new Set([app.getPath('userData'), dirname(getDesktopSettingsPath()), getSnapshotBackupDir()]),
];

const settleStaleReplacedFilesAtStartup = async () => {
  configureReplaceJournal(join(app.getPath('userData'), REPLACE_JOURNAL_FILE_NAME));
  logStaleReplacedFileFailures(await settleStartupStaleFiles(getStartupStaleFileDirectories()));
};

const desktopStorage = createDesktopStorage({
  root: app.getPath('userData'),
  session: () => session.defaultSession,
  coordinator: snapshotBackupCoordinator,
  backupDirectory: snapshotBackupDirName,
});

ipcMain.handle('canva-banana:storage', (event, action) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents
    || !event.senderFrame || event.senderFrame !== event.sender.mainFrame || !isAllowedNavigationUrl(event.senderFrame.url)) {
    throw new Error('Invalid sender');
  }
  return desktopStorage.manage(action);
});

const startDesktopApp = async () => {
  await settleStaleReplacedFilesAtStartup();
  localization = await import(app.isPackaged ? './generated/localization/index.mjs' : '../../packages/localization/index.mjs');
  appLocale = await readLocalePreference(getLocalePreferencePath(), localization.normalizeLocale);
  if (!await desktopTrialGate.initialize()) return;
  await loadDesktopEnv();
  await reconcileSnapshotBackupDirectory(getSnapshotBackupDir()).catch(error => console.error('Snapshot backup recovery failed.', error));
  await desktopStorage.cleanAtStartup().catch(error => console.warn('Temporary file cleanup failed.', error));
  await pruneSnapshotBackups({ safetyLimit: MAX_SNAPSHOT_SAFETY_BACKUP_COUNT, originalLimit: MAX_SNAPSHOT_ORIGINAL_BACKUP_COUNT }).catch(error => console.error('Snapshot backup pruning failed.', error));
  session.defaultSession.protocol.handle(SNAPSHOT_MEDIA_PROTOCOL, handleSnapshotMediaProtocolRequest);
  session.defaultSession.on('will-download', (_event, item, webContents) => {
    snapshotDownloadCoordinator.claim({
      url: item.getURL(),
      webContentsId: webContents.id,
      item,
    });
    attachBlobDownloadCompletionNotifier({ item, webContents, channel: canvasMediaDownloadFinishedChannel });
  }); // DownloadItem completion owns the terminal release for each source lease.
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    callback(webContents === mainWindow?.webContents && isAllowedAudioPermissionRequest(permission, details)); // Trust only the app window's microphone requests.
  });

  if (!nativeWindowsMenu) await applySavedDockIcon();
  if (!await desktopTrialGate.check()) return;
  const serviceUrls = await managedServiceLifecycle.start();
  if (!serviceUrls || managedServiceLifecycle.isShutdownRequested() || !await desktopTrialGate.check()) return;
  refreshRuntimeConfig(serviceUrls);
  installApplicationMenu();
  await ensureMainWindow();

  app.on('activate', () => {
    void (async () => {
      if (!await desktopTrialGate.check()) return;
      if (BrowserWindow.getAllWindows().length === 0) {
        await ensureMainWindow(); // macOS reopens a window after startup has initialized runtime config.
      }
    })();
  });
  powerMonitor.on('resume', () => void desktopTrialGate.check()); // Sleeping past the deadline must block before further use.
};

const focusMainWindowAfterStartup = async () => {
  await startupPromise;
  if (!await desktopTrialGate.check()) return null;
  return focusMainWindowForMenuCommand(); // Second launches wait for the initialized owner instance.
};

if (hasSingleInstanceLock) {
  app.on('second-instance', () => {
    void focusMainWindowAfterStartup(); // Bring the file-owning instance forward without racing startup.
  });

  startupPromise = app.whenReady().then(startDesktopApp);
}

ipcMain.on('canva-banana:get-runtime-config', event => {
  event.returnValue = runtimeConfig ?? {}; // Preload needs a synchronous snapshot during renderer startup.
});

ipcMain.handle('canva-banana:get-service-status', () => getServiceStatusSnapshot());
ipcMain.handle('canva-banana:get-locale', () => appLocale);
ipcMain.handle('canva-banana:set-locale', async (_event, locale) => {
  if (!localization.localeOptions.some(option => option.id === locale)) return false;
  await changeAppLocale(locale);
  return appLocale === locale;
});

const trackTitleBarMenuSelection = (source, markSelected) => {
  const menu = new Menu();
  for (const item of source.items) {
    const copy = new MenuItem({
      label: item.label,
      role: item.role ?? undefined,
      type: item.type,
      enabled: item.enabled,
      visible: item.visible,
      checked: item.checked,
      accelerator: item.accelerator ?? undefined,
      submenu: item.submenu ? trackTitleBarMenuSelection(item.submenu, markSelected) : undefined,
    });
    if (!item.submenu && item.type !== 'separator') {
      copy.click = (event, window, contents) => {
        markSelected();
        item.click(event, window, contents);
      };
    }
    menu.append(copy);
  }
  return menu;
};

ipcMain.handle('canva-banana:show-title-bar-menu', (event, menuId, x, overflowFrom, keyboard) => {
  const window = mainWindow;
  if (!nativeWindowsMenu || !window || window.isDestroyed() || event.sender !== window.webContents
    || !event.senderFrame || event.senderFrame !== event.sender.mainFrame || !isAllowedNavigationUrl(event.senderFrame.url)
    || !Number.isFinite(x)) return;
  const anchor = Math.round(x * window.webContents.getZoomFactor());
  if (anchor < 0 || anchor >= window.getContentBounds().width) return;
  const items = Menu.getApplicationMenu()?.items;
  if (!items) return;
  const { titleBarMenuIds } = localization;
  let submenu;
  if (menuId === 'more') {
    if (!Number.isInteger(overflowFrom) || overflowFrom < 0 || overflowFrom >= titleBarMenuIds.length) return;
    const overflowIds = titleBarMenuIds.slice(overflowFrom);
    submenu = Menu.buildFromTemplate(items
      .filter(item => overflowIds.includes(item.id) && item.submenu)
      .map(item => ({ label: item.label, submenu: item.submenu })));
  } else if (titleBarMenuIds.includes(menuId)) {
    submenu = items.find(item => item.id === menuId)?.submenu;
  }
  if (!submenu) return;
  let selected = false;
  const popup = keyboard === true ? trackTitleBarMenuSelection(submenu, () => { selected = true; }) : submenu;
  return new Promise(resolve => popup.popup({
    window,
    x: anchor,
    y: windowsTitleBarHeight,
    callback: () => setImmediate(() => resolve(keyboard === true && !selected)),
  }));
});

ipcMain.handle('canva-banana:file-menu-set-state', (event, nextState) => {
  fileMenuState = {
    autosaveEnabled: typeof nextState?.autosaveEnabled === 'boolean' ? nextState.autosaveEnabled : fileMenuState.autosaveEnabled,
    showZoomLevelBadge: typeof nextState?.showZoomLevelBadge === 'boolean' ? nextState.showZoomLevelBadge : fileMenuState.showZoomLevelBadge,
    showFileName: typeof nextState?.showFileName === 'boolean' ? nextState.showFileName : fileMenuState.showFileName,
    trackpadMode: typeof nextState?.trackpadMode === 'boolean' ? nextState.trackpadMode : fileMenuState.trackpadMode,
    soundCaptions: typeof nextState?.soundCaptions === 'boolean' ? nextState.soundCaptions : fileMenuState.soundCaptions,
  };
  updateFileMenuItems();
  return true;
});

let isSnapshotDialogOpen = false;

const showSnapshotDialogOnce = async (showDialog) => {
  if (isSnapshotDialogOpen) return { canceled: true, filePaths: [] };
  isSnapshotDialogOpen = true;
  try {
    return await showDialog();
  } finally {
    isSnapshotDialogOpen = false;
  }
};

ipcMain.handle('canva-banana:file-menu-open-snapshot', async (event) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const dialogOptions = {
    properties: ['openFile'],
    filters: [
      { name: t('desktop.snapshotFilter'), extensions: ['bcsnap', 'json'] },
    ],
  };
  const result = await showSnapshotDialogOnce(() => (targetWindow
    ? dialog.showOpenDialog(targetWindow, dialogOptions)
    : dialog.showOpenDialog(dialogOptions)));
  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }
  rendererResourceEpochs.assertCurrent(owner, 'Snapshot open dialog belongs to an inactive renderer document.');
  const filePath = result.filePaths[0];
  const source = await rememberSnapshotReadSource(filePath, owner);
  const autosaveEligible = isAutosaveEligibleSnapshotFileName(source.fileName)
    && await canReplaceSnapshotAutosaveTarget(filePath);
  const autosaveId = autosaveEligible ? rememberSnapshotAutosaveTarget(filePath) : undefined; // Read-only and legacy imports require export first.
  return { canceled: false, ...source, ...(autosaveId ? { autosaveId } : {}) };
});

ipcMain.handle('canva-banana:file-menu-reopen-snapshot', async (event, payload) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const autosaveId = typeof payload?.autosaveId === 'string' ? payload.autosaveId : '';
  const filePath = snapshotAutosaveTargets.get(autosaveId);
  if (!filePath) throw new Error('This snapshot file is no longer available. Import it again.');
  return { canceled: false, ...await rememberSnapshotReadSource(filePath, owner), autosaveId };
});

ipcMain.handle('canva-banana:canvas-agent-open-csv', async (event) => {
  const targetWindow = BrowserWindow.fromWebContents(event.sender);
  if (!targetWindow || targetWindow !== mainWindow) return { canceled: true };
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const result = await dialog.showOpenDialog(targetWindow, {
    properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }],
  });
  const filePath = result.filePaths[0];
  if (result.canceled || !filePath) return { canceled: true };
  if (!filePath.toLowerCase().endsWith('.csv')) throw new Error('The selected file must be a CSV.');
  const { sourceId, fileName, size, type } = await rememberSnapshotReadSource(filePath, owner, 'csv');
  return { canceled: false, sourceId, fileName, size, type };
});

ipcMain.handle('canva-banana:file-menu-begin-save-snapshot', async (event, payload) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const suggestedName = sanitizeSnapshotFileName(payload?.suggestedName);
  const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const dialogOptions = {
    defaultPath: join(app.getPath('documents'), suggestedName),
    filters: [{ name: t('desktop.snapshotFilter'), extensions: ['bcsnap'] }],
  };
  const result = await showSnapshotDialogOnce(() => (targetWindow
    ? dialog.showSaveDialog(targetWindow, dialogOptions)
    : dialog.showSaveDialog(dialogOptions)));
  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }
  const writeId = await beginSnapshotWriteSession({ targetPath: result.filePath, owner });
  return {
    canceled: false,
    fileName: basename(result.filePath),
    writeId,
    autosaveId: rememberSnapshotAutosaveTarget(result.filePath),
  };
});

ipcMain.handle('canva-banana:file-menu-begin-media-archive-write', async (event, payload) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const suggestedName = sanitizeMediaArchiveFileName(payload?.suggestedName);
  const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const dialogOptions = {
    defaultPath: join(app.getPath('documents'), suggestedName),
    filters: [{ name: t('desktop.mediaArchiveFilter'), extensions: ['zip'] }],
  };
  const result = targetWindow
    ? await dialog.showSaveDialog(targetWindow, dialogOptions)
    : await dialog.showSaveDialog(dialogOptions);
  if (result.canceled || !result.filePath) return { canceled: true };
  rendererResourceEpochs.assertCurrent(owner, 'Media archive save dialog belongs to an inactive renderer document.');
  const targetPath = result.filePath.toLowerCase().endsWith('.zip') ? result.filePath : `${result.filePath}.zip`;
  const session = await mediaArchiveWriteController.begin({ targetPath, owner });
  return { canceled: false, ...session };
});

ipcMain.handle('canva-banana:file-menu-begin-autosave-snapshot', async (event, payload) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const autosaveId = typeof payload?.autosaveId === 'string' ? payload.autosaveId : '';
  const filePath = snapshotAutosaveTargets.get(autosaveId);
  if (!filePath) {
    throw new Error('Snapshot autosave target is no longer available. Export the snapshot again.');
  }
  const writeId = await beginSnapshotWriteSession({ targetPath: filePath, owner });
  return { writeId, fileName: basename(filePath) };
});

ipcMain.handle('canva-banana:file-menu-begin-backup-snapshot', async (event, payload) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const summary = normalizeBackupSummary(payload);
  const targetPath = getSnapshotBackupDataPath(summary.id);
  const releaseBackupLease = await snapshotBackupCoordinator.acquire(); // Own backup state for the complete streamed write session.
  let bytesReserved = false;
  try {
    await reserveSnapshotBackupBytes(summary);
    bytesReserved = true;
    const writeId = await beginSnapshotWriteSession({
      targetPath,
      owner,
      backupSummary: summary,
      maxBytes: summary.size,
      backupReservedBytes: summary.size,
      releaseBackupLease,
    });
    return { writeId, fileName: summary.fileName };
  } catch (error) {
    if (bytesReserved) {
      releaseSnapshotBackupBytes(summary.size);
    }
    releaseBackupLease();
    throw error;
  }
});

ipcMain.handle('canva-banana:file-menu-write-snapshot-chunk', async (event, payload) => (
  writeSnapshotSessionChunk({
    writeId: payload?.writeId,
    data: payload?.data,
    owner: rendererResourceEpochs.capture(event.sender.id),
  })
));

ipcMain.handle('canva-banana:file-menu-finish-snapshot-write', async (event, payload) => (
  finishSnapshotWriteSession(payload?.writeId, rendererResourceEpochs.capture(event.sender.id))
));

ipcMain.handle('canva-banana:file-menu-abort-snapshot-write', async (event, payload) => (
  abortSnapshotWriteSession(payload?.writeId, rendererResourceEpochs.capture(event.sender.id))
));

ipcMain.handle('canva-banana:file-menu-write-media-archive-chunk', async (event, payload) => (
  mediaArchiveWriteController.write({
    writeId: payload?.writeId,
    data: payload?.data,
    owner: rendererResourceEpochs.capture(event.sender.id),
  })
));

ipcMain.handle('canva-banana:file-menu-finish-media-archive-write', async (event, payload) => (
  mediaArchiveWriteController.finish(payload?.writeId, rendererResourceEpochs.capture(event.sender.id))
));

ipcMain.handle('canva-banana:file-menu-abort-media-archive-write', async (event, payload) => (
  mediaArchiveWriteController.abort(payload?.writeId, rendererResourceEpochs.capture(event.sender.id))
));

ipcMain.handle('canva-banana:file-menu-read-snapshot-range', async (event, payload) => (
  readSnapshotSourceRange({
    sourceId: payload?.sourceId,
    offset: payload?.offset,
    length: payload?.length,
    owner: rendererResourceEpochs.capture(event.sender.id),
  })
));

ipcMain.handle('canva-banana:file-menu-get-snapshot-media-url', async (event, payload) => {
  getSnapshotReadSource(payload?.sourceId, rendererResourceEpochs.capture(event.sender.id));
  return getSnapshotMediaProtocolUrl(payload); // Issue URLs only for sources owned by this renderer document.
});

ipcMain.handle('canva-banana:file-menu-download-snapshot-media', (event, payload) => {
  const requestUrl = assertNonEmptyString(payload?.url, 'Snapshot media download URL is invalid.');
  const media = parseSnapshotMediaProtocolUrl(requestUrl);
  if (!media.downloadFileName) {
    throw new Error('Snapshot media download filename is invalid.');
  }
  const source = getSnapshotReadSource(media.sourceId, rendererResourceEpochs.capture(event.sender.id));
  if (media.offset + media.length > source.size) {
    throw new Error('Snapshot media range is invalid.');
  }
  const releaseSource = source.closeLease.acquire();
  let reservation;
  try {
    reservation = snapshotDownloadCoordinator.reserve({
      requestUrl,
      sourceId: media.sourceId,
      offset: media.offset,
      length: media.length,
      webContentsId: event.sender.id,
      releaseSource,
    });
    event.sender.downloadURL(reservation.url);
  } catch (error) {
    if (reservation) {
      snapshotDownloadCoordinator.release(reservation.token);
    } else {
      releaseSource();
    }
    throw error;
  }
  return { started: true };
}); // Main validates the retained source capability before Chromium streams it to disk.

ipcMain.handle('canva-banana:file-menu-retain-snapshot-read', (event, payload) => (
  retainSnapshotReadSource(payload?.sourceId, rendererResourceEpochs.capture(event.sender.id))
));

ipcMain.handle('canva-banana:file-menu-close-snapshot-read', (event, payload) => (
  closeSnapshotReadSource(payload?.sourceId, rendererResourceEpochs.capture(event.sender.id))
));

ipcMain.handle('canva-banana:file-menu-list-snapshot-backups', () => listSnapshotBackupSummaries());

ipcMain.handle('canva-banana:file-menu-open-backup-snapshot', async (event, payload) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const id = assertSnapshotSessionId(payload?.id, 'Backup id is invalid.');
  return openSnapshotBackupSource({
    coordinator: snapshotBackupCoordinator,
    openSource: async () => {
      let source;
      try {
        source = await rememberSnapshotReadSource(getSnapshotBackupDataPath(id), owner); // The open handle pins this committed backup version.
        const summaries = await listSnapshotBackupSummariesUnlocked();
        const summary = summaries.find(item => item.id === id);
        return {
          ...source,
          fileName: summary?.fileName ?? source.fileName,
        };
      } catch (error) {
        if (source) {
          await closeSnapshotReadSource(source.sourceId, owner); // Do not leak a handle when summary lookup fails.
        }
        throw error;
      }
    },
  }); // Large imports keep reading in chunks from the pinned handle without holding the backup lease.
});

ipcMain.handle('canva-banana:file-menu-delete-backup-snapshot', async (event, payload) => {
  return deleteSnapshotBackup(payload?.id, payload?.expected);
});

ipcMain.handle('canva-banana:load-chat-history', () => chatHistoryStore.read());

ipcMain.handle('canva-banana:save-chat-history', async (event, snapshot) => {
  return chatHistoryStore.save(snapshot ?? { revision: -1, conversations: [], folders: [] });
});

ipcMain.on('canva-banana:set-node-runs', (_event, isRunning) => leaveGuard.setRunning(isRunning));

ipcMain.handle('canva-banana:is-leaving', () => leaveGuard.isLeaving());

ipcMain.handle('canva-banana:load-node-templates', () => nodeTemplateStore.load());

ipcMain.handle('canva-banana:save-node-templates', (_event, payload) => nodeTemplateStore.save(payload));

ipcMain.handle('canva-banana:auto-download-choose-folder', () => autoDownloadFolders.choose());

ipcMain.handle('canva-banana:auto-download-check-folder', (_event, payload) => autoDownloadFolders.check(payload?.folderId));

ipcMain.handle('canva-banana:auto-download-begin-write', async (event, payload) => {
  const owner = rendererResourceEpochs.capture(event.sender.id);
  const fileName = cleanAutoDownloadFileName(payload?.fileName);
  const { status, path } = await autoDownloadFolders.locate(payload?.folderId);
  if (status !== 'ready') return { status };
  const { writeId } = await mediaArchiveWriteController.begin({ targetPath: join(path, fileName), owner, claimTarget: claimFreeFile });
  return { status, writeId };
});

const closeChatGPT = registerChatGPT({
  ipcMain, shell, getWindow: () => mainWindow, getModuleUrl: getSecureBackendModuleUrl,
  getOptions: () => ({
    appName: localization.appInfo.name,
    storage: createChatGPTStorage(join(app.getPath('userData'), 'chatgpt.enc'), secretCipher),
    returnText: () => t('chatGPT.callback'),
  }),
});
app.on('will-quit', closeChatGPT);

ipcMain.handle('canva-banana:get-settings-status', () => buildSettingsStatus());

ipcMain.handle('canva-banana:clipboard-write-text', (_event, text) => writeClipboardText(clipboard, text));

ipcMain.handle('canva-banana:app-icon-get-state', () => buildCurrentAppIconState());

ipcMain.handle('canva-banana:app-icon-set-selected', async (event, iconId) => {
  const selectedIconId = assertKnownAppIconId(iconId);
  const nextImage = loadAppIconImage(selectedIconId);
  await writeSelectedAppIconId(getAppIconPath(), selectedIconId);
  if (nativeWindowsMenu) {
    const targetWindow = BrowserWindow.fromWebContents(event.sender);
    if (nextImage && targetWindow && !targetWindow.isDestroyed()) targetWindow.setIcon(nextImage);
  } else {
    applyDockIconImage(nextImage);
  }
  return buildCurrentAppIconState();
});

const changeSettings = createSettingsChange({
  leaveGuard,
  getStatus: () => buildSettingsStatus(),
  reload: sender => {
    const targetWindow = BrowserWindow.fromWebContents(sender);
    setTimeout(() => targetWindow?.webContents.reload(), 150).unref();
  },
});

ipcMain.handle('canva-banana:restart-services', event => changeSettings(event.sender, async () => {
  const wasTokenHubEnabled = runtimeConfig?.tokenHubSeedanceEnabled;
  await runSettingsMutationThenRestart(app.isPackaged ? reloadStoredSecrets : reloadDevProfiles);
  return wasTokenHubEnabled !== runtimeConfig?.tokenHubSeedanceEnabled;
}));

const readEnvFileForUpdate = async (envPath) => {
  const failures = await settleTargetStaleFiles(envPath);
  const failure = failures.find(item => !item.directoryMissing);
  if (failure) {
    throw new Error('Could not recover the desktop settings file.', { cause: failure.error });
  }
  return readDesktopSettingsFile(envPath);
};

const writeEnvFileWithoutKeys = async (envPath, keys, { ensureFile = false } = {}) => {
  const content = await readEnvFileForUpdate(envPath);
  const nextContent = clearDesktopSettingLines(content, keys);
  if (nextContent !== content || (ensureFile && !existsSync(envPath))) {
    await writeDesktopSettingsFileAtomic(envPath, nextContent);
    return content;
  }
  return null;
};

const deleteClearedKeysFromEnv = (keys) => {
  for (const key of keys) {
    if (DESKTOP_SETTING_KEYS.includes(key) && !devShellSettings.has(key)) {
      delete process.env[key];
    }
  }
};

const cleanUpClearedSecretCopies = async (keys) => {
  const legacyPath = getLegacyDesktopSettingsPath();
  const results = await Promise.allSettled([
    discardStaleSettingsCopies(getDesktopSettingsPath()),
    writeEnvFileWithoutKeys(legacyPath, keys).then(() => discardStaleSettingsCopies(legacyPath)),
  ]);
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('Could not remove old API key copies.', describeErrorSafely(result.reason));
    }
    if (result.status === 'rejected' || result.value.length > 0) {
      secretStorageState = withMigrationPending(secretStorageState, true);
    }
  }
};

const runSettingsMutationThenRestart = async (mutation) => {
  const result = await runDesktopSettingsMutation(mutation);
  await restartManagedServices();
  return result;
};

const saveSettingsToEnvFile = async (plainUpdates, clears, changes = []) => {
  const content = await readEnvFileForUpdate(getDesktopSettingsPath());
  let plan;
  if (changes.length) {
    const defaults = await readDesktopSettingsFile(resolve(repoRoot, '.env'));
    plan = planDevProfiles(content, changes, extractPlaintextSecrets(defaults).secrets, shellSecrets);
  }
  const updates = { ...plan?.updates, ...plainUpdates };
  const updated = updateDesktopSettingLines(clearDesktopSettingLines(content, clears), updates);
  const nextContent = plan ? writeDevProfiles(updated, plan.profiles) : updated;
  await writeDesktopSettingsFileAtomic(getDesktopSettingsPath(), nextContent);
  if (plan) storedProfiles = plan.profiles;
  deleteClearedKeysFromEnv(clears);
  for (const [key, value] of Object.entries(updates)) {
    if (!devShellSettings.has(key)) process.env[key] = value;
  }
};

const persistSecretUpdates = async (changes) => {
  try {
    await settingsSecretStore.apply(changes);
    return true;
  } catch (error) {
    if (error instanceof SecretStoreReadError) {
      secretStorageState = { ...secretStorageState, storeReadFailed: true };
      return false;
    }
    if (error instanceof SecretStorageUnavailableError) {
      return false;
    }
    throw error;
  }
};

const reloadStoredSecrets = async ({ force = false } = {}) => {
  if (!force && !secretStorageState.lockedKeys.length && !secretStorageState.unreadableKeys.length && !secretStorageState.storeReadFailed) {
    return;
  }
  const { values, unreadableKeys, lockedKeys, storeReadFailed } = await loadStoredSecrets();
  restoreSecretValues(values);
  const encryptionAvailable = await secretCipher.isAvailable();
  secretStorageState = withReloadedSecrets({ ...secretStorageState, encryptionAvailable }, { unreadableKeys, lockedKeys, storeReadFailed, recoveredKeys: Object.keys(values) });
};

const retryPlaintextSecretMigration = async () => {
  const wasPending = secretStorageState.migrationPending;
  const migration = await runPlaintextSecretMigration();
  secretStorageState = withMigrationPending(secretStorageState, isMigrationIncomplete(migration));
  if (migration.state === 'deferred') {
    throw new Error('Could not read and migrate the existing desktop settings. Try again when the legacy settings file is accessible.');
  }
  if (wasPending || migration.state === 'migrated') {
    loadEnvFile(getDesktopSettingsPath());
    await reloadStoredSecrets({ force: true });
  }
};

const saveProfiles = async (profiles, hasRemovals) => {
  const values = profileValues(profiles);
  const keys = Object.keys(values);
  if (!keys.length) return true;
  const clears = keys.filter(key => !values[key]);
  const envPath = getDesktopSettingsPath();
  if (secretStorageState.migrationPending) {
    const pending = readDevProfiles(await readEnvFileForUpdate(envPath));
    if (Object.keys(profiles).some(service => Object.hasOwn(pending, service))) {
      throw new Error('Finish migration before changing these saved keys.');
    }
  }
  const previous = clears.length ? await writeEnvFileWithoutKeys(envPath, clears, { ensureFile: true }) : null;
  let persisted = false;
  try {
    const { secrets } = extractPlaintextSecrets(await readEnvFileForUpdate(envPath));
    persisted = !keys.some(key => Object.hasOwn(secrets, key)) && await persistSecretUpdates({ profiles });
  } finally {
    if (!persisted && previous !== null) await writeDesktopSettingsFileAtomic(envPath, previous);
  }
  if (!persisted) {
    if (hasRemovals) throw new Error('Could not remove stored keys.');
    secretStorageState.encryptionAvailable = await secretCipher.isAvailable();
    return false;
  }
  storedProfiles = mergeProfiles(storedProfiles, profiles);
  secretStorageState = withSavedSecrets(secretStorageState, keys, { persisted, encryptionAvailable: true });
  if (clears.length) await cleanUpClearedSecretCopies(clears);
  return true;
};

const saveSecretUpdates = async ({ profiles, sessions, hasRemovals }) => {
  const persisted = await saveProfiles(profiles, hasRemovals);
  const changes = { ...profiles, ...sessions };
  sessionProfiles = mergeProfiles(sessionProfiles, persisted ? sessions : changes);
  Object.assign(process.env, profileValues(changes));
  const ended = Object.fromEntries(Object.entries(sessions).filter(([, group]) => !group));
  if (Object.keys(ended).length) {
    deleteClearedKeysFromEnv(Object.keys(profileValues(ended)));
    await reloadStoredSecrets({ force: true });
  }
};

const saveDesktopSettings = async (payload) => {
  const { plainUpdates, secretUpdates } = splitDesktopSettingUpdates(payload);
  if (Object.keys(secretUpdates).length) throw new Error('Credential updates require a key profile.');
  const changes = payload.keyChanges ?? [];
  const clears = Array.isArray(payload.clearFields) ? payload.clearFields : [];
  const plainClears = clears.filter(key => NON_SECRET_DESKTOP_SETTING_KEYS.includes(key));
  const hasSecretUpdates = changes.length > 0;
  const hasPlainUpdates = Object.keys(plainUpdates).length > 0 || plainClears.length > 0;
  if (!app.isPackaged) return saveSettingsToEnvFile(plainUpdates, plainClears, changes);
  if (secretStorageState.migrationPending || hasSecretUpdates) {
    await retryPlaintextSecretMigration();
    await reloadStoredSecrets();
  }
  const plan = planKeyChanges(currentKeyGroups(), changes);
  let secretFailure;
  try {
    if (hasSecretUpdates) await saveSecretUpdates(plan);
  } catch (error) {
    if (!hasPlainUpdates) {
      throw error;
    }
    secretFailure = error;
  }
  if (hasPlainUpdates) {
    try {
      await saveSettingsToEnvFile(plainUpdates, plainClears);
    } catch (error) {
      if (secretFailure) {
        throw new AggregateError([secretFailure, error], 'Could not save API keys or other desktop settings.');
      }
      if (!hasSecretUpdates) {
        throw error;
      }
      console.error('Could not save non-secret desktop settings.', describeErrorSafely(error));
      return 'API keys were applied. The other settings could not be saved.';
    }
  }
  if (secretFailure) {
    console.error('Could not save desktop API keys.', describeErrorSafely(secretFailure));
    return 'Other desktop settings were applied. The API keys could not be saved.';
  }
};

ipcMain.handle('canva-banana:save-settings', (event, payload) => changeSettings(event.sender, async () => {
  const updates = payload && typeof payload === 'object' ? payload : {};
  const warning = await runSettingsMutationThenRestart(() => saveDesktopSettings(updates));
  const targetWindow = BrowserWindow.fromWebContents(event.sender);
  if (warning && targetWindow && !targetWindow.isDestroyed()) {
    await dialog.showMessageBox(targetWindow, { type: 'warning', message: warning });
  }
  return true;
}));

app.on('window-all-closed', () => {
  if (!isMac()) {
    app.quit();
  }
});

const cleanupBeforeQuit = async () => {
  desktopTrialGate.stop();
  snapshotDownloadCoordinator.cancelAll(); // Quit interrupts downloads so deferred source closure cannot stall shutdown.
  const results = await Promise.allSettled([
    desktopTrialGate.flush(),
    managedServiceLifecycle.shutdown(),
    abortAllSnapshotWriteSessions(),
    mediaArchiveWriteController.shutdown(),
    closeAllSnapshotReadSources(),
  ]); // Electron does not await asynchronous event listeners, so the barrier owns this promise.
  results.forEach(result => {
    if (result.status === 'rejected') {
      console.error('App shutdown cleanup failed.', result.reason);
    }
  });
};

app.on('before-quit', leaveGuard.handleQuit(createAppQuitBarrier({
  cleanup: cleanupBeforeQuit,
  quit: () => app.quit(),
})));
