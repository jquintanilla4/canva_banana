import { getDeliveredItemId, isProducingView, type AutoDownloadNodeView, type GraphEdgeView, type GraphView } from './deriveGraph';

export type AutoDownloadMemory = { seen: ReadonlySet<string>; wires: ReadonlySet<string> };
export type Arrival = { nodeId: string; itemId: string; isFirst: boolean };

const NO_COPIES: ReadonlySet<string> = new Set();

export const NOTHING_SEEN: AutoDownloadMemory = { seen: new Set(), wires: new Set() };

const toKey = (nodeId: string, itemId: string, runId?: string): string => JSON.stringify(runId === undefined ? [nodeId, itemId] : [nodeId, itemId, runId]);

const getReplacingRunId = ({ nodes }: GraphView, { from }: GraphEdgeView, itemId: string): string | undefined => {
  const source = nodes.find(({ id }) => id === from.nodeId);
  return source?.kind === 'mediaTool' ? source.results.find(({ itemIds }) => itemIds.includes(itemId))?.runId : undefined;
};

export const listAutoDownloadNodes = ({ nodes }: GraphView): AutoDownloadNodeView[] => (
  nodes.flatMap(node => (node.kind === 'autoDownload' ? [node] : []))
);

const listWires = ({ edges }: GraphView, nodeId: string): GraphEdgeView[] => (
  edges.filter(({ to, active, missing }) => to.nodeId === nodeId && active && !missing).sort((left, right) => left.to.order - right.to.order)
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

export const findArrivals = (view: GraphView, { seen, wires }: AutoDownloadMemory, copyIds: ReadonlySet<string> = NO_COPIES): { arrivals: Arrival[]; memory: AutoDownloadMemory } => {
  const nextSeen = new Set(seen);
  const nextWires = new Set(wires);
  const arrivals = listAutoDownloadNodes(view).flatMap(({ id: nodeId }) => listWires(view, nodeId).flatMap(edge => {
    const isNewWire = !wires.has(edge.id);
    const deliveredId = getDeliveredItemId(view.nodes, edge.from);
    nextWires.add(edge.id);
    return listWireItemIds(view, edge).flatMap((itemId): Arrival[] => {
      const key = toKey(nodeId, itemId, getReplacingRunId(view, edge, itemId));
      if (nextSeen.has(key)) return [];
      nextSeen.add(key);
      nextSeen.add(toKey(nodeId, itemId));
      const isOldResult = isNewWire ? itemId !== deliveredId : copyIds.has(itemId);
      return isOldResult ? [] : [{ nodeId, itemId, isFirst: isNewWire }];
    });
  }));
  return { arrivals, memory: { seen: nextSeen, wires: nextWires } };
};
