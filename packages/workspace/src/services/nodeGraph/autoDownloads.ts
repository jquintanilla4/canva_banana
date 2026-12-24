import { isBypassed } from './bypass';
import { getDeliveredItemId, isProducingView, type AutoDownloadNodeView, type GraphEdgeView, type GraphView, type ProducingNodeView } from './deriveGraph';

export type AutoDownloadMemory = { seen: ReadonlySet<string>; wires: ReadonlyMap<string, string> };
export type Arrival = { nodeId: string; itemId: string; isFirst: boolean };

const NO_COPIES: ReadonlySet<string> = new Set();

export const NOTHING_SEEN: AutoDownloadMemory = { seen: new Set(), wires: new Map() };

const toKey = (nodeId: string, itemId: string, runId?: string): string => JSON.stringify(runId === undefined ? [nodeId, itemId] : [nodeId, itemId, runId]);

const getReplacingRunId = ({ nodes }: GraphView, sourceId: string, itemId: string): string | undefined => {
  const source = nodes.find(({ id }) => id === sourceId);
  return source?.kind === 'mediaTool' ? source.results.find(({ itemIds }) => itemIds.includes(itemId))?.runId : undefined;
};

export const listAutoDownloadNodes = ({ nodes }: GraphView): AutoDownloadNodeView[] => (
  nodes.flatMap(node => (node.kind === 'autoDownload' ? [node] : []))
);

const listWires = ({ runEdges }: GraphView, nodeId: string): GraphEdgeView[] => (
  runEdges.filter(({ to, active, missing }) => to.nodeId === nodeId && active && !missing).sort((left, right) => left.to.order - right.to.order)
);

const listWireItemIds = ({ nodes }: GraphView, { from }: GraphEdgeView): string[] => {
  const source = nodes.find(({ id }) => id === from.nodeId);
  if (from.itemId === undefined && source && isProducingView(source)) return [...source.results].reverse().flatMap(({ itemIds }) => itemIds);
  const itemId = getDeliveredItemId(nodes, from);
  return itemId === undefined ? [] : [itemId];
};

export const listDeliveredItemIds = (view: GraphView, nodeId: string): string[] => [
  ...new Set(listWires(view, nodeId).flatMap(({ from }) => getDeliveredItemId(view.nodes, from) ?? [])),
];

export const listConnectedItemIds = (view: GraphView, nodeId: string): Set<string> => (
  new Set(listWires(view, nodeId).flatMap(edge => listWireItemIds(view, edge)))
);

const OWN_SOURCE = '';

const getPassingNodeId = ({ edges, runEdges }: GraphView, { id, from }: GraphEdgeView): string => (
  runEdges !== edges && edges.some(edge => edge.id === id && edge.from.nodeId !== from.nodeId) ? from.nodeId : OWN_SOURCE
);

const listBypassedSources = ({ nodes, edges }: GraphView, nodeId: string): ProducingNodeView[] => {
  const reached = new Set([nodeId]);
  const sources: ProducingNodeView[] = [];
  for (const targetId of reached) {
    edges.filter(({ active, to }) => active && to.nodeId === targetId).forEach(({ from }) => {
      const source = nodes.find(({ id }) => id === from.nodeId);
      if (!source || !isBypassed(source) || reached.has(source.id)) return;
      reached.add(source.id);
      if (isProducingView(source)) sources.push(source);
    });
  }
  return sources;
};

export const findArrivals = (view: GraphView, { seen, wires }: AutoDownloadMemory, copyIds: ReadonlySet<string> = NO_COPIES): { arrivals: Arrival[]; memory: AutoDownloadMemory } => {
  const nextSeen = new Set(seen);
  const nextWires = new Map(wires);
  const arrivals = listAutoDownloadNodes(view).flatMap(saver => listWires(view, saver.id).flatMap(edge => {
    const { id: nodeId } = saver;
    const passingNodeId = getPassingNodeId(view, edge);
    const isNewWire = wires.get(edge.id) !== passingNodeId;
    const deliveredId = getDeliveredItemId(view.nodes, edge.from);
    nextWires.set(edge.id, passingNodeId);
    return listWireItemIds(view, edge).flatMap((itemId): Arrival[] => {
      const key = toKey(nodeId, itemId, getReplacingRunId(view, edge.from.nodeId, itemId));
      if (nextSeen.has(key)) return [];
      nextSeen.add(key);
      nextSeen.add(toKey(nodeId, itemId));
      const isOldResult = isNewWire ? itemId !== deliveredId : copyIds.has(itemId);
      return isOldResult || isBypassed(saver) ? [] : [{ nodeId, itemId, isFirst: isNewWire }];
    });
  }));
  return { arrivals, memory: { seen: nextSeen, wires: nextWires } };
};

export const rememberOpened = (view: GraphView): AutoDownloadMemory => {
  const { seen, wires } = findArrivals(view, NOTHING_SEEN).memory;
  const heldBack = listAutoDownloadNodes(view).flatMap(({ id: nodeId }) => (
    listBypassedSources(view, nodeId).flatMap(source => source.results.flatMap(({ itemIds }) => itemIds.flatMap(itemId => (
      [toKey(nodeId, itemId), toKey(nodeId, itemId, getReplacingRunId(view, source.id, itemId))]
    ))))
  ));
  return { seen: new Set([...seen, ...heldBack]), wires };
};
