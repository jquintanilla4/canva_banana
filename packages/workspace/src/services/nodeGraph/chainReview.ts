import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import type { CanvasImage, CanvasMediaType } from '../../types';
import { getPendingNodeId, type ChainPlan, type ChainStep } from './chainPlan';
import { getNodeOutput, isRunnableView, type GraphNodeView, type GraphView, type RunnableNodeView } from './deriveGraph';
import type { FlowIds } from './flowIds';
import { getNodeItemIds } from './graphFocus';
import { describeRunFailure } from './nodeMessages';
import { getNodeKindLabel, getNodeModelName, getNodeTitle, type ModelOptionMapper } from './nodePresentation';
import { describeOutputSettings, listNodeControls } from './nodeSettings';
import { getWritingModelId, type NodeRunWork } from './recipe';
import type { StepCost } from './runCost';
import type { NodeRunStates } from './runStore';
import { getMediaDurationSeconds } from '../../hooks/useItemTranscription';
import { describeStemSeparationCost, describeStemSettings } from '../stemSeparationConfig';
import { describeToolSettings } from './toolSettings';
import { describeLanguage, describeTranscribeCost } from './transcribeSettings';

export type ChainReviewInput = { item: CanvasImage; fromStep?: undefined } | { item?: undefined; fromStep: number };

export type ChainReviewStep = {
  nodeId: string;
  needs: string[];
  signature: string;
  kindLabel: MessageKey;
  name: string;
  modelName?: string;
  details: string[];
  inputs: ChainReviewInput[];
  prompt: string;
  output: CanvasMediaType | 'text';
  wasInterrupted: boolean;
  cost: StepCost;
};

type ChainReviewBlock = { nodeId: string; name: string; modelName?: string; reason: string };
type ChainReviewBypass = Omit<ChainReviewBlock, 'reason'>;
export type ChainReview = { version: number; steps: ChainReviewStep[]; blocked: ChainReviewBlock[]; bypassed: ChainReviewBypass[] };

type ChainReviewContext = {
  reading: { version: number; view: GraphView; images: readonly CanvasImage[] };
  ids: FlowIds;
  runs: NodeRunStates;
  mapModels: ModelOptionMapper;
  getWritingModelName: (modelId: string) => string;
  scrub: (text: string) => string;
  tokenHubSeedanceEnabled: boolean;
  locale: string;
  t: Translate;
};

const findRunnable = (view: GraphView, nodeId: string): RunnableNodeView | undefined => (
  view.nodes.filter(isRunnableView).find(({ id }) => id === nodeId)
);

const getModelName = (node: GraphNodeView, { reading, mapModels, getWritingModelName }: ChainReviewContext): string | undefined => {
  if (node.kind === 'aiText') return getWritingModelName(getWritingModelId(node.node.llmModelId));
  const itemIds = new Set(getNodeItemIds(node));
  return getNodeModelName(node, reading.images.filter(({ id }) => itemIds.has(id)), mapModels);
};

const PENDING_TEXT = /pending:([\w-]+)/g;

const findPendingTextSteps = ({ inputs, textRequest, stemSeparation }: NodeRunWork, order: ReadonlyMap<string, number>): number[] => (
  [...(textRequest ? textRequest.text ?? '' : inputs?.prompt ?? stemSeparation?.prompt ?? '').matchAll(PENDING_TEXT)].flatMap(([, nodeId]) => order.get(nodeId) ?? [])
);

const nameTextSteps = (prompt: string, order: ReadonlyMap<string, number>, t: Translate): string => (
  prompt.replace(PENDING_TEXT, (marker, nodeId: string) => {
    const step = order.get(nodeId);
    return step === undefined ? marker : t('nodes.chain.fromStep', { step });
  })
);

const getPrompt = ({ inputs, textRequest, stemSeparation }: NodeRunWork): string => textRequest?.instruction ?? inputs?.prompt ?? stemSeparation?.prompt ?? '';

const describeStepSettings = ({ reading, tokenHubSeedanceEnabled, locale, scrub, t }: ChainReviewContext, { plan }: ChainStep, node: RunnableNodeView): string[] => {
  if (node.kind === 'aiText') return [];
  if (node.kind === 'transcribe') return [describeTranscribeCost(reading.images.find(({ id }) => id === plan.transcription?.itemId), t), describeLanguage(node.node, t)];
  if (node.node.kind === 'separateStems') {
    const input = reading.images.find(({ id }) => id === plan.stemSeparation?.sourceId);
    return [
      ...describeStemSettings(node.node.settings, t),
      describeStemSeparationCost(node.node.settings, input && getMediaDurationSeconds(input), t),
    ];
  }
  if (node.node.kind !== 'mediaTool') return describeOutputSettings(listNodeControls(reading, node, tokenHubSeedanceEnabled), locale, t).map(scrub);
  const input = reading.images.find(({ id }) => id === plan.toolRun?.sourceId);
  return describeToolSettings(node.node.settings, t, input && { width: input.naturalWidth, height: input.naturalHeight });
};

const describeStep = (context: ChainReviewContext, step: ChainStep, order: ReadonlyMap<string, number>): ChainReviewStep[] => {
  const { reading, ids, runs, t } = context;
  const node = findRunnable(reading.view, step.nodeId);
  if (!node) return [];
  const kindLabel = getNodeKindLabel(node);
  const itemsById = new Map(reading.images.map(item => [item.id, item]));
  return [{
    nodeId: ids.toFlowId(step.nodeId),
    needs: step.needs.map(ids.toFlowId),
    signature: step.signature,
    kindLabel,
    name: getNodeTitle(node) ?? t(kindLabel),
    modelName: getModelName(node, context),
    details: describeStepSettings(context, step, node),
    inputs: [
      ...findPendingTextSteps(step.plan, order).map((fromStep): ChainReviewInput => ({ fromStep })),
      ...step.inputItemIds.flatMap((itemId): ChainReviewInput[] => {
        const fromStep = order.get(getPendingNodeId(itemId) ?? '');
        if (fromStep !== undefined) return [{ fromStep }];
        const item = itemsById.get(itemId);
        return item ? [{ item }] : [];
      }),
    ],
    prompt: nameTextSteps(getPrompt(step.plan), order, t),
    cost: step.cost,
    output: getNodeOutput(node),
    wasInterrupted: runs.get(ids.toFlowId(step.nodeId))?.status === 'interrupted',
  }];
};

const nameNode = (context: ChainReviewContext, node: GraphNodeView): ChainReviewBypass => ({
  nodeId: context.ids.toFlowId(node.id), name: getNodeTitle(node) ?? context.t(getNodeKindLabel(node)), modelName: getModelName(node, context),
});

export const buildChainReview = (context: ChainReviewContext, { steps, blocked }: ChainPlan, bypassed: readonly GraphNodeView[]): ChainReview => {
  const { reading, scrub, t } = context;
  const order = new Map(steps.map(({ nodeId }, index) => [nodeId, index + 1]));
  return {
    version: reading.version,
    steps: steps.flatMap(step => describeStep(context, step, order)),
    blocked: blocked.flatMap(({ nodeId, reason }) => {
      const node = findRunnable(reading.view, nodeId);
      return node ? [{ ...nameNode(context, node), reason: scrub(describeRunFailure(reason, t)) }] : [];
    }),
    bypassed: bypassed.map(node => nameNode(context, node)),
  };
};
