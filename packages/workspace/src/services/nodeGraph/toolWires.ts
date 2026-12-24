import type { GraphEdge } from './types';

type WireSource = GraphEdge['from'];
type ToolLookup = { isTool: (nodeId: string) => boolean; nodeIdByItemId?: ReadonlyMap<string, string> };
type NodeKinds = readonly { id: string; kind: string }[];

export const buildToolLookup = (nodes: NodeKinds, nodeIdByItemId?: ReadonlyMap<string, string>): ToolLookup => {
  const toolIds = new Set(nodes.filter(({ kind }) => kind === 'mediaTool').map(({ id }) => id));
  return { isTool: nodeId => toolIds.has(nodeId), nodeIdByItemId };
};

export const followToolNode = (from: WireSource, { isTool, nodeIdByItemId }: ToolLookup): WireSource => {
  if (from.itemId === undefined) return from;
  if (isTool(from.nodeId)) return { nodeId: from.nodeId };
  const ownerId = nodeIdByItemId?.get(from.itemId);
  return ownerId !== undefined && isTool(ownerId) ? { nodeId: ownerId } : from;
};

export const followToolNodes = (edges: readonly GraphEdge[], lookup: ToolLookup): GraphEdge[] => {
  const seen = new Set<string>();
  return edges.flatMap(edge => {
    const from = followToolNode(edge.from, lookup);
    if (!lookup.isTool(from.nodeId)) return [edge];
    const wire = JSON.stringify([from.nodeId, edge.to.nodeId, edge.to.port]);
    if (seen.has(wire)) return [];
    seen.add(wire);
    return [from === edge.from ? edge : { ...edge, from }];
  });
};
