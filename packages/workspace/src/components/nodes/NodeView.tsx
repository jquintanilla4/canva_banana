import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type DragEvent, type MouseEvent, type MutableRefObject } from 'react';
import {
  ReactFlow, ReactFlowProvider, SelectionMode, useReactFlow, useViewportStore,
  type EdgeTypes, type NodeChangeset, type NodeTypes,
} from '@xyflow/react';
import { toChainRequest, type NodeChains } from '../../hooks/useNodeChains';
import { useNodeConnections } from '../../hooks/useNodeConnections';
import type { NodeEditSession } from '../../hooks/useNodeEditSession';
import type { AutoDownloads } from '../../hooks/useAutoDownloads';
import type { NodeGraphModel } from '../../hooks/useNodeGraph';
import type { NodeGraphEdits, NodeLink, UploadTarget } from '../../hooks/useNodeGraphEdits';
import type { NodeModels } from '../../hooks/useNodeModels';
import { useNodePlacement } from '../../hooks/useNodePlacement';
import { useNodeTabbing } from '../../hooks/useNodeTabbing';
import { useRunAnnouncements } from '../../hooks/useRunAnnouncements';
import type { NodeRunner } from '../../hooks/useNodeRunner';
import { describeWorkflowProblem, type NodeTemplates } from '../../hooks/useNodeTemplates';
import { useNodeViewShortcuts } from '../../hooks/useNodeViewShortcuts';
import { useLocale } from '../../localization/LocaleProvider';
import type { ChainScope } from '../../services/nodeGraph/chainPlan';
import type { ChainReview, ChainReviewStep } from '../../services/nodeGraph/chainReview';
import type { NodeRunStates } from '../../services/nodeGraph/runStore';
import { isRunnableView } from '../../services/nodeGraph/deriveGraph';
import { getGroupFrame } from '../../services/nodeGraph/groups';
import { getClipElement } from '../../services/mediaPosition';
import { createChosenNode, DUPLICATE_OFFSET, type AddChoice, type ItemToolChoice } from '../../services/nodeGraph/newNodes';
import type { NodeGroup } from '../../services/nodeGraph/types';
import { getShortName, type FlowEdge, type FlowNode } from '../../services/nodeGraph/flowElements';
import type { NotePins } from '../../services/nodeGraph/notePins';
import type { NodeEditors } from '../../services/nodeGraph/nodeEditors';
import { getNodeTitle, getPortColor } from '../../services/nodeGraph/nodePresentation';
import { describeRefusal, listNames } from '../../services/nodeGraph/nodeMessages';
import { nodeThumbnails } from '../../services/nodeGraph/thumbnailCache';
import { getNewestWorkflow } from '../../services/nodeGraph/graphFocus';
import {
  MAX_NODE_ZOOM, MIN_NODE_ZOOM, clampNodeZoom, fitNodes, getEditingViewport, getNodeLod, getNodesOnScreen, getOpeningViewport, getReadableViewport,
  holdPlace, isFullyOnScreen, isMostlyOffScreen, keepBottomClear, restoreViewport, revealBox, type NodeBox, type NodeSubject, type NodeViewport, type PaneSize,
} from '../../services/nodeGraph/nodeViewport';
import type { NodeViewPlace } from '../../services/nodeGraph/nodeViewPlace';
import { getWorkspaceRoot } from '../../services/runtimeConfig';
import type { CanvasRect, Point } from '../../types';
import { readDragKind } from '../../utils/dragContent';
import { SIDE_PANEL_TOP_OFFSET } from '../../utils/floatingPanelLayout';
import type { MapState } from '../../utils/workspaceLayout';
import { createValueStore, type ValueStore } from '../../utils/valueStore';
import { NodeViewIcon } from '../Icons';
import { KEYBOARD_ZOOM_MULTIPLIER, KEYBOARD_ZOOM_OUT_MULTIPLIER } from '../canvas/constants';
import { AiTextNode } from './AiTextNode';
import { AutoDownloadNode } from './AutoDownloadNode';
import { GenerateNode } from './GenerateNode';
import { MediaNode } from './MediaNode';
import { MediaToolNode } from './MediaToolNode';
import { getAddLabelKey, NodeAddMenu, type AddFilter } from './NodeAddMenu';
import { NodeBar } from './NodeBar';
import { NodeChainDialog } from './NodeChainDialog';
import { NodeChainStatus } from './NodeChainStatus';
import { createConnectionLine } from './NodeConnectionLine';
import { NodeDotGrid } from './NodeDotGrid';
import { NodeGroups } from './NodeGroups';
import { NodeMap } from './NodeMap';
import type { PopoverAnchor } from './NodePopover';
import { NodeTemplatesMenu } from './NodeTemplatesMenu';
import {
  ConnectingWireProvider, EditingNodeProvider, NodeActionsProvider, NodeLodProvider, NodeNotesProvider, NodeViewDataProvider,
  type NodeActions, type NodeItemCommands, type NodeItemStates, type NodeViewData,
} from './NodeViewContext';
import { NodeWire } from './NodeWire';
import { NodeConnectMenu, NodeDisconnectMenu } from './NodeWireMenus';
import { SeparateStemsNode } from './SeparateStemsNode';
import { TextNode } from './TextNode';
import { TranscribeNode } from './TranscribeNode';

const NODE_TYPES: NodeTypes = {
  media: MediaNode, text: TextNode, aiText: AiTextNode, autoDownload: AutoDownloadNode, generate: GenerateNode, imageTool: GenerateNode, mediaTool: MediaToolNode, separateStems: SeparateStemsNode, transcribe: TranscribeNode,
};
const EDGE_TYPES: EdgeTypes = { wire: NodeWire };
const MIDDLE_BUTTON_PAN = [1];
const MULTI_SELECT_KEYS = ['Shift', 'Meta', 'Control'];
const VIEW_ANIMATION_MS = 260;
const NOTICE_MS = 3200;
const DRAG_THRESHOLD = 3;
const CONNECTION_RADIUS = 24;
const PORT_LINK_GAP = 80;
const ANY_MEDIA = 'image/*,video/*,audio/*';
const NO_GROUPS: readonly NodeGroup[] = [];
const MAX_FOCUS_ATTEMPTS = 30;
const NEXT_NODE_GAP = 96;
const NEW_NODE_OFFSET = { x: 168, y: 220 };
const HIDDEN_ATTRIBUTION = { hideAttribution: true };

export type NodeViewApi = {
  getView: () => { scale: number; visibleNodeIds: string[] } | null;
  fit: (nodeIds?: readonly string[]) => boolean;
  zoomBy: (direction: 'in' | 'out') => void;
  setScale: (scale: number) => number;
  runSelected: () => void;
  openAddMenu: (anchor?: HTMLElement) => void;
  chooseFiles: () => void;
  addFiles: (files: readonly File[]) => void;
  removeSelected: () => void;
  groupSelected: () => void;
  toggleBypass: () => void;
  getViewport: () => NodeViewport;
  getCenter: () => Point | null;
  showViewport: (viewport: NodeViewport) => void;
  reveal: (nodeId: string) => void;
  showEditedNode: (nodeId: string) => void;
  showNode: (nodeId: string) => void;
};

export type NodeViewProps = {
  graph: NodeGraphModel;
  documentVersion: number;
  edits: NodeGraphEdits;
  editors: NodeEditors;
  models: NodeModels;
  items: NodeItemCommands;
  itemStates: NodeItemStates;
  nodeNotes: NotePins;
  editing: Pick<NodeEditSession, 'start' | 'activeFlowId'>;
  runNode: NodeRunner['run'];
  cancelRun: NodeRunner['cancel'];
  dismissInterrupted: NodeRunner['dismissInterrupted'];
  liveTexts: NodeRunner['liveTexts'];
  autoDownloads: AutoDownloads;
  runs: NodeRunStates;
  openKeys?: () => void;
  chains: NodeChains;
  templates: NodeTemplates;
  isItemBusy: boolean;
  showsDetails: boolean;
  placeFiles: (files: ArrayLike<File>, target: UploadTarget) => Promise<readonly string[]>;
  refuseLink: () => void;
  copyText: (text: string) => void;
  onDraggingChange: (isDragging: boolean) => void;
  focusToken: number;
  isActive: boolean;
  trackpadMode: boolean;
  scaleStore: ValueStore<number>;
  viewApiRef: MutableRefObject<NodeViewApi | null>;
  openingViewportRef: MutableRefObject<NodeViewport | null>;
  viewPlace: NodeViewPlace;
  onClearFocus: () => void;
  toggleFold: (nodeId: string) => void;
  showSettings: boolean;
  onShowSettingsChange: (isShown: boolean) => void;
  map: MapState;
  topInset?: number;
};

type AddRequest = { anchor: PopoverAnchor; position: Point; link?: NodeLink; usesSelection?: boolean; filter?: AddFilter };
type ArrivedUploads = { itemIds: readonly string[]; intoId?: string };
type WorkflowsRequest = { anchor: PopoverAnchor; center?: Point; savedNodeIds?: readonly string[] };
type ChainRequestView = { title: string; review: ChainReview };
type WireMenuRequest = { kind: 'connect' | 'disconnect'; nodeId: string; anchor: HTMLElement };

const DIRECTIONS = ['left', 'right', 'up', 'down'] as const;
const isDirection = (value: string): value is typeof DIRECTIONS[number] => DIRECTIONS.some(direction => direction === value);

const getAnimationDuration = (): number => (
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : VIEW_ANIMATION_MS
);

const isCanvasHoldingFocus = (): boolean => {
  const active = document.activeElement;
  return !active || active === document.body || active.closest('[data-canvas-root="true"]') !== null;
};

const CHOICES_WITHOUT_INPUT: readonly AddChoice[] = ['media', 'text'];

const holdsMedia = ({ data: { pickedItem, outputType } }: FlowNode): boolean => pickedItem !== undefined && outputType !== undefined && outputType !== 'text';

const isEmptySlot = ({ data: { view } }: FlowNode): boolean => view.kind === 'media' && view.itemId === null;

const getFlowNodeId = (target: EventTarget): string | undefined => (
  target instanceof Element ? target.closest<HTMLElement>('.react-flow__node')?.dataset.id : undefined
);

const readObstacles = (pane: HTMLElement): CanvasRect[] => {
  const origin = pane.getBoundingClientRect();
  return [...(getWorkspaceRoot() ?? document).querySelectorAll('[data-node-obstacle]')].map(element => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left - origin.left, y: top - origin.top, width, height };
  });
};

const getChipsTop = (node: HTMLElement | null): number | undefined => {
  const chips = node?.querySelector('[data-testid="node-chips"]');
  if (!node || !chips) return undefined;
  const bounds = node.getBoundingClientRect();
  return ((chips.getBoundingClientRect().top - bounds.top) * node.offsetWidth) / (bounds.width || 1);
};

const getStoredName = (edits: NodeGraphEdits, flowId: string): string | undefined => {
  const nodeId = edits.resolve(flowId);
  const node = edits.read().view.nodes.find(({ id }) => id === nodeId);
  return node && getNodeTitle(node);
};

const listSelectedRunnableIds = (nodes: readonly FlowNode[]): string[] => (
  nodes.flatMap(({ selected, data: { view } }) => (selected && isRunnableView(view) ? [view.id] : []))
);

const toNodeBox = ({ id, position, width = 0, height = 0 }: FlowNode): NodeBox => ({ id, position, width, height });

const withGroupFrames = (nodes: readonly FlowNode[], groups: readonly NodeGroup[], toFlowId: (nodeId: string) => string): NodeBox[] => {
  const boxesById = new Map(nodes.map(node => [node.id, toNodeBox(node)]));
  const frames = groups.flatMap(({ id, nodeIds }) => {
    const members = nodeIds.flatMap(nodeId => boxesById.get(toFlowId(nodeId)) ?? []);
    const frame = members.length === nodeIds.length ? getGroupFrame(members.map(({ position, width, height }) => ({ ...position, width, height }))) : null;
    return frame ? [{ id, position: { x: frame.x, y: frame.y }, width: frame.width, height: frame.height }] : [];
  });
  return [...boxesById.values(), ...frames];
};

const getSelectedIds = (current: readonly string[], changes: NodeChangeset<FlowNode>): string[] => {
  const selected = new Set(current);
  for (const change of changes) {
    if (change.type !== 'select') continue;
    if (change.selected) selected.add(change.id);
    else selected.delete(change.id);
  }
  return [...selected];
};

const EmptyState = ({ onAdd, hasWorkflows, onOpenWorkflows }: { onAdd: (choice: AddChoice) => void; hasWorkflows: boolean; onOpenWorkflows: (anchor: HTMLElement) => void }) => {
  const { t } = useLocale();
  const choices = ['text', 'image', 'video'] as const;
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center px-[24px]">
      <div className="flex flex-col items-center text-center">
        <NodeViewIcon className="size-[32px] text-gray-600" aria-hidden="true" />
        <h2 className="mt-[16px] text-[15px] font-semibold leading-[20px] text-gray-200">{t('nodes.empty.title')}</h2>
        <p className="mt-[6px] text-[13px] leading-[19px] text-gray-400">{t('nodes.empty.body')}</p>
        <div className="pointer-events-auto mt-[18px] flex gap-[8px]">
          {choices.map(choice => (
            <button
              key={choice}
              type="button"
              onClick={() => onAdd(choice)}
              className="flex h-[34px] items-center gap-[8px] whitespace-nowrap rounded-[9px] border border-[#343a44] bg-[#15181e] px-[14px] text-[13px] text-gray-100 transition-colors hover:border-[#566073] hover:bg-[#252a33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70"
            >
              <span className="size-[8px] rounded-[3px]" style={{ backgroundColor: getPortColor(choice) }} aria-hidden="true" />
              {t(`nodes.add.${choice}`)}
            </button>
          ))}
        </div>
        {hasWorkflows && (
          <button
            type="button"
            onClick={event => onOpenWorkflows(event.currentTarget)}
            className="pointer-events-auto mt-[12px] h-[28px] rounded-[7px] px-[12px] text-[13px] text-sky-300 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70"
          >
            {t('nodes.workflows.start')}
          </button>
        )}
      </div>
    </div>
  );
};

const getPaneSize = ({ clientWidth, clientHeight, dataset }: HTMLElement): PaneSize => ({ width: clientWidth, height: clientHeight, topInset: Number(dataset.topInset ?? 0) });

const NoticePill = ({ text, isRaised }: { text: string; isRaised: boolean }) => (
  <div className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-[40px] ${isRaised ? 'bottom-[126px]' : 'bottom-[78px]'}`} aria-hidden="true">
    <span className="rounded-full border border-white/10 bg-gray-950/95 px-[16px] py-[8px] text-[13px] leading-[18px] text-gray-100 shadow-xl shadow-black/40">{text}</span>
  </div>
);

const FocusChip = ({ shown, total, topInset, onShowAll }: { shown: number; total: number; topInset: number; onShowAll: () => void }) => {
  const { t } = useLocale();
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10 flex justify-center" style={{ top: `calc(${SIDE_PANEL_TOP_OFFSET} + ${topInset}px)` }}>
      <div className="pointer-events-auto flex h-[32px] items-center gap-[10px] rounded-full border border-white/10 bg-gray-950/90 pl-[14px] pr-[4px] text-[12px] text-gray-300 shadow-lg shadow-black/30">
        <span className="whitespace-nowrap tabular-nums">{t('nodes.focus.shown', { shown, total })}</span>
        <button
          type="button"
          onClick={onShowAll}
          className="h-[24px] whitespace-nowrap rounded-full bg-white/10 px-[10px] font-semibold text-gray-100 transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70"
        >
          {t('nodes.focus.showAll')}
        </button>
      </div>
    </div>
  );
};

const NodeFlow = ({
  graph, edits, editors, models, items, itemStates, nodeNotes, editing: { start: startEdit, activeFlowId }, runNode, cancelRun, dismissInterrupted, liveTexts, autoDownloads, runs, openKeys, chains, templates, isItemBusy, showsDetails, placeFiles, refuseLink, copyText, onDraggingChange,
  focusToken, isActive, trackpadMode, scaleStore, viewApiRef, openingViewportRef, viewPlace, documentVersion, onClearFocus,
  toggleFold, showSettings, onShowSettingsChange, map, topInset = 0,
}: NodeViewProps) => {
  const { t } = useLocale();
  const { selectedFlowIds, selectNodes, focusNodeIds } = graph;
  const { getViewport, setViewport, zoomTo, screenToFlowPosition } = useReactFlow<FlowNode, FlowEdge>();
  const lod = useViewportStore(state => getNodeLod(state.transform[2]));
  const paneWidth = useViewportStore(state => state.width);
  const paneHeight = useViewportStore(state => state.height);
  const isMeasured = paneWidth > 0 && paneHeight > 0;
  const rootRef = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState({ id: 0, text: '', isBlind: false });
  const [notice, setNotice] = useState<{ text: string; isBlind: boolean } | null>(null);
  const [editedNode] = useState(() => createValueStore<string | null>(null));
  const [renamingNode] = useState(() => createValueStore<string | null>(null));
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [addRequest, setAddRequest] = useState<AddRequest | null>(null);
  const [chainRequest, setChainRequest] = useState<ChainRequestView | null>(null);
  const [workflowsRequest, setWorkflowsRequest] = useState<WorkflowsRequest | null>(null);
  const workflowsButtonRef = useRef<HTMLButtonElement>(null);
  const hasWorkflows = useSyncExternalStore(templates.store.subscribe, () => templates.store.get().templates.length > 0);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const chainState = useSyncExternalStore(chains.store.subscribe, chains.store.get);
  const isChainRunning = chainState !== null && !chainState.ending;
  const [wireMenu, setWireMenu] = useState<WireMenuRequest | null>(null);

  const { isBlind } = models;
  const announce = useCallback((text: string) => setAnnouncement(({ id }) => ({ id: id + 1, text, isBlind })), [isBlind]);
  const notify = useCallback((text: string) => {
    announce(text);
    setNotice({ text, isBlind });
  }, [announce, isBlind]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const placement = useNodePlacement({
    nodes: graph.nodes, edges: graph.edges, selectedEdgeId, onMove: edits.move, onDraggingChange,
  });
  const { nodes, edges, settle, isDragging } = placement;
  const groups = graph.view?.groups ?? NO_GROUPS;
  const { ids: { toFlowId } } = graph;
  const isEmpty = nodes.length === 0;

  const fittedIds = useRef<readonly string[] | null | undefined>(undefined);
  const destination = useRef<NodeViewport | null>(null);
  const showViewport = useCallback((viewport: NodeViewport, duration: number) => {
    const hasSize = (rootRef.current?.getBoundingClientRect().width ?? 0) > 0;
    destination.current = viewport;
    void setViewport(viewport, { duration: hasSize ? duration : 0 }).then(() => {
      if (destination.current === viewport) destination.current = null;
    });
    scaleStore.set(viewport.zoom);
  }, [scaleStore, setViewport]);

  const fit = useCallback((nodeIds?: readonly string[], duration = getAnimationDuration()): boolean => {
    const root = rootRef.current;
    const wanted = nodeIds ? new Set(nodeIds) : null;
    const boxes = withGroupFrames(nodes.filter(node => !wanted || wanted.has(node.id)), groups, toFlowId);
    const viewport = root ? fitNodes(boxes, { ...getPaneSize(root), hasTopChip: focusNodeIds !== null }) : null;
    if (!viewport) return false;
    showViewport(viewport, duration);
    fittedIds.current = nodeIds ?? null;
    return true;
  }, [focusNodeIds, groups, nodes, showViewport, toFlowId]);

  const latest = useRef({ fit, focusNodeIds, focusToken, nodes, graph, models, selectedFlowIds, selectedEdgeId, runNode });
  useLayoutEffect(() => { latest.current = { fit, focusNodeIds, focusToken, nodes, graph, models, selectedFlowIds, selectedEdgeId, runNode }; });

  const getSubject = useCallback((): NodeSubject | null => {
    const { focusNodeIds: focused, graph: { view, ids }, nodes: current } = latest.current;
    const focusedNodes = focused ? current.filter(({ id }) => focused.has(id)) : [];
    const chosen = focusedNodes.length > 0 ? focusedNodes : current.filter(({ data }) => data.canvasSelected);
    const last = chosen.at(-1);
    if (last) return { nodeIds: new Set(chosen.map(({ id }) => id)), anchorId: last.id };
    const newest = view ? getNewestWorkflow(view.nodes, view.edges) : null;
    return newest && { nodeIds: new Set([...newest.nodeIds].map(ids.toFlowId)), anchorId: ids.toFlowId(newest.anchorId) };
  }, []);

  const getNodeElement = useCallback((nodeId: string): HTMLElement | null => (
    rootRef.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`) ?? null
  ), []);

  const hasOpened = useRef(false);
  const nodeToEdit = useRef<string | null>(null);
  const showEditedNode = useCallback((nodeId: string, hasAnimation = true) => {
    selectNodes([nodeId]);
    if (!hasOpened.current) {
      nodeToEdit.current = nodeId;
      return;
    }
    const initial = getViewport();
    const show = (attempt: number, shownTop?: number) => {
      const root = rootRef.current;
      const node = latest.current.nodes.find(({ id }) => id === nodeId);
      if (!root || !node) return;
      const workTop = getChipsTop(getNodeElement(nodeId));
      if (attempt === 0 || workTop !== shownTop) {
        fittedIds.current = undefined;
        const pane = getPaneSize(root);
        showViewport(getEditingViewport({ box: toNodeBox(node), workTop: workTop ?? 0 }, initial, pane, readObstacles(root)), hasAnimation ? getAnimationDuration() : 0);
      }
      if (workTop === undefined && attempt < MAX_FOCUS_ATTEMPTS) requestAnimationFrame(() => show(attempt + 1, workTop));
    };
    show(0);
  }, [getNodeElement, getViewport, selectNodes, showViewport]);

  const nodeToShow = useRef<string | null>(null);
  const fitNode = useCallback((nodeId: string, duration?: number) => {
    latest.current.fit([latest.current.graph.ids.toFlowId(nodeId)], duration);
  }, []);
  const showNode = useCallback((nodeId: string) => {
    selectNodes([nodeId]);
    if (hasOpened.current) fitNode(nodeId);
    else nodeToShow.current = nodeId;
  }, [fitNode, selectNodes]);

  useEffect(() => {
    const root = rootRef.current;
    if (!isMeasured || isEmpty || !root) return;
    const { focusNodeIds: focused, nodes: current } = latest.current;
    if (hasOpened.current && !focused) return;
    const pane = { ...getPaneSize(root), hasTopChip: focused !== null };
    const boxes = current.map(toNodeBox);
    const subject = getSubject();
    const memory = viewPlace.take();
    const isFocusRequest = focused !== null && memory?.focusToken !== focusToken;
    const restored = memory && !isFocusRequest ? restoreViewport(memory, pane) : null;
    const isUseful = restored !== null && (!memory?.isFromFile || memory.fittedIds === null || getNodesOnScreen(boxes, restored, pane).length > 0);
    const kept = isUseful ? memory : null;
    const remembered = openingViewportRef.current ?? (isUseful ? restored : null);
    openingViewportRef.current = null;
    const viewport = remembered ?? (focused && subject ? getReadableViewport(boxes, subject, pane) : getOpeningViewport(boxes, subject, pane));
    if (viewport) showViewport(viewport, hasOpened.current ? getAnimationDuration() : 0);
    fittedIds.current = kept && remembered ? kept.fittedIds : undefined;
    if (fittedIds.current === null) latest.current.fit(undefined, 0);
    hasOpened.current = true;
    if (nodeToEdit.current !== null) showEditedNode(nodeToEdit.current, false);
    nodeToEdit.current = null;
    if (nodeToShow.current !== null) fitNode(nodeToShow.current, 0);
    nodeToShow.current = null;
  }, [documentVersion, fitNode, focusToken, getSubject, isEmpty, isMeasured, openingViewportRef, showEditedNode, showViewport, viewPlace]);

  const lastArrangement = useRef({ nodes, showSettings });
  const isTidying = useRef(false);
  useLayoutEffect(() => {
    const previous = lastArrangement.current;
    lastArrangement.current = { nodes, showSettings };
    const isRearranged = previous.showSettings !== showSettings || (isTidying.current && previous.nodes !== nodes);
    const root = rootRef.current;
    if (!isRearranged || !hasOpened.current || !root || root.clientWidth === 0) return;
    isTidying.current = false;
    if (fittedIds.current !== undefined) {
      latest.current.fit(fittedIds.current ?? undefined, 0);
      return;
    }
    const pane = getPaneSize(root);
    showViewport(holdPlace(previous.nodes.map(toNodeBox), nodes.map(toNodeBox), getViewport(), pane), 0);
  }, [getViewport, nodes, showSettings, showViewport]);

  const isPanning = useRef(false);
  const lastShown = useRef(nodes);
  useLayoutEffect(() => {
    const before = lastShown.current;
    lastShown.current = nodes;
    const root = rootRef.current;
    const { selectedFlowIds: [nodeId, ...others] } = latest.current;
    if (before === nodes || !root || nodeId === undefined || others.length > 0 || isPanning.current || isDragging()) return;
    const previous = before.find(({ id }) => id === nodeId);
    const current = nodes.find(({ id }) => id === nodeId);
    if (!previous || !current || previous.data.isOpen !== current.data.isOpen || (previous.height ?? 0) >= (current.height ?? 0)) return;
    const viewport = keepBottomClear(toNodeBox(previous), toNodeBox(current), getViewport(), getPaneSize(root), readObstacles(root));
    if (!viewport) return;
    fittedIds.current = undefined;
    showViewport(viewport, getAnimationDuration());
  }, [getViewport, isDragging, nodes, showViewport]);

  const lastPaneSize = useRef({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const previous = lastPaneSize.current;
    lastPaneSize.current = { width: paneWidth, height: paneHeight };
    if (previous.width === 0 || (previous.width === paneWidth && previous.height === paneHeight)) return;
    if (openingViewportRef.current) {
      showViewport(openingViewportRef.current, 0);
      openingViewportRef.current = null;
      fittedIds.current = undefined;
      return;
    }
    if (fittedIds.current !== undefined) {
      latest.current.fit(fittedIds.current ?? undefined, 0);
      return;
    }
    const { x, y, zoom } = getViewport();
    void setViewport({ x: x + (paneWidth - previous.width) / 2, y, zoom });
  }, [getViewport, openingViewportRef, paneHeight, paneWidth, setViewport, showViewport]);

  useLayoutEffect(() => {
    const read = () => (hasOpened.current ? {
      viewport: destination.current ?? getViewport(), pane: lastPaneSize.current, documentVersion, focusToken: latest.current.focusToken, fittedIds: fittedIds.current,
    } : null);
    viewPlace.setLive(read);
    return () => {
      viewPlace.setLive(null);
      const memory = read();
      if (memory) viewPlace.remember(memory);
    };
  }, [documentVersion, getViewport, viewPlace]);

  useEffect(() => nodeThumbnails.release, []);

  const shownCount = focusNodeIds?.size;
  const hadFocus = useRef(false);
  useEffect(() => {
    if (shownCount !== undefined) announce(t('nodes.focus.shown', { shown: shownCount, total: nodes.length }));
    else if (hadFocus.current) announce(t('nodes.focus.allShown'));
    hadFocus.current = shownCount !== undefined;
  }, [nodes.length, shownCount, t]);

  useEffect(() => {
    if (isActive && isCanvasHoldingFocus()) rootRef.current?.focus({ preventScroll: true });
  }, [focusToken, isActive]);

  const focusNodeField = useCallback((nodeId: string) => {
    const tryFocus = (attempt: number) => {
      const element = getNodeElement(nodeId);
      const isMedia = latest.current.nodes.find(({ id }) => id === nodeId)?.data.view.kind === 'media';
      const field = element?.querySelector<HTMLElement>('textarea:not(:disabled), [data-autofocus], [data-autofocus-within] button') ?? (isMedia || attempt === MAX_FOCUS_ATTEMPTS ? element?.querySelector<HTMLElement>('[data-node-body] button:not(:disabled)') : undefined);
      if (field) field.focus({ preventScroll: true });
      else if (attempt < MAX_FOCUS_ATTEMPTS) requestAnimationFrame(() => tryFocus(attempt + 1));
      else element?.focus({ preventScroll: true });
    };
    tryFocus(0);
  }, [getNodeElement]);

  const centerOn = useCallback((center: Point, isPanningMap: boolean) => {
    const root = rootRef.current;
    if (!root) return;
    const { zoom } = getViewport();
    const pane = getPaneSize(root);
    fittedIds.current = undefined;
    showViewport({ x: pane.width / 2 - center.x * zoom, y: pane.height / 2 - center.y * zoom, zoom }, isPanningMap ? 0 : getAnimationDuration());
  }, [getViewport, showViewport]);

  useEffect(() => {
    if (hasOpened.current && fittedIds.current !== undefined) latest.current.fit(fittedIds.current ?? undefined, 0);
  }, [topInset]);

  const nodeToReveal = useRef<string | null>(null);
  const revealNode = useCallback((nodeId: string) => {
    const root = rootRef.current;
    const node = latest.current.nodes.find(({ id }) => id === nodeId);
    if (!root || !node) {
      nodeToReveal.current = nodeId;
      return;
    }
    nodeToReveal.current = null;
    const viewport = revealBox(toNodeBox(node), getViewport(), getPaneSize(root));
    if (!viewport) return;
    fittedIds.current = undefined;
    showViewport(viewport, getAnimationDuration());
  }, [getViewport, showViewport]);
  useEffect(() => {
    if (nodeToReveal.current !== null) revealNode(nodeToReveal.current);
  }, [nodes, revealNode]);

  const openNode = useCallback((nodeId: string) => {
    if (latest.current.nodes.find(({ id }) => id === nodeId)?.data.isOpen === false) toggleFold(nodeId);
    setSelectedEdgeId(null);
    selectNodes([nodeId]);
    revealNode(nodeId);
    focusNodeField(nodeId);
  }, [focusNodeField, revealNode, selectNodes, toggleFold]);

  const getPaneCenter = useCallback((): Point => {
    const bounds = rootRef.current?.getBoundingClientRect();
    return bounds ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 } : { x: 0, y: 0 };
  }, []);

  const getPositionBeside = useCallback((nodeId: string): Point => {
    const { position: { x, y } = { x: 0, y: 0 }, width = 0 } = latest.current.nodes.find(({ id }) => id === nodeId) ?? {};
    return { x: x + width + NEXT_NODE_GAP, y };
  }, []);

  const listSelectedMedia = useCallback((): FlowNode[] => {
    const { nodes: current, selectedFlowIds: selectedIds } = latest.current;
    return selectedIds.flatMap(selectedId => current.find(node => node.id === selectedId && holdsMedia(node)) ?? []);
  }, []);

  const getNewNodePosition = useCallback((): Point => {
    const { nodes: current, selectedFlowIds: [selectedId, ...others] } = latest.current;
    const selectedNode = others.length === 0 ? current.find(({ id }) => id === selectedId) : undefined;
    if (selectedNode) return getPositionBeside(selectedNode.id);
    const media = listSelectedMedia();
    if (media.length > 0) {
      return {
        x: Math.max(...media.map(({ position, width = 0 }) => position.x + width)) + NEXT_NODE_GAP,
        y: Math.min(...media.map(({ position }) => position.y)),
      };
    }
    const center = screenToFlowPosition(getPaneCenter());
    return { x: center.x - NEW_NODE_OFFSET.x, y: center.y - NEW_NODE_OFFSET.y };
  }, [getPaneCenter, getPositionBeside, listSelectedMedia, screenToFlowPosition]);

  const openAddMenu = useCallback((anchor?: HTMLElement) => {
    setAddRequest({ anchor: anchor ?? getPaneCenter(), position: getNewNodePosition(), usesSelection: true });
  }, [getNewNodePosition, getPaneCenter]);

  const getLinkFilter = useCallback((link: NodeLink): AddFilter | undefined => {
    const linkedId = 'from' in link ? link.from.nodeId : link.to.nodeId;
    const data = latest.current.nodes.find(({ id }) => id === linkedId)?.data;
    if ('from' in link) return data?.outputType ? { gives: data.outputType } : undefined;
    return { takes: data?.inputs.find(({ id }) => id === link.to.port)?.accepts ?? [] };
  }, []);

  const openLinkedAddMenu = useCallback((link: NodeLink, screen: Point, anchor: PopoverAnchor = screen) => {
    const flowPoint = screenToFlowPosition(screen);
    const isForward = 'from' in link;
    setAddRequest({
      anchor, link, filter: getLinkFilter(link), position: { x: isForward ? flowPoint.x : flowPoint.x - 340, y: flowPoint.y - 50 },
    });
  }, [getLinkFilter, screenToFlowPosition]);

  const connections = useNodeConnections({ edits, nodes: graph.nodes, selectedIds: selectedFlowIds, notify, announce, onDropOnPane: openLinkedAddMenu, t });
  const { connecting, connectFrom, describeProblem, reportLinks } = connections;

  const arrivedUploads = useRef<readonly ArrivedUploads[]>([]);
  const showArrivedUploads = useCallback(() => {
    const { graph: { view, ids }, nodes: current } = latest.current;
    const root = rootRef.current;
    if (!view || !root) return;
    const findUploaded = (itemIds: readonly string[]) => itemIds.flatMap(itemId => {
      const nodeId = view.nodeIdByItemId.get(itemId);
      return current.find(({ id }) => nodeId !== undefined && id === ids.toFlowId(nodeId)) ?? [];
    });
    const batches = arrivedUploads.current;
    const isShown = ({ itemIds: waiting }: ArrivedUploads): boolean => findUploaded(waiting).length === waiting.length;
    const ready = batches.filter(isShown);
    const last = ready.at(-1);
    if (!last) return;
    arrivedUploads.current = batches.slice(batches.indexOf(last) + 1);
    ready.slice(0, -1).forEach(batch => {
      const target = current.find(({ id }) => id === batch.intoId);
      if (target) reportLinks(edits.findLeftOut(batch.itemIds, target.id), getShortName(target.data, t));
    });
    const { itemIds, intoId } = last;
    const uploaded = findUploaded(itemIds);
    const into = current.find(({ id }) => id === intoId);
    const shown = into ? [...uploaded, into] : uploaded;
    onClearFocus();
    setSelectedEdgeId(null);
    selectNodes((into ? [into] : uploaded).map(({ id }) => id));
    if (into) reportLinks(edits.findLeftOut(itemIds, into.id), getShortName(into.data, t));
    else announce(t('nodes.added', { node: listNames(uploaded.map(({ data }) => getShortName(data, t)), t) }));
    const [only, ...others] = shown;
    if (others.length === 0) revealNode(only.id);
    else if (!shown.every(node => isFullyOnScreen(toNodeBox(node), getViewport(), getPaneSize(root)))) latest.current.fit(shown.map(({ id }) => id));
  }, [announce, edits, getViewport, onClearFocus, reportLinks, revealNode, selectNodes, t]);
  useEffect(showArrivedUploads, [nodes, showArrivedUploads]);

  const addFiles = useCallback((files: ArrayLike<File>, target: UploadTarget) => {
    void placeFiles(files, target).then(itemIds => {
      const staysInPlace = target.replacesId !== undefined || (target.slotId !== undefined && itemIds.length === 1);
      if (itemIds.length === 0 || staysInPlace) return;
      arrivedUploads.current = [...arrivedUploads.current, { itemIds, intoId: target.intoId }];
      showArrivedUploads();
    });
  }, [placeFiles, showArrivedUploads]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<UploadTarget>({});
  const chooseFiles = useCallback((target: UploadTarget, isSingle: boolean, accept = ANY_MEDIA) => {
    const input = fileInputRef.current;
    if (!input) return;
    uploadTarget.current = target;
    input.multiple = !isSingle;
    input.accept = accept;
    input.click();
  }, []);
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { files } = event.target;
    if (files && files.length > 0) addFiles([...files], uploadTarget.current);
    event.target.value = '';
  };

  const addChosen = useCallback((choice: AddChoice, request: Pick<AddRequest, 'position' | 'link' | 'usesSelection'>, atSeconds?: number) => {
    const { position, usesSelection = false } = request;
    const [first, ...others] = usesSelection && !CHOICES_WITHOUT_INPUT.includes(choice) ? listSelectedMedia().map(({ id }) => ({ nodeId: id })) : [];
    const link: NodeLink | undefined = request.link ?? (first && { from: first, others });
    if (choice === 'media' && link && 'to' in link) {
      chooseFiles({ position, to: link.to }, true);
      return;
    }
    const added = edits.add(createChosenNode(choice, latest.current.models, atSeconds), position, link);
    setSelectedEdgeId(null);
    selectNodes([added.nodeId]);
    revealNode(added.nodeId);
    focusNodeField(added.nodeId);
    const label = t(getAddLabelKey(choice));
    const { refusal, connected = [], skipped = [] } = added;
    const fits = connected.length > 0 || skipped.some(({ refusal: { reason } }) => reason === 'port_full');
    if (refusal) notify(describeRefusal(refusal, t));
    else if ((usesSelection && !fits) || !reportLinks({ connected, skipped }, label)) announce(t('nodes.added', { node: label }));
  }, [chooseFiles, edits, focusNodeField, listSelectedMedia, notify, reportLinks, revealNode, selectNodes, t]);

  const addToolBeside = useCallback((nodeId: string, itemId: string, tool: ItemToolChoice) => {
    const source = latest.current.nodes.find(({ id }) => id === nodeId)?.data;
    const item = source?.items.find(({ id }) => id === itemId);
    const isPinned = source !== undefined && source.view.kind !== 'media';
    addChosen(tool, { position: getPositionBeside(nodeId), link: { from: { nodeId, ...(isPinned ? { itemId } : {}) } } }, item && getClipElement(item)?.currentTime);
  }, [addChosen, getPositionBeside]);

  const addToPane = useCallback((choice: AddChoice) => {
    const position = getNewNodePosition();
    if (choice === 'media') chooseFiles({ position }, false);
    else addChosen(choice, { position, usesSelection: true });
  }, [addChosen, chooseFiles, getNewNodePosition]);

  const startChain = useCallback(({ version, steps }: Pick<ChainReview, 'version' | 'steps'>) => {
    void chains.start(toChainRequest({ version, steps })).then(({ status }) => {
      if (status === 'busy') notify(t('nodes.chain.busy'));
    });
  }, [chains, notify, t]);

  const run = useCallback((nodeId: string) => {
    if (chains.hasFreeInputsToRun(nodeId)) {
      const prepared = chains.prepare({ kind: 'freeUpstream', nodeId });
      if (prepared.status !== 'ready') {
        notify(prepared.status === 'locked' ? prepared.message : t('nodes.chain.busy'));
        return;
      }
      if (prepared.review.steps.length > 0) {
        startChain(prepared.review);
        return;
      }
    }
    void latest.current.runNode(nodeId).then(outcome => {
      if (outcome.status !== 'blocked') return;
      openNode(nodeId);
      notify(latest.current.models.scrub(outcome.message));
    });
  }, [chains, notify, openNode, startChain, t]);

  const scrub = useCallback((text: string) => models.scrub(text), [models]);
  useRunAnnouncements({ runs, chainState, nodes: graph.nodes, scrub, announce, t });
  const chosenIds = selectedFlowIds.length > 1 ? listSelectedRunnableIds(nodes) : [];
  const requestChain = useCallback((scope: ChainScope, title: string) => {
    const prepared = chains.prepare(scope);
    if (prepared.status !== 'ready') {
      notify(prepared.status === 'locked' ? prepared.message : t('nodes.chain.busy'));
      return;
    }
    const { review } = prepared;
    const [firstBlocked] = review.blocked;
    if (scope.kind === 'upstream' && review.steps.length === 1) run(scope.nodeId);
    else if (scope.kind === 'upstream' && review.steps.length === 0 && firstBlocked) {
      openNode(firstBlocked.nodeId);
      notify(firstBlocked.nodeId === scope.nodeId ? firstBlocked.reason : `${firstBlocked.name}. ${firstBlocked.reason}`);
    } else if (review.steps.length + review.blocked.length === 0) {
      notify(review.bypassed.length > 0 ? t('nodes.chain.onlyBypassed', { count: review.bypassed.length }) : t('nodes.chain.upToDate'));
    }
    else if (review.steps.length > 0 && review.steps.every(({ cost }) => cost === 'free')) {
      startChain(review);
      if (review.blocked.length > 0) notify(t('nodes.chain.someBlocked', { count: review.blocked.length }));
    } else setChainRequest({ title, review });
  }, [chains, notify, openNode, run, startChain, t]);
  const runChosen = useCallback((nodeIds: readonly string[]) => {
    if (nodeIds.length > 0) requestChain({ kind: 'nodes', nodeIds }, t('nodes.chain.title.selected'));
  }, [requestChain, t]);
  const confirmChain = (steps: ChainReviewStep[]) => {
    if (!chainRequest) return;
    setChainRequest(null);
    startChain({ version: chainRequest.review.version, steps });
  };

  const startRenaming = useCallback((nodeId: string) => {
    setSelectedEdgeId(null);
    selectNodes([nodeId]);
    if (getNodeLod(getViewport().zoom) !== 'full') latest.current.fit([nodeId]);
    renamingNode.set(nodeId);
  }, [getViewport, renamingNode, selectNodes]);
  const nameNode = useCallback((nodeId: string, name: string | null) => {
    renamingNode.set(null);
    if (name !== null) {
      const before = getStoredName(edits, nodeId);
      edits.update(nodeId, { title: name });
      const after = getStoredName(edits, nodeId);
      if (after !== before) announce(after ? t('nodes.name.renamed', { name: after }) : t('nodes.name.cleared'));
    }
    const element = getNodeElement(nodeId);
    if (element?.contains(document.activeElement)) element.focus({ preventScroll: true });
  }, [edits, getNodeElement, renamingNode, t]);

  const startRenamingGroup = (groupId: string | null) => {
    const group = groups.find(({ id }) => id === groupId);
    if (group && lod !== 'full') fit(group.nodeIds.map(toFlowId));
    setRenamingGroupId(groupId);
  };
  const groupNodes = useCallback((nodeIds: readonly string[]) => {
    const { graph: { view }, nodes: current } = latest.current;
    const chosen = new Set(nodeIds);
    const color = current.filter(node => chosen.has(node.id) && node.data.outputType).at(-1)?.data.outputType ?? 'image';
    const groupId = edits.group(nodeIds, { title: t('nodes.group.defaultName', { number: (view?.groups.length ?? 0) + 1 }), color });
    if (groupId === null) return;
    setRenamingGroupId(groupId);
    announce(t('nodes.group.created', { count: chosen.size }));
  }, [edits, t]);
  const ungroup = useCallback((groupId: string) => {
    if (edits.ungroup(groupId)) announce(t('nodes.group.removed'));
    rootRef.current?.focus({ preventScroll: true });
  }, [edits, t]);
  const bypassNodes = useCallback((nodeIds: readonly string[], wanted?: boolean) => {
    if (nodeIds.length === 0) return;
    const { isBypassed, changedIds } = edits.bypass(nodeIds, wanted);
    if (changedIds.length === 0) notify(t('nodes.bypass.unavailable'));
    else announce(t(isBypassed ? 'nodes.bypass.on' : 'nodes.bypass.off', { count: changedIds.length }));
  }, [edits, notify, t]);
  const toggleBypass = useCallback((focusedNodeId?: string) => {
    const { selectedFlowIds: chosen } = latest.current;
    bypassNodes(chosen.length > 0 || focusedNodeId === undefined ? chosen : [focusedNodeId]);
  }, [bypassNodes]);
  const groupSelected = useCallback(() => {
    if (latest.current.selectedFlowIds.length > 0) groupNodes(latest.current.selectedFlowIds);
  }, [groupNodes]);

  const saveWorkflow = useCallback((nodeIds: readonly string[]) => {
    setWorkflowsRequest({ anchor: workflowsButtonRef.current ?? getPaneCenter(), savedNodeIds: nodeIds });
  }, [getPaneCenter]);
  const nodesToFit = useRef<readonly string[] | null>(null);
  useEffect(() => {
    const ids = nodesToFit.current;
    if (!ids?.every(id => nodes.some(node => node.id === id))) return;
    nodesToFit.current = null;
    latest.current.fit(ids);
  }, [nodes]);
  const insertWorkflow = useCallback((templateId: string, center?: Point) => {
    const result = templates.insert(templateId, center ?? screenToFlowPosition(getPaneCenter()));
    if (result.ok === false) {
      notify(describeWorkflowProblem(result.reason, t));
      return;
    }
    const { nodeIds, template, unavailableIds } = result;
    const name = templates.getShownName(template);
    nodesToFit.current = nodeIds;
    setSelectedEdgeId(null);
    selectNodes(nodeIds);
    onClearFocus();
    if (unavailableIds.length > 0) notify(t('nodes.workflows.insertedUnavailable', { name, count: unavailableIds.length }));
    else announce(t('nodes.workflows.inserted', { name }));
    rootRef.current?.focus({ preventScroll: true });
  }, [getPaneCenter, notify, onClearFocus, screenToFlowPosition, selectNodes, t, templates]);

  const removeWire = useCallback((edgeId: string) => {
    setSelectedEdgeId(null);
    if (edits.disconnect(edgeId)) announce(t('nodes.wire.removed'));
  }, [edits, t]);

  const removeNodes = useCallback((nodeIds: readonly string[]) => {
    const { removedIds } = edits.remove(nodeIds);
    if (removedIds.length === 0) notify(t('nodes.showsCanvasItems'));
    else announce(t('nodes.removed', { count: removedIds.length }));
    rootRef.current?.focus({ preventScroll: true });
  }, [edits, notify, t]);

  const removeSelected = useCallback(() => {
    const { selectedEdgeId: edgeId, selectedFlowIds: nodeIds } = latest.current;
    if (edgeId !== null) removeWire(edgeId);
    else if (nodeIds.length > 0) removeNodes(nodeIds);
  }, [removeNodes, removeWire]);

  const ConnectionLine = useMemo(() => createConnectionLine(describeProblem), [describeProblem]);

  const actions = useMemo<NodeActions>(() => ({
    edits,
    editors,
    editedNode,
    renamingNode,
    startRenaming,
    nameNode,
    items,
    run,
    cancelRun: nodeId => { cancelRun(nodeId); },
    dismissInterrupted: nodeId => {
      if (dismissInterrupted(nodeId)) getNodeElement(nodeId)?.focus({ preventScroll: true });
    },
    liveTexts,
    autoDownloads,
    openKeys,
    addToolFor: addToolBeside,
    writeFrom: nodeId => addChosen('aiText', { position: getPositionBeside(nodeId), link: { from: { nodeId }, port: 'text' } }),
    runWithInputs: nodeId => requestChain({ kind: 'upstream', nodeId }, t('nodes.chain.title.upstream')),
    groupNodes: nodeId => groupNodes(latest.current.selectedFlowIds.includes(nodeId) ? latest.current.selectedFlowIds : [nodeId]),
    setBypass: (nodeId, isBypassed) => bypassNodes(latest.current.selectedFlowIds.includes(nodeId) ? latest.current.selectedFlowIds : [nodeId], isBypassed),
    ungroup,
    saveWorkflow: nodeId => saveWorkflow(latest.current.selectedFlowIds.includes(nodeId) ? latest.current.selectedFlowIds : [nodeId]),
    startEdit,
    copyText,
    removeWire,
    chooseFile: slotId => chooseFiles({ slotId }, true),
    addFromPort: ({ nodeId, port }, anchor) => {
      const bounds = anchor.getBoundingClientRect();
      const reach = port ? -PORT_LINK_GAP : PORT_LINK_GAP;
      openLinkedAddMenu(port ? { to: { nodeId, port } } : { from: { nodeId } }, { x: bounds.left + reach, y: bounds.top }, anchor as HTMLElement);
    },
    goToNode: nodeId => {
      selectNodes([nodeId]);
      latest.current.fit([nodeId]);
    },
    toggleFold,
    changeMode: (nodeId, mode) => {
      editors.flush();
      edits.updateRecipe(nodeId, recipe => latest.current.models.switchMode(recipe, mode));
    },
    replaceFile: nodeId => {
      const item = latest.current.nodes.find(({ id }) => id === nodeId)?.data.pickedItem;
      if (item) chooseFiles({ replacesId: nodeId }, true, `${item.mediaType}/*`);
    },
    removeNode: nodeId => removeNodes([nodeId]),
    duplicateNode: nodeId => {
      const copyId = edits.duplicate(nodeId, DUPLICATE_OFFSET);
      if (copyId !== null) selectNodes([copyId]);
    },
  }), [addChosen, addToolBeside, autoDownloads, bypassNodes, cancelRun, chooseFiles, copyText, dismissInterrupted, editedNode, editors, edits, getNodeElement, getPositionBeside, groupNodes, items, liveTexts, nameNode, openKeys, openLinkedAddMenu, removeNodes, removeWire, renamingNode, requestChain, run, saveWorkflow, selectNodes, startEdit, startRenaming, t, toggleFold, ungroup]);

  const data = useMemo<NodeViewData>(
    () => ({ view: graph.view, images: graph.images, models, isItemBusy, showsDetails, itemStates }),
    [graph.images, graph.view, isItemBusy, itemStates, models, showsDetails],
  );

  useLayoutEffect(() => {
    viewApiRef.current = {
      getView: () => {
        const root = rootRef.current;
        if (!root || root.clientWidth === 0) return null;
        const viewport = destination.current ?? getViewport();
        const boxes = latest.current.nodes.map(node => ({ ...toNodeBox(node), id: latest.current.graph.ids.toNodeId(node.id) ?? node.id }));
        return { scale: viewport.zoom, visibleNodeIds: getNodesOnScreen(boxes, viewport, getPaneSize(root)) };
      },
      fit: nodeIds => latest.current.fit(nodeIds?.map(nodeId => latest.current.graph.ids.toFlowId(nodeId))),
      zoomBy: direction => {
        fittedIds.current = undefined;
        destination.current = null;
        void zoomTo(clampNodeZoom(getViewport().zoom * (direction === 'in' ? KEYBOARD_ZOOM_MULTIPLIER : KEYBOARD_ZOOM_OUT_MULTIPLIER)));
      },
      setScale: scale => {
        fittedIds.current = undefined;
        const next = clampNodeZoom(scale);
        destination.current = null;
        void zoomTo(next);
        return next;
      },
      runSelected: () => {
        const { selectedFlowIds: [nodeId, ...others], nodes: shown } = latest.current;
        const view = shown.find(({ id }) => id === nodeId)?.data.view;
        if (others.length > 0) runChosen(listSelectedRunnableIds(shown));
        else if (view && isRunnableView(view)) run(nodeId);
      },
      openAddMenu,
      chooseFiles: () => chooseFiles({ position: getNewNodePosition() }, false),
      addFiles: files => {
        const { nodes: current, selectedFlowIds: [selectedId, ...others] } = latest.current;
        const slot = others.length === 0 ? current.find(node => node.id === selectedId && isEmptySlot(node)) : undefined;
        addFiles(files, slot ? { slotId: slot.id } : { position: getNewNodePosition() });
      },
      removeSelected,
      groupSelected,
      toggleBypass: () => {
        toggleBypass();
        rootRef.current?.focus({ preventScroll: true });
      },
      getViewport,
      getCenter: () => (rootRef.current?.clientWidth ? screenToFlowPosition(getPaneCenter()) : null),
      showViewport: viewport => {
        fittedIds.current = undefined;
        showViewport(viewport, getAnimationDuration());
      },
      reveal: revealNode,
      showEditedNode,
      showNode,
    };
    return () => { viewApiRef.current = null; };
  }, [addFiles, chooseFiles, getNewNodePosition, getPaneCenter, getViewport, groupSelected, openAddMenu, removeSelected, revealNode, run, runChosen, screenToFlowPosition, showEditedNode, showNode, showViewport, toggleBypass, viewApiRef, zoomTo]);

  const handleKeyDown = useNodeViewShortcuts({
    onAdd: () => openAddMenu(),
    onSelectAll: () => selectNodes(nodes.map(({ id }) => id)),
    onConnect: (nodeId, anchor) => setWireMenu({ kind: 'connect', nodeId, anchor }),
    onDisconnect: (nodeId, anchor) => setWireMenu({ kind: 'disconnect', nodeId, anchor }),
    onEnter: openNode,
    onRename: startRenaming,
    onDelete: removeSelected,
    onGroup: groupSelected,
    onBypass: toggleBypass,
    onUngroup: nodeId => {
      const groupId = nodes.find(({ id }) => id === nodeId)?.data.groupId;
      if (groupId !== undefined) ungroup(groupId);
    },
    onEscape: () => {
      setSelectedEdgeId(null);
      selectNodes([]);
      onClearFocus();
    },
    getNodeInUse: () => (selectedFlowIds.length === 1 ? selectedFlowIds[0] : undefined),
  });

  const handleNodesChange = (changes: NodeChangeset<FlowNode>) => {
    if ([...changes].some(change => change.type === 'select' && change.selected)) setSelectedEdgeId(null);
    selectNodes(current => getSelectedIds(current, changes));
    placement.applyChanges(changes);
  };

  const handleDoubleClick = (event: MouseEvent<HTMLElement>) => {
    const { target, clientX, clientY } = event;
    if (!(target instanceof Element)) return;
    const point = { x: clientX, y: clientY };
    if (target.classList.contains('react-flow__pane')) {
      const position = screenToFlowPosition(point);
      setAddRequest({ anchor: point, position });
      return;
    }
    const nodeId = target.closest<HTMLElement>('.react-flow__node')?.dataset.id;
    if (nodeId && lod !== 'full') fit([nodeId]);
  };

  const findNodeToFill = (target: EventTarget): FlowNode | undefined => {
    const flowId = getFlowNodeId(target);
    return nodes.find(({ id, data: { view, inputs } }) => id === flowId && view.kind !== 'media' && inputs.length > 0);
  };
  const [dropNodeId, setDropNodeId] = useState<string | null>(null);
  const dropNode = nodes.find(({ id }) => id === dropNodeId);
  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const content = readDragKind(event.dataTransfer);
    event.dataTransfer.dropEffect = content ? 'copy' : 'none';
    setDropNodeId(content === 'files' ? findNodeToFill(event.target)?.id ?? null : null);
  };
  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropNodeId(null);
  };
  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDropNodeId(null);
    const { target, dataTransfer, clientX, clientY } = event;
    const files = [...dataTransfer.files];
    if (files.length === 0) {
      if (readDragKind(dataTransfer) === 'link') refuseLink();
      return;
    }
    const slotId = nodes.find(node => node.id === getFlowNodeId(target) && isEmptySlot(node))?.id;
    const into = findNodeToFill(target);
    if (slotId !== undefined) addFiles(files, { slotId });
    else addFiles(files, into ? { intoId: into.id } : { position: screenToFlowPosition({ x: clientX, y: clientY }) });
  };

  const isMostlyHidden = useCallback((node: FlowNode) => {
    const root = rootRef.current;
    return root !== null && isMostlyOffScreen(toNodeBox(node), getViewport(), getPaneSize(root));
  }, [getViewport]);
  const handleTab = useNodeTabbing({ nodes, getNodeElement, isMostlyHidden, onPan: () => { fittedIds.current = undefined; } });
  const paneHandlers = { onKeyDownCapture: handleTab, onKeyDown: handleKeyDown, onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop, onDoubleClick: handleDoubleClick };

  const closeWireMenu = (restoreFocus: boolean) => {
    if (restoreFocus) wireMenu?.anchor.focus({ preventScroll: true });
    setWireMenu(null);
  };

  const showAll = () => {
    onClearFocus();
    fit();
  };

  const ariaLabelConfig = useMemo(() => ({
    'node.a11yDescription.default': t('nodes.a11y.nodeHelp'),
    'edge.a11yDescription.default': t('nodes.a11y.wireHelp'),
    'node.a11yDescription.ariaLiveMessage': ({ direction }: { direction: string }) => (isDirection(direction) ? t(`nodes.a11y.moved.${direction}`) : ''),
  }), [t]);

  return (
    <section
      ref={rootRef}
      tabIndex={-1}
      aria-label={t('view.modeNodes')}
      className="group/nodes relative h-full w-full bg-black outline-none"
      data-node-view-root="true"
      data-top-inset={topInset}
      data-lod={lod}
      {...paneHandlers}
    >
      <NodeDotGrid width={paneWidth} height={paneHeight} />
      <NodeActionsProvider value={actions}>
        <NodeViewDataProvider value={data}><NodeNotesProvider value={nodeNotes}>
          <ConnectingWireProvider value={connecting}>
            <EditingNodeProvider value={activeFlowId}>
              <NodeLodProvider value={lod}>
                <ReactFlow<FlowNode, FlowEdge>
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={NODE_TYPES}
                  edgeTypes={EDGE_TYPES}
                  forceColorMode="dark"
                  ariaLabelConfig={ariaLabelConfig}
                  onNodesChange={handleNodesChange}
                  onNodeDragStart={placement.startDragging}
                  onNodeDragStop={placement.stopDragging}
                  onEdgeClick={(_event, edge) => {
                    selectNodes([]);
                    setSelectedEdgeId(edge.id);
                  }}
                  onPaneClick={() => setSelectedEdgeId(null)}
                  onConnectStart={connections.onConnectStart}
                  onConnect={connections.onConnect}
                  onConnectEnd={connections.onConnectEnd}
                  isValidConnection={connections.isValidConnection}
                  connectionLineComponent={ConnectionLine}
                  connectionRadius={CONNECTION_RADIUS}
                  connectOnClick={false}
                  onMoveStart={event => {
                    isPanning.current = event !== null;
                    if (event) destination.current = null;
                  }}
                  onMoveEnd={() => {
                    isPanning.current = false;
                    if (isActive && document.activeElement === document.body) rootRef.current?.focus({ preventScroll: true });
                  }}
                  onMove={(event, viewport) => {
                    if (event) fittedIds.current = undefined;
                    scaleStore.set(viewport.zoom);
                  }}
                  minZoom={MIN_NODE_ZOOM}
                  maxZoom={MAX_NODE_ZOOM}
                  onlyRenderVisibleElements
                  nodeDragThreshold={DRAG_THRESHOLD}
                  selectNodesOnDrag={false}
                  edgesFocusable={false}
                  selectionOnDrag
                  selectionMode={SelectionMode.Partial}
                  selectionKeyCode={null}
                  multiSelectionKeyCode={MULTI_SELECT_KEYS}
                  deleteKeyCode={null}
                  panActivationKeyCode={isActive ? 'Space' : null}
                  panOnDrag={MIDDLE_BUTTON_PAN}
                  panOnScroll={trackpadMode}
                  zoomOnDoubleClick={false}
                  proOptions={HIDDEN_ATTRIBUTION}
                  className="bg-transparent!"
                >
                  <NodeGroups
                    groups={groups}
                    nodes={nodes}
                    toFlowId={toFlowId}
                    renamingId={renamingGroupId}
                    isRunDisabled={isChainRunning}
                    onRenamingChange={startRenamingGroup}
                    onUpdate={edits.updateGroup}
                    onUngroup={ungroup}
                    onRun={groupId => requestChain({ kind: 'group', groupId }, t('nodes.chain.title.group', { name: groups.find(({ id }) => id === groupId)?.title ?? '' }))}
                    onSetBypass={(nodeIds, isBypassed) => bypassNodes(nodeIds.map(toFlowId), isBypassed)}
                    onSaveWorkflow={nodeIds => saveWorkflow(nodeIds.map(toFlowId))}
                    onMove={placement.moveNodes}
                    onMoveStart={placement.startDragging}
                    onMoveEnd={placement.stopDragging}
                  />
                </ReactFlow>
              </NodeLodProvider>
            </EditingNodeProvider>
          </ConnectingWireProvider>
        </NodeNotesProvider></NodeViewDataProvider>
      </NodeActionsProvider>
      {isEmpty && <EmptyState onAdd={addToPane} hasWorkflows={hasWorkflows} onOpenWorkflows={anchor => setWorkflowsRequest({ anchor })} />}
      {focusNodeIds && <FocusChip shown={focusNodeIds.size} total={nodes.length} topInset={topInset} onShowAll={showAll} />}
      <NodeBar
        paneWidth={paneWidth}
        canTidy={Object.keys(edits.read().graph.positions).length > 0}
        runsSelected={chosenIds.length > 0}
        canRun={!isChainRunning && (chosenIds.length > 0 || nodes.some(({ data: { view } }) => view.origin === 'stored' && isRunnableView(view)))}
        showSettings={showSettings}
        areWorkflowsOpen={workflowsRequest !== null}
        workflowsButtonRef={workflowsButtonRef}
        onToggleWorkflows={() => setWorkflowsRequest(current => (current || !workflowsButtonRef.current ? null : { anchor: workflowsButtonRef.current }))}
        onRun={() => (chosenIds.length > 0 ? runChosen(chosenIds) : requestChain({ kind: 'all' }, t('nodes.chain.title.all')))}
        onAdd={addToPane}
        onTidy={() => {
          isTidying.current = true;
          settle();
          edits.tidy();
        }}
        onShowSettingsChange={onShowSettingsChange}
      />
      {!isEmpty && <NodeMap map={map} nodes={nodes} onMove={centerOn} />}
      {dropNode && <NoticePill text={t('nodes.drop.connect', { node: getShortName(dropNode.data, t) })} isRaised={chainState !== null} />}
      {!dropNode && notice?.isBlind === isBlind && <NoticePill text={notice.text} isRaised={chainState !== null} />}
      <NodeChainStatus chains={chains} scrub={scrub} onShowNode={openNode} />
      {chainRequest && <NodeChainDialog review={chainRequest.review} title={chainRequest.title} onConfirm={confirmChain} onClose={() => setChainRequest(null)} />}
      {addRequest && (
        <NodeAddMenu
          anchor={addRequest.anchor}
          filter={addRequest.filter}
          models={models}
          onAdd={choice => addChosen(choice, addRequest)}
          onOpenWorkflows={() => setWorkflowsRequest({ anchor: addRequest.anchor, center: addRequest.position })}
          onClose={restoreFocus => {
            if (restoreFocus && addRequest.anchor instanceof HTMLElement) addRequest.anchor.focus({ preventScroll: true });
            else if (restoreFocus) rootRef.current?.focus({ preventScroll: true });
            setAddRequest(null);
          }}
        />
      )}
      {workflowsRequest && (
        <NodeTemplatesMenu
          key={workflowsRequest.savedNodeIds?.join() ?? ''}
          anchor={workflowsRequest.anchor}
          templates={templates}
          savedNodeIds={workflowsRequest.savedNodeIds}
          selectedNodeIds={selectedFlowIds}
          onInsert={templateId => {
            setWorkflowsRequest(null);
            insertWorkflow(templateId, workflowsRequest.center);
          }}
          onAnnounce={announce}
          onClose={restoreFocus => {
            if (restoreFocus) (workflowsRequest.anchor instanceof HTMLElement ? workflowsRequest.anchor : rootRef.current)?.focus({ preventScroll: true });
            setWorkflowsRequest(null);
          }}
        />
      )}
      {wireMenu?.kind === 'connect' && (
        <NodeConnectMenu
          graph={graph}
          nodeId={wireMenu.nodeId}
          anchor={wireMenu.anchor}
          onClose={closeWireMenu}
          onConnect={(toId, port) => connectFrom({ fromId: wireMenu.nodeId, toId, port })}
        />
      )}
      {wireMenu?.kind === 'disconnect' && (
        <NodeDisconnectMenu graph={graph} nodeId={wireMenu.nodeId} anchor={wireMenu.anchor} onClose={closeWireMenu} onDisconnect={removeWire} />
      )}
      <input ref={fileInputRef} type="file" accept={ANY_MEDIA} className="hidden" tabIndex={-1} aria-hidden="true" onChange={handleFileChange} data-testid="node-file-input" />
      <span className="sr-only" role="status" aria-live="polite"><span key={announcement.id}>{announcement.isBlind === isBlind ? announcement.text : ''}</span></span>
    </section>
  );
};

export const NodeView = (props: NodeViewProps) => (
  <ReactFlowProvider key={props.documentVersion}>
    <NodeFlow {...props} />
  </ReactFlowProvider>
);
