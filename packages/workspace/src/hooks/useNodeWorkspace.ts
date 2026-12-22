import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MutableRefObject, type RefObject } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import type { NodeSelectionActions } from '../components/app/NodeToolbar';
import type { NodeViewApi, NodeViewProps } from '../components/nodes/NodeView';
import type { NodeSettingsScratchHandle } from '../components/nodes/NodeSettingsScratch';
import type { CanvasEditApi } from '../components/Canvas';
import type { NodeItemCommands, NodeItemStates } from '../components/nodes/NodeViewContext';
import { localizeModelStatus } from '../localization/modelUiCopy';
import type { UiMessage } from '../localization/uiMessage';
import { areAllBypassed, canBypass } from '../services/nodeGraph/bypass';
import type { NodeOpenState } from '../services/nodeGraph/nodeMetrics';
import type { NodeEditors } from '../services/nodeGraph/nodeEditors';
import type { NodeRunStore } from '../services/nodeGraph/runStore';
import type { CanvasMarks } from '../services/nodeGraph/canvasMarks';
import type { NodeViewPlace } from '../services/nodeGraph/nodeViewPlace';
import type { NodeViewport } from '../services/nodeGraph/nodeViewport';
import { findPinnedItemId, getNotePlace, groupNodeNotes, groupNotePins, type NotePlace } from '../services/nodeGraph/notePins';
import { getNodeItemIds } from '../services/nodeGraph/graphFocus';
import { getStoredKindLabel } from '../services/nodeGraph/nodePresentation';
import type { AgentViewRequest, AgentWorkspace, AgentWorkspaceView } from '../services/canvasAgent/types';
import { findSettingsError } from '../services/nodeGraph/nodeSettings';
import type { NodeGraphState } from '../services/nodeGraph/types';
import type { CanvasImage, CanvasNote, FalQueueJob, GenerationInputs, Point } from '../types';
import { stopCanvasMediaPlaybackByIds } from '../utils/canvasMediaPlayback';
import { placeImagesAfterCanvasTail } from '../utils/canvasGeometry';
import type { MapState, WorkspaceMode } from '../utils/workspaceLayout';
import { createValueStore, type ValueStore } from '../utils/valueStore';
import type { AppState } from './useCanvasHistory';
import type { CanvasItemActions } from './useCanvasItemActions';
import type { PlaceUploads } from './useCanvasMediaActions';
import type { GenerationRunObserver, HandleGenerateOptions } from './useGeneration';
import { useAutoDownloads } from './useAutoDownloads';
import { useNodeAgent } from './useNodeAgent';
import { useLeaveWarning } from './useLeaveWarning';
import type { SeparateItemStems } from './useStemSeparation';
import type { TranscribeItem } from './useItemTranscription';
import { useMediaToolRuns } from './useMediaToolRuns';
import { useNodeGraph, type NodeGraphModel } from './useNodeGraph';
import { attachItems, useNodeGraphEdits, type CanvasDocument, type UploadTarget } from './useNodeGraphEdits';
import type { NodeModels } from './useNodeModels';
import { useNodeChains } from './useNodeChains';
import { useNodeRunner, type FindRunProblem, type NodeRunner } from './useNodeRunner';
import { useNodeTemplates } from './useNodeTemplates';
import { useStableValue } from './useStableValue';
import { readSplitAvailable, type WorkspaceView } from './useWorkspaceView';

type PaneZoom = {
  zoomIn: () => void;
  zoomOut: () => void;
  zoomToFit: () => void;
  zoomToSelection: () => void;
  scaleStore: ValueStore<number>;
  hasContent: boolean;
};

type NodeWorkspaceArgs = {
  view: WorkspaceView;
  getCanvasDocument: () => CanvasDocument;
  setState: (updater: (state: AppState) => AppState) => void;
  replaceState: (updater: (state: AppState) => AppState) => void;
  handleGenerate: (inputs: GenerationInputs, options: HandleGenerateOptions) => Promise<void>;
  retryFalJob: (jobId: string, observer?: GenerationRunObserver) => Promise<boolean>;
  falJobs: readonly FalQueueJob[];
  editors: NodeEditors;
  runStore: NodeRunStore;
  projectName: string | null;
  models: NodeModels;
  itemActions: CanvasItemActions;
  downloadItems: (itemIds: readonly string[]) => void;
  resizeItems: (itemIds: readonly string[]) => void;
  removeBackground: (itemId: string) => void;
  transcribeItem: TranscribeItem;
  separateItemStems: SeparateItemStems;
  addWithoutBackground: (itemId: string, observer: GenerationRunObserver) => Promise<void>;
  deleteItems: (itemIds: readonly string[]) => void;
  showItemOnCanvas: (itemId: string) => void;
  canvasViewApiRef: RefObject<CanvasEditApi | null>;
  notes: CanvasNote[];
  createNote: (place: NotePlace) => void;
  openNote: (noteId: string) => void;
  panCanvasTo: (anchor: Point) => void;
  soundItemIds: ReadonlySet<string> | null;
  onFilesDrop: (files: ArrayLike<File>, point: Point, place?: PlaceUploads) => Promise<readonly string[]>;
  refuseLink: () => void;
  copyText: (text: string) => void;
  showMessage: (message: UiMessage) => void;
  isItemBusy: boolean;
  showsDetails: boolean;
  images: CanvasImage[];
  nodeGraph: NodeGraphState;
  selectedImageIds: readonly string[];
  presentation: boolean;
  trackpadMode: boolean;
  locked: boolean;
  onSplitUnavailable: () => void;
  canvasZoom: PaneZoom;
  viewPlace: NodeViewPlace;
  settingsScratchRef: RefObject<NodeSettingsScratchHandle | null>;
  openKeys?: () => void;
  t: Translate;
  locale: string;
};

export type NodeWorkspace = {
  view: WorkspaceView;
  graph: NodeGraphModel;
  nodeViewApiRef: MutableRefObject<NodeViewApi | null>;
  isNodePaneActive: boolean;
  zoom: PaneZoom;
  shownMap: MapState;
  changeMode: (mode: WorkspaceMode) => void;
  agentWorkspace: AgentWorkspace;
  nodeViewProps: Omit<NodeViewProps, 'editing'>;
  retryJob: NodeRunner['retryJob'];
  showAnchor: (anchor: Point) => void;
  showNode: (nodeId: string) => void;
  noteNodeNames: Readonly<Record<string, string>>;
  showGenerated: (itemIds: readonly string[], selectOnCanvas: () => void, dismiss: () => void) => void;
  runSelected: () => boolean;
  isDragging: boolean;
  selection: NodeSelectionActions;
  openUpload: () => void;
  pasteFiles: (files: readonly File[]) => void;
};

const NO_IDS: ReadonlySet<string> = new Set();
const NO_NOTES: CanvasNote[] = [];

const describeDifference = (view: WorkspaceView, presentation: boolean): AgentWorkspaceView['differsBecause'] => {
  if (view.preferredMode === view.layout.effectiveMode) return undefined;
  return presentation ? 'presentation' : 'no_room';
};

const applyNodeView = (api: NodeViewApi | null, request: AgentViewRequest, getNodeIds: (ids: readonly string[]) => string[]): boolean => {
  if (!api?.getView()) return false;
  switch (request.kind) {
    case 'items': return api.fit(getNodeIds(request.ids));
    case 'fit': return api.fit();
    case 'step':
      api.zoomBy(request.direction);
      return true;
    default:
      api.setScale(request.scale);
      return true;
  }
};

export function useNodeWorkspace(args: NodeWorkspaceArgs): NodeWorkspace {
  const {
    view, getCanvasDocument, setState, replaceState, handleGenerate, addWithoutBackground, transcribeItem, separateItemStems, retryFalJob, falJobs, editors, runStore, projectName, models, itemActions, isItemBusy, showsDetails,
    images, nodeGraph, selectedImageIds, notes, soundItemIds, presentation, trackpadMode, locked, onSplitUnavailable, canvasZoom, viewPlace, settingsScratchRef, openKeys, t, locale,
  } = args;
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const documentVersion = getCanvasDocument().version;
  const isNodeViewOpen = view.layout.effectiveMode !== 'canvas';
  const isNodePaneActive = view.activePane === 'nodes';
  const { showSettings } = view;
  const [reopenedIds, setReopenedIds] = useState(NO_IDS);
  const openState = useMemo<NodeOpenState>(() => ({ showSettings, reopenedIds }), [reopenedIds, showSettings]);
  const latestOpenState = useRef(openState);
  useLayoutEffect(() => { latestOpenState.current = openState; });
  const getOpenState = useCallback(() => latestOpenState.current, []);
  const edits = useNodeGraphEdits({ getCanvasDocument, setState, getOpenState });
  const onMovedProject = useCallback(() => latest.current.showMessage({ key: 'nodes.run.movedProject' }), []);
  const onBusy = useCallback(() => latest.current.showMessage({ key: 'nodes.run.alreadyRunning' }), []);
  const blockedReason = locked ? t('nodes.blocked.canvas_edit') : undefined;
  const { tokenHubSeedanceEnabled, isKeyMissing } = models;
  const findProblem = useCallback<FindRunProblem>((reading, node) => {
    if (isKeyMissing(node.node.recipe)) return t('nodes.blocked.no_key');
    const error = findSettingsError(reading, node, tokenHubSeedanceEnabled);
    return error === undefined || locale === 'en' ? error : localizeModelStatus(error, t);
  }, [isKeyMissing, locale, t, tokenHubSeedanceEnabled]);
  const showMessage = useCallback((message: UiMessage) => latest.current.showMessage(message), []);
  const runTool = useMediaToolRuns({ getCanvasDocument, setState, showMessage });
  const runner = useNodeRunner({
    store: runStore, projectName, writing: models.writing, edits, replaceState, handleGenerate, addWithoutBackground, runTool, transcribeItem, separateItemStems, retryFalJob, falJobs, editors, getOpenState, documentVersion, onMovedProject, onBusy, findProblem, t,
    blockedReason,
  });
  const autoDownloads = useAutoDownloads({ edits, images, nodeGraph, documentVersion, showMessage });
  const chains = useNodeChains({ edits, editors, models, runner, findProblem, blockedReason, documentVersion, t, locale });
  const runs = useSyncExternalStore(runner.store.subscribe, runner.store.getSnapshot);
  useLeaveWarning([...runs.values()].some(({ status }) => status === 'running'));
  const graph = useNodeGraph({
    enabled: isNodeViewOpen, images, nodeGraph, openState, canvasSelectedIds: selectedImageIds, focusItemId: view.focus?.itemId, runs, mapModels: models.mapModels, t,
  });
  const [isDragging, setIsDragging] = useState(false);
  const nodeViewApiRef = useRef<NodeViewApi | null>(null);
  const openingViewportRef = useRef<NodeViewport | null>(null);
  const { selectNodes } = graph;
  const showAgentNodes = useCallback((nodeIds: readonly string[]) => {
    if (!nodeViewApiRef.current) return;
    selectNodes([...nodeIds]);
    nodeViewApiRef.current.fit(nodeIds);
  }, [selectNodes]);
  const getCanvasMarks = useCallback((): CanvasMarks => {
    const { paths, fluxImageLayout } = getCanvasDocument().state;
    return { paths, regions: fluxImageLayout?.regions ?? [] };
  }, [getCanvasDocument]);
  const getViewCenter = useCallback(() => nodeViewApiRef.current?.getCenter() ?? null, []);
  const templates = useNodeTemplates({ edits, editors, models, isLocked: locked, t });
  const agentNodes = useNodeAgent({ edits, runner, chains, autoDownloads, editors, models, scratchRef: settingsScratchRef, getCanvasMarks, templates, getViewCenter, show: showAgentNodes, t, locale });
  const [scaleStore] = useState(() => createValueStore(1));
  const { selectedNodeIds } = graph;
  const hasNodes = graph.nodes.length > 0;

  const zoomIn = useCallback(() => nodeViewApiRef.current?.zoomBy('in'), []);
  const zoomOut = useCallback(() => nodeViewApiRef.current?.zoomBy('out'), []);
  const zoomToFit = useCallback(() => { nodeViewApiRef.current?.fit(); }, []);
  const zoomToSelection = useCallback(() => {
    if (selectedNodeIds.length > 0) nodeViewApiRef.current?.fit(selectedNodeIds);
  }, [selectedNodeIds]);
  const nodeZoom = useMemo<PaneZoom>(
    () => ({ zoomIn, zoomOut, zoomToFit, zoomToSelection, scaleStore, hasContent: hasNodes }),
    [hasNodes, scaleStore, zoomIn, zoomOut, zoomToFit, zoomToSelection],
  );

  const showCanvas = useCallback(() => {
    const { view: current } = latest.current;
    if (current.layout.effectiveMode === 'nodes') {
      current.setMode(readSplitAvailable() ? 'split' : 'canvas');
    }
    current.setActivePane('canvas');
  }, []);

  const items = useMemo<NodeItemCommands>(() => ({
    toggleFavorite: itemId => latest.current.itemActions.onToggleFavorite(itemId),
    download: itemId => latest.current.downloadItems([itemId]),
    duplicate: itemId => latest.current.itemActions.onImageDuplicate(itemId),
    copyPrompt: itemId => latest.current.itemActions.onImagePromptCopy(itemId),
    sendToPromptBar: itemId => {
      latest.current.itemActions.onMetadataToPromptBar(itemId);
      showCanvas();
    },
    getSendBlockReason: itemId => latest.current.itemActions.getMetadataTransferBlockReason?.(itemId) ?? null,
    resize: itemId => latest.current.resizeItems([itemId]),
    removeBackground: itemId => latest.current.removeBackground(itemId),
    showOnCanvas: itemId => {
      showCanvas();
      latest.current.showItemOnCanvas(itemId);
    },
    remove: itemId => latest.current.deleteItems([itemId]),
    setPlaying: (itemId, isPlaying, fromSeconds) => {
      const { current: canvas } = latest.current.canvasViewApiRef;
      if (fromSeconds !== undefined) void canvas?.seekMedia(itemId, fromSeconds).catch(() => null);
      void canvas?.setMediaPlaying(itemId, isPlaying);
    },
    setSoundFocus: focus => latest.current.canvasViewApiRef.current?.setSoundFocus(focus),
    seek: (itemId, seconds) => { void latest.current.canvasViewApiRef.current?.seekMedia(itemId, seconds).catch(() => null); },
    captureFrame: itemId => {
      void latest.current.canvasViewApiRef.current?.captureFrame(itemId).then(isCaptured => {
        if (isCaptured) latest.current.showMessage({ key: 'nodes.preview.captured' });
      });
    },
    retryLastFrame: itemId => latest.current.itemActions.onRetryVolcengineLastFrame?.(itemId),
    transcribe: itemId => latest.current.itemActions.onTranscribeItem?.(itemId),
    renderDraft: (itemId, resolution, recoveryId) => latest.current.itemActions.onRenderSeedanceDraft?.(itemId, resolution, recoveryId),
    clearDraftRender: (itemId, resolution) => latest.current.itemActions.onClearUnconfirmedSeedanceRender?.(itemId, resolution),
    addNote: nodeId => {
      editors.flush();
      const place = getNotePlace(edits.read(), nodeId, latest.current.notes);
      if (place) latest.current.createNote(place);
    },
    openNote: noteId => latest.current.openNote(noteId),
  }), [editors, edits, showCanvas]);
  const shownNotes = isNodeViewOpen ? notes : NO_NOTES;
  const notePins = useStableValue(useMemo(() => groupNotePins(shownNotes, images), [images, shownNotes]));
  const { ids } = graph;
  const nodeNotes = useStableValue(useMemo(() => groupNodeNotes(shownNotes, ids), [ids, shownNotes]));
  const noteNodeNames = useStableValue(useMemo(() => {
    const notedIds = new Set(notes.map(({ nodeId }) => nodeId));
    return Object.fromEntries(nodeGraph.nodes.filter(({ id }) => notedIds.has(id)).map(node => [node.id, node.title?.trim() || t(getStoredKindLabel(node))]));
  }, [nodeGraph.nodes, notes, t]));
  const { downloadingLastFrames = NO_IDS, transcribingIds = NO_IDS } = itemActions;
  const itemStates = useMemo<NodeItemStates>(
    () => ({ downloadingLastFrames, transcribingIds, soundItemIds, notePins }),
    [downloadingLastFrames, notePins, soundItemIds, transcribingIds],
  );

  const setFolded = useCallback((nodeId: string, isFolded: boolean) => {
    if (latestOpenState.current.showSettings) {
      edits.fold([nodeId], isFolded);
      return;
    }
    setReopenedIds(reopened => new Set([...[...reopened].filter(id => id !== nodeId), ...(isFolded ? [] : [nodeId])]));
  }, [edits]);
  const toggleFold = useCallback((nodeId: string) => {
    setFolded(nodeId, edits.read().view.openNodeIds.has(edits.resolve(nodeId) ?? nodeId));
  }, [edits, setFolded]);
  const changeShowSettings = useCallback((isShown: boolean) => {
    if (isShown) edits.unfoldAll();
    setReopenedIds(NO_IDS);
    latest.current.view.setShowSettings(isShown);
  }, [edits]);

  const placeFiles = useCallback((files: ArrayLike<File>, target: UploadTarget) => {
    const replaced = target.replacesId === undefined ? undefined : edits.read().view.nodes.find(({ id }) => id === edits.resolve(target.replacesId ?? ''));
    if (replaced?.kind === 'media' && replaced.itemId) stopCanvasMediaPlaybackByIds(latest.current.images, [replaced.itemId]);
    return latest.current.onFilesDrop(files, { x: 0, y: 0 }, (state, added) => {
      const placed = placeImagesAfterCanvasTail(state.images, added);
      return attachItems({ ...state, images: [...state.images, ...placed] }, placed, target, getOpenState());
    });
  }, [edits, getOpenState]);
  const refuseLink = useCallback(() => latest.current.refuseLink(), []);
  const pasteFiles = useCallback((files: readonly File[]) => nodeViewApiRef.current?.addFiles(files), []);
  const copyText = useCallback((text: string) => latest.current.copyText(text), []);
  const selectedNodes = graph.nodes.filter(({ selected }) => selected);
  const selectedItems = images.filter(({ id }) => graph.outlinedItemIds.has(id));
  const selectedItemIds = selectedItems.map(({ id }) => id);
  const hasStoredNode = selectedNodes.some(({ data }) => data.view.origin === 'stored');
  const isFavorite = selectedItems.length > 0 && selectedItems.every(item => item.isFavorite);
  const selection: NodeSelectionActions = {
    itemCount: selectedItems.length,
    canGroup: selectedNodes.length > 0,
    canBypass: selectedNodes.some(({ data }) => canBypass(data.view)),
    isBypassed: areAllBypassed(selectedNodes.map(({ data }) => data.view)),
    isFavorite,
    deletes: hasStoredNode ? 'nodes' : graph.outlinedItemIds.size > 0 ? 'items' : null,
    toggleFavorite: () => itemActions.onSetFavorites(selectedItemIds, !isFavorite),
    download: () => args.downloadItems(selectedItemIds),
    group: () => nodeViewApiRef.current?.groupSelected(),
    toggleBypass: () => nodeViewApiRef.current?.toggleBypass(),
    remove: () => {
      if (hasStoredNode) nodeViewApiRef.current?.removeSelected();
      else args.deleteItems([...graph.outlinedItemIds]);
    },
  };
  const openUpload = useCallback(() => nodeViewApiRef.current?.chooseFiles(), []);
  const runSelected = useCallback((): boolean => {
    if (selectedNodeIds.length === 0 && latest.current.view.layout.effectiveMode === 'split') return false;
    nodeViewApiRef.current?.runSelected();
    return true;
  }, [selectedNodeIds]);

  const changeMode = (mode: WorkspaceMode) => {
    if (locked) return;
    if (mode === 'split' && !readSplitAvailable()) {
      onSplitUnavailable();
      return;
    }
    view.setMode(mode);
  };

  const getNodeIds = (ids: readonly string[]): string[] => [
    ...new Set(ids.flatMap(id => graph.view?.nodeIdByItemId.get(id) ?? graph.ids.toNodeId(id) ?? [])),
  ];
  const { effectiveMode } = view.layout;
  const showItems = (itemIds: readonly string[]): boolean => {
    const nodeIds = getNodeIds(itemIds);
    if (nodeIds.length === 0 || !nodeViewApiRef.current) return false;
    graph.selectNodes(nodeIds);
    if (!nodeViewApiRef.current.fit(nodeIds)) {
      view.clearFocus();
      nodeViewApiRef.current.reveal(graph.ids.toFlowId(nodeIds[0]));
    }
    return true;
  };
  const openAnchor = (anchor: Point) => {
    const itemId = effectiveMode === 'nodes' ? findPinnedItemId(anchor, images) : undefined;
    if (itemId !== undefined && showItems([itemId])) return;
    showCanvas();
    args.panCanvasTo(anchor);
  };
  const latestOpenAnchor = useRef(openAnchor);
  useLayoutEffect(() => { latestOpenAnchor.current = openAnchor; });
  const showAnchor = useCallback((anchor: Point) => latestOpenAnchor.current(anchor), []);
  const nodeToShow = useRef<string | null>(null);
  useEffect(() => {
    if (!isNodeViewOpen || nodeToShow.current === null) return;
    nodeViewApiRef.current?.showNode(nodeToShow.current);
    nodeToShow.current = null;
  }, [isNodeViewOpen]);
  const showNode = useCallback((nodeId: string) => {
    const { nodeGraph: { nodes }, presentation: isPresenting, locked: isLocked, view: current } = latest.current;
    if (isPresenting || (isLocked && current.layout.effectiveMode === 'canvas') || !nodes.some(({ id }) => id === nodeId)) return;
    if (current.layout.effectiveMode === 'canvas') {
      nodeToShow.current = nodeId;
      current.setMode(readSplitAvailable() ? 'split' : 'nodes');
    } else nodeViewApiRef.current?.showNode(nodeId);
    current.setActivePane('nodes');
  }, []);
  const showGenerated = (itemIds: readonly string[], selectOnCanvas: () => void, dismiss: () => void) => {
    const isShown = showItems(itemIds);
    if (isShown && effectiveMode === 'nodes') dismiss();
    else selectOnCanvas();
  };
  const shownMap = (isNodePaneActive ? hasNodes : canvasZoom.hasContent) ? view.map : 'off';
  const agentWorkspace: AgentWorkspace = {
    nodes: agentNodes,
    getView: () => ({
      mode: effectiveMode,
      requestedMode: view.preferredMode,
      differsBecause: describeDifference(view, presentation),
      activePane: view.activePane,
      visiblePanes: effectiveMode === 'split' ? ['canvas', 'nodes'] : [effectiveMode],
      selectedNodeIds: [...selectedNodeIds],
      selectedNodeItemIds: [...graph.outlinedItemIds],
      focusItemId: view.focus?.itemId ?? null,
      showSettings,
      map: view.map,
    }),
    setView: ({ viewMode, focusItemId, showSettings: isShown, nodeId, map }) => {
      if (locked) return 'locked';
      if (viewMode) view.setMode(viewMode);
      if (focusItemId === null) view.clearFocus();
      else if (focusItemId !== undefined) view.focusItem(focusItemId);
      if (isShown !== undefined && nodeId !== undefined) setFolded(nodeId, !isShown);
      else if (isShown !== undefined) changeShowSettings(isShown);
      if (map) view.setMap(map);
      return 'ok';
    },
    getNodeView: () => {
      const nodeView = nodeViewApiRef.current?.getView();
      if (!nodeView || !graph.view) return null;
      const onScreen = new Set(nodeView.visibleNodeIds);
      return {
        scale: nodeView.scale,
        totalNodes: graph.view.nodes.length,
        nodes: graph.view.nodes.filter(node => onScreen.has(node.id)).map(node => ({ id: node.id, kind: node.kind, itemIds: getNodeItemIds(node) })),
      };
    },
    setNodeView: request => applyNodeView(nodeViewApiRef.current, request, getNodeIds),
    selectItems: itemIds => {
      if (!isNodePaneActive) return;
      const nodeIds = getNodeIds(itemIds);
      graph.selectNodes(nodeIds);
      if (nodeIds.length > 0) nodeViewApiRef.current?.fit(nodeIds);
    },
  };

  return {
    view,
    changeMode,
    agentWorkspace,
    graph,
    nodeViewApiRef,
    isNodePaneActive,
    retryJob: runner.retryJob,
    showAnchor,
    showNode,
    noteNodeNames,
    showGenerated,
    runSelected,
    isDragging,
    selection,
    openUpload,
    pasteFiles,
    zoom: isNodePaneActive ? nodeZoom : canvasZoom,
    shownMap,
    nodeViewProps: {
      graph,
      documentVersion,
      edits,
      editors,
      models,
      items,
      itemStates,
      nodeNotes,
      runNode: runner.run,
      cancelRun: runner.cancel,
      dismissInterrupted: runner.dismissInterrupted,
      liveTexts: runner.liveTexts,
      autoDownloads,
      runs,
      openKeys,
      chains,
      templates,
      isItemBusy,
      showsDetails,
      placeFiles,
      refuseLink,
      copyText,
      onDraggingChange: setIsDragging,
      focusToken: view.focus?.token ?? 0,
      isActive: isNodePaneActive,
      trackpadMode,
      scaleStore,
      viewApiRef: nodeViewApiRef,
      openingViewportRef,
      viewPlace,
      onClearFocus: view.clearFocus,
      toggleFold,
      showSettings,
      onShowSettingsChange: changeShowSettings,
      map: isNodePaneActive ? shownMap : 'off',
    },
  };
}
