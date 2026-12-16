import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getWorkspaceRoot, getWorkspaceSize, workspaceStorageKey } from '../services/runtimeConfig';
import { getSidePanelWidthPx, SIDE_PANEL_EDGE_INSET_REM } from '../utils/floatingPanelLayout';
import { getRootFontSizePx } from '../utils/uiScale';
import {
  DEFAULT_SPLIT_RATIO,
  clampSplitRatio,
  resolveWorkspaceLayout,
  type MapState,
  type WorkspaceLayout,
  type WorkspaceMode,
  type WorkspacePane,
} from '../utils/workspaceLayout';

const STORAGE_KEY = 'workspace-view-v1';

type StoredView = { mode: WorkspaceMode; splitRatio: number; showSettings: boolean; map?: MapState };
type SidePanes = { chatOpen: boolean; notesOpen: boolean };
type WorkspaceViewArgs = SidePanes & { presentation: boolean };
type WorkspaceFocus = { itemId: string; token: number };
type WorkspaceViewState = StoredView & { activePane: WorkspacePane; focus: WorkspaceFocus | null; focusCount: number };

export type WorkspaceView = {
  preferredMode: WorkspaceMode;
  layout: WorkspaceLayout;
  availableWidth: number;
  splitRatio: number;
  activePane: WorkspacePane;
  focus: WorkspaceFocus | null;
  showSettings: boolean;
  map: MapState;
  setShowSettings: (isShown: boolean) => void;
  setMap: (map: MapState) => void;
  setMode: (mode: WorkspaceMode) => void;
  setSplitRatio: (ratio: number) => void;
  setActivePane: (pane: WorkspacePane) => void;
  openNodes: () => void;
  focusItem: (itemId: string) => void;
  clearFocus: () => void;
};

const DEFAULT_VIEW: StoredView = { mode: 'canvas', splitRatio: DEFAULT_SPLIT_RATIO, showSettings: true };

const readMap = (value: unknown): MapState | undefined => {
  if (value === 'open') return 'open';
  return value === 'off' || value === 'minimized' ? 'off' : undefined;
};

const isWorkspaceMode = (value: unknown): value is WorkspaceMode => value === 'canvas' || value === 'split' || value === 'nodes';

const parseStoredView = (value: unknown): StoredView => {
  if (typeof value !== 'object' || value === null) return DEFAULT_VIEW;
  const { mode, splitRatio, showSettings, map, mapOpen } = value as Partial<Record<keyof StoredView | 'mapOpen', unknown>>;
  return {
    mode: isWorkspaceMode(mode) ? mode : DEFAULT_VIEW.mode,
    splitRatio: typeof splitRatio === 'number' && splitRatio > 0 && splitRatio < 1 ? splitRatio : DEFAULT_VIEW.splitRatio,
    showSettings: showSettings !== false,
    map: readMap(map ?? (mapOpen === false ? 'off' : undefined)),
  };
};

const readStoredView = (): StoredView => {
  try {
    return parseStoredView(JSON.parse(window.localStorage.getItem(workspaceStorageKey(STORAGE_KEY)) ?? 'null'));
  } catch {
    return DEFAULT_VIEW;
  }
};

const storeView = ({ mode, splitRatio, showSettings, map }: StoredView): void => {
  try {
    window.localStorage.setItem(workspaceStorageKey(STORAGE_KEY), JSON.stringify({ mode, splitRatio, showSettings, map }));
  } catch {
    return;
  }
};

const MIN_MAP_PANE_WIDTH = 900;

const readWorkspaceWidth = (): number => getWorkspaceSize().width || window.innerWidth;

const subscribeToWorkspaceWidth = (listener: () => void): (() => void) => {
  window.addEventListener('resize', listener);
  const root = getWorkspaceRoot();
  const observer = root && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(listener) : null;
  if (root) observer?.observe(root);
  return () => {
    window.removeEventListener('resize', listener);
    observer?.disconnect();
  };
};

const ignoreWorkspaceWidth = (): (() => void) => () => {};

const getSidePaneInset = (): number => getSidePanelWidthPx(window.innerWidth) + SIDE_PANEL_EDGE_INSET_REM * getRootFontSizePx();

const measureLayout = (input: WorkspaceViewArgs & { width: number; preferredMode: WorkspaceMode; activePane: WorkspacePane }): WorkspaceLayout => {
  const paneInset = input.chatOpen || input.notesOpen ? getSidePaneInset() : 0;
  return resolveWorkspaceLayout({ ...input, chatWidth: paneInset, notesWidth: paneInset });
};

export const readSplitAvailable = (panes: SidePanes): boolean => measureLayout({
  ...panes, presentation: false, width: readWorkspaceWidth(), preferredMode: 'split', activePane: 'canvas',
}).splitAvailable;

export const useSplitAvailable = ({ chatOpen, notesOpen, watching }: SidePanes & { watching: boolean }): boolean => (
  useSyncExternalStore(watching ? subscribeToWorkspaceWidth : ignoreWorkspaceWidth, () => readSplitAvailable({ chatOpen, notesOpen }))
);

export function useWorkspaceView({ chatOpen, notesOpen, presentation }: WorkspaceViewArgs): WorkspaceView {
  const [state, setState] = useState<WorkspaceViewState>(() => {
    const stored = readStoredView();
    return { ...stored, activePane: stored.mode === 'nodes' ? 'nodes' : 'canvas', focus: null, focusCount: 0 };
  });
  const isCanvasOnly = state.mode === 'canvas' || presentation;
  const width = useSyncExternalStore(
    isCanvasOnly ? ignoreWorkspaceWidth : subscribeToWorkspaceWidth,
    isCanvasOnly ? () => 0 : readWorkspaceWidth,
  );
  const layout = useMemo(() => measureLayout({
    width, chatOpen, notesOpen, presentation, preferredMode: state.mode, activePane: state.activePane,
  }), [chatOpen, notesOpen, presentation, state.activePane, state.mode, width]);
  const availableWidth = Math.max(0, width - layout.insetLeft - layout.insetRight);

  const { mode: preferredMode, splitRatio: preferredRatio, showSettings, map: chosenMap } = state;
  useEffect(
    () => storeView({ mode: preferredMode, splitRatio: preferredRatio, showSettings, map: chosenMap }),
    [chosenMap, preferredMode, preferredRatio, showSettings],
  );

  const setMode = useCallback((mode: WorkspaceMode) => {
    setState(current => ({
      ...current, mode, activePane: mode === 'split' ? current.activePane : mode, focus: mode === 'canvas' ? null : current.focus,
    }));
  }, []);
  const setSplitRatio = useCallback((splitRatio: number) => {
    setState(current => (current.splitRatio === splitRatio ? current : { ...current, splitRatio }));
  }, []);
  const setActivePane = useCallback((activePane: WorkspacePane) => {
    setState(current => (current.activePane === activePane ? current : { ...current, activePane }));
  }, []);
  const openNodes = useCallback(() => {
    setState(current => ({ ...current, mode: current.mode === 'canvas' ? 'nodes' : current.mode, activePane: 'nodes' }));
  }, []);
  const focusItem = useCallback((itemId: string) => {
    setState(current => {
      const token = current.focusCount + 1;
      return { ...current, mode: current.mode === 'nodes' ? 'nodes' : 'split', activePane: 'nodes', focus: { itemId, token }, focusCount: token };
    });
  }, []);
  const clearFocus = useCallback(() => {
    setState(current => (current.focus ? { ...current, focus: null } : current));
  }, []);

  const setShowSettings = useCallback((isShown: boolean) => {
    setState(current => (current.showSettings === isShown ? current : { ...current, showSettings: isShown }));
  }, []);
  const setMap = useCallback((map: MapState) => {
    setState(current => (current.map === map ? current : { ...current, map }));
  }, []);
  const splitRatio = layout.effectiveMode === 'split' ? clampSplitRatio(state.splitRatio, availableWidth) : state.splitRatio;
  const nodePaneWidth = layout.effectiveMode === 'split' ? availableWidth * (1 - splitRatio) : availableWidth;

  return {
    showSettings,
    map: chosenMap ?? (layout.effectiveMode !== 'canvas' && nodePaneWidth >= MIN_MAP_PANE_WIDTH ? 'open' : 'off'),
    setShowSettings,
    setMap,
    preferredMode: state.mode,
    layout,
    availableWidth,
    splitRatio,
    activePane: layout.effectiveMode === 'split' ? state.activePane : layout.effectiveMode,
    focus: state.focus,
    setMode,
    setSplitRatio,
    setActivePane,
    openNodes,
    focusItem,
    clearFocus,
  };
}
