import { canConnect, explainNoPort, getOutputType, getViewPorts, getWireSource, type ConnectionRefusal, type ConnectionSource } from './connections';
import { isProducingView, type GraphNodeView, type GraphView } from './deriveGraph';
import { connect, type CreateId } from './graphEdits';
import type { NodePortSpec } from './ports';
import { listConflictingPorts } from './runRules';
import type { NodeGraphState, NodeInputPortId } from './types';

export type ConnectedSource = { source: ConnectionSource; port: NodeInputPortId; replacedEdgeIds: string[] };
export type SkippedSource = { source: ConnectionSource; refusal: ConnectionRefusal };
export type ConnectSourcesResult = { graph: NodeGraphState; nodeId: string; connected: ConnectedSource[]; skipped: SkippedSource[] };

export type DeriveView = (graph: NodeGraphState) => GraphView;

type ConnectSourcesRequest = { sources: readonly ConnectionSource[]; nodeId: string; port?: NodeInputPortId; keepsExisting?: boolean };

type PortChoice = { port: NodeInputPortId } | ConnectionRefusal;

const findNode = (view: GraphView, nodeId: string): GraphNodeView | undefined => view.nodes.find(({ id }) => id === nodeId);

const listConflicts = (target: GraphNodeView): ReturnType<typeof listConflictingPorts> => (
  isProducingView(target) && target.node.recipe ? listConflictingPorts(target.node.recipe) : []
);

const listWiredPorts = (view: GraphView, nodeId: string): Set<NodeInputPortId> => (
  new Set(view.edges.filter(edge => edge.active && edge.to.nodeId === nodeId).map(({ to }) => to.port))
);

const countImages = (view: GraphView, sources: readonly ConnectionSource[]): number => (
  sources.filter(({ nodeId }) => {
    const node = findNode(view, nodeId);
    return node !== undefined && getOutputType(node) === 'image';
  }).length
);

const takesOneImage = ({ max, accepts }: NodePortSpec): boolean => max === 1 && accepts.includes('image');

const findPortsToSkip = (view: GraphView, target: GraphNodeView, sources: readonly ConnectionSource[]): Set<NodeInputPortId> => {
  const wired = listWiredPorts(view, target.id);
  const clashing = listConflicts(target).filter(pair => pair.includes('references')).flatMap(pair => pair.filter(port => port !== 'references'));
  const frames = getViewPorts(target).filter(port => takesOneImage(port) && clashing.some(id => id === port.id)).map(({ id }) => id);
  const hasRoomForAll = countImages(view, sources) <= frames.length;
  return new Set(hasRoomForAll || frames.some(port => wired.has(port)) ? [] : frames);
};

const isAlreadyWired = (view: GraphView, source: ConnectionSource, nodeId: string): boolean => {
  const from = getWireSource(view, source);
  return view.edges.some(edge => edge.active && edge.to.nodeId === nodeId && edge.from.nodeId === from.nodeId && edge.from.itemId === from.itemId);
};

const choosePort = (
  view: GraphView, target: GraphNodeView, source: ConnectionSource, { wanted, skipped, canReplace }: { wanted?: NodeInputPortId; skipped: ReadonlySet<NodeInputPortId>; canReplace: boolean },
): PortChoice => {
  const wired = listWiredPorts(view, target.id);
  const conflicts = listConflicts(target);
  const findConflict = (port: NodeInputPortId) => conflicts.find(([first, second]) => (
    (first === port && wired.has(second)) || (second === port && wired.has(first))
  ));
  const fits = getViewPorts(target).filter(({ id }) => !skipped.has(id) && (wanted === undefined || id === wanted)).flatMap(({ id }) => {
    const check = canConnect(view, source, { nodeId: target.id, port: id });
    return check.ok ? [{ port: id, isFree: check.replaces.length === 0, conflict: findConflict(id) }] : [];
  });
  const chosen = fits.find(({ isFree, conflict }) => isFree && !conflict) ?? (canReplace ? fits.find(({ conflict }) => !conflict) : undefined);
  if (chosen) return { port: chosen.port };
  const refusal = explainNoPort(view, source, target.id);
  if (refusal.reason === 'port_full' || fits.length === 0) return refusal;
  const clash = fits.find(({ conflict }) => conflict)?.conflict;
  return clash ? { ok: false, reason: 'input_conflict', ports: clash } : { ok: false, reason: 'port_full', limit: 1 };
};

export const connectSources = (
  graph: NodeGraphState, derive: DeriveView, { sources, nodeId, port, keepsExisting = false }: ConnectSourcesRequest, createId: CreateId,
): ConnectSourcesResult => {
  const opening = derive(graph);
  const openingTarget = findNode(opening, nodeId);
  const skipped = openingTarget && port === undefined ? findPortsToSkip(opening, openingTarget, sources) : new Set<NodeInputPortId>();
  const takesMany = openingTarget !== undefined && getViewPorts(openingTarget).some(({ id, max }) => id === port && max > 1);
  return sources.reduce<ConnectSourcesResult>((current, source, index) => {
    const view = derive(current.graph);
    const refuse = (refusal: ConnectionRefusal): ConnectSourcesResult => ({ ...current, skipped: [...current.skipped, { source, refusal }] });
    const target = findNode(view, current.nodeId);
    if (!target) return refuse({ ok: false, reason: 'unknown_node' });
    const isNamed = port !== undefined && (index === 0 || takesMany);
    const isWanted = isNamed && index === 0;
    if (!isWanted && sources.length > 1 && isAlreadyWired(view, source, target.id)) return refuse({ ok: false, reason: 'already_connected' });
    const choice = isWanted
      ? { port }
      : choosePort(view, target, source, { wanted: isNamed ? port : undefined, skipped, canReplace: index === 0 && !keepsExisting });
    if ('ok' in choice) return refuse(choice);
    const result = connect(current.graph, view, { from: source, to: { nodeId: target.id, port: choice.port } }, createId);
    if (result.ok === false) return refuse(result);
    const { replacedEdgeIds } = result;
    return { ...current, graph: result.graph, nodeId: result.nodeId, connected: [...current.connected, { source, port: choice.port, replacedEdgeIds }] };
  }, { graph, nodeId, connected: [], skipped: [] });
};
