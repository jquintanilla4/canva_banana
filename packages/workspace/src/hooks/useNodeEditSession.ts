import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { MessageKey, Translate } from '../../../localization/index.mjs';
import type { CanvasEditApi } from '../components/Canvas';
import type { NodeViewApi } from '../components/nodes/NodeView';
import { getDefaultIdeogram46ContextWindowBox, validateIdeogram46ContextWindowBox } from '../services/ideogram46Config';
import { deriveGraphView } from '../services/nodeGraph/deriveGraph';
import { captureContextWindow, clearDrawings, getPictureSize } from '../services/nodeGraph/drawings';
import { canDrawOn, findEditTarget, findFrameTarget, getFramePort, getPurposeDrawing, type NodeEditPurpose } from '../services/nodeGraph/editTargets';
import { buildFlowIds } from '../services/nodeGraph/flowIds';
import { getNodeKindLabel } from '../services/nodeGraph/nodePresentation';
import type { NodeViewport } from '../services/nodeGraph/nodeViewport';
import type { DrawingKind, NodeGraphState } from '../services/nodeGraph/types';
import type { CanvasImage, Point } from '../types';
import type { VideoFrameAction } from '../utils/videoFrameRoles';
import type { WorkspaceMode, WorkspacePane } from '../utils/workspaceLayout';
import type { AppState, CommitOverrides } from './useCanvasHistory';
import { attachItems, type NodeGraphEdits } from './useNodeGraphEdits';
import { getEditToolState, useNodeDrawing, type NodeDrawing } from './useNodeDrawing';
import { readSplitAvailable, type WorkspaceView } from './useWorkspaceView';

export type EditRequest = { flowId: string; purpose: NodeEditPurpose; itemId?: string; clears?: readonly DrawingKind[] };

export type EditStart = 'started' | 'unknown_node' | 'not_available' | 'no_source_image' | 'image_too_small' | 'presentation';

type SidePane = { isOpen: boolean; setOpen: (isOpen: boolean) => void };
type CanvasPlace = { scale: number; center: Point };

type Origin = {
  mode: WorkspaceMode;
  activePane: WorkspacePane;
  closedPanes: readonly ('chat' | 'notes')[];
  canvas: CanvasPlace | null;
  nodes: NodeViewport | null;
  selectedItemIds: string[];
};

type Session = EditRequest & { token: number; titleKey: MessageKey; documentVersion: number; arrangedMode: WorkspaceMode; origin: Origin };

export type ItemEditors = {
  crop: { itemId: string | undefined; start: (itemId: string) => void; confirm: () => void; cancel: () => void };
  transform: { itemId: string | undefined; start: (itemId: string) => void; finish: () => void };
  svg: { itemId: string | undefined; start: (item: CanvasImage) => void; close: () => void };
  timeline: { isOpen: boolean };
};

type NodeEditSessionArgs = {
  view: WorkspaceView;
  chat: SidePane;
  notes: SidePane;
  presentation: boolean;
  isSuspended: boolean;
  edits: NodeGraphEdits;
  images: CanvasImage[];
  nodeGraph: NodeGraphState;
  documentVersion: number;
  canvasViewApiRef: MutableRefObject<CanvasEditApi | null>;
  nodeViewApiRef: MutableRefObject<NodeViewApi | null>;
  openingViewportRef: MutableRefObject<NodeViewport | null>;
  selectedItemIds: readonly string[];
  selectItems: (itemIds: string[]) => void;
  editors: ItemEditors;
  setState: (update: (state: AppState) => AppState) => void;
  onCommit: (overrides?: CommitOverrides) => void;
  notify: (key: MessageKey) => void;
  t: Translate;
};

export type NodeEditSession = Pick<NodeDrawing, 'canvasProps' | 'toolbarProps' | 'tool' | 'appMode' | 'changeTool'> & {
  start: (request: EditRequest) => EditStart;
  finish: () => boolean;
  activeFlowId: string | null;
  activePurpose: NodeEditPurpose | null;
  hidesChat: boolean;
  isDrawing: boolean;
  chip: { label: string; isFullCanvas: boolean; finish: () => void } | null;
};

type SessionEnd = 'finished' | 'left' | 'gone' | 'document' | 'presentation';

const TEXT_FIELD = 'textarea, [contenteditable="true"], input:not([type="range"])';
const OPEN_LAYER = '[role="dialog"], [role="menu"], [role="listbox"], dialog';
const MODAL_PURPOSES: ReadonlySet<NodeEditPurpose> = new Set(['svg', 'timeline']);

const isBusyTarget = (target: EventTarget | null): boolean => (
  target instanceof Element && target.closest(`${TEXT_FIELD}, ${OPEN_LAYER}`) !== null
);

const readCanvasPlace = (api: CanvasEditApi | null): CanvasPlace | null => {
  const view = api?.getView();
  return view ? {
    scale: view.scale,
    center: { x: (view.width / 2 - view.pan.x) / view.scale, y: (view.height / 2 - view.pan.y) / view.scale },
  } : null;
};

const PANES: Origin['closedPanes'] = ['notes', 'chat'];
const PANE_CHOICES: readonly Origin['closedPanes'][] = [[], ['notes'], ['chat'], PANES];

const findRoom = (view: WorkspaceView, chatOpen: boolean, notesOpen: boolean): Pick<Origin, 'closedPanes'> & { mode: WorkspaceMode } => {
  if (view.layout.effectiveMode === 'split') return { mode: view.preferredMode, closedPanes: [] };
  const open = { chat: chatOpen, notes: notesOpen };
  const closedPanes = PANE_CHOICES.filter(panes => panes.every(pane => open[pane])).find(panes => readSplitAvailable({
    chatOpen: chatOpen && !panes.includes('chat'), notesOpen: notesOpen && !panes.includes('notes'),
  }));
  return closedPanes ? { mode: 'split', closedPanes } : { mode: 'canvas', closedPanes: PANES.filter(pane => open[pane]) };
};

export function useNodeEditSession(args: NodeEditSessionArgs): NodeEditSession {
  const { view, presentation, isSuspended, edits, images, nodeGraph, documentVersion, canvasViewApiRef, nodeViewApiRef, editors, onCommit, t } = args;
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const [session, setSession] = useState<Session | null>(null);
  const tokens = useRef(0);
  const openedTimeline = useRef(false);

  const graphView = useMemo(
    () => (session ? deriveGraphView(images, nodeGraph, { showSettings: false, reopenedIds: new Set() }) : null),
    [images, nodeGraph, session],
  );
  const target = useMemo(() => (
    session && graphView ? findEditTarget(graphView, buildFlowIds(graphView).toNodeId(session.flowId), session.purpose, session.itemId, images) : null
  ), [graphView, images, session]);

  const isEditorClosed = (current: Session): boolean => {
    switch (current.purpose) {
      case 'crop': return editors.crop.itemId !== current.itemId;
      case 'transform': return editors.transform.itemId !== current.itemId;
      case 'svg': return editors.svg.itemId !== current.itemId;
      default: return false;
    }
  };
  const { preferredMode, setMode, layout: { effectiveMode } } = view;
  const hasLostRoom = session?.arrangedMode === 'split' && preferredMode === 'split' && effectiveMode !== 'split';
  const getEnd = (current: Session): SessionEnd | null => {
    if (current.documentVersion !== documentVersion) return 'document';
    if (presentation) return 'presentation';
    if (!target || (getPurposeDrawing(current.purpose) && target.item?.id !== current.itemId)) return 'gone';
    if (effectiveMode === 'nodes' && !hasLostRoom) return 'left';
    return isEditorClosed(current) ? 'finished' : null;
  };
  const end = session && getEnd(session);
  const active = session && !end ? session : null;

  const drawing = useNodeDrawing({ session: active, target: active && target, edits, onCommit, t });
  const { reset } = drawing;

  const opened = useRef(session);
  useLayoutEffect(() => { opened.current = session; });
  const closeEditor = useCallback(({ purpose, itemId }: Session) => {
    const { crop, transform, svg } = latest.current.editors;
    if (itemId === undefined) return;
    if (purpose === 'crop' && crop.itemId === itemId) crop.cancel();
    if (purpose === 'transform' && transform.itemId === itemId) transform.finish();
    if (purpose === 'svg' && svg.itemId === itemId) svg.close();
  }, []);

  const showingFrame = useRef(0);
  const placeCanvasLater = useRef<CanvasPlace | null>(null);
  const close = useCallback((finished: Session, reason: SessionEnd) => {
    const { view: current, chat, notes, openingViewportRef, images: items, selectItems } = latest.current;
    const { origin, arrangedMode, purpose } = finished;
    setSession(null);
    if (reason !== 'left') cancelAnimationFrame(showingFrame.current);
    reset(null);
    closeEditor(finished);
    if (origin.closedPanes.includes('chat')) chat.setOpen(true);
    if (origin.closedPanes.includes('notes')) notes.setOpen(true);
    const keepsMode = reason === 'left' || current.preferredMode !== arrangedMode;
    if (!keepsMode && origin.mode !== arrangedMode) current.setMode(origin.mode);
    if (!keepsMode) current.setActivePane(origin.activePane);
    if (reason === 'document') return;
    if (!getPurposeDrawing(purpose)) {
      const kept = new Set(items.map(({ id }) => id));
      selectItems(origin.selectedItemIds.filter(id => kept.has(id)));
    }
    if (reason === 'left') placeCanvasLater.current = origin.canvas;
    if (reason !== 'finished' || keepsMode) return;
    placeCanvasLater.current = origin.canvas;
    if (!origin.nodes) return;
    if (origin.mode === arrangedMode && origin.closedPanes.length === 0) nodeViewApiRef.current?.showViewport(origin.nodes);
    else openingViewportRef.current = origin.nodes;
  }, [closeEditor, nodeViewApiRef, reset]);

  useLayoutEffect(() => {
    if (session && end) close(session, end);
  }, [close, end, session]);

  const needsFullCanvas = active !== null && hasLostRoom;
  useLayoutEffect(() => {
    if (!needsFullCanvas) return;
    setMode('canvas');
    setSession(current => current && { ...current, arrangedMode: 'canvas' });
  }, [needsFullCanvas, setMode]);

  useLayoutEffect(() => {
    if (session || !placeCanvasLater.current) return;
    canvasViewApiRef.current?.showPlace(placeCanvasLater.current);
    placeCanvasLater.current = null;
  }, [canvasViewApiRef, session]);

  const start = useCallback(({ clears = [], ...request }: EditRequest): EditStart => {
    const { view: current, chat, notes, documentVersion: version, selectedItemIds, selectItems, editors: itemEditors, edits: graphEdits, notify, presentation: isPresenting } = latest.current;
    const { images: items, view: graph } = graphEdits.read();
    const nodeId = graphEdits.resolve(request.flowId);
    const found = findEditTarget(graph, nodeId, request.purpose, request.itemId, items);
    const drawingKind = getPurposeDrawing(request.purpose);
    if (!found) {
      if (drawingKind) notify('nodes.edit.needsImage');
      if (nodeId === undefined) return 'unknown_node';
      return drawingKind && canDrawOn(graph, nodeId, drawingKind) ? 'no_source_image' : 'not_available';
    }
    if (isPresenting) return 'presentation';
    const { item, node } = found;
    const pictureSize = item && getPictureSize(item);
    const keptBox = found.recipe && clearDrawings(found.recipe, clears).options.ideogram46ContextWindowBox;
    if (request.purpose === 'contextWindow' && item && pictureSize && !validateIdeogram46ContextWindowBox(keptBox, pictureSize).valid) {
      const box = getDefaultIdeogram46ContextWindowBox(pictureSize);
      if (!box) {
        notify('model.status.ideogramContextBoxSourceTooSmall');
        return 'image_too_small';
      }
      graphEdits.updateRecipe(request.flowId, recipe => captureContextWindow(clearDrawings(recipe, clears), box, item));
    } else if (clears.length > 0) {
      graphEdits.updateRecipe(request.flowId, recipe => clearDrawings(recipe, clears));
    }
    const room = findRoom(current, chat.isOpen, notes.isOpen);
    if (opened.current) closeEditor(opened.current);
    const origin: Origin = opened.current?.origin ?? {
      mode: current.preferredMode,
      activePane: 'nodes',
      closedPanes: room.closedPanes,
      canvas: readCanvasPlace(canvasViewApiRef.current),
      nodes: nodeViewApiRef.current?.getViewport() ?? null,
      selectedItemIds: [...selectedItemIds],
    };
    if (room.closedPanes.includes('chat')) chat.setOpen(false);
    if (room.closedPanes.includes('notes')) notes.setOpen(false);
    if (current.preferredMode !== room.mode) current.setMode(room.mode);
    current.setActivePane('canvas');
    reset(getEditToolState(request.purpose).tool);
    if (!drawingKind && item) selectItems([item.id]);
    if (item && request.purpose === 'crop') itemEditors.crop.start(item.id);
    if (item && request.purpose === 'transform') itemEditors.transform.start(item.id);
    if (item && request.purpose === 'svg') itemEditors.svg.start(item);
    openedTimeline.current = false;
    tokens.current += 1;
    setSession({
      ...request,
      itemId: item?.id,
      token: tokens.current,
      titleKey: getNodeKindLabel(node, item),
      documentVersion: version,
      arrangedMode: room.mode,
      origin,
    });
    return 'started';
  }, [canvasViewApiRef, closeEditor, nodeViewApiRef, reset]);

  const token = session?.token;
  useLayoutEffect(() => {
    const current = opened.current;
    if (token === undefined || !current) return;
    const { itemId, purpose } = current;
    const api = canvasViewApiRef.current;
    if (itemId !== undefined) api?.zoomToItems([itemId]);
    api?.focus();
    if (purpose === 'timeline' && itemId !== undefined && !api?.openTimeline(itemId)) close(current, 'finished');
  }, [canvasViewApiRef, close, token]);

  const shownFor = useRef<{ token: number; mode: WorkspaceMode } | null>(null);
  useLayoutEffect(() => {
    const current = opened.current;
    const shown = shownFor.current;
    shownFor.current = current && { token: current.token, mode: effectiveMode };
    if (!current || effectiveMode === 'canvas' || (shown?.token === current.token && shown.mode === effectiveMode)) return;
    cancelAnimationFrame(showingFrame.current);
    showingFrame.current = requestAnimationFrame(() => {
      showingFrame.current = requestAnimationFrame(() => nodeViewApiRef.current?.showEditedNode(current.flowId));
    });
  }, [effectiveMode, nodeViewApiRef, token]);
  useEffect(() => () => cancelAnimationFrame(showingFrame.current), []);

  const isTimelineOpen = editors.timeline.isOpen;
  useEffect(() => {
    const current = opened.current;
    if (current?.purpose !== 'timeline') return;
    if (isTimelineOpen) openedTimeline.current = true;
    else if (openedTimeline.current) close(current, 'finished');
  }, [close, isTimelineOpen]);

  const leave = useCallback((isCancelled: boolean): boolean => {
    const current = opened.current;
    if (!current) return false;
    if (current.purpose === 'crop' && !isCancelled) latest.current.editors.crop.confirm();
    else close(current, 'finished');
    return true;
  }, [close]);
  const finish = useCallback(() => leave(false), [leave]);

  const canEscape = active !== null && !isSuspended && !MODAL_PURPOSES.has(active.purpose) && view.activePane === 'canvas';
  useEffect(() => {
    if (!canEscape) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || isBusyTarget(event.target)) return;
      event.preventDefault();
      leave(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canEscape, leave]);

  const frameTarget = useMemo(() => (
    active?.purpose === 'timeline' && graphView && target ? findFrameTarget(graphView, target.node.id) : null
  ), [active?.purpose, graphView, target]);
  const captureFrame = (image: CanvasImage, action: VideoFrameAction): boolean => {
    if (action === 'download') return false;
    const to = action === 'canvas' || !frameTarget ? undefined : { nodeId: frameTarget.nodeId, port: getFramePort(action) };
    args.setState(state => attachItems({ ...state, images: [...state.images, image] }, [image], to ? { to } : {}));
    return true;
  };

  const canvasProps = active?.purpose === 'timeline'
    ? { ...drawing.canvasProps, videoFrameRoles: frameTarget?.roles ?? [], onFrameCapture: captureFrame } : drawing.canvasProps;
  const isDrawing = active !== null && getPurposeDrawing(active.purpose) !== undefined;

  return {
    start,
    finish,
    activeFlowId: active?.flowId ?? null,
    activePurpose: active?.purpose ?? null,
    hidesChat: active?.origin.closedPanes.includes('chat') ?? false,
    isDrawing,
    canvasProps,
    toolbarProps: drawing.toolbarProps,
    tool: drawing.tool,
    appMode: drawing.appMode,
    changeTool: drawing.changeTool,
    chip: active && !MODAL_PURPOSES.has(active.purpose) ? {
      label: t(isDrawing ? 'nodes.edit.drawingFor' : 'nodes.edit.editingFor', { name: t(active.titleKey) }),
      isFullCanvas: effectiveMode === 'canvas',
      finish,
    } : null,
  };
}
