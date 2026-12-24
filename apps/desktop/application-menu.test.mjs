import { describe, expect, it, vi } from 'vitest';
import { APPLICATION_MENU_ITEM_IDS, buildApplicationMenuTemplate as buildTemplate } from './application-menu.mjs';
import { formatMessage, localeOptions } from '../../packages/localization/index.mjs';

const buildApplicationMenuTemplate = ({ locale = 'en', ...options }) => buildTemplate({
  ...options,
  locale,
  localeOptions,
  t: (key, values) => formatMessage(locale, key, values),
});

const buildHandlers = () => ({
  importSnapshot: vi.fn(),
  saveSnapshot: vi.fn(),
  exportSnapshot: vi.fn(),
  closeSnapshot: vi.fn(),
  openBackups: vi.fn(),
  toggleAutosave: vi.fn(),
  toggleZoomLevelBadge: vi.fn(),
  toggleFileName: vi.fn(),
  toggleTrackpadMode: vi.fn(),
  toggleSoundCaptions: vi.fn(),
  openDebugLog: vi.fn(),
  openManageKeys: vi.fn(),
  openStorage: vi.fn(),
  openChangeIcon: vi.fn(),
  openJimengCanvasSetup: vi.fn(),
  clearChatHistory: vi.fn(),
  setLocale: vi.fn(),
});

describe('application menu template', () => {
  it('orders History after View and before Window', () => {
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: {
        autosaveEnabled: true,
        showZoomLevelBadge: true,
        showFileName: true,
        trackpadMode: false,
      },
      handlers: buildHandlers(),
    });

    expect(template.map(item => item.label ?? item.role)).toEqual([
      'The Institute',
      'File',
      'Edit',
      'View',
      'History',
      'Window',
    ]);
  });

  it('keeps snapshot actions under File', () => {
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: {
        autosaveEnabled: true,
        showZoomLevelBadge: true,
        showFileName: true,
        trackpadMode: false,
      },
      handlers: buildHandlers(),
    });

    const fileMenu = template.find(item => item.label === 'File');
    const labels = fileMenu.submenu.filter(item => item.label).map(item => item.label);

    expect(labels).toEqual([
      'Import Snapshot...',
      'Save',
      'Export Snapshot...',
      'Close Snapshot',
      'Backups...',
      'Autosave',
      'Debug Log',
      'Jimeng Canvas Setup...',
    ]);
  });

  it('places Manage Keys under the app menu', () => {
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: {
        autosaveEnabled: true,
        showZoomLevelBadge: true,
        showFileName: true,
        trackpadMode: false,
      },
      handlers: buildHandlers(),
    });

    const appMenu = template.find(item => item.label === 'The Institute');
    const labels = appMenu.submenu.filter(item => item.label).map(item => item.label);

    expect(labels).toContain('Manage Keys...');
    expect(labels).toContain('Storage...');
    expect(labels).toContain('Change Icon...');
    expect(labels).not.toContain('Clear Chat History...');
  });

  it('starts the Mac app menu with the standard About item', () => {
    const template = buildApplicationMenuTemplate({ appName: 'The Institute', fileMenuState: {}, handlers: buildHandlers() });

    expect(template[0].submenu[0]).toEqual({ role: 'about', label: 'About The Institute' });
  });

  it('ends the Windows Help menu with the standard About item', () => {
    const template = buildApplicationMenuTemplate({ platform: 'win32', appName: 'The Institute', fileMenuState: {}, handlers: buildHandlers() });

    expect(template.at(-1).submenu.at(-1)).toEqual({ role: 'about', label: 'About The Institute' });
  });

  it('wires Change Icon to its app menu handler', () => {
    const handlers = buildHandlers();
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: {
        autosaveEnabled: true,
        showZoomLevelBadge: true,
        showFileName: true,
        trackpadMode: false,
      },
      handlers,
    });

    const appMenu = template.find(item => item.label === 'The Institute');
    const changeIconItem = appMenu.submenu.find(item => item.label === 'Change Icon...');

    changeIconItem.click();

    expect(handlers.openChangeIcon).toHaveBeenCalledTimes(1);
  });

  it('places clearing actions under History', () => {
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: {
        autosaveEnabled: true,
        showZoomLevelBadge: true,
        showFileName: true,
        trackpadMode: false,
      },
      handlers: buildHandlers(),
    });

    const historyMenu = template.find(item => item.label === 'History');
    const labels = historyMenu.submenu.filter(item => item.label).map(item => item.label);

    expect(labels).toEqual([
      'Clear Chat History...',
    ]);
  });

  it('reflects checkbox state in native menu items', () => {
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: {
        autosaveEnabled: false,
        showZoomLevelBadge: true,
        showFileName: false,
        trackpadMode: true,
        soundCaptions: true,
      },
      handlers: buildHandlers(),
    });

    const fileMenu = template.find(item => item.label === 'File');
    const viewMenu = template.find(item => item.label === 'View');
    const autosaveItem = fileMenu.submenu.find(item => item.id === APPLICATION_MENU_ITEM_IDS.AUTOSAVE);
    const zoomItem = viewMenu.submenu.find(item => item.id === APPLICATION_MENU_ITEM_IDS.ZOOM_LEVEL_BADGE);
    const fileNameItem = viewMenu.submenu.find(item => item.id === APPLICATION_MENU_ITEM_IDS.FILE_NAME);
    const trackpadModeItem = viewMenu.submenu.find(item => item.id === APPLICATION_MENU_ITEM_IDS.TRACKPAD_MODE);

    expect(autosaveItem.checked).toBe(false);
    expect(zoomItem.checked).toBe(true);
    expect(fileNameItem.checked).toBe(false);
    expect(trackpadModeItem.checked).toBe(true);
    const soundCaptionsItem = viewMenu.submenu.find(item => item.id === APPLICATION_MENU_ITEM_IDS.SOUND_CAPTIONS);
    expect(soundCaptionsItem).toMatchObject({ label: 'Sound Captions', type: 'checkbox', checked: true });
  });

  it('opens Jimeng Canvas setup from the File menu', () => {
    const handlers = buildHandlers();
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: { autosaveEnabled: true, showZoomLevelBadge: true, showFileName: true, trackpadMode: false },
      handlers,
    });
    const fileMenu = template.find(item => item.label === 'File');
    fileMenu.submenu.find(item => item.label === 'Jimeng Canvas Setup...').click();
    expect(handlers.openJimengCanvasSetup).toHaveBeenCalledOnce();
  });

  it('wires Trackpad Mode to its View menu handler', () => {
    const handlers = buildHandlers();
    const template = buildApplicationMenuTemplate({
      appName: 'The Institute',
      fileMenuState: {
        autosaveEnabled: true,
        showZoomLevelBadge: true,
        showFileName: true,
        trackpadMode: false,
      },
      handlers,
    });
    const viewMenu = template.find(item => item.label === 'View');
    const trackpadModeItem = viewMenu.submenu.find(item => item.id === APPLICATION_MENU_ITEM_IDS.TRACKPAD_MODE);

    trackpadModeItem.click();

    expect(handlers.toggleTrackpadMode).toHaveBeenCalledTimes(1);
  });
});

describe('Windows and Linux application menu template', () => {
  const buildStandardTemplate = (platform, handlers = buildHandlers()) => buildApplicationMenuTemplate({
    platform,
    appName: 'The Institute',
    fileMenuState: {
      autosaveEnabled: true,
      showZoomLevelBadge: true,
      showFileName: true,
      trackpadMode: false,
    },
    handlers,
  });

  it('keeps the standard menu on linux', () => {
    expect(buildStandardTemplate('linux').map(item => item.label ?? item.role)).toEqual([
      'File',
      'Edit',
      'View',
      'History',
      'Window',
    ]);
  });

  it('keeps snapshot actions in the in-app file menu on linux', () => {
    const fileMenu = buildStandardTemplate('linux').find(item => item.label === 'File');

    expect(fileMenu.submenu).toEqual([{ role: 'quit', label: 'Exit' }]);
  });

  it.each(['win32', 'linux'])('omits macOS-only roles on %s', (platform) => {
    const items = buildStandardTemplate(platform).flatMap(item => [item, ...(item.submenu ?? [])]);

    expect(items.some(item => ['services', 'hide', 'hideOthers', 'unhide'].includes(item.role))).toBe(false);
  });

  it('omits native checkbox items on linux', () => {
    const items = buildStandardTemplate('linux').flatMap(item => [item, ...(item.submenu ?? [])]);

    expect(items.some(item => item.type === 'checkbox')).toBe(false);
  });

  it('wires the native File, View, and Help menus on win32', () => {
    const handlers = buildHandlers();
    const template = buildStandardTemplate('win32', handlers);
    expect(template.map(item => item.label ?? item.role)).toEqual(['File', 'Edit', 'View', 'History', 'Window', 'Help']);
    const commands = [
      ['File', 'Import Snapshot...', 'importSnapshot'],
      ['File', 'Save', 'saveSnapshot'],
      ['File', 'Export Snapshot...', 'exportSnapshot'],
      ['File', 'Close Snapshot', 'closeSnapshot'],
      ['File', 'Backups...', 'openBackups'],
      ['File', 'Autosave', 'toggleAutosave', true],
      ['File', 'Debug Log', 'openDebugLog'],
      ['File', 'Jimeng Canvas Setup...', 'openJimengCanvasSetup'],
      ['View', 'Show File Name', 'toggleFileName', true],
      ['View', 'Display Zoom Level', 'toggleZoomLevelBadge', true],
      ['View', 'Trackpad Mode', 'toggleTrackpadMode', false],
      ['Help', 'Manage Keys...', 'openManageKeys'],
      ['Help', 'Storage...', 'openStorage'],
      ['Help', 'Change Icon...', 'openChangeIcon'],
    ];
    for (const [menu, label, command, checked] of commands) {
      const item = template.find(entry => entry.label === menu).submenu.find(entry => entry.label === label);
      if (checked !== undefined) expect(item).toMatchObject({ type: 'checkbox', checked });
      item.click();
      expect(handlers[command]).toHaveBeenCalledOnce();
    }
  });

  it('keeps Clear Chat History reachable from the History menu', () => {
    const handlers = buildHandlers();
    const historyMenu = buildStandardTemplate('win32', handlers).find(item => item.label === 'History');

    historyMenu.submenu.find(item => item.label === 'Clear Chat History...').click();

    expect(handlers.clearChatHistory).toHaveBeenCalledTimes(1);
  });

  it('includes reload, developer tools, zoom, and full screen roles under View', () => {
    const viewMenu = buildStandardTemplate('win32').find(item => item.label === 'View');

    expect(viewMenu.submenu.filter(item => item.role).map(item => item.role)).toEqual([
      'reload',
      'forceReload',
      'toggleDevTools',
      'resetZoom',
      'zoomIn',
      'zoomOut',
      'togglefullscreen',
    ]);
  });
});

const collectAccelerators = platform => buildApplicationMenuTemplate({
  platform, appName: 'The Institute', fileMenuState: {}, handlers: buildHandlers(),
}).flatMap(item => item.submenu ?? []).filter(item => item.accelerator).map(item => [item.label, item.accelerator]);

const SNAPSHOT_ACCELERATORS = [
  ['Import Snapshot...', 'CmdOrCtrl+O'],
  ['Save', 'CmdOrCtrl+S'],
  ['Export Snapshot...', 'CmdOrCtrl+Shift+S'],
  ['Close Snapshot', 'CmdOrCtrl+W'],
];

it.each([
  ['darwin', SNAPSHOT_ACCELERATORS],
  ['win32', [...SNAPSHOT_ACCELERATORS, ['Close', 'CmdOrCtrl+Shift+W']]],
  ['linux', [['Close', 'CmdOrCtrl+Shift+W']]],
])('gives each snapshot command one shortcut on %s and never closes the window with it', (platform, expected) => {
  expect(collectAccelerators(platform)).toEqual(expected);
});

it.each(['win32', 'darwin', 'linux'])('keeps language choices reachable in the translated %s View menu', platform => {
  const handlers = buildHandlers();
  const template = buildApplicationMenuTemplate({
    platform,
    appName: 'The Institute',
    fileMenuState: {},
    handlers,
    locale: 'ja',
  });
  const view = template.find(item => item.id === 'view');
  expect(view.label).toBe('表示');
  const language = view.submenu.find(item => item.id === 'language');
  expect(language.label).toBe('言語');
  expect(language.submenu.map(item => [item.label, item.type, item.checked])).toEqual([
    ['English', 'radio', false],
    ['日本語', 'radio', true],
    ['简体中文', 'radio', false],
    ['한국어', 'radio', false],
  ]);
  language.submenu[2].click();
  expect(handlers.setLocale).toHaveBeenCalledWith('zh-CN');
  language.submenu[3].click();
  expect(handlers.setLocale).toHaveBeenCalledWith('ko-KR');
});
