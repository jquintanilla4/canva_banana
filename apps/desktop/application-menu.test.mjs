import { describe, expect, it, vi } from 'vitest';
import { APPLICATION_MENU_ITEM_IDS, buildApplicationMenuTemplate } from './application-menu.mjs';

const buildHandlers = () => ({
  importSnapshot: vi.fn(),
  exportSnapshot: vi.fn(),
  openBackups: vi.fn(),
  toggleAutosave: vi.fn(),
  toggleZoomLevelBadge: vi.fn(),
  toggleFileName: vi.fn(),
  toggleTrackpadMode: vi.fn(),
  openDebugLog: vi.fn(),
  openManageKeys: vi.fn(),
  openChangeIcon: vi.fn(),
  openJimengCanvasSetup: vi.fn(),
  clearChatHistory: vi.fn(),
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
      'editMenu',
      'View',
      'History',
      'windowMenu',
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
      'Export Snapshot...',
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
    expect(labels).toContain('Change Icon...');
    expect(labels).not.toContain('Clear Chat History...');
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

  it.each(['win32', 'linux'])('uses a menu bar without the macOS app menu on %s', (platform) => {
    expect(buildStandardTemplate(platform).map(item => item.label ?? item.role)).toEqual([
      'File',
      'editMenu',
      'View',
      'History',
      'windowMenu',
    ]);
  });

  it('keeps snapshot actions in the in-app file menu instead of duplicating them', () => {
    const fileMenu = buildStandardTemplate('win32').find(item => item.label === 'File');

    expect(fileMenu.submenu).toEqual([{ role: 'quit', label: 'Exit' }]);
  });

  it('omits macOS-only roles and native checkbox items', () => {
    const template = buildStandardTemplate('win32');
    const items = template.flatMap(item => [item, ...(item.submenu ?? [])]);

    expect(items.some(item => ['services', 'hide', 'hideOthers', 'unhide'].includes(item.role))).toBe(false);
    expect(items.some(item => item.type === 'checkbox')).toBe(false);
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
