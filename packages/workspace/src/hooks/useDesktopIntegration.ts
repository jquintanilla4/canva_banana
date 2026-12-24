import { getDesktopBridge } from '../services/runtimeConfig';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import {
  type DesktopFileMenuCommand,
  type DesktopSettingsStatus,
  type RuntimeConfig,
} from '../services/runtimeConfig';
import { FLOATING_EDGE_CONTROL_SIDE_OFFSET } from '../utils/promptBarFooterLayout';
import type { AppBlockingOverlay } from './useBlockingOverlays';

const shouldAutoOpenDesktopOnboarding = (status: DesktopSettingsStatus): boolean =>
  status.isPackaged && status.fields.FAL_API_KEY?.present !== true; // Startup onboarding only requires the Fal key.

type DesktopMenuCommandHandlers = {
  importSnapshot: () => void;
  saveSnapshot: () => Promise<void>;
  exportSnapshot: () => Promise<void>;
  closeSnapshot: () => Promise<void>;
  openBackups: () => void;
  toggleAutosave: () => void;
  toggleZoomLevelBadge: () => void;
  toggleFileName: () => void;
  toggleTrackpadMode: () => void;
  toggleSoundCaptions: () => void;
  openDebugLog: () => void;
  openJimengCanvasSetup: () => void;
};

type DesktopFileMenuState = {
  autosaveEnabled: boolean;
  showZoomLevelBadge: boolean;
  showFileName: boolean;
  trackpadMode: boolean;
  soundCaptions: boolean;
};

type UseDesktopIntegrationArgs = {
  runtimeConfig: RuntimeConfig;
  standalone?: boolean;
  setDesktopSettingsMode: (mode: 'onboarding' | 'manage') => void;
  setIsDesktopSettingsOpen: (open: boolean) => void;
  openAppOwnedBlockingOverlay: (overlay: AppBlockingOverlay) => void;
  menuCommands: DesktopMenuCommandHandlers;
  fileMenuState: DesktopFileMenuState;
};

// Electron-only integration: desktop settings status, native file-menu commands,
// startup onboarding, and macOS window-chrome layout. Safe no-op in the browser.
export function useDesktopIntegration({
  runtimeConfig,
  standalone = true,
  setDesktopSettingsMode,
  setIsDesktopSettingsOpen,
  openAppOwnedBlockingOverlay,
  menuCommands,
  fileMenuState,
}: UseDesktopIntegrationArgs) {
  const {
    importSnapshot,
    saveSnapshot,
    exportSnapshot,
    closeSnapshot,
    openBackups,
    toggleAutosave,
    toggleZoomLevelBadge,
    toggleFileName,
    toggleTrackpadMode,
    toggleSoundCaptions,
    openDebugLog,
    openJimengCanvasSetup,
  } = menuCommands;
  const { autosaveEnabled, showZoomLevelBadge, showFileName, trackpadMode, soundCaptions } = fileMenuState;

  const [desktopSettingsStatus, setDesktopSettingsStatus] = useState<DesktopSettingsStatus | null>(null);
  const hasDesktopSettingsBridge = typeof window !== 'undefined' && Boolean(getDesktopBridge()?.getSettingsStatus);
  const hasDesktopAppIconBridge = typeof window !== 'undefined' && Boolean(getDesktopBridge()?.appIcon?.getState);

  const refreshDesktopSettingsStatus = useCallback(async () => {
    const nextStatus = await getDesktopBridge()?.getSettingsStatus?.();
    if (nextStatus) {
      setDesktopSettingsStatus(nextStatus);
    }
    return nextStatus ?? null;
  }, []);

  const openDesktopSettings = useCallback(() => {
    setDesktopSettingsMode('manage');
    openAppOwnedBlockingOverlay('desktopSettings');
    void refreshDesktopSettingsStatus();
  }, [openAppOwnedBlockingOverlay, refreshDesktopSettingsStatus, setDesktopSettingsMode]);

  const openDesktopAppIcon = useCallback(() => {
    if (hasDesktopAppIconBridge) {
      openAppOwnedBlockingOverlay('desktopAppIcon');
    }
  }, [hasDesktopAppIconBridge, openAppOwnedBlockingOverlay]);

  useEffect(() => {
    return getDesktopBridge()?.onOpenManageKeys?.(openDesktopSettings);
  }, [openDesktopSettings]);

  useEffect(() => {
    if (!hasDesktopSettingsBridge) {
      return;
    }
    let cancelled = false;
    getDesktopBridge()?.getSettingsStatus?.().then(status => {
      if (!status || cancelled) {
        return;
      }
      setDesktopSettingsStatus(status);
      const needsOnboarding = shouldAutoOpenDesktopOnboarding(status);
      if (needsOnboarding || status.secretStorage?.sessionOnlyKeys?.length) {
        setDesktopSettingsMode(needsOnboarding ? 'onboarding' : 'manage');
        setIsDesktopSettingsOpen(true);
      }
    }).catch(err => {
      console.error('Failed to load desktop settings status:', err);
    });
    return () => {
      cancelled = true;
    };
  }, [hasDesktopSettingsBridge, setDesktopSettingsMode, setIsDesktopSettingsOpen]);

  const isMacDesktop = standalone && runtimeConfig.isDesktop && typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);
  const fileMenuBridge = getDesktopBridge()?.fileMenu;
  const isWindowsNativeMenu = standalone && runtimeConfig.isDesktop && fileMenuBridge?.isNativeWindowsMenu === true && typeof fileMenuBridge.onCommand === 'function';
  const usesNativeFileMenu = isMacDesktop || isWindowsNativeMenu;
  const hasNativeFileMenuBridge = usesNativeFileMenu && typeof fileMenuBridge?.onCommand === 'function';
  const leadingRailJustificationClass = isMacDesktop ? 'justify-center' : 'justify-start'; // Center the macOS filename without moving the cross-platform menu.
  const topControlRailStyle: CSSProperties = isMacDesktop
    ? { paddingLeft: '86px', paddingRight: FLOATING_EDGE_CONTROL_SIDE_OFFSET }
    : { paddingInline: FLOATING_EDGE_CONTROL_SIDE_OFFSET }; // Shift controls away from macOS traffic lights.
  const windowDragRegionStyle = { WebkitAppRegion: 'drag' } as CSSProperties; // Electron-only CSS for hidden titlebar dragging.

  useEffect(() => {
    if (!hasNativeFileMenuBridge) {
      return;
    }
    return getDesktopBridge()?.fileMenu?.onCommand?.((command: DesktopFileMenuCommand) => {
      switch (command) {
        case 'importSnapshot':
          importSnapshot();
          break;
        case 'saveSnapshot':
          void saveSnapshot();
          break;
        case 'exportSnapshot':
          void exportSnapshot();
          break;
        case 'closeSnapshot':
          void closeSnapshot();
          break;
        case 'openBackups':
          openBackups();
          break;
        case 'toggleAutosave':
          toggleAutosave();
          break;
        case 'toggleZoomLevelBadge':
          toggleZoomLevelBadge();
          break;
        case 'toggleFileName':
          toggleFileName();
          break;
        case 'toggleTrackpadMode':
          toggleTrackpadMode();
          break;
        case 'toggleSoundCaptions':
          toggleSoundCaptions();
          break;
        case 'openDebugLog':
          openDebugLog();
          break;
        case 'openStorage':
          openAppOwnedBlockingOverlay('storage');
          break;
        case 'openManageKeys':
          openDesktopSettings();
          break;
        case 'openChangeIcon':
          openDesktopAppIcon();
          break;
        case 'openJimengCanvasSetup':
          openJimengCanvasSetup();
          break;
        default: {
          const exhaustiveCommand: never = command;
          return exhaustiveCommand;
        }
      }
    });
  }, [
    closeSnapshot,
    exportSnapshot,
    importSnapshot,
    saveSnapshot,
    toggleAutosave,
    toggleZoomLevelBadge,
    hasNativeFileMenuBridge,
    openJimengCanvasSetup,
    openBackups,
    openAppOwnedBlockingOverlay,
    openDesktopAppIcon,
    openDebugLog,
    openDesktopSettings,
    toggleFileName,
    toggleTrackpadMode,
    toggleSoundCaptions,
  ]);

  useEffect(() => {
    if (!hasNativeFileMenuBridge) {
      return;
    }
    void getDesktopBridge()?.fileMenu?.setState?.({
      autosaveEnabled,
      showZoomLevelBadge,
      showFileName,
      trackpadMode,
      soundCaptions,
    });
  }, [autosaveEnabled, hasNativeFileMenuBridge, showFileName, showZoomLevelBadge, soundCaptions, trackpadMode]);

  return {
    desktopSettingsStatus,
    setDesktopSettingsStatus,
    hasDesktopSettingsBridge,
    hasDesktopAppIconBridge,
    openDesktopSettings,
    openDesktopAppIcon,
    isMacDesktop,
    usesNativeFileMenu,
    showTitleBarMenu: isWindowsNativeMenu ? fileMenuBridge.showTitleBarMenu : undefined,
    leadingRailJustificationClass,
    topControlRailStyle,
    windowDragRegionStyle,
  };
}
