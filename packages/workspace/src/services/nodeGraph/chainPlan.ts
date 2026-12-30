import type { CanvasMediaType } from '../../types';
import { isBypassed } from './bypass';
import { isProducingView, isRunnableView, type AiTextNodeView, type GraphNodeView, type GraphView, type ProducingNodeView, type RunnableNodeView } from './deriveGraph';
import { buildNodeRunInputs, getTranscribedText, type NodeRunPlan, type RunItem } from './recipe';
import { getStepCost, type StepCost } from './runCost';
import { isNodeStale, signPlan, type NodeRunReading } from './runSignature';
import type { NodeRunFailure } from './runRules';
import { getPickedDraft } from './textDrafts';
import { getToolOutputSize, type PixelSize } from './toolGeometry';

export type ChainScope =
  | { kind: 'upstream'; nodeId: string }
  | { kind: 'freeUpstream'; nodeId: string }
  | { kind: 'all' }
  | { kind: 'nodes'; nodeIds: readonly string[] }
  | { kind: 'group'; groupId: string };

export type ChainStep = { nodeId: string; needs: string[]; signature: string; inputItemIds: string[]; cost: StepCost; plan: Extract<NodeRunPlan, { ok: true }> };
type ChainBlock = { nodeId: string; reason: NodeRunFailure };
export type ChainPlan = { steps: ChainStep[]; blocked: ChainBlock[] };

const PENDING_PREFIX = 'pending:';
const PENDING_SIDE = 1024;

export const toPendingItemId = (nodeId: string): string => `${PENDING_PREFIX}${nodeId}`;

export const getPendingNodeId = (itemId: string): string | undefined => (
  itemId.startsWith(PENDING_PREFIX) ? itemId.slice(PENDING_PREFIX.length) : undefined
);

const readNodeResult = ({ view, images }: NodeRunReading, node: RunnableNodeView): string | undefined => {
  if (node.kind === 'aiText') return getPickedDraft(node.node);
  return node.kind === 'transcribe' ? getTranscribedText(view, node.id, images) : node.pickedItemId;
};

const hasNodeResult = (reading: NodeRunReading, node: RunnableNodeView): boolean => readNodeResult(reading, node) !== undefined;

const getMediaType = ({ node, outputType }: ProducingNodeView): CanvasMediaType => (
  node.kind === 'generate' ? node.recipe.modelMode : outputType ?? 'image'
);

const UNKNOWN_SIZE: PixelSize = { width: PENDING_SIDE, height: PENDING_SIDE };

const toPendingItems = ({ view, images }: NodeRunReading, pendingIds: ReadonlySet<string>): RunItem[] => {
  const pending = new Map(view.nodes.filter(isProducingView).filter(({ id }) => pendingIds.has(id)).map(node => [node.id, node]));
  const itemsById = new Map(images.map(item => [item.id, item]));
  const sizes = new Map<string, PixelSize>();
  const getInputSize = (nodeId: string): PixelSize => {
    const edge = view.runEdges.find(({ to, active, missing }) => to.nodeId === nodeId && active && !missing);
    if (!edge) return UNKNOWN_SIZE;
    if (edge.from.itemId === undefined && pending.has(edge.from.nodeId)) return getSize(edge.from.nodeId);
    const source = view.nodes.find(({ id }) => id === edge.from.nodeId);
    const shownId = source?.kind === 'media' ? source.itemId : source && 'pickedItemId' in source ? source.pickedItemId : undefined;
    const item = itemsById.get(edge.from.itemId ?? shownId ?? '');
    return item ? { width: item.naturalWidth, height: item.naturalHeight } : UNKNOWN_SIZE;
  };
  const getSize = (nodeId: string): PixelSize => {
    const known = sizes.get(nodeId);
    if (known) return known;
    sizes.set(nodeId, UNKNOWN_SIZE);
    const node = pending.get(nodeId)?.node;
    const size = node?.kind === 'mediaTool' ? getToolOutputSize(node.settings, getInputSize(nodeId)) ?? UNKNOWN_SIZE : UNKNOWN_SIZE;
    sizes.set(nodeId, size);
    return size;
  };
  return [...pending.values()].map(node => {
    const { width, height } = getSize(node.id);
    return { id: toPendingItemId(node.id), mediaType: getMediaType(node), width, height, naturalWidth: width, naturalHeight: height };
  });
};

const withPendingDraft = (view: AiTextNodeView): AiTextNodeView => {
  const { draftInfo: _draftInfo, ...node } = view.node;
  return { ...view, node: { ...node, drafts: [toPendingItemId(view.id)], pickedDraft: 0 } };
};

const withPendingResult = (node: GraphNodeView): GraphNodeView => {
  if (node.kind === 'aiText') return withPendingDraft(node);
  if (node.kind === 'transcribe') return { ...node, pendingText: toPendingItemId(node.id) };
  return isProducingView(node) ? { ...node, pickedItemId: toPendingItemId(node.id) } : node;
};

const withPendingResults = (reading: NodeRunReading, pendingIds: ReadonlySet<string>): NodeRunReading => ({
  graph: reading.graph,
  view: { ...reading.view, nodes: reading.view.nodes.map(node => (pendingIds.has(node.id) ? withPendingResult(node) : node)) },
  images: [...reading.images, ...toPendingItems(reading, pendingIds)],
});

const getPlanFor = (reading: NodeRunReading, nodeId: string, pendingIds: ReadonlySet<string>) => {
  const pending = withPendingResults(reading, pendingIds);
  const plan = buildNodeRunInputs(pending.view, nodeId, pending.images);
  return plan.ok ? { plan, signature: signPlan(plan, pending.images, reading.chatGPTAccountId) } : { plan };
};

export const signChainStep = (reading: NodeRunReading, nodeId: string, chainNodeIds: ReadonlySet<string>): string | null => (
  getPlanFor(reading, nodeId, chainNodeIds).signature ?? null
);

const mapSources = ({ nodes, runEdges }: GraphView, allowed: ReadonlyMap<string, RunnableNodeView>): Map<string, string[]> => {
  const sources = new Map<string, string[]>(nodes.filter(({ id }) => allowed.has(id)).map(({ id }) => [id, []]));
  runEdges.forEach(({ active, missing, from, to }) => {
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
  const runnable = nodes.filter(isRunnableView).filter(node => !isBypassed(node));
  if (scope.kind === 'freeUpstream') return runnable.filter(node => node.id === scope.nodeId || getStepCost(node) === 'free');
  if (scope.kind !== 'group') return runnable;
  const members = new Set(groups.find(({ id }) => id === scope.groupId)?.nodeIds);
  return runnable.filter(({ id }) => members.has(id));
};

export const listBypassed = ({ nodes, edges, groups }: GraphView, scope: ChainScope, { steps, blocked }: Pick<ChainPlan, 'steps' | 'blocked'>): GraphNodeView[] => {
  const bypassed = nodes.filter(isBypassed);
  if (scope.kind === 'all' || bypassed.length === 0) return bypassed;
  if (scope.kind === 'freeUpstream') return [];
  if (scope.kind === 'group') {
    const members = new Set(groups.find(({ id }) => id === scope.groupId)?.nodeIds);
    return bypassed.filter(({ id }) => members.has(id));
  }
  const sources = new Map<string, string[]>();
  edges.forEach(({ active, from, to }) => { if (active && bypassed.some(({ id }) => id === from.nodeId)) sources.set(to.nodeId, [...(sources.get(to.nodeId) ?? []), from.nodeId]); });
  const requestedIds = scope.kind === 'nodes' ? scope.nodeIds : [scope.nodeId];
  const reached = reach(sources, [...requestedIds, ...[...steps, ...blocked].map(({ nodeId }) => nodeId)]);
  return bypassed.filter(({ id }) => reached.has(id));
};

export const hasUpstreamRun = ({ nodes, runEdges }: GraphView, nodeId: string): boolean => (
  !nodes.some(node => node.id === nodeId && isBypassed(node)) && runEdges.some(({ active, missing, from, to }) => to.nodeId === nodeId && active && !missing && from.itemId === undefined
    && nodes.some(node => node.id === from.nodeId && isRunnableView(node) && node.origin === 'stored'))
);

export type FindNodeProblem = (reading: NodeRunReading, node: ProducingNodeView) => string | undefined;

const findNoProblem: FindNodeProblem = () => undefined;

export const planChain = (
  reading: NodeRunReading, scope: ChainScope, findProblem: FindNodeProblem = findNoProblem, findWritingProblem?: (modelId: string) => string | undefined,
): ChainPlan => {
  const { view } = reading;
  const allowed = new Map(getScopeNodes(view, scope).map(node => [node.id, node]));
  const sources = mapSources(view, allowed);
  const targetId = scope.kind === 'upstream' || scope.kind === 'freeUpstream' ? scope.nodeId : undefined;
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
    const hasResult = hasNodeResult(reading, node) && nodeId !== targetId;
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
    const problem = plan.textRequest ? findWritingProblem?.(plan.textRequest.modelId)
      : isProducingView(node) ? findProblem(withPendingResults(reading, runIds), node) : undefined;
    if (problem !== undefined) {
      if (plan.textRequest || !hasResult) blocked.push({ nodeId, reason: { code: 'settings', message: problem } });
      return;
    }
    runIds.add(nodeId);
    steps.push({ nodeId, needs, signature, inputItemIds: plan.inputItemIds, cost: getStepCost(node), plan });
  });

  if (targetId === undefined) return { steps, blocked };
  if (!runIds.has(targetId)) return { steps: [], blocked };
  const needed = reach(new Map(steps.map(({ nodeId, needs }) => [nodeId, needs])), [targetId]);
  return { steps: steps.filter(({ nodeId }) => needed.has(nodeId)), blocked: [] };
};

export const runsFreeInputsFirst = (reading: NodeRunReading, nodeId: string): boolean => (
  planChain(reading, { kind: 'freeUpstream', nodeId }).steps.length > 1
);

export const findRunBlock = (plan: NodeRunPlan, { view, images }: Pick<NodeRunReading, 'view' | 'images'>, nodeId: string): NodeRunFailure | undefined => {
  if (plan.ok !== false) return undefined;
  if (plan.reason.code === 'input_waiting' && runsFreeInputsFirst({ view, images, graph: { runs: {} } }, nodeId)) return undefined;
  return plan.reason;
};

export const keepChainSteps = <Step extends Pick<ChainStep, 'nodeId' | 'needs'>>(steps: readonly Step[], droppedIds: ReadonlySet<string>): Step[] => {
  const kept = new Set<string>();
  return steps.filter(({ nodeId, needs }) => {
    if (droppedIds.has(nodeId) || needs.some(sourceId => !kept.has(sourceId))) return false;
    kept.add(nodeId);
    return true;
  });
};
