import { isProducingView, isRunnableView, type AiTextNodeView, type GraphNodeView, type GraphView, type ProducingNodeView, type RunnableNodeView } from './deriveGraph';
import { buildNodeRunInputs, type NodeRunPlan, type RunItem } from './recipe';
import { isNodeStale, signNodeRun, type NodeRunReading } from './runSignature';
import type { NodeRunFailure } from './runRules';
import { getPickedDraft } from './textDrafts';

export type ChainScope =
  | { kind: 'upstream'; nodeId: string }
  | { kind: 'all' }
  | { kind: 'nodes'; nodeIds: readonly string[] }
  | { kind: 'group'; groupId: string };

export type ChainStep = { nodeId: string; needs: string[]; signature: string; inputItemIds: string[]; plan: Extract<NodeRunPlan, { ok: true }> };
type ChainBlock = { nodeId: string; reason: NodeRunFailure };
export type ChainPlan = { steps: ChainStep[]; blocked: ChainBlock[] };

const PENDING_PREFIX = 'pending:';
const PENDING_SIDE = 1024;

export const toPendingItemId = (nodeId: string): string => `${PENDING_PREFIX}${nodeId}`;

export const getPendingNodeId = (itemId: string): string | undefined => (
  itemId.startsWith(PENDING_PREFIX) ? itemId.slice(PENDING_PREFIX.length) : undefined
);

const hasNodeResult = (node: RunnableNodeView): boolean => (
  (node.kind === 'aiText' ? getPickedDraft(node.node) : node.pickedItemId) !== undefined
);

const getMediaType = ({ node }: ProducingNodeView): 'image' | 'video' => (node.kind === 'generate' ? node.recipe.modelMode : 'image');

const toPendingItem = (node: ProducingNodeView): RunItem => ({
  id: toPendingItemId(node.id), mediaType: getMediaType(node), width: PENDING_SIDE, height: PENDING_SIDE, naturalWidth: PENDING_SIDE, naturalHeight: PENDING_SIDE,
});

const withPendingDraft = (view: AiTextNodeView): AiTextNodeView => {
  const { draftInfo: _draftInfo, ...node } = view.node;
  return { ...view, node: { ...node, drafts: [toPendingItemId(view.id)], pickedDraft: 0 } };
};

const withPendingResult = (node: GraphNodeView): GraphNodeView => {
  if (node.kind === 'aiText') return withPendingDraft(node);
  return isProducingView(node) ? { ...node, pickedItemId: toPendingItemId(node.id) } : node;
};

const withPendingResults = ({ view, graph, images }: NodeRunReading, pendingIds: ReadonlySet<string>): NodeRunReading => {
  const pending = view.nodes.filter(isProducingView).filter(({ id }) => pendingIds.has(id));
  return {
    graph,
    view: { ...view, nodes: view.nodes.map(node => (pendingIds.has(node.id) ? withPendingResult(node) : node)) },
    images: [...images, ...pending.map(toPendingItem)],
  };
};

const getPlanFor = (reading: NodeRunReading, nodeId: string, pendingIds: ReadonlySet<string>) => {
  const pending = withPendingResults(reading, pendingIds);
  const plan = buildNodeRunInputs(pending.view, nodeId, pending.images);
  return plan.ok ? { plan, signature: signNodeRun(plan.signature, pending.images, plan.inputItemIds) } : { plan };
};

export const signChainStep = (reading: NodeRunReading, nodeId: string, chainNodeIds: ReadonlySet<string>): string | null => (
  getPlanFor(reading, nodeId, chainNodeIds).signature ?? null
);

const mapSources = ({ nodes, edges }: GraphView, allowed: ReadonlyMap<string, RunnableNodeView>): Map<string, string[]> => {
  const sources = new Map<string, string[]>(nodes.filter(({ id }) => allowed.has(id)).map(({ id }) => [id, []]));
  edges.forEach(({ active, missing, from, to }) => {
    if (active && !missing && from.itemId === undefined && allowed.has(from.nodeId)) sources.get(to.nodeId)?.push(from.nodeId);
  });
  return sources;
};

const reach = (sources: ReadonlyMap<string, readonly string[]>, startIds: readonly string[]): Set<string> => {
  const reached = new Set(startIds);
  for (const nodeId of reached) sources.get(nodeId)?.forEach(sourceId => reached.add(sourceId));
  return reached;
};

const findLoopedIds = (sources: ReadonlyMap<string, readonly string[]>): Set<string> => (
  new Set([...sources.keys()].filter(nodeId => reach(sources, sources.get(nodeId) ?? []).has(nodeId)))
);

const orderByFlow = (nodeIds: readonly string[], sources: ReadonlyMap<string, readonly string[]>, { positions }: GraphView): string[] => {
  const waiting = [...nodeIds].sort((left, right) => positions[left].y - positions[right].y || positions[left].x - positions[right].x);
  const ordered: string[] = [];
  while (waiting.length > 0) {
    const free = waiting.findIndex(nodeId => !sources.get(nodeId)?.some(sourceId => waiting.includes(sourceId)));
    ordered.push(...waiting.splice(Math.max(0, free), 1));
  }
  return ordered;
};

const getScopeNodes = ({ nodes, groups }: GraphView, scope: ChainScope): RunnableNodeView[] => {
  const runnable = nodes.filter(isRunnableView);
  if (scope.kind !== 'group') return runnable;
  const members = new Set(groups.find(({ id }) => id === scope.groupId)?.nodeIds);
  return runnable.filter(({ id }) => members.has(id));
};

export const hasUpstreamRun = ({ nodes, edges }: GraphView, nodeId: string): boolean => (
  edges.some(({ active, missing, from, to }) => to.nodeId === nodeId && active && !missing && from.itemId === undefined
    && nodes.some(node => node.id === from.nodeId && isRunnableView(node) && node.origin === 'stored'))
);

export type FindNodeProblem = (reading: NodeRunReading, node: ProducingNodeView) => string | undefined;

const findNoProblem: FindNodeProblem = () => undefined;

export const planChain = (reading: NodeRunReading, scope: ChainScope, findProblem: FindNodeProblem = findNoProblem): ChainPlan => {
  const { view } = reading;
  const allowed = new Map(getScopeNodes(view, scope).map(node => [node.id, node]));
  const sources = mapSources(view, allowed);
  const targetId = scope.kind === 'upstream' ? scope.nodeId : undefined;
  const requestedIds = scope.kind === 'nodes' ? scope.nodeIds : targetId === undefined ? undefined : [targetId];
  const candidateIds = requestedIds === undefined
    ? [...allowed.values()].filter(({ origin }) => origin === 'stored').map(({ id }) => id)
    : [...reach(sources, requestedIds.filter(id => allowed.has(id)))];
  const loopedIds = findLoopedIds(sources);
  const runIds = new Set<string>();
  const steps: ChainStep[] = [];
  const blocked: ChainBlock[] = [];
  const open = candidateIds.filter(nodeId => !loopedIds.has(nodeId));

  [...candidateIds.filter(nodeId => loopedIds.has(nodeId)), ...orderByFlow(open, sources, view)].forEach(nodeId => {
    const node = allowed.get(nodeId);
    if (!node) return;
    const hasResult = hasNodeResult(node) && nodeId !== targetId;
    if (loopedIds.has(nodeId)) {
      if (!hasResult) blocked.push({ nodeId, reason: { code: 'loop' } });
      return;
    }
    const needs = [...new Set(sources.get(nodeId))].filter(sourceId => runIds.has(sourceId));
    if (hasResult && needs.length === 0 && !isNodeStale(reading, node)) return;
    const { plan, signature } = getPlanFor(reading, nodeId, runIds);
    if (plan.ok === false || signature === undefined) {
      if (!hasResult && plan.ok === false) blocked.push({ nodeId, reason: plan.reason });
      return;
    }
    const problem = isProducingView(node) ? findProblem(withPendingResults(reading, runIds), node) : undefined;
    if (problem !== undefined) {
      if (!hasResult) blocked.push({ nodeId, reason: { code: 'settings', message: problem } });
      return;
    }
    runIds.add(nodeId);
    steps.push({ nodeId, needs, signature, inputItemIds: plan.inputItemIds, plan });
  });

  if (targetId === undefined) return { steps, blocked };
  if (!runIds.has(targetId)) return { steps: [], blocked };
  const needed = reach(new Map(steps.map(({ nodeId, needs }) => [nodeId, needs])), [targetId]);
  return { steps: steps.filter(({ nodeId }) => needed.has(nodeId)), blocked: [] };
};

export const keepChainSteps = <Step extends Pick<ChainStep, 'nodeId' | 'needs'>>(steps: readonly Step[], droppedIds: ReadonlySet<string>): Step[] => {
  const kept = new Set<string>();
  return steps.filter(({ nodeId, needs }) => {
    if (droppedIds.has(nodeId) || needs.some(sourceId => !kept.has(sourceId))) return false;
    kept.add(nodeId);
    return true;
  });
};
