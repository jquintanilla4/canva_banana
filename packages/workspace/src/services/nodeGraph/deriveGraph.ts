import type { CanvasImage, CanvasMediaType, Point } from '../../types';
import { passInputsThrough } from './bypass';
import { getOutputType, getViewPorts } from './connections';
import { buildFrameWires, buildRecipeWires } from './derivedWires';
import { buildFlowIds } from './flowIds';
import { listLiveGroups } from './groups';
import { layoutGraph } from './layout';
import { getFixedOutputType } from './mediaTools';
import { ALL_OPEN, isNodeOpen, measureNodes, type NodeOpenState, type NodeSize } from './nodeMetrics';
import { groupNodeId, mediaNodeId } from './nodeIds';
import { getNodePorts, type NodePortSpec } from './ports';
import { buildToolLookup, followToolNodes } from './toolWires';
import { buildRecipeNode, isRetiredRecipe } from './recipe';
import { assignGroupKeys, getSavedRecipe, type SavedRecipe } from './recipeSignature';
import { isProducingNode, type AiTextNode, type AutoDownloadNode, type GraphEdge, type GraphNode, type MediaSlotNode, type NodeGraphState, type NodeGroup, type NodePortType, type ProducingNode, type TextNode, type TranscribeNode } from './types';

export type { NodePortSpec } from './ports';

export type NodeOrigin = 'stored' | 'derived';

type NodeResultRun = { runId: string; itemIds: string[]; at: number };

export type MediaNodeView = { origin: NodeOrigin; id: string; kind: 'media'; itemId: string | null; mediaType?: CanvasMediaType; node?: MediaSlotNode; title?: string };
type PlainTextNodeView = { origin: NodeOrigin; id: string; kind: 'text'; node: TextNode };
export type AiTextNodeView = { origin: NodeOrigin; id: string; kind: 'aiText'; node: AiTextNode };
export type AutoDownloadNodeView = { origin: NodeOrigin; id: string; kind: 'autoDownload'; node: AutoDownloadNode };
export type TranscribeNodeView = { origin: NodeOrigin; id: string; kind: 'transcribe'; node: TranscribeNode; pendingText?: string };
type TextNodeView = PlainTextNodeView | AiTextNodeView;
export type ProducingNodeView = {
  origin: NodeOrigin;
  id: string;
  kind: ProducingNode['kind'];
  node: ProducingNode;
  results: NodeResultRun[];
  pickedItemId?: string;
  ports: NodePortSpec[];
  retired: boolean;
  outputType?: CanvasMediaType;
};
export type RunnableNodeView = ProducingNodeView | AiTextNodeView | TranscribeNodeView;
export type GraphNodeView = MediaNodeView | TextNodeView | AutoDownloadNodeView | TranscribeNodeView | ProducingNodeView;

export const isProducingView = (view: GraphNodeView): view is ProducingNodeView => (
  view.kind === 'generate' || view.kind === 'imageTool' || view.kind === 'mediaTool' || view.kind === 'separateStems'
);
export const isRunnableView = (view: GraphNodeView): view is RunnableNodeView => (
  view.kind === 'aiText' || view.kind === 'transcribe' || isProducingView(view)
);

export const getNodeOutput = (view: RunnableNodeView): CanvasMediaType | 'text' => {
  if (!isProducingView(view)) return 'text';
  return view.node.recipe?.modelMode ?? view.outputType ?? 'image';
};

export type GraphEdgeView = GraphEdge & { origin: NodeOrigin; active: boolean; missing?: 'source' | 'item' | 'bypassed' };

export type GraphView = {
  nodes: GraphNodeView[];
  edges: GraphEdgeView[];
  runEdges: readonly GraphEdgeView[];
  positions: Record<string, Point>;
  sizes: Record<string, NodeSize>;
  openNodeIds: ReadonlySet<string>;
  nodeIdByItemId: ReadonlyMap<string, string>;
  groups: NodeGroup[];
};

type AgedNodeView = { view: GraphNodeView; age: number; sortKey: string };

type ItemGroup = { key: string; recipe: SavedRecipe; items: CanvasImage[] };

const ageOf = (item: CanvasImage): number => item.addedAt ?? 0;

const oldestOf = (ages: readonly number[]): number => ages.reduce((oldest, age) => Math.min(oldest, age), Number.POSITIVE_INFINITY);

const readItemRecipe = (item: CanvasImage): SavedRecipe | null => {
  const generation = item.metadata?.videoFrame ? undefined : item.metadata?.generation;
  return generation ? getSavedRecipe(generation) : null;
};

const groupItemsByRecipe = (images: readonly CanvasImage[]): ItemGroup[] => {
  const groups = new Map<string, ItemGroup>();
  images.forEach(item => {
    const recipe = readItemRecipe(item);
    if (!recipe) return;
    const group = groups.get(recipe.signature) ?? { key: '', recipe, items: [] };
    group.items.push(item);
    groups.set(recipe.signature, group);
  });
  const keys = assignGroupKeys(groups.keys());
  return [...groups].map(([signature, group]) => ({ ...group, key: keys.get(signature) ?? signature }));
};

const groupRunsByPlacement = (key: string, items: readonly CanvasImage[]): NodeResultRun[] => {
  const runs = new Map<number, NodeResultRun>();
  items.forEach(item => {
    const at = ageOf(item);
    const run = runs.get(at) ?? { runId: `${groupNodeId(key)}:${at}`, itemIds: [], at };
    run.itemIds.push(item.id);
    runs.set(at, run);
  });
  return [...runs.values()];
};

const sortNewestFirst = (runs: readonly NodeResultRun[]): NodeResultRun[] => (
  [...runs].sort((left, right) => left.at - right.at).reverse()
);

const claimRecordedRuns = (
  graph: NodeGraphState,
  itemsById: ReadonlyMap<string, CanvasImage>,
  nodeIdByItemId: Map<string, string>,
): Map<string, NodeResultRun[]> => new Map(graph.nodes.filter(isProducingNode).map(node => {
  const runs = (graph.runs[node.id] ?? []).flatMap(({ runId, itemIds, at }) => {
    const live = itemIds.filter(itemId => {
      if (!itemsById.has(itemId) || nodeIdByItemId.has(itemId)) return false;
      nodeIdByItemId.set(itemId, node.id);
      return true;
    });
    return live.length > 0 ? [{ runId, itemIds: live, at }] : [];
  });
  return [node.id, runs];
}));

const buildProducingView = (origin: NodeOrigin, node: ProducingNode, runs: readonly NodeResultRun[]): ProducingNodeView => {
  const results = sortNewestFirst(runs);
  const hasPick = results.some(run => run.itemIds.some(itemId => itemId === node.pickedItemId));
  return {
    origin,
    id: node.id,
    kind: node.kind,
    node,
    results,
    pickedItemId: hasPick ? node.pickedItemId : results[0]?.itemIds[0],
    ports: getNodePorts(node),
    retired: isRetiredRecipe(node.recipe),
    ...(node.kind === 'mediaTool'
      ? { outputType: getFixedOutputType(node.settings.tool) }
      : node.kind === 'separateStems'
        ? { outputType: 'audio' as const }
        : {}),
  };
};

const buildStoredView = (node: GraphNode, runs: readonly NodeResultRun[]): GraphNodeView => {
  if (isProducingNode(node)) return buildProducingView('stored', node, runs);
  if (node.kind === 'media') return { origin: 'stored', id: node.id, kind: 'media', itemId: null, mediaType: node.accepts, node };
  if (node.kind === 'autoDownload') return { origin: 'stored', id: node.id, kind: 'autoDownload', node };
  if (node.kind === 'transcribe') return { origin: 'stored', id: node.id, kind: 'transcribe', node };
  return node.kind === 'text' ? { origin: 'stored', id: node.id, kind: 'text', node } : { origin: 'stored', id: node.id, kind: 'aiText', node };
};

const getStoredSortKey = (node: GraphNode): string => (
  isProducingNode(node) && node.adoptedGroupKey ? groupNodeId(node.adoptedGroupKey) : node.id
);

const sortByAge = (nodes: readonly AgedNodeView[]): GraphNodeView[] => (
  [...nodes].sort((left, right) => {
    if (left.age !== right.age) return left.age < right.age ? -1 : 1;
    if (left.sortKey !== right.sortKey) return left.sortKey < right.sortKey ? -1 : 1;
    return 0;
  }).map(({ view }) => view)
);

const resolveStoredEdge = (
  edge: GraphEdge,
  nodeIds: ReadonlySet<string>,
  nodeIdByItemId: ReadonlyMap<string, string>,
): Pick<GraphEdgeView, 'from' | 'missing'> => {
  const { nodeId, itemId } = edge.from;
  if (itemId === undefined) return { from: edge.from, ...(nodeIds.has(nodeId) ? {} : { missing: 'source' }) };
  const currentNodeId = nodeIdByItemId.get(itemId);
  return currentNodeId ? { from: { nodeId: currentNodeId, itemId } } : { from: edge.from, missing: 'item' };
};

type EdgeSourceLookup = {
  nodesById: ReadonlyMap<string, GraphNodeView>;
  itemsById: ReadonlyMap<string, CanvasImage>;
};

const getEdgeSourceType = ({ from }: GraphEdge, { nodesById, itemsById }: EdgeSourceLookup): NodePortType | undefined => {
  if (from.itemId !== undefined) return itemsById.get(from.itemId)?.mediaType;
  const source = nodesById.get(from.nodeId);
  return source ? getOutputType(source) : undefined;
};

const takesItsTypeFromInput = (view: GraphNodeView): view is ProducingNodeView => view.kind === 'mediaTool' && view.outputType === undefined;

const resolveOutputTypes = (
  nodes: readonly GraphNodeView[], edges: readonly GraphEdge[], itemsById: ReadonlyMap<string, CanvasImage>,
): GraphNodeView[] => {
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  const followOutputType = (view: ProducingNodeView, visited: ReadonlySet<string>): CanvasMediaType => {
    const accepted = getViewPorts(view).flatMap(({ accepts }) => accepts);
    const inputTypes = edges.filter(({ to }) => to.nodeId === view.id).sort((left, right) => left.to.order - right.to.order).map(edge => {
      const source = edge.from.itemId === undefined ? nodesById.get(edge.from.nodeId) : undefined;
      if (!source || !takesItsTypeFromInput(source)) return getEdgeSourceType(edge, { nodesById, itemsById });
      return visited.has(source.id) ? undefined : followOutputType(source, new Set([...visited, source.id]));
    });
    const inputType = inputTypes.find(type => type === undefined || accepted.includes(type));
    if (inputType !== undefined && inputType !== 'text') return inputType;
    return itemsById.get(view.pickedItemId ?? '')?.mediaType ?? 'video';
  };
  return nodes.map(node => (takesItsTypeFromInput(node) ? { ...node, outputType: followOutputType(node, new Set([node.id])) } : node));
};

const findActiveEdgeIds = (edges: readonly GraphEdge[], lookup: EdgeSourceLookup): Set<string> => {
  const used = new Map<string, number>();
  const ordered = [...edges].sort((left, right) => left.to.order - right.to.order);
  return new Set(ordered.flatMap(edge => {
    const { id, to } = edge;
    const target = lookup.nodesById.get(to.nodeId);
    const port = target && getViewPorts(target).find(candidate => candidate.id === to.port);
    const sourceType = getEdgeSourceType(edge, lookup);
    if (!port || (sourceType && !port.accepts.includes(sourceType))) return [];
    const portSlot = `${to.port}:${to.nodeId}`;
    const typeSlot = `${sourceType}:${portSlot}`;
    const count = used.get(portSlot) ?? 0;
    const typeCount = used.get(typeSlot) ?? 0;
    const typeLimit = sourceType === undefined ? port.max : port.maxByType?.[sourceType] ?? port.max;
    if (count >= port.max || typeCount >= typeLimit) return [];
    used.set(portSlot, count + 1);
    used.set(typeSlot, typeCount + 1);
    return [id];
  }));
};

const buildStoredEdges = (
  nodes: readonly GraphNode[],
  allEdges: readonly GraphEdge[],
  lookup: EdgeSourceLookup,
  nodeIdByItemId: ReadonlyMap<string, string>,
): GraphEdgeView[] => {
  const storedIds = new Set(nodes.map(node => node.id));
  const edges = allEdges.filter(edge => storedIds.has(edge.to.nodeId));
  const nodeIds = new Set(lookup.nodesById.keys());
  const activeIds = findActiveEdgeIds(edges, lookup);
  return edges.map(edge => ({
    ...edge,
    ...resolveStoredEdge(edge, nodeIds, nodeIdByItemId),
    origin: 'stored',
    active: activeIds.has(edge.id),
  }));
};

const buildDerivedEdges = (edges: readonly GraphEdge[], lookup: EdgeSourceLookup): GraphEdgeView[] => {
  const activeIds = findActiveEdgeIds(edges, lookup);
  return edges.map(edge => {
    const target = lookup.nodesById.get(edge.to.nodeId);
    const isRunnable = target !== undefined && 'retired' in target && !target.retired;
    return { ...edge, origin: 'derived', active: !isRunnable || activeIds.has(edge.id) };
  });
};

export const deriveGraphView = (images: readonly CanvasImage[], graph: NodeGraphState, openState: NodeOpenState = ALL_OPEN): GraphView => {
  const itemsById = new Map(images.map(item => [item.id, item]));
  const nodeIdByItemId = new Map<string, string>();
  const runsByNodeId = claimRecordedRuns(graph, itemsById, nodeIdByItemId);
  const adopterByKey = new Map([...graph.nodes].reverse().flatMap(node => (
    isProducingNode(node) && node.adoptedGroupKey ? [[node.adoptedGroupKey, node.id] as const] : []
  )));

  const derivedGroups = groupItemsByRecipe(images).flatMap(group => {
    const items = group.items.filter(item => !nodeIdByItemId.has(item.id));
    if (items.length === 0) return [];
    const runs = groupRunsByPlacement(group.key, items);
    const adopterId = adopterByKey.get(group.key);
    const nodeId = adopterId ?? groupNodeId(group.key);
    items.forEach(item => nodeIdByItemId.set(item.id, nodeId));
    if (adopterId) {
      runsByNodeId.set(adopterId, [...runs, ...(runsByNodeId.get(adopterId) ?? [])]);
      return [];
    }
    const { generation } = group.recipe;
    return [{ nodeId, runs, generation, view: buildProducingView('derived', buildRecipeNode(nodeId, generation), runs) }];
  });
  const mediaItems = images.filter(item => !nodeIdByItemId.has(item.id));
  mediaItems.forEach(item => nodeIdByItemId.set(item.id, mediaNodeId(item.id)));

  const toolLookup = buildToolLookup(graph.nodes, nodeIdByItemId);
  const storedEdges = followToolNodes(graph.edges, toolLookup);
  const ageOfRuns = (runs: readonly NodeResultRun[]): number => (
    oldestOf(runs.flatMap(run => run.itemIds).flatMap(itemId => {
      const item = itemsById.get(itemId);
      return item ? [ageOf(item)] : [];
    }))
  );
  const nodes = resolveOutputTypes(sortByAge([
    ...graph.nodes.map(node => {
      const runs = runsByNodeId.get(node.id) ?? [];
      const age = Math.min(node.createdAt ?? Number.POSITIVE_INFINITY, ageOfRuns(runs));
      return { view: buildStoredView(node, runs), age, sortKey: getStoredSortKey(node) };
    }),
    ...derivedGroups.map(({ nodeId, runs, view }): AgedNodeView => ({ view, age: ageOfRuns(runs), sortKey: nodeId })),
    ...mediaItems.map((item): AgedNodeView => {
      const id = mediaNodeId(item.id);
      return { view: { origin: 'derived', id, kind: 'media', itemId: item.id, mediaType: item.mediaType, title: graph.mediaNames?.[id] }, age: ageOf(item), sortKey: id };
    }),
  ]), storedEdges, itemsById);

  const lookup = { itemsById, nodeIdByItemId };
  const edgeSources = { itemsById, nodesById: new Map(nodes.map(node => [node.id, node])) };
  const edges: GraphEdgeView[] = [
    ...buildStoredEdges(graph.nodes, storedEdges, edgeSources, nodeIdByItemId),
    ...buildDerivedEdges(followToolNodes([
      ...derivedGroups.flatMap(({ nodeId, generation, view }) => (
        buildRecipeWires(nodeId, generation, lookup, new Set(view.ports.map(port => port.id)))
      )),
      ...mediaItems.flatMap(item => buildFrameWires(item, lookup)),
    ], toolLookup), edgeSources),
  ];
  const runEdges = passInputsThrough(nodes, edges, itemsById);
  const { toFlowId } = buildFlowIds({ nodes });
  const openNodeIds = new Set(nodes.map(({ id }) => id).filter(id => isNodeOpen(graph, openState, { nodeId: id, flowId: toFlowId(id) })));
  const sizes = measureNodes({ nodes, edges: runEdges, itemsById, openNodeIds });
  const groups = listLiveGroups(graph, new Set(nodes.map(({ id }) => id)));
  return { nodes, edges, runEdges, sizes, openNodeIds, groups, positions: layoutGraph({ nodes, edges, sizes, groups, positions: graph.positions }), nodeIdByItemId };
};

export const getDeliveredItemId = (nodes: readonly GraphNodeView[], { nodeId, itemId }: GraphEdge['from']): string | undefined => {
  if (itemId !== undefined) return itemId;
  const source = nodes.find(({ id }) => id === nodeId);
  if (source?.kind === 'media') return source.itemId ?? undefined;
  return source && isProducingView(source) ? source.pickedItemId : undefined;
};
