import type { GenerationInputs } from '../../types';
import { isGifFile } from '../gifMedia';
import { isSvgFile } from '../svgMedia';
import { isProducingView, type AiTextNodeView, type GraphNodeView, type GraphView, type ProducingNodeView } from './deriveGraph';
import { buildNodeRunInputs, completeRecipe, resolveNodeInputs, type NodeRunPlan, type RunItem, type TextRequest } from './recipe';
import { hashRecipeSignature, stableJson } from './recipeSignature';
import { getPickedDraftInfo } from './textDrafts';
import { withNodeRecipe, type NodeGraphState, type NodeRecipe, type NodeRunRecord, type ProducingNode } from './types';

export type NodeRunReading = { view: GraphView; graph: Pick<NodeGraphState, 'runs'>; images: readonly RunItem[] };

type ReadyPlan = Extract<NodeRunPlan, { ok: true }>;
type SavedItem = RunItem & { metadata?: { generation?: GenerationInputs } };

const FULL_TURN = Math.PI * 2;
const ANGLE_STEPS = 1000;

const readAngle = (rotation = 0): number => {
  const turned = ((rotation % FULL_TURN) + FULL_TURN) % FULL_TURN;
  return Math.round(turned * ANGLE_STEPS) % Math.round(FULL_TURN * ANGLE_STEPS);
};

const describeFile = ({ file, metadata }: RunItem): unknown[] => [
  file?.name, file?.size, ...(metadata?.revision ? [{ revision: metadata.revision }] : []),
];

const describePlacedFile = (item: RunItem): unknown[] => {
  const { mediaType, file, rotation, width, height } = item;
  const angle = readAngle(rotation);
  const isDrawnAgain = mediaType === 'image' && (angle !== 0 || (file !== undefined && (isSvgFile(file) || isGifFile(file))));
  return [...describeFile(item), ...(isDrawnAgain ? [{ angle, width, height }] : [])];
};

export const signNodeRun = (
  planSignature: string, images: readonly RunItem[], itemIds: readonly string[], describe: (item: RunItem) => unknown[] = describePlacedFile,
): string => {
  const files = itemIds.map(itemId => {
    const item = images.find(({ id }) => id === itemId);
    return [itemId, ...(item ? describe(item) : [undefined, undefined])];
  });
  return hashRecipeSignature(stableJson([planSignature, files]));
};

export const signPlan = (plan: ReadyPlan, images: readonly RunItem[]): string => (
  signNodeRun(plan.signature, images, plan.inputItemIds, plan.toolRun || plan.transcription ? describeFile : describePlacedFile)
);

export const signTextInputs = ({ instruction, text, imageIds }: TextRequest, images: readonly RunItem[]): string => (
  signNodeRun(stableJson({ instruction, text, imageIds }), images, imageIds, describeFile)
);

const isDraftStale = ({ view, images }: NodeRunReading, { id, node }: AiTextNodeView): boolean => {
  const { signature } = getPickedDraftInfo(node);
  if (signature === undefined) return false;
  const plan = buildNodeRunInputs(view, id, images);
  return plan.ok && plan.textRequest !== undefined && signTextInputs(plan.textRequest, images) !== signature;
};

const withRecipe = (view: GraphView, nodeId: string, recipe: NodeRecipe): GraphView => ({
  ...view,
  nodes: view.nodes.map((node): GraphNodeView => {
    return node.id === nodeId && isProducingView(node) ? { ...node, node: withNodeRecipe(node.node, recipe) } : node;
  }),
});

const getInputOrder = ({
  primaryImageId, videoLastFrameImageId, sourceVideoId, sourceAudioId, referenceImageIds = [], referenceVideoIds = [], referenceAudioIds = [], elementImageIds = [],
}: GenerationInputs): string => stableJson([
  primaryImageId ?? null, videoLastFrameImageId ?? null, sourceVideoId ?? null, sourceAudioId ?? null,
  referenceImageIds.filter(id => id !== primaryImageId), referenceVideoIds, referenceAudioIds, elementImageIds,
]);

const differsFromSavedRun = ({ view, images }: NodeRunReading, node: ProducingNodeView, plan: ReadyPlan): boolean => {
  const savedItem = images.find(({ id }) => id === node.pickedItemId) as SavedItem | undefined;
  const generation = savedItem?.metadata?.generation;
  if (!generation || !plan.inputs) return false;
  const saved = completeRecipe(generation);
  const { promptText } = resolveNodeInputs(view, node.id, images);
  const ownPrompt = promptText === undefined ? saved.prompt : node.node.recipe?.prompt ?? '';
  const savedPlan = buildNodeRunInputs(withRecipe(view, node.id, { ...saved, prompt: ownPrompt }), node.id, images);
  if (savedPlan.ok === false || !savedPlan.inputs) return false;
  return savedPlan.signature !== plan.signature
    || (promptText !== undefined && promptText !== saved.prompt)
    || getInputOrder(generation) !== getInputOrder(plan.inputs);
};

const readStaleness = (reading: NodeRunReading, node: ProducingNodeView): boolean => {
  const plan = buildNodeRunInputs(reading.view, node.id, reading.images);
  if (plan.ok === false) return false;
  const record = reading.graph.runs[node.id]?.find(({ itemIds }) => itemIds.includes(node.pickedItemId ?? ''));
  return record
    ? record.signature !== signPlan(plan, reading.images)
    : differsFromSavedRun(reading, node, plan);
};

export const isNodeStale = (reading: NodeRunReading, node: GraphNodeView): boolean => {
  if (node.kind === 'aiText') return isDraftStale(reading, node);
  return isProducingView(node) && node.origin === 'stored' && node.pickedItemId !== undefined && readStaleness(reading, node);
};

type KnownStaleness = { inputs: string; records: readonly NodeRunRecord[] | undefined; isStale: boolean };

const knownStaleness = new WeakMap<ProducingNode, KnownStaleness>();

const readKnownStaleness = (reading: NodeRunReading, node: ProducingNodeView, itemsById: ReadonlyMap<string, RunItem>): boolean => {
  const { promptText, ids, emptyInput } = resolveNodeInputs(reading.view, node.id, reading.images);
  const files = Object.values(ids).flat().map(id => {
    const item = itemsById.get(id);
    return item ? [...describePlacedFile(item), item.naturalWidth, item.naturalHeight] : null;
  });
  const inputs = stableJson([node.pickedItemId, promptText, ids, emptyInput, files]);
  const records = reading.graph.runs[node.id];
  const known = knownStaleness.get(node.node);
  if (known?.inputs === inputs && known.records === records) return known.isStale;
  const isStale = isNodeStale(reading, node);
  knownStaleness.set(node.node, { inputs, records, isStale });
  return isStale;
};

export const findStaleNodeIds = (reading: NodeRunReading): ReadonlySet<string> => {
  const itemsById = new Map(reading.images.map(item => [item.id, item]));
  return new Set(reading.view.nodes.flatMap(node => {
    if (node.kind === 'aiText') return isDraftStale(reading, node) ? [node.id] : [];
    return isProducingView(node) && node.origin === 'stored' && node.pickedItemId !== undefined
      && readKnownStaleness(reading, node, itemsById) ? [node.id] : [];
  }));
};
