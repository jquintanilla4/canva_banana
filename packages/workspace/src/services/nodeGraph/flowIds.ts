import type { GraphView } from './deriveGraph';
import { groupNodeId } from './nodeIds';
import { isProducingNode, type NodeGraphState } from './types';

export type FlowIds = {
  toFlowId: (nodeId: string) => string;
  toNodeId: (id: string) => string | undefined;
};

const getAdoptedId = (graph: Pick<NodeGraphState, 'nodes'>, nodeId: string): string | undefined => {
  const node = graph.nodes.find(candidate => candidate.id === nodeId);
  return node && isProducingNode(node) && node.adoptedGroupKey ? groupNodeId(node.adoptedGroupKey) : undefined;
};

export const buildFlowIds = (view: Pick<GraphView, 'nodes'>): FlowIds => {
  const flowIds = new Map<string, string>();
  const nodeIds = new Map(view.nodes.map(node => [node.id, node.id]));
  view.nodes.forEach(node => {
    const adoptedId = node.origin === 'stored' && node.node ? getAdoptedId({ nodes: [node.node] }, node.id) : undefined;
    if (!adoptedId || nodeIds.has(adoptedId)) return;
    flowIds.set(node.id, adoptedId);
    nodeIds.set(adoptedId, node.id);
  });
  return {
    toFlowId: nodeId => flowIds.get(nodeId) ?? nodeId,
    toNodeId: id => nodeIds.get(id),
  };
};

export const findNodeId = (view: Pick<GraphView, 'nodes'>, id: string): string | undefined => buildFlowIds(view).toNodeId(id);
