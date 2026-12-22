import { Tool, type CanvasImage, type CanvasImageMetadata, type CanvasMediaType, type GenerationInputs } from '../../types';
import {
  resolveGenerationTransferModelId,
  resolveGenerationTransferOptions,
  restoreNanoBanana3Prompt,
} from '../../utils/generationTransferSettings';
import { NANO_BANANA_PRO_EDIT_MODEL_ID, GROK_IMAGINE_VIDEO_MODEL_ID, normalizeFalModelId, type FalModelId } from '../modelConfig';
import { isNanoBanana3Model, resolveNanoBanana3Settings } from '../nanoBanana3Config';
import { DEFAULT_CANVAS_AGENT_MODEL_ID, type CanvasAgentModelId } from '../openRouterChatService';
import { isWritingModelId } from '../canvasAgent/writingModels';
import { getSeedream55ModelProvider, isSeedream55LayerizeGeneration, SEEDREAM_55_JIMENG_CANVAS_MODEL_ID } from '../seedream55Config';
import {
  isStemPromptRequired,
  SEED_AUDIO_15_MAX_DURATION_SECONDS,
  SEED_AUDIO_15_MIN_DURATION_SECONDS,
  SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
  type StemSeparationSettings,
} from '../stemSeparationConfig';
import { buildCameraPromptPrefix } from '../../utils/cameraSettings';
import { getClipDuration, type ClipItem } from '../mediaPosition';
import { isBypassed } from './bypass';
import { getDeliveredItemId, isProducingView, type AiTextNodeView, type GraphEdgeView, type GraphView, type ProducingNodeView, type TranscribeNodeView } from './deriveGraph';
import { getMisplacedDrawings, supportsDrawing } from './drawings';
import { getRecipeCapabilities } from './nodeCapabilities';
import { buildNodeProviderInput } from './providerInput';
import { joinPromptTexts } from './joinedPrompt';
import { isRetiredRecipe, isRetiredRecipeModel, offersRecipeModel } from './recipeModel';
import { completeRecipeOptions, dropRunSpecificOptions, getRecipeRunKind, isUpscalerModel, pickSentOptions, readSavedOptions } from './recipeOptions';
import { stableJson } from './recipeSignature';
import { findRunFailure, getBlockedPort, type NodeRunFailure, type NodeRunInputIds } from './runRules';
import { getPickedDraft } from './textDrafts';
import { getToolOutputSize, isTooLarge, MAX_PIXEL_SIZE, resolveTrimRange } from './toolGeometry';
import type { DrawingKind, DrawingOwner, MediaToolSettings, NodeInputPortId, NodeRecipe, NodeRecipeExtras, RecipeNode } from './types';

export { isRetiredRecipe };
export type { NodeRunFailure } from './runRules';

export type ToolRun = { settings: MediaToolSettings; sourceId: string };

export type StemSeparationRun = { sourceId: string; settings: StemSeparationSettings; prompt: string };

export type Transcription = { itemId: string; language: string | null };

type RunWork = {
  inputs: GenerationInputs;
  backgroundItemId: string;
  textRequest: TextRequest;
  toolRun: ToolRun;
  stemSeparation: StemSeparationRun;
  transcription: Transcription;
};

export type NodeRunWork = {
  [Kind in keyof RunWork]: Pick<RunWork, Kind> & Partial<Record<Exclude<keyof RunWork, Kind>, undefined>>
}[keyof RunWork];

export type TextRequest = { modelId: CanvasAgentModelId; instruction: string; text?: string; imageIds: string[] };

export type RunItem = Pick<CanvasImage, 'id' | 'mediaType' | 'width' | 'height' | 'naturalWidth' | 'naturalHeight'> & ClipItem & {
  file?: File;
  rotation?: number;
  metadata?: Pick<CanvasImageMetadata, 'revision' | 'transcript'>;
};

export type NodeRunPlan =
  | ({ ok: true; inputItemIds: string[]; signature: string } & NodeRunWork)
  | { ok: false; reason: NodeRunFailure; blockedPort?: NodeInputPortId };

const getSelectorModelId = (generation: GenerationInputs): FalModelId | undefined => (
  generation.provider === 'google' || isRetiredRecipeModel(generation.modelId)
    ? undefined
    : normalizeFalModelId(resolveGenerationTransferModelId(generation))
);

const readOwners = ({ editPaths, falOptions, primaryImageId }: GenerationInputs): Partial<Record<DrawingKind, DrawingOwner>> | undefined => {
  if (!primaryImageId) return undefined;
  const owners = {
    ...(editPaths?.length ? { strokes: { itemId: primaryImageId } } : {}),
    ...(falOptions?.ideogram46ContextWindowBox ? { contextWindow: { itemId: primaryImageId } } : {}),
  };
  return Object.keys(owners).length > 0 ? owners : undefined;
};

export const getSavedModelId = (generation: GenerationInputs): string => getSelectorModelId(generation) ?? generation.modelId ?? '';

const getExtras = (generation: GenerationInputs): NodeRecipeExtras => {
  const { editAppMode, editTool, editPaths, editPathSpace, originalSourceImageId } = generation;
  const drawnOn = readOwners(generation);
  return {
    ...(editAppMode ? { editAppMode } : {}),
    ...(editTool ? { editTool } : {}),
    ...(editPaths ? { editPaths } : {}),
    ...(editPathSpace ? { editPathSpace } : {}),
    ...(originalSourceImageId ? { originalSourceImageId } : {}),
    ...(drawnOn ? { drawnOn } : {}),
  };
};

const readRecipe = (saved: GenerationInputs): NodeRecipe => {
  const generation = restoreNanoBanana3Prompt(saved);
  const selectorModelId = getSelectorModelId(generation);
  const extras = getExtras(generation);
  return {
    provider: generation.provider,
    modelId: getSavedModelId(generation),
    modelMode: generation.modelMode ?? (generation.kind === 'video' ? 'video' : 'image'),
    prompt: generation.prompt,
    options: dropRunSpecificOptions(selectorModelId ? resolveGenerationTransferOptions(generation, selectorModelId) : readSavedOptions(generation)),
    ...(Object.keys(extras).length > 0 ? { extras } : {}),
  };
};

const recipesByGeneration = new WeakMap<GenerationInputs, NodeRecipe>();

export const completeRecipe = (saved: GenerationInputs): NodeRecipe => {
  const known = recipesByGeneration.get(saved);
  if (known) return known;
  const recipe = readRecipe(saved);
  recipesByGeneration.set(saved, recipe);
  return recipe;
};

export const buildRecipeNode = (id: string, generation: GenerationInputs): RecipeNode => {
  const recipe = completeRecipe(generation);
  if (generation.kind === 'upscale') return { id, kind: 'imageTool', tool: 'upscale', recipe };
  if (isSeedream55LayerizeGeneration(generation)) return { id, kind: 'imageTool', tool: 'layerize', recipe };
  return { id, kind: 'generate', recipe };
};

type EmptyInput = { code: 'input_missing' | 'input_waiting' | 'input_empty' | 'input_bypassed'; port: NodeInputPortId };

type WiredInputs = {
  wiredPorts: ReadonlySet<NodeInputPortId>;
  emptyInput?: EmptyInput;
  wiredText?: string;
  promptText?: string;
  ids: NodeRunInputIds;
};

type InputGraph = Pick<GraphView, 'nodes' | 'runEdges'>;

const getWiredItemId = ({ nodes }: InputGraph, { from, missing }: GraphEdgeView): string | undefined => (
  missing ? undefined : getDeliveredItemId(nodes, from)
);

export const getTranscribedText = (view: InputGraph, nodeId: string, images: readonly RunItem[]): string | undefined => {
  const edge = view.runEdges.find(({ active, to }) => active && to.nodeId === nodeId && to.port === 'media');
  const itemId = edge && getWiredItemId(view, edge);
  return itemId === undefined ? undefined : images.find(({ id }) => id === itemId)?.metadata?.transcript?.text;
};

const getDeliveredText = (view: InputGraph, { from, missing }: GraphEdgeView, images: readonly RunItem[]): string | undefined => {
  const source = missing ? undefined : view.nodes.find(node => node.id === from.nodeId);
  if (source?.kind === 'transcribe') return source.pendingText ?? getTranscribedText(view, source.id, images);
  if (source?.node?.kind === 'text') return source.node.text;
  return source?.node?.kind === 'aiText' ? getPickedDraft(source.node) : undefined;
};

const getOwnPrompt = ({ nodes }: InputGraph, nodeId: string): string => {
  const node = nodes.find(({ id }) => id === nodeId)?.node;
  if (node?.kind === 'separateStems') return node.settings.prompt;
  return (node?.kind === 'generate' || node?.kind === 'imageTool' ? node.recipe?.prompt : undefined) ?? '';
};

const describeEmptyInput = ({ nodes }: InputGraph, { from, to, missing }: GraphEdgeView): EmptyInput => {
  if (missing === 'bypassed') return { code: 'input_bypassed', port: to.port };
  const source = missing || from.itemId !== undefined ? undefined : nodes.find(node => node.id === from.nodeId);
  if (!source) return { code: 'input_missing', port: to.port };
  return { code: source.kind === 'media' && source.itemId === null ? 'input_empty' : 'input_waiting', port: to.port };
};

export const resolveNodeInputs = (view: InputGraph, nodeId: string, images: readonly RunItem[]): WiredInputs => {
  const itemsById = new Map(images.map(item => [item.id, item]));
  const edges = view.runEdges
    .filter(edge => edge.active && edge.to.nodeId === nodeId)
    .sort((left, right) => left.to.order - right.to.order);
  const promptEdge = edges.find(edge => edge.to.port === 'prompt');
  const wiredText = promptEdge && getDeliveredText(view, promptEdge, images);
  const deliveries = edges.filter(edge => edge !== promptEdge).map(edge => {
    const item = itemsById.get(getWiredItemId(view, edge) ?? '');
    return { port: edge.to.port, item, edge };
  });
  const emptyEdge = promptEdge && wiredText === undefined ? promptEdge : deliveries.find(({ item }) => !item)?.edge;
  const listIds = (port: NodeInputPortId, mediaType?: CanvasMediaType): string[] => [...new Set(deliveries.flatMap(delivery => (
    delivery.port === port && delivery.item && (!mediaType || delivery.item.mediaType === mediaType) ? [delivery.item.id] : []
  )))];
  const [primaryImageId] = [...listIds('source'), ...listIds('start')];
  const [videoLastFrameImageId] = listIds('end');
  const [sourceVideoId] = [...listIds('sourceVideo'), ...listIds('media', 'video')];
  const [sourceAudioId] = [...listIds('sourceAudio'), ...listIds('media', 'audio')];
  return {
    wiredPorts: new Set(edges.map(edge => edge.to.port)),
    ...(emptyEdge ? { emptyInput: describeEmptyInput(view, emptyEdge) } : {}),
    ...(wiredText === undefined ? {} : { wiredText, promptText: joinPromptTexts(wiredText, getOwnPrompt(view, nodeId)) }),
    ids: {
      ...(primaryImageId ? { primaryImageId } : {}),
      ...(videoLastFrameImageId ? { videoLastFrameImageId } : {}),
      ...(sourceVideoId ? { sourceVideoId } : {}),
      ...(sourceAudioId ? { sourceAudioId } : {}),
      referenceImageIds: listIds('references', 'image'),
      referenceVideoIds: listIds('references', 'video'),
      referenceAudioIds: listIds('references', 'audio'),
      elementImageIds: listIds('elements'),
    },
  };
};

export const getToolSourceId = ({ primaryImageId, sourceVideoId, sourceAudioId }: NodeRunInputIds): string | undefined => (
  primaryImageId ?? sourceVideoId ?? sourceAudioId
);

const MAX_TEXT_REQUEST_CHARS = 14_000;

export const getWritingModelId = (modelId: string): CanvasAgentModelId => modelId || DEFAULT_CANVAS_AGENT_MODEL_ID;

const buildTextPlan = (view: GraphView, { id, node }: AiTextNodeView, images: readonly RunItem[]): NodeRunPlan => {
  const itemIds = new Set(images.map(item => item.id));
  const edges = view.runEdges.filter(edge => edge.active && edge.to.nodeId === id).sort((left, right) => left.to.order - right.to.order);
  const deliveries = edges.map(edge => {
    const value = edge.to.port === 'text' ? getDeliveredText(view, edge, images) : getWiredItemId(view, edge);
    return { edge, value: edge.to.port === 'text' || itemIds.has(value ?? '') ? value : undefined };
  });
  const empty = deliveries.find(({ value }) => value === undefined)?.edge;
  if (empty) {
    return { ok: false, reason: describeEmptyInput(view, empty), blockedPort: empty.to.port };
  }
  const listValues = (port: NodeInputPortId) => deliveries.flatMap(({ edge, value }) => (edge.to.port === port && value !== undefined ? [value] : []));
  const instruction = node.instruction.trim();
  const text = listValues('text')[0]?.trim();
  const imageIds = [...new Set(listValues('pictures'))];
  if (!instruction) return { ok: false, reason: { code: 'instruction_required' } };
  if (instruction.length + (text?.length ?? 0) > MAX_TEXT_REQUEST_CHARS) return { ok: false, reason: { code: 'text_too_long', limit: MAX_TEXT_REQUEST_CHARS } };
  const modelId = getWritingModelId(node.llmModelId);
  if (!isWritingModelId(modelId)) return { ok: false, reason: { code: 'unknown_model', modelId } };
  const textRequest: TextRequest = { modelId, instruction, ...(text ? { text } : {}), imageIds };
  return { ok: true, textRequest, inputItemIds: imageIds, signature: stableJson({ textRequest }) };
};

const isSupportedTool = (node: RecipeNode): boolean => {
  if (node.kind === 'generate') return true;
  const { modelId, options } = node.recipe;
  const nanoBanana3Mode = isNanoBanana3Model(modelId) ? resolveNanoBanana3Settings(options.nanoBanana3).mode : undefined;
  if (node.tool === 'upscale') return isUpscalerModel(modelId) || nanoBanana3Mode === 'upsample';
  return node.tool === 'layerize' && (
    nanoBanana3Mode === 'layers'
    || (Boolean(getSeedream55ModelProvider(modelId)) && normalizeFalModelId(modelId) !== SEEDREAM_55_JIMENG_CANVAS_MODEL_ID)
  );
};

const removesBackground = (node: RecipeNode): boolean => node.kind === 'imageTool' && node.tool === 'removeBackground';

const findNodeFailure = (node: RecipeNode): NodeRunFailure | null => {
  if (removesBackground(node)) return null;
  if (!node.recipe) return { code: 'unsupported_tool', tool: node.kind === 'imageTool' ? node.tool : node.kind };
  const { modelId } = node.recipe;
  if (isRetiredRecipe(node.recipe)) return { code: 'retired_model', modelId };
  if (!offersRecipeModel(node.recipe)) return { code: 'unknown_model', modelId };
  return isSupportedTool(node) ? null : { code: 'unsupported_tool', tool: node.kind === 'imageTool' ? node.tool : node.kind };
};

const deepFreeze = <Value>(value: Value): Value => {
  if (value === null || typeof value !== 'object') return value;
  Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
};

const getSentIds = (recipe: NodeRecipe, ids: NodeRunInputIds): NodeRunInputIds => {
  if (recipe.modelId === GROK_IMAGINE_VIDEO_MODEL_ID && ids.sourceVideoId) return { ...ids, primaryImageId: ids.sourceVideoId };
  return recipe.modelMode === 'image'
    ? { ...ids, referenceImageIds: ids.referenceImageIds.filter(id => id !== ids.primaryImageId) }
    : ids;
};

const addCameraPrefix = (recipe: NodeRecipe, prompt: string, ids: NodeRunInputIds): string => {
  const { cameraSettings } = recipe.extras ?? {};
  return cameraSettings && prompt.trim() && getRecipeCapabilities(recipe, { prompt, ids }).supportsCameraSettings
    ? `${buildCameraPromptPrefix(cameraSettings)}${prompt}` : prompt;
};

const findDrawingFailure = (node: RecipeNode, source: RunItem | undefined): NodeRunFailure | null => {
  if (node.kind !== 'generate') return null;
  const drawings = getMisplacedDrawings(node.recipe, source);
  if (drawings.length === 0) return null;
  return source
    ? { code: 'drawing_mismatch', port: 'source', drawings, sourceId: source.id }
    : { code: 'drawing_without_source', port: 'source', drawings };
};

const getEditExtras = (recipe: NodeRecipe): NodeRecipeExtras => {
  const extras = recipe.extras ?? {};
  return extras.editTool !== Tool.ANNOTATE || supportsDrawing(recipe, 'strokes')
    ? extras : { originalSourceImageId: extras.originalSourceImageId };
};

const buildBackgroundPlan = ({ ids: { primaryImageId } }: WiredInputs): NodeRunPlan => (
  primaryImageId
    ? { ok: true, backgroundItemId: primaryImageId, inputItemIds: [primaryImageId], signature: stableJson({ tool: 'removeBackground', primaryImageId }) }
    : { ok: false, reason: { code: 'input_required', port: 'source' }, blockedPort: 'source' }
);

const buildPlan = ({ node, ports }: { node: RecipeNode; ports: ProducingNodeView['ports'] }, wired: WiredInputs, images: readonly RunItem[]): NodeRunPlan => {
  const { recipe } = node;
  if (removesBackground(node) || !recipe) return buildBackgroundPlan(wired);
  const { promptText, ids, wiredPorts } = wired;
  const prompt = addCameraPrefix(recipe, promptText ?? recipe.prompt, ids);
  const sentIds = getSentIds(recipe, ids);
  const splitsLayers = node.kind === 'imageTool' && node.tool === 'layerize';
  const kind = splitsLayers ? 'layerize' : getRecipeRunKind(recipe, sentIds);
  const options = pickSentOptions(recipe, completeRecipeOptions(recipe, { prompt, ids: sentIds, kind }));
  const reason = findRunFailure({ recipe, options, ports, prompt, ids: sentIds, wiredPorts, splitsLayers })
    ?? findDrawingFailure(node, images.find(({ id }) => id === sentIds.primaryImageId));
  if (reason) return { ok: false, reason, blockedPort: getBlockedPort(reason) };

  const { editAppMode, editTool, editPaths, editPathSpace, originalSourceImageId } = getEditExtras(recipe);
  const inputs: GenerationInputs = deepFreeze(structuredClone({
    kind,
    prompt,
    modelId: recipe.provider === 'google' ? NANO_BANANA_PRO_EDIT_MODEL_ID : recipe.modelId,
    modelMode: recipe.modelMode,
    ...sentIds,
    ...buildNodeProviderInput(recipe, options),
    editAppMode: editAppMode ?? 'CANVAS',
    editTool: editTool ?? Tool.SELECTION,
    editPaths: editPaths ?? [],
    ...(!editPaths || editPathSpace === 'picture' ? { editPathSpace: 'picture' as const } : {}),
    ...(originalSourceImageId ? { originalSourceImageId } : {}),
  }));
  const inputItemIds = [...new Set([
    ids.primaryImageId, ids.videoLastFrameImageId, ids.sourceVideoId, ids.sourceAudioId,
    ...ids.referenceImageIds, ...ids.referenceVideoIds, ...ids.referenceAudioIds, ...ids.elementImageIds,
  ].filter((id): id is string => Boolean(id)))];
  return { ok: true, inputs, inputItemIds, signature: stableJson(inputs) };
};

const findToolFailure = (settings: MediaToolSettings, source: RunItem): NodeRunFailure | null => {
  if (settings.tool === 'trim' && 'problem' in resolveTrimRange(settings, getClipDuration(source))) return { code: 'tool_range' };
  const size = getToolOutputSize(settings, { width: source.naturalWidth, height: source.naturalHeight });
  return size && isTooLarge(size) ? { code: 'tool_size', limit: MAX_PIXEL_SIZE } : null;
};

const buildToolPlan = (
  { view, nodeId, settings, ports: [port] }: { view: GraphView; nodeId: string; settings: MediaToolSettings; ports: ProducingNodeView['ports'] }, images: readonly RunItem[],
): NodeRunPlan => {
  const { ids, emptyInput } = resolveNodeInputs(view, nodeId, images);
  if (emptyInput) return { ok: false, reason: emptyInput, blockedPort: emptyInput.port };
  const sourceId = getToolSourceId(ids);
  const source = images.find(({ id }) => id === sourceId);
  if (sourceId === undefined || !source) return { ok: false, reason: { code: 'input_required', port: port.id }, blockedPort: port.id };
  const failure = findToolFailure(settings, source);
  if (failure) return { ok: false, reason: failure };
  return { ok: true, toolRun: { settings, sourceId }, inputItemIds: [sourceId], signature: stableJson({ tool: settings }) };
};

const buildTranscribePlan = (view: GraphView, { id, node }: TranscribeNodeView, images: readonly RunItem[]): NodeRunPlan => {
  const { ids, emptyInput } = resolveNodeInputs(view, id, images);
  if (emptyInput) return { ok: false, reason: emptyInput, blockedPort: emptyInput.port };
  const itemId = getToolSourceId(ids);
  if (itemId === undefined) return { ok: false, reason: { code: 'input_required', port: 'media' }, blockedPort: 'media' };
  if (images.find(item => item.id === itemId)?.metadata?.transcript) return { ok: false, reason: { code: 'already_transcribed' } };
  const language = node.language ?? null;
  return { ok: true, transcription: { itemId, language }, inputItemIds: [itemId], signature: stableJson({ transcribe: { language } }) };
};

const signStemSeparationSettings = (settings: StemSeparationSettings, prompt: string): string => (
  settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
    ? stableJson({
      separateStems: {
        modelId: settings.modelId,
        prompt,
        outputFormat: settings.outputFormat,
        sampleRate: settings.sampleRate,
      },
    })
    : stableJson({
      separateStems: {
        modelId: settings.modelId,
        prompt,
        outputFormat: settings.outputFormat,
        acceleration: settings.acceleration,
        rerankingCandidates: settings.rerankingCandidates,
        predictSpans: settings.predictSpans,
      },
    })
);

const buildStemSeparationPlan = (
  view: GraphView,
  nodeId: string,
  settings: StemSeparationSettings,
  images: readonly RunItem[],
): NodeRunPlan => {
  const { ids, emptyInput, promptText } = resolveNodeInputs(view, nodeId, images);
  if (emptyInput) return { ok: false, reason: emptyInput, blockedPort: emptyInput.port };
  const sourceId = getToolSourceId(ids);
  const source = images.find(({ id }) => id === sourceId);
  if (sourceId === undefined || !source) return { ok: false, reason: { code: 'input_required', port: 'media' }, blockedPort: 'media' };
  const prompt = (promptText ?? settings.prompt).trim();
  if (isStemPromptRequired(settings.modelId) && !prompt) return { ok: false, reason: { code: 'prompt_required' } };
  if (settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID) {
    const duration = getClipDuration(source);
    if (duration !== undefined && (duration < SEED_AUDIO_15_MIN_DURATION_SECONDS || duration > SEED_AUDIO_15_MAX_DURATION_SECONDS)) {
      return {
        ok: false,
        reason: { code: 'stem_duration_range', min: SEED_AUDIO_15_MIN_DURATION_SECONDS, max: SEED_AUDIO_15_MAX_DURATION_SECONDS },
      };
    }
  }
  return {
    ok: true,
    stemSeparation: { sourceId, settings, prompt },
    inputItemIds: [sourceId],
    signature: signStemSeparationSettings(settings, prompt),
  };
};

export const buildNodeRunInputs = (view: GraphView, nodeId: string, images: readonly RunItem[]): NodeRunPlan => {
  const node = view.nodes.find(candidate => candidate.id === nodeId);
  if (!node) return { ok: false, reason: { code: 'unknown_node' } };
  if (isBypassed(node)) return { ok: false, reason: { code: 'bypassed' } };
  if (node.kind === 'aiText') return buildTextPlan(view, node, images);
  if (node.kind === 'transcribe') return buildTranscribePlan(view, node, images);
  if (!isProducingView(node)) return { ok: false, reason: { code: 'not_runnable' } };
  if (node.node.kind === 'mediaTool') return buildToolPlan({ view, nodeId, settings: node.node.settings, ports: node.ports }, images);
  if (node.node.kind === 'separateStems') return buildStemSeparationPlan(view, nodeId, node.node.settings, images);
  const nodeFailure = findNodeFailure(node.node);
  if (nodeFailure) return { ok: false, reason: nodeFailure };
  const wired = resolveNodeInputs(view, nodeId, images);
  return wired.emptyInput
    ? { ok: false, reason: wired.emptyInput, blockedPort: wired.emptyInput.port }
    : buildPlan({ node: node.node, ports: node.ports }, wired, images);
};
