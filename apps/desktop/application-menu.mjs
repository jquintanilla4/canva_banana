import { isMac, isWindows } from './platform.mjs';

export const FILE_MENU_COMMANDS = Object.freeze({
  IMPORT_SNAPSHOT: 'importSnapshot',
  SAVE_SNAPSHOT: 'saveSnapshot',
  EXPORT_SNAPSHOT: 'exportSnapshot',
  CLOSE_SNAPSHOT: 'closeSnapshot',
  OPEN_BACKUPS: 'openBackups',
  TOGGLE_AUTOSAVE: 'toggleAutosave',
  TOGGLE_ZOOM_LEVEL_BADGE: 'toggleZoomLevelBadge',
  TOGGLE_FILE_NAME: 'toggleFileName',
  TOGGLE_TRACKPAD_MODE: 'toggleTrackpadMode',
  TOGGLE_SOUND_CAPTIONS: 'toggleSoundCaptions',
  OPEN_DEBUG_LOG: 'openDebugLog',
  OPEN_STORAGE: 'openStorage',
  OPEN_MANAGE_KEYS: 'openManageKeys',
  OPEN_CHANGE_ICON: 'openChangeIcon',
  OPEN_JIMENG_CANVAS_SETUP: 'openJimengCanvasSetup',
});

export const APPLICATION_MENU_ITEM_IDS = Object.freeze({
  AUTOSAVE: 'canva-banana-file-autosave',
  ZOOM_LEVEL_BADGE: 'canva-banana-file-zoom-level-badge',
  FILE_NAME: 'canva-banana-view-file-name',
  TRACKPAD_MODE: 'canva-banana-view-trackpad-mode',
  SOUND_CAPTIONS: 'canva-banana-view-sound-captions',
});

const buildHistoryMenu = (handlers, t) => ({
  id: 'history',
  label: t('menu.history'),
  submenu: [
    { label: `${t('menu.clearChat')}...`, click: handlers.clearChatHistory },
  ],
});

const buildViewRoles = t => [
  { role: 'reload', label: t('menu.reload') },
  { role: 'forceReload', label: t('menu.forceReload') },
  { role: 'toggleDevTools', label: t('menu.devTools') },
  { type: 'separator' },
  { role: 'resetZoom', label: t('menu.resetZoom') },
  { role: 'zoomIn', label: t('menu.zoomIn') },
  { role: 'zoomOut', label: t('menu.zoomOut') },
  { type: 'separator' },
  { role: 'togglefullscreen', label: t('menu.fullscreen') },
];

const buildSnapshotFileItems = ({ fileMenuState, handlers, t }) => [
  { label: `${t('menu.importSnapshot')}...`, accelerator: 'CmdOrCtrl+O', click: handlers.importSnapshot },
  { label: t('menu.save'), accelerator: 'CmdOrCtrl+S', click: handlers.saveSnapshot },
  { label: `${t('menu.exportSnapshot')}...`, accelerator: 'CmdOrCtrl+Shift+S', click: handlers.exportSnapshot },
  { label: t('menu.closeSnapshot'), accelerator: 'CmdOrCtrl+W', click: handlers.closeSnapshot },
  { label: `${t('menu.backups')}...`, click: handlers.openBackups },
  { type: 'separator' },
  {
    id: APPLICATION_MENU_ITEM_IDS.AUTOSAVE,
    label: t('menu.autosave'),
    type: 'checkbox',
    checked: fileMenuState.autosaveEnabled,
    click: handlers.toggleAutosave,
  },
  { type: 'separator' },
  { label: t('menu.debugLog'), click: handlers.openDebugLog },
  { label: `${t('menu.jimeng')}...`, click: handlers.openJimengCanvasSetup },
];

const buildViewMenu = ({ fileMenuState, handlers, t, locale, localeOptions, includeDisplayControls = true }) => ({
  id: 'view',
  label: t('menu.view'),
  submenu: [
    ...(includeDisplayControls ? [
      {
        id: APPLICATION_MENU_ITEM_IDS.FILE_NAME,
        label: t('menu.showFileName'),
        type: 'checkbox',
        checked: fileMenuState.showFileName,
        click: handlers.toggleFileName,
      },
      {
        id: APPLICATION_MENU_ITEM_IDS.ZOOM_LEVEL_BADGE,
        label: t('menu.showZoom'),
        type: 'checkbox',
        checked: fileMenuState.showZoomLevelBadge,
        click: handlers.toggleZoomLevelBadge,
      },
      {
        id: APPLICATION_MENU_ITEM_IDS.TRACKPAD_MODE,
        label: t('menu.trackpad'),
        type: 'checkbox',
        checked: fileMenuState.trackpadMode,
        click: handlers.toggleTrackpadMode,
      },
      {
        id: APPLICATION_MENU_ITEM_IDS.SOUND_CAPTIONS,
        label: t('menu.soundCaptions'),
        type: 'checkbox',
        checked: fileMenuState.soundCaptions,
        click: handlers.toggleSoundCaptions,
      },
    ] : []),
    {
      id: 'language',
      label: t('menu.language'),
      submenu: localeOptions.map(({ id, name }) => ({
        id: `language-${id}`,
        label: name,
        type: 'radio',
        checked: locale === id,
        click: () => handlers.setLocale(id),
      })),
    },
    { type: 'separator' },
    ...buildViewRoles(t),
  ],
});

const buildEditMenu = (t, mac) => ({
  id: 'edit',
  role: 'editMenu',
  label: t('menu.edit'),
  submenu: [
    { role: 'undo', label: t('menu.undo') },
    { role: 'redo', label: t('menu.redo') },
    { type: 'separator' },
    { role: 'cut', label: t('menu.cut') },
    { role: 'copy', label: t('menu.copy') },
    { role: 'paste', label: t('menu.paste') },
    ...(mac ? [{ role: 'pasteAndMatchStyle', label: t('menu.pasteMatchStyle') }] : []),
    { role: 'delete', label: t('menu.delete') },
    { type: 'separator' },
    { role: 'selectAll', label: t('menu.selectAll') },
    ...(mac ? [{ type: 'separator' }, {
      label: t('menu.speech'),
      submenu: [
        { role: 'startSpeaking', label: t('menu.startSpeaking') },
        { role: 'stopSpeaking', label: t('menu.stopSpeaking') },
      ],
    }] : []),
  ],
});

const buildWindowMenu = (t, mac) => ({
  id: 'window',
  role: 'windowMenu',
  label: t('menu.window'),
  submenu: [
    { role: 'minimize', label: t('menu.minimize') },
    { role: 'zoom', label: t('menu.zoomWindow') },
    ...(mac ? [{ type: 'separator' }, { role: 'front', label: t('menu.front') }] : [{ role: 'close', label: t('menu.close'), accelerator: 'CmdOrCtrl+Shift+W' }]),
  ],
});

const buildStandardApplicationMenuTemplate = ({ appName, handlers, nativeWindowsMenu, t, ...options }) => [
  {
    id: 'file',
    label: t('menu.file'),
    submenu: [
      ...(nativeWindowsMenu ? [...buildSnapshotFileItems({ ...options, handlers, t }), { type: 'separator' }] : []),
      { role: 'quit', label: t('menu.exit') },
    ],
  },
  buildEditMenu(t, false),
  buildViewMenu({ ...options, handlers, t, includeDisplayControls: nativeWindowsMenu }),
  buildHistoryMenu(handlers, t),
  buildWindowMenu(t, false),
  ...(nativeWindowsMenu ? [{
    id: 'help',
    label: t('menu.help'),
    submenu: [
      { label: `${t('menu.manageKeys')}...`, click: handlers.openManageKeys },
      { label: `${t('menu.storage')}...`, click: handlers.openStorage },
      { label: `${t('menu.changeIcon')}...`, click: handlers.openChangeIcon },
      { type: 'separator' },
      { role: 'about', label: t('menu.about', { app: appName }) },
    ],
  }] : []),
];

const buildMacApplicationMenuTemplate = ({
  appName,
  handlers,
  t,
  ...options
}) => [
  {
    label: appName,
    submenu: [
      { role: 'about', label: t('menu.about', { app: appName }) },
      { type: 'separator' },
      { label: `${t('menu.manageKeys')}...`, click: handlers.openManageKeys },
      { label: `${t('menu.storage')}...`, click: handlers.openStorage },
      { label: `${t('menu.changeIcon')}...`, click: handlers.openChangeIcon },
      { type: 'separator' },
      { role: 'services', label: t('menu.services') },
      { type: 'separator' },
      { role: 'hide', label: t('menu.hide', { app: appName }) },
      { role: 'hideOthers', label: t('menu.hideOthers') },
      { role: 'unhide', label: t('menu.unhide') },
      { type: 'separator' },
      { role: 'quit', label: t('menu.quit', { app: appName }) },
    ],
  },
  { id: 'file', label: t('menu.file'), submenu: buildSnapshotFileItems({ ...options, handlers, t }) },
  buildEditMenu(t, true),
  buildViewMenu({ ...options, handlers, t }),
  buildHistoryMenu(handlers, t),
  buildWindowMenu(t, true),
];

export const buildApplicationMenuTemplate = ({ platform = 'darwin', ...options }) => (
  isMac(platform)
    ? buildMacApplicationMenuTemplate(options)
    : buildStandardApplicationMenuTemplate({ ...options, nativeWindowsMenu: isWindows(platform) })
);
