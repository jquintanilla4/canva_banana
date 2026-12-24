import type { GraphEdgeView, GraphNodeView, GraphView } from './deriveGraph';
import { getNodePorts, type NodePortSpec } from './ports';
import { buildToolLookup, followToolNode } from './toolWires';
import type { GraphEdge, NodeInputPortId, NodePortType } from './types';

export type ConnectionRefusal =
  | { ok: false; reason: 'unknown_node' | 'unknown_port' | 'empty_source' | 'type_mismatch' | 'cycle' | 'already_connected' }
  | { ok: false; reason: 'port_full'; limit: number; mediaType?: NodePortType }
  | { ok: false; reason: 'input_conflict'; ports: readonly [NodeInputPortId, NodeInputPortId] };

export type ConnectionCheck = { ok: true; replaces: GraphEdgeView[] } | ConnectionRefusal;

export type ConnectionSource = GraphEdge['from'];
export type ConnectionTarget = Pick<GraphEdge['to'], 'nodeId' | 'port'>;

export const getViewPorts = (view: GraphNodeView): readonly NodePortSpec[] => {
  if (view.kind === 'generate' || view.kind === 'imageTool' || view.kind === 'mediaTool' || view.kind === 'separateStems') return view.ports;
  return view.kind === 'media' ? [] : getNodePorts(view.node);
};

export const getOutputType = (view: GraphNodeView): NodePortType | undefined => {
  if (view.kind === 'media') return view.mediaType;
  if (view.kind === 'autoDownload') return undefined;
  if (view.kind === 'generate' && view.node.kind === 'generate') return view.node.recipe.modelMode;
  if (view.kind === 'mediaTool' || view.kind === 'separateStems') return view.outputType;
  return view.kind === 'imageTool' ? 'image' : 'text';
};

export const canReach = (edges: readonly GraphEdge[], startId: string, goalId: string): boolean => {
  const targetsBySource = new Map<string, string[]>();
  edges.forEach(({ from, to }) => {
    const targets = targetsBySource.get(from.nodeId) ?? [];
    targets.push(to.nodeId);
    targetsBySource.set(from.nodeId, targets);
  });
  const visited = new Set([startId]);
  for (const nodeId of visited) {
    if (nodeId === goalId) return true;
    targetsBySource.get(nodeId)?.forEach(target => visited.add(target));
  }
  return false;
};

const getFlowEdges = ({ nodes, edges }: GraphView): readonly GraphEdge[] => {
  const mediaIds = new Set(nodes.filter(({ kind }) => kind === 'media').map(({ id }) => id));
  return edges.filter(({ to }) => !mediaIds.has(to.nodeId));
};

export const getWireSource = ({ nodes, nodeIdByItemId }: GraphView, from: ConnectionSource): ConnectionSource => (
  followToolNode(from, buildToolLookup(nodes, nodeIdByItemId))
);

export const canConnect = (view: GraphView, from: ConnectionSource, to: ConnectionTarget): ConnectionCheck => {
  const source = view.nodes.find(node => node.id === from.nodeId);
  const target = view.nodes.find(node => node.id === to.nodeId);
  const isPinnedElsewhere = from.itemId !== undefined && view.nodeIdByItemId.get(from.itemId) !== from.nodeId;
  if (!source || !target || isPinnedElsewhere) return { ok: false, reason: 'unknown_node' };

  const port = getViewPorts(target).find(candidate => candidate.id === to.port);
  if (!port) return { ok: false, reason: 'unknown_port' };
  const outputType = getOutputType(source);
  if (!outputType) return { ok: false, reason: 'empty_source' };
  if (!port.accepts.includes(outputType)) return { ok: false, reason: 'type_mismatch' };
  if (canReach(getFlowEdges(view), target.id, source.id)) return { ok: false, reason: 'cycle' };

  const connected = view.edges.filter(edge => edge.active && edge.to.nodeId === target.id && edge.to.port === port.id);
  const { nodeId, itemId } = getWireSource(view, from);
  if (connected.some(edge => edge.from.nodeId === nodeId && edge.from.itemId === itemId)) return { ok: false, reason: 'already_connected' };
  if (port.max === 1) return { ok: true, replaces: connected };
  if (connected.length >= port.max) return { ok: false, reason: 'port_full', limit: port.max };
  const typeLimit = port.maxByType?.[outputType];
  const sourcesById = new Map(view.nodes.map(node => [node.id, node]));
  const connectedOfType = connected.filter(edge => {
    const connectedSource = sourcesById.get(edge.from.nodeId);
    return connectedSource !== undefined && getOutputType(connectedSource) === outputType;
  });
  return typeLimit !== undefined && connectedOfType.length >= typeLimit
    ? { ok: false, reason: 'port_full', limit: typeLimit, mediaType: outputType }
    : { ok: true, replaces: [] };
};

export const findCompatiblePort = (view: GraphView, from: ConnectionSource, nodeId: string): NodePortSpec | undefined => {
  const target = view.nodes.find(node => node.id === nodeId);
  if (!target) return undefined;
  const fits = getViewPorts(target).flatMap(port => {
    const check = canConnect(view, from, { nodeId, port: port.id });
    return check.ok ? [{ port, replaces: check.replaces.length > 0 }] : [];
  });
  return (fits.find(({ replaces }) => !replaces) ?? fits[0])?.port;
};

const REFUSAL_ORDER: readonly ConnectionRefusal['reason'][] = [
  'already_connected', 'input_conflict', 'port_full', 'cycle', 'empty_source', 'type_mismatch', 'unknown_port', 'unknown_node',
];

export const explainNoPort = (view: GraphView, from: ConnectionSource, nodeId: string): ConnectionRefusal => {
  const target = view.nodes.find(node => node.id === nodeId);
  const refusals = (target ? getViewPorts(target) : []).flatMap(({ id }) => {
    const check = canConnect(view, from, { nodeId, port: id });
    return check.ok === false ? [check] : [];
  });
  return refusals.sort((left, right) => REFUSAL_ORDER.indexOf(left.reason) - REFUSAL_ORDER.indexOf(right.reason))[0]
    ?? { ok: false, reason: target ? 'unknown_port' : 'unknown_node' };
};
