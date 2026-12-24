import type { CanvasImage, Point } from '../../types';
import { canBypass, isBypassed } from './bypass';
import { canConnect, canReach, getViewPorts, getWireSource, type ConnectionRefusal, type ConnectionSource, type ConnectionTarget } from './connections';
import { deriveGraphView, getDeliveredItemId, isProducingView, type GraphView } from './deriveGraph';
import { buildFlowIds } from './flowIds';
import { addToGroupOf, dropGroupMembers, listGroups, replaceGroupMember } from './groups';
import { groupKeyOfNodeId, mediaNodeId } from './nodeIds';
import { cleanNodeName, moveMediaName, nameMedia, nameStoredNode } from './nodeNames';
import { buildToolLookup, followToolNodes } from './toolWires';
import { isProducingNode, type GraphEdge, type GraphNode, type NodeGraphState, type NodeRunRecord } from './types';

export type CreateId = () => string;

type GraphNodeOf<Kind extends GraphNode['kind']> = Extract<GraphNode, { kind: Kind }>;

type MaterializedNode = { graph: NodeGraphState; nodeId: string; edgeIds: ReadonlyMap<string, string> };

export type ConnectResult =
  | { ok: true; graph: NodeGraphState; nodeId: string; edgeId: string; replacedEdgeIds: string[] }
  | ConnectionRefusal;

type FillSlotResult =
  | { ok: true; graph: NodeGraphState }
  | { ok: false; reason: 'not_a_slot' | 'type_mismatch' | 'cycle' };

const omitKeys = <Value>(record: Record<string, Value>, keys: ReadonlySet<string>): Record<string, Value> => (
  Object.fromEntries(Object.entries(record).filter(([key]) => !keys.has(key)))
);

const withFolded = (graph: NodeGraphState, folded: Record<string, true>): NodeGraphState => {
  const { folded: _folded, ...rest } = graph;
  return Object.keys(folded).length > 0 ? { ...rest, folded } : rest;
};

const findNode = (graph: NodeGraphState, nodeId: string): GraphNode | undefined => graph.nodes.find(node => node.id === nodeId);

export const addNode = (graph: NodeGraphState, node: GraphNode, placed: { at: number; position?: Point }): NodeGraphState => (
  findNode(graph, node.id) ? graph : {
    ...graph,
    nodes: [...graph.nodes, { ...node, createdAt: placed.at }],
    positions: placed.position ? { ...graph.positions, [node.id]: placed.position } : graph.positions,
  }
);

export const materializeNode = (
  graph: NodeGraphState,
  view: GraphView,
  nodeId: string,
  createId: CreateId,
): MaterializedNode | null => {
  if (findNode(graph, nodeId)) return { graph, nodeId, edgeIds: new Map() };
  const derived = view.nodes.find(node => node.id === nodeId);
  const groupKey = groupKeyOfNodeId(nodeId);
  if (!derived || !groupKey || !isProducingView(derived) || derived.node.kind === 'mediaTool' || derived.node.kind === 'separateStems') return null;

  const newId = createId();
  const createdAt = derived.results.reduce((oldest, run) => Math.min(oldest, run.at), Number.POSITIVE_INFINITY);
  const copies = view.edges.filter(edge => edge.to.nodeId === nodeId).map(edge => ({
    sourceEdgeId: edge.id,
    edge: { id: createId(), from: edge.from, to: { ...edge.to, nodeId: newId } },
  }));
  const rewired = graph.edges.map(edge => (
    edge.from.nodeId === nodeId ? { ...edge, from: { ...edge.from, nodeId: newId } } : edge
  ));
  const { [nodeId]: isFolded, ...otherFolds } = graph.folded ?? {};
  return {
    nodeId: newId,
    edgeIds: new Map(copies.map(({ sourceEdgeId, edge }) => [sourceEdgeId, edge.id])),
    graph: replaceGroupMember(withFolded({
      ...graph,
      nodes: [...graph.nodes, { ...derived.node, id: newId, createdAt, adoptedGroupKey: groupKey }],
      edges: [...rewired, ...copies.map(({ edge }) => edge)],
      positions: { ...omitKeys(graph.positions, new Set([nodeId])), [newId]: view.positions[nodeId] },
    }, isFolded ? { ...otherFolds, [newId]: true } : otherFolds), nodeId, newId),
  };
};

export const editNode = <Kind extends GraphNode['kind']>(
  graph: NodeGraphState,
  view: GraphView,
  nodeId: string,
  edit: { kind: Kind; update: (node: GraphNodeOf<Kind>) => GraphNodeOf<Kind> },
  createId: CreateId,
): { graph: NodeGraphState; nodeId: string } | null => {
  const isEditable = (node: GraphNode | undefined): node is GraphNodeOf<Kind> => node?.kind === edit.kind;
  if (!isEditable(view.nodes.find(node => node.id === nodeId)?.node)) return null;
  const stored = materializeNode(graph, view, nodeId, createId);
  if (!stored) return null;
  const nodes = stored.graph.nodes.map(node => (
    node.id === stored.nodeId && isEditable(node) ? { ...edit.update(node), id: node.id } : node
  ));
  return { graph: { ...stored.graph, nodes }, nodeId: stored.nodeId };
};

export const bypassNodes = (
  graph: NodeGraphState, view: GraphView, nodeIds: readonly string[], isOn: boolean, createId: CreateId,
): { graph: NodeGraphState; changedIds: string[]; skippedIds: string[] } => {
  const chosen = view.nodes.filter(({ id }) => nodeIds.includes(id));
  const skippedIds = chosen.filter(node => !canBypass(node)).map(({ id }) => id);
  const changing = chosen.filter(node => canBypass(node) && isBypassed(node) !== isOn);
  return changing.reduce((current, { id }) => {
    const stored = materializeNode(current.graph, view, id, createId);
    if (!stored) return { ...current, skippedIds: [...current.skippedIds, id] };
    const nodes = stored.graph.nodes.map((node): GraphNode => {
      if (node.id !== stored.nodeId) return node;
      const { bypassed: _bypassed, ...rest } = node;
      return isOn ? { ...rest, bypassed: true } : rest;
    });
    return { ...current, graph: { ...stored.graph, nodes }, changedIds: [...current.changedIds, stored.nodeId] };
  }, { graph, changedIds: [] as string[], skippedIds });
};

export const renameNode = (graph: NodeGraphState, view: GraphView, nodeId: string, name: string, createId: CreateId): NodeGraphState => {
  const title = cleanNodeName(name);
  const known = findNode(graph, nodeId);
  const node = view.nodes.find(candidate => candidate.id === nodeId);
  if (!known && node?.kind === 'media') return nameMedia(graph, nodeId, title);
  if (cleanNodeName((known ?? node?.node)?.title ?? '') === title) return graph;
  const stored = materializeNode(graph, view, nodeId, createId);
  return stored ? nameStoredNode(stored.graph, stored.nodeId, title) : graph;
};

export const connect = (
  graph: NodeGraphState,
  view: GraphView,
  wire: { from: ConnectionSource; to: ConnectionTarget },
  createId: CreateId,
): ConnectResult => {
  const check = canConnect(view, wire.from, wire.to);
  if (check.ok === false) return check;
  const stored = materializeNode(graph, view, wire.to.nodeId, createId);
  if (!stored) return { ok: false, reason: 'unknown_node' };

  const edgeId = createId();
  const replacedEdgeIds = check.replaces.map(edge => edge.id);
  const replacedStoredIds = new Set(replacedEdgeIds.map(id => stored.edgeIds.get(id) ?? id));
  const portOrders = stored.graph.edges
    .filter(edge => edge.to.nodeId === stored.nodeId && edge.to.port === wire.to.port)
    .map(edge => edge.to.order);
  const order = check.replaces[0]?.to.order ?? Math.max(-1, ...portOrders) + 1;
  const edge: GraphEdge = { id: edgeId, from: getWireSource(view, wire.from), to: { nodeId: stored.nodeId, port: wire.to.port, order } };
  return {
    ok: true,
    nodeId: stored.nodeId,
    edgeId,
    replacedEdgeIds,
    graph: { ...stored.graph, edges: [...stored.graph.edges.filter(({ id }) => !replacedStoredIds.has(id)), edge] },
  };
};

export const disconnect = (
  graph: NodeGraphState,
  view: GraphView,
  edgeId: string,
  createId: CreateId,
): { graph: NodeGraphState; nodeId: string } | null => {
  const edge = view.edges.find(candidate => candidate.id === edgeId);
  const stored = edge ? materializeNode(graph, view, edge.to.nodeId, createId) : null;
  if (!stored) return null;
  const storedEdgeId = stored.edgeIds.get(edgeId) ?? edgeId;
  return {
    nodeId: stored.nodeId,
    graph: { ...stored.graph, edges: stored.graph.edges.filter(({ id }) => id !== storedEdgeId) },
  };
};

export const moveNodes = (graph: NodeGraphState, positions: Readonly<Record<string, Point>>): NodeGraphState => {
  const hasMoved = Object.entries(positions).some(([nodeId, { x, y }]) => (
    graph.positions[nodeId]?.x !== x || graph.positions[nodeId]?.y !== y
  ));
  return hasMoved ? { ...graph, positions: { ...graph.positions, ...positions } } : graph;
};

export const tidy = (graph: NodeGraphState, nodeIds?: readonly string[]): NodeGraphState => {
  const cleared = new Set(nodeIds ?? Object.keys(graph.positions));
  return Object.keys(graph.positions).some(nodeId => cleared.has(nodeId))
    ? { ...graph, positions: omitKeys(graph.positions, cleared) }
    : graph;
};

export const foldNodes = (graph: NodeGraphState, nodeIds: readonly string[], isFolded: boolean): NodeGraphState => {
  const changed = nodeIds.filter(nodeId => Boolean(graph.folded?.[nodeId]) !== isFolded);
  if (changed.length === 0) return graph;
  const others = omitKeys(graph.folded ?? {}, new Set(changed));
  return withFolded(graph, isFolded ? { ...others, ...Object.fromEntries(changed.map((nodeId): [string, true] => [nodeId, true])) } : others);
};

export const recordRun = (graph: NodeGraphState, nodeId: string, record: NodeRunRecord): NodeGraphState => {
  const [firstItemId] = record.itemIds;
  const target = findNode(graph, nodeId);
  if (firstItemId === undefined || !target || !isProducingNode(target)) return graph;
  return {
    ...graph,
    nodes: graph.nodes.map(node => (node === target ? { ...target, pickedItemId: firstItemId } : node)),
    runs: { ...graph.runs, [nodeId]: [...(graph.runs[nodeId] ?? []).filter(({ runId }) => runId !== record.runId), record] },
  };
};

export const recordToolRun = (
  graph: NodeGraphState, nodeId: string, { itemId, ...record }: Omit<NodeRunRecord, 'itemIds'> & { itemId: string },
): NodeGraphState => {
  const target = findNode(graph, nodeId);
  if (target?.kind !== 'mediaTool') return graph;
  return {
    ...graph,
    nodes: graph.nodes.map(node => (node === target ? { ...target, pickedItemId: itemId } : node)),
    runs: { ...graph.runs, [nodeId]: [{ ...record, itemIds: [itemId] }] },
  };
};

export const fillSlot = (
  graph: NodeGraphState,
  view: GraphView,
  slotId: string,
  item: Pick<CanvasImage, 'id' | 'mediaType'>,
): FillSlotResult => {
  const slot = findNode(graph, slotId);
  if (!slot || slot.kind !== 'media') return { ok: false, reason: 'not_a_slot' };
  const sourceNodeId = view.nodeIdByItemId.get(item.id) ?? mediaNodeId(item.id);
  const outgoing = graph.edges.filter(edge => edge.from.nodeId === slotId);
  const acceptsItem = outgoing.every(({ to }) => {
    const target = view.nodes.find(node => node.id === to.nodeId);
    const port = target && getViewPorts(target).find(candidate => candidate.id === to.port);
    return !port || port.accepts.includes(item.mediaType);
  });
  if ((slot.accepts && slot.accepts !== item.mediaType) || !acceptsItem) return { ok: false, reason: 'type_mismatch' };
  if (outgoing.some(({ to }) => canReach(view.edges, to.nodeId, sourceNodeId))) return { ok: false, reason: 'cycle' };

  const slotPosition = graph.positions[slotId];
  const isMediaNode = sourceNodeId === mediaNodeId(item.id);
  const takesSlotPosition = slotPosition && isMediaNode && !graph.positions[sourceNodeId];
  const title = cleanNodeName(slot.title ?? '');
  const named = title && isMediaNode && !graph.mediaNames?.[sourceNodeId] ? nameMedia(graph, sourceNodeId, title) : graph;
  return {
    ok: true,
    graph: replaceGroupMember({
      ...named,
      nodes: graph.nodes.filter(node => node !== slot),
      edges: followToolNodes(graph.edges.map(edge => (
        edge.from.nodeId === slotId ? { ...edge, from: { nodeId: sourceNodeId, itemId: item.id } } : edge
      )), buildToolLookup(graph.nodes)),
      positions: {
        ...omitKeys(graph.positions, new Set([slotId])),
        ...(takesSlotPosition ? { [sourceNodeId]: slotPosition } : {}),
      },
    }, slotId, sourceNodeId),
  };
};

export const replaceMedia = (
  graph: NodeGraphState,
  view: GraphView,
  nodeId: string,
  item: Pick<CanvasImage, 'id' | 'mediaType'>,
  createId: CreateId,
): { graph: NodeGraphState; replacedItemId: string } | null => {
  const source = view.nodes.find(node => node.id === nodeId);
  if (source?.kind !== 'media' || source.itemId === null || source.mediaType !== item.mediaType) return null;
  const newId = mediaNodeId(item.id);
  const consumers = new Set(view.edges.filter(edge => edge.from.nodeId === nodeId).map(edge => edge.to.nodeId));
  const stored = [...consumers].reduce((current, consumerId) => materializeNode(current, view, consumerId, createId)?.graph ?? current, graph);
  const { [nodeId]: isFolded, ...otherFolds } = stored.folded ?? {};
  return {
    replacedItemId: source.itemId,
    graph: replaceGroupMember(withFolded({
      ...moveMediaName(stored, nodeId, item.id),
      edges: stored.edges.map(edge => (edge.from.nodeId === nodeId ? { ...edge, from: { nodeId: newId, itemId: item.id } } : edge)),
      positions: { ...omitKeys(stored.positions, new Set([nodeId])), [newId]: view.positions[nodeId] },
    }, isFolded ? { ...otherFolds, [newId]: true } : otherFolds), nodeId, newId),
  };
};

const isSameWire = (left: GraphEdge, right: GraphEdge): boolean => (
  left.to.nodeId === right.to.nodeId && left.to.port === right.to.port
    && left.from.nodeId === right.from.nodeId && left.from.itemId === right.from.itemId
);

export const removeNodes = (
  graph: NodeGraphState,
  images: readonly CanvasImage[],
  nodeIds: readonly string[],
): { graph: NodeGraphState; removedIds: string[]; skippedIds: string[] } => {
  const removed = new Set(nodeIds.filter(nodeId => findNode(graph, nodeId)));
  const skippedIds = nodeIds.filter(nodeId => !removed.has(nodeId));
  if (removed.size === 0) return { graph, removedIds: [], skippedIds };

  const view = deriveGraphView(images, graph);
  const remaining = dropGroupMembers(withFolded({
    ...graph,
    nodes: graph.nodes.filter(node => !removed.has(node.id)),
    edges: [],
    positions: omitKeys(graph.positions, removed),
    runs: omitKeys(graph.runs, removed),
  }, omitKeys(graph.folded ?? {}, removed)), removed);
  const { nodeIdByItemId } = deriveGraphView(images, remaining);
  const kept = graph.edges.filter(edge => !removed.has(edge.to.nodeId)).flatMap((edge): GraphEdge[] => {
    if (!removed.has(edge.from.nodeId)) return [edge];
    const delivered = view.runEdges.find(({ id }) => id === edge.id);
    if (delivered?.missing === 'bypassed') return [];
    const { from } = delivered ?? edge;
    if (!removed.has(from.nodeId)) return [{ ...edge, from }];
    const itemId = getDeliveredItemId(view.nodes, from);
    return itemId === undefined ? [] : [{ ...edge, from: { nodeId: nodeIdByItemId.get(itemId) ?? from.nodeId, itemId } }];
  });
  const isRewired = ({ id }: GraphEdge): boolean => graph.edges.some(edge => edge.id === id && removed.has(edge.from.nodeId));
  const edges = kept.filter((edge, index) => !isRewired(edge) || !kept.some((other, otherIndex) => (
    isSameWire(edge, other) && (otherIndex < index || (otherIndex > index && !isRewired(other)))
  )));
  return { graph: { ...remaining, edges }, removedIds: [...removed], skippedIds };
};

const getPortEdges = (graph: NodeGraphState, { nodeId, port }: ConnectionTarget): GraphEdge[] => (
  graph.edges
    .filter(edge => edge.to.nodeId === nodeId && edge.to.port === port)
    .sort((left, right) => left.to.order - right.to.order)
);

export const reorderWire = (
  graph: NodeGraphState,
  view: GraphView,
  edgeId: string,
  offset: number,
  createId: CreateId,
): { graph: NodeGraphState; nodeId: string } | null => {
  const edge = view.edges.find(candidate => candidate.id === edgeId);
  const stored = edge ? materializeNode(graph, view, edge.to.nodeId, createId) : null;
  if (!edge || !stored) return null;
  const portEdges = getPortEdges(stored.graph, { nodeId: stored.nodeId, port: edge.to.port });
  const index = portEdges.findIndex(({ id }) => id === (stored.edgeIds.get(edgeId) ?? edgeId));
  if (index < 0 || offset === 0 || !portEdges[index + offset]) return null;
  const reordered = [...portEdges];
  reordered.splice(index + offset, 0, ...reordered.splice(index, 1));
  const orders = new Map(reordered.map(({ id }, order) => [id, order]));
  return {
    nodeId: stored.nodeId,
    graph: {
      ...stored.graph,
      edges: stored.graph.edges.map(candidate => {
        const order = orders.get(candidate.id);
        return order === undefined ? candidate : { ...candidate, to: { ...candidate.to, order } };
      }),
    },
  };
};

export const removeUnusedWires = (graph: NodeGraphState, view: GraphView, nodeId: string): NodeGraphState => {
  const unused = new Set(view.edges.filter(edge => edge.to.nodeId === nodeId && !edge.active).map(edge => edge.id));
  const edges = graph.edges.filter(edge => !unused.has(edge.id));
  return edges.length === graph.edges.length ? graph : { ...graph, edges };
};

export const recordCopies = (graph: NodeGraphState, copies: ReadonlyMap<string, readonly string[]>): NodeGraphState => {
  let hasChanged = false;
  const singleResultIds = new Set(graph.nodes.filter(({ kind }) => kind === 'mediaTool').map(({ id }) => id));
  const runs = Object.fromEntries(Object.entries(graph.runs).map(([nodeId, records]) => [nodeId, singleResultIds.has(nodeId) ? records : records.map(record => {
    const itemIds = record.itemIds.flatMap(itemId => [itemId, ...(copies.get(itemId) ?? [])]);
    if (itemIds.length === record.itemIds.length) return record;
    hasChanged = true;
    return { ...record, itemIds };
  })]));
  return hasChanged ? { ...graph, runs } : graph;
};

const copyNode = (node: GraphNode, id: string): GraphNode => {
  if (!isProducingNode(node)) return { ...node, id };
  const { adoptedGroupKey: _adoptedGroupKey, pickedItemId: _pickedItemId, ...copy } = node;
  return { ...copy, id };
};

export const duplicateNode = (
  graph: NodeGraphState,
  view: GraphView,
  nodeId: string,
  placed: { at: number; position: Point },
  createId: CreateId,
): { graph: NodeGraphState; nodeId: string } | null => {
  const source = view.nodes.find(node => node.id === nodeId);
  if (!source?.node) return null;
  const copyId = createId();
  const withCopy = addNode(graph, copyNode(source.node, copyId), placed);
  const edges = view.edges.filter(edge => edge.to.nodeId === nodeId).map(({ from, to }): GraphEdge => ({
    id: createId(), from, to: { ...to, nodeId: copyId },
  }));
  return { nodeId: copyId, graph: addToGroupOf({ ...withCopy, edges: [...withCopy.edges, ...edges] }, nodeId, copyId) };
};

export const holdPlaces = (graph: NodeGraphState, before: GraphView, derive: (graph: NodeGraphState) => GraphView): NodeGraphState => {
  const oldIds = buildFlowIds(before);
  const after = derive(graph);
  const { toFlowId } = buildFlowIds(after);
  const moved = after.nodes.flatMap(({ id }) => {
    const oldId = oldIds.toNodeId(toFlowId(id));
    const place = oldId === undefined ? undefined : before.positions[oldId];
    const { x, y } = after.positions[id];
    return place && !Object.hasOwn(graph.positions, id) && (place.x !== x || place.y !== y) ? [[id, place] as const] : [];
  });
  return moved.length === 0 ? graph : holdPlaces({ ...graph, positions: { ...graph.positions, ...Object.fromEntries(moved) } }, before, derive);
};

export const keepPlaces = (graph: NodeGraphState, view: GraphView, nodeIds: readonly string[]): NodeGraphState => {
  const linked = new Map<string, string[]>();
  view.edges.forEach(({ from, to }) => {
    linked.set(from.nodeId, [...(linked.get(from.nodeId) ?? []), to.nodeId]);
    linked.set(to.nodeId, [...(linked.get(to.nodeId) ?? []), from.nodeId]);
  });
  listGroups(graph).forEach(({ nodeIds: members }) => members.forEach(member => linked.set(member, [...(linked.get(member) ?? []), ...members])));
  const reached = new Set(nodeIds);
  for (const nodeId of reached) linked.get(nodeId)?.forEach(other => reached.add(other));
  const unplaced = [...reached].filter(nodeId => !Object.hasOwn(graph.positions, nodeId) && Object.hasOwn(view.positions, nodeId));
  return unplaced.length === 0 ? graph : {
    ...graph,
    positions: { ...graph.positions, ...Object.fromEntries(unplaced.map(nodeId => [nodeId, view.positions[nodeId]])) },
  };
};
