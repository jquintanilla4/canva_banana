import { Position, type Edge, type Node, type NodeHandle } from '@xyflow/react';
import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import type { CanvasImage, Point } from '../../types';
import { isBypassed } from './bypass';
import { getOutputType, getViewPorts } from './connections';
import type { GraphEdgeView, GraphNodeView, GraphView } from './deriveGraph';
import { buildFlowIds } from './flowIds';
import { getNodeItemIds } from './graphFocus';
import { getPortCenter, listInputPortIds } from './nodeMetrics';
import { getImportedFileName, getNodeKindLabel, getNodeModelName, getNodeTitle, getPortColor, type ModelOptionMapper } from './nodePresentation';
import type { NodePortSpec } from './ports';
import { getWritingModelId } from './recipe';
import { writingRun, type NodeRunState, type NodeRunStates } from './runStore';
import type { NodeInputPortId, NodePortType } from './types';
import { findWireLanes, type WireBox, type WireLane } from './wireRoutes';

const PORT_SIZE = 10;
export const OUTPUT_HANDLE_ID = 'output';

const MAX_LANED_WIRES = 600;

export type FlowPortWire = {
  edgeId: string;
  sourceId: string;
  name: string;
  item?: CanvasImage;
  sourceKind?: MessageKey;
  isMissing: boolean;
  isUnused: boolean;
};

export type FlowInputPort = {
  id: NodeInputPortId;
  labelKey: MessageKey;
  type: NodePortType;
  accepts: readonly NodePortType[];
  center: number;
  max: number;
  isParked: boolean;
  wires: FlowPortWire[];
};

type NodeEmphasis = { dimmed: boolean; canvasSelected: boolean };

export type FlowNodeData = NodeEmphasis & {
  view: GraphNodeView;
  items: CanvasImage[];
  pickedItem?: CanvasImage;
  kindLabel: MessageKey;
  modelName?: string;
  inputs: FlowInputPort[];
  outputType?: NodePortType;
  hasOutputWire: boolean;
  outputCenter: number;
  isOpen: boolean;
  runPosition?: { index: number; total: number };
  run?: NodeRunState;
  isStale: boolean;
  groupId?: string;
};

export type FlowNode = Node<FlowNodeData, GraphNodeView['kind']>;

type FlowEdgeData = { color: string; pinned: boolean; unused: boolean; dimmed: boolean; emphasized: boolean; lanes: readonly WireLane[]; note?: string };
export type FlowEdge = Edge<FlowEdgeData, 'wire'>;

type FlowInput = {
  view: GraphView;
  itemsById: ReadonlyMap<string, CanvasImage>;
  mapModels: ModelOptionMapper;
  t: Translate;
};

const getPortType = (port: NodePortSpec | undefined, sourceType: NodePortType | undefined): NodePortType => sourceType ?? port?.accepts[0] ?? 'image';

const buildInputPorts = (
  node: GraphNodeView,
  isOpen: boolean,
  edges: readonly GraphEdgeView[],
  getSourceType: (edge: GraphEdgeView) => NodePortType,
  describeWire: (edge: GraphEdgeView) => FlowPortWire,
): FlowInputPort[] => {
  const specs = new Map(getViewPorts(node).map(port => [port.id, port]));
  return listInputPortIds(node, edges).map((id, index, portIds) => {
    const spec = specs.get(id);
    const portEdges = edges.filter(edge => edge.to.port === id).sort((left, right) => left.to.order - right.to.order);
    const firstWired = portEdges.find(edge => !edge.missing);
    return {
      id,
      labelKey: `nodes.port.${id}`,
      type: getPortType(spec, firstWired ? getSourceType(firstWired) : undefined),
      accepts: spec?.accepts ?? [],
      center: getPortCenter(index, portIds.length, isOpen),
      max: spec?.max ?? 0,
      isParked: !spec,
      wires: portEdges.map(describeWire),
    };
  });
};

const getHandles = (data: Pick<FlowNodeData, 'inputs' | 'outputType' | 'outputCenter'>, width: number): NodeHandle[] => {
  const size = { width: PORT_SIZE, height: PORT_SIZE };
  const inputs = data.inputs.map((port): NodeHandle => ({
    ...size, id: port.id, type: 'target', position: Position.Left, x: -PORT_SIZE / 2, y: port.center - PORT_SIZE / 2,
  }));
  return data.outputType
    ? [...inputs, { ...size, id: OUTPUT_HANDLE_ID, type: 'source', position: Position.Right, x: width - PORT_SIZE / 2, y: data.outputCenter - PORT_SIZE / 2 }]
    : inputs;
};

const getMediaName = ({ pickedItem, modelName }: Pick<FlowNodeData, 'pickedItem' | 'modelName'>): string | undefined => (
  modelName ?? (pickedItem && getImportedFileName(pickedItem))
);

const WITHOUT_ROLE_NAME = { 'aria-roledescription': undefined };

const describeNode = (data: Pick<FlowNodeData, 'view' | 'kindLabel' | 'modelName' | 'pickedItem' | 'inputs' | 'items'>, inputCount: number, t: Translate): string => {
  const title = getNodeTitle(data.view);
  const kind = describeKind(data, inputCount, t);
  const node = isBypassed(data.view) ? t('nodes.a11y.bypassed', { node: kind }) : kind;
  return title ? t('nodes.a11y.named', { name: title, node }) : node;
};

export const getInputItem = ({ inputs }: Pick<FlowNodeData, 'inputs'>): CanvasImage | undefined => (
  inputs.flatMap(({ wires }) => wires).find(({ isMissing, isUnused, item }) => !isMissing && !isUnused && item !== undefined)?.item
);

const countResults = ({ view, items, inputs }: Pick<FlowNodeData, 'view' | 'items' | 'inputs'>): number => {
  if (view.kind === 'aiText') return view.node.drafts.length;
  if (view.kind !== 'transcribe') return items.length;
  return getInputItem({ inputs })?.metadata?.transcript ? 1 : 0;
};

const describeKind = (data: Pick<FlowNodeData, 'view' | 'kindLabel' | 'modelName' | 'pickedItem' | 'inputs' | 'items'>, inputCount: number, t: Translate): string => {
  const kind = t(data.kindLabel);
  if (data.view.kind === 'media') {
    const name = getMediaName(data);
    return name ? t('nodes.a11y.media', { kind, name }) : kind;
  }
  if (data.view.kind === 'autoDownload') {
    return t('nodes.a11y.autoDownload', { kind, inputs: inputCount, folder: data.view.node.folder?.name ?? t('nodes.autoDownload.noFolder') });
  }
  return t(data.modelName ? 'nodes.a11y.generated' : 'nodes.a11y.node', {
    kind, model: data.modelName ?? '', inputs: inputCount, results: countResults(data),
  });
};

const byReadingOrder = (left: FlowNode, right: FlowNode): number => (
  left.position.x - right.position.x || left.position.y - right.position.y
);

export const getShortName = (data: Pick<FlowNodeData, 'view' | 'kindLabel' | 'modelName' | 'pickedItem'>, t: Translate): string => (
  getNodeTitle(data.view) || (data.view.kind === 'media' ? getMediaName(data) : data.modelName) || t(data.kindLabel)
);

const getPickedItemId = (view: GraphNodeView): string | undefined => {
  if (view.kind === 'media') return view.itemId ?? undefined;
  return 'results' in view ? view.pickedItemId : undefined;
};

const getRunPosition = (view: GraphNodeView): FlowNodeData['runPosition'] => {
  if (!('results' in view) || view.results.length === 0) return undefined;
  const index = view.results.findIndex(({ itemIds }) => view.pickedItemId !== undefined && itemIds.includes(view.pickedItemId));
  return { index: index + 1, total: view.results.length };
};

type NodeSummary = Pick<FlowNodeData, 'view' | 'items' | 'pickedItem' | 'kindLabel' | 'modelName'>;

const summarizeNode = (view: GraphNodeView, { itemsById, mapModels }: Pick<FlowInput, 'itemsById' | 'mapModels'>): NodeSummary => {
  const items = getNodeItemIds(view).flatMap(itemId => itemsById.get(itemId) ?? []);
  const pickedItem = itemsById.get(getPickedItemId(view) ?? '');
  return { view, items, pickedItem, kindLabel: getNodeKindLabel(view, pickedItem), modelName: getNodeModelName(view, items, mapModels) };
};

const getWireNote = ({ missing, active }: GraphEdgeView, t: Translate): string | undefined => {
  if (missing) return t('nodes.wire.deleted');
  return active ? undefined : t('nodes.wire.unused');
};

const getWireEnds = (edge: FlowEdge, nodesById: ReadonlyMap<string, FlowNode>) => {
  const source = nodesById.get(edge.source);
  const target = nodesById.get(edge.target);
  const port = target?.data.inputs.find(({ id }) => id === edge.targetHandle);
  return source && target && port ? {
    source: { x: source.position.x + (source.width ?? 0), y: source.position.y + source.data.outputCenter },
    target: { x: target.position.x, y: target.position.y + port.center },
  } : null;
};

const keepWiresOffNodes = (edges: readonly FlowEdge[], nodes: readonly FlowNode[]): FlowEdge[] => {
  if (edges.length > MAX_LANED_WIRES) return [...edges];
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  const boxes = nodes.map(({ id, position, width = 0, height = 0 }): WireBox => ({ id, ...position, width, height }));
  const used: { source: string; lane: WireLane }[] = [];
  return edges.map(edge => {
    const ends = getWireEnds(edge, nodesById);
    if (!ends || !edge.data) return edge;
    const others = boxes.filter(({ id }) => id !== edge.source && id !== edge.target);
    const lanes = findWireLanes(ends, others, used.filter(({ source }) => source !== edge.source).map(({ lane }) => lane));
    if (lanes.length === 0) return edge;
    used.push(...lanes.map(lane => ({ source: edge.source, lane })));
    return { ...edge, data: { ...edge.data, lanes } };
  });
};

export const buildFlowElements = ({ view, itemsById, mapModels, t }: FlowInput): { nodes: FlowNode[]; edges: FlowEdge[] } => {
  const { toFlowId } = buildFlowIds(view);
  const summaries = new Map(view.nodes.map(node => [node.id, summarizeNode(node, { itemsById, mapModels })]));
  const getSourceType = ({ from }: GraphEdgeView): NodePortType => {
    const itemType = from.itemId === undefined ? undefined : itemsById.get(from.itemId)?.mediaType;
    const source = summaries.get(from.nodeId)?.view;
    return itemType || (source && getOutputType(source)) || 'image';
  };
  const getNodeName = (nodeId: string): string => {
    const summary = summaries.get(nodeId);
    return summary ? getShortName(summary, t) : '';
  };
  const passedWires = view.runEdges === view.edges ? undefined : new Map(view.runEdges.map(edge => [edge.id, edge]));
  const getDeliveredItem = (edge: GraphEdgeView): CanvasImage | undefined => {
    const { from, missing } = passedWires?.get(edge.id) ?? edge;
    return missing ? undefined : itemsById.get(from.itemId ?? '') ?? summaries.get(from.nodeId)?.pickedItem;
  };
  const describeWire = (edge: GraphEdgeView): FlowPortWire => {
    const source = summaries.get(edge.from.nodeId);
    return {
      edgeId: edge.id,
      sourceId: toFlowId(edge.from.nodeId),
      name: edge.missing ? t('nodes.wire.deleted') : getNodeName(edge.from.nodeId),
      item: getDeliveredItem(edge),
      sourceKind: edge.missing ? undefined : source?.kindLabel,
      isMissing: Boolean(edge.missing),
      isUnused: !edge.active,
    };
  };
  const liveEdges = view.edges.filter(edge => !edge.missing);
  const edgesByTarget = new Map<string, GraphEdgeView[]>();
  view.edges.forEach(edge => edgesByTarget.set(edge.to.nodeId, [...(edgesByTarget.get(edge.to.nodeId) ?? []), edge]));
  const sourceNodeIds = new Set(liveEdges.map(edge => edge.from.nodeId));

  const groupIds = new Map(view.groups.flatMap(({ id, nodeIds }) => nodeIds.map(nodeId => [nodeId, id] as const)));

  const nodes = [...summaries.values()].map((summary): FlowNode => {
    const { view: node } = summary;
    const { width, height } = view.sizes[node.id];
    const isOpen = view.openNodeIds.has(node.id);
    const wired = edgesByTarget.get(node.id) ?? [];
    const data: FlowNodeData = {
      ...summary,
      inputs: buildInputPorts(node, isOpen, wired, getSourceType, describeWire),
      outputType: getOutputType(node),
      hasOutputWire: sourceNodeIds.has(node.id),
      outputCenter: getPortCenter(0, 1, isOpen),
      runPosition: getRunPosition(node),
      dimmed: false,
      canvasSelected: false,
      isOpen,
      isStale: false,
      groupId: groupIds.get(node.id),
    };
    return {
      id: toFlowId(node.id),
      type: node.kind,
      className: 'rounded-[9px] outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300/70',
      position: view.positions[node.id],
      width,
      height,
      measured: { width, height },
      handles: getHandles(data, width),
      data,
      ariaLabel: describeNode(data, wired.filter(edge => !edge.missing).length, t),
      domAttributes: WITHOUT_ROLE_NAME,
    };
  }).sort(byReadingOrder);

  const edges = liveEdges.map((edge): FlowEdge => {
    const source = summaries.get(edge.from.nodeId);
    return {
      id: edge.id,
      type: 'wire',
      className: 'pointer-events-[visibleStroke]',
      source: toFlowId(edge.from.nodeId),
      sourceHandle: OUTPUT_HANDLE_ID,
      target: toFlowId(edge.to.nodeId),
      targetHandle: edge.to.port,
      ariaLabel: t('nodes.a11y.wire', {
        source: getNodeName(edge.from.nodeId), port: t(`nodes.port.${edge.to.port}`), target: getNodeName(edge.to.nodeId),
      }),
      domAttributes: WITHOUT_ROLE_NAME,
      data: {
        color: getPortColor(getSourceType(edge)),
        pinned: edge.from.itemId !== undefined && (source?.items.length ?? 0) > 1,
        unused: !edge.active,
        dimmed: false,
        emphasized: false,
        lanes: [],
        note: getWireNote(edge, t),
      },
    };
  });
  return { nodes, edges: keepWiresOffNodes(edges, nodes) };
};

type FlowHighlights = {
  selectedNodeIds: ReadonlySet<string>;
  canvasSelectedNodeIds: ReadonlySet<string>;
  focusNodeIds: ReadonlySet<string> | null;
  runs: NodeRunStates;
  staleNodeIds?: ReadonlySet<string>;
  t: Translate;
};

const describeState = (node: string, run: NodeRunState | undefined, isStale: boolean, t: Translate): string => {
  if (run && run.status !== 'done') return t(`nodes.a11y.${run.status}`, { node });
  return isStale ? t('nodes.a11y.stale', { node }) : node;
};

export const highlightNodes = (nodes: readonly FlowNode[], { selectedNodeIds, canvasSelectedNodeIds, focusNodeIds, runs, staleNodeIds, t }: FlowHighlights): FlowNode[] => (
  nodes.map(node => {
    const selected = selectedNodeIds.has(node.id);
    const dimmed = !selected && focusNodeIds !== null && !focusNodeIds.has(node.id);
    const canvasSelected = canvasSelectedNodeIds.has(node.id);
    const { view } = node.data;
    const current = runs.get(node.id);
    const run = view.kind === 'aiText' ? writingRun(current, getWritingModelId(view.node.llmModelId)) : current;
    const isStale = staleNodeIds?.has(node.id) ?? false;
    if (!selected && !dimmed && !canvasSelected && !run && !isStale) return node;
    return {
      ...node,
      selected,
      ariaLabel: describeState(node.ariaLabel ?? '', run, isStale, t),
      data: { ...node.data, dimmed, canvasSelected, run, isStale },
    };
  })
);

export const highlightEdges = (edges: readonly FlowEdge[], { selectedNodeIds, focusNodeIds }: Pick<FlowHighlights, 'selectedNodeIds' | 'focusNodeIds'>): FlowEdge[] => (
  edges.map(edge => {
    const { data } = edge;
    const emphasized = selectedNodeIds.has(edge.source) || selectedNodeIds.has(edge.target);
    const dimmed = !emphasized && focusNodeIds !== null && !(focusNodeIds.has(edge.source) && focusNodeIds.has(edge.target));
    return data && (emphasized || dimmed) ? { ...edge, data: { ...data, emphasized, dimmed } } : edge;
  })
);

type FlowPlacement = {
  draggedPositions: ReadonlyMap<string, Point>;
  selectedEdgeId: string | null;
};

export const placeNodes = (nodes: readonly FlowNode[], { draggedPositions }: FlowPlacement): FlowNode[] => (
  draggedPositions.size === 0 ? [...nodes] : nodes.map(node => {
    const position = draggedPositions.get(node.id);
    return position ? { ...node, position } : node;
  })
);

export const placeEdges = (edges: readonly FlowEdge[], { draggedPositions, selectedEdgeId }: FlowPlacement): FlowEdge[] => (
  draggedPositions.size === 0 && selectedEdgeId === null ? [...edges] : edges.map(edge => {
    const isMoving = draggedPositions.has(edge.source) || draggedPositions.has(edge.target);
    const selected = edge.id === selectedEdgeId;
    if (!selected && !(isMoving && edge.data && edge.data.lanes.length > 0)) return edge;
    return { ...edge, selected, data: edge.data && (isMoving ? { ...edge.data, lanes: [] } : edge.data) };
  })
);
