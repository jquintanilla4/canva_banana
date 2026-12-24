import type { MessageKey } from '../../../../localization/index.mjs';
import { getMediaDurationSeconds } from '../../hooks/useItemTranscription';
import type { CanvasImage } from '../../types';
import { formatDuration } from '../audioService';
import { FAL_MODEL_OPTIONS } from '../modelConfig';
import { getStemSeparationModelLabel, STEM_SEPARATION_MODELS } from '../stemSeparationConfig';
import { isSvgImage } from '../svgMedia';
import type { GraphNodeView } from './deriveGraph';
import { getSavedModelId } from './recipe';
import type { GraphNode, ImageToolKind, NodePortType } from './types';

export type ModelOptionMapper = (options: ReadonlyArray<{ value: string; label: string }>) => ReadonlyArray<{ value: string; label: string }>;

const TOOL_LABELS: Record<ImageToolKind, MessageKey> = {
  upscale: 'nodes.kind.upscale',
  removeBackground: 'nodes.kind.removeBackground',
  layerize: 'nodes.kind.layerize',
};

const OUTPUT_COLORS: Record<NodePortType, string> = {
  text: '#d1d5db',
  image: '#38bdf8',
  video: '#a78bfa',
  audio: '#fbbf24',
};

const HEADER_COLORS: Record<NodePortType, string> = {
  text: '#2b3038',
  image: '#123a52',
  video: '#33285c',
  audio: '#4a3710',
};

export const getHeaderColor = (type: NodePortType | undefined): string => HEADER_COLORS[type ?? 'text'];

export const getPortColor = (type: NodePortType): string => OUTPUT_COLORS[type];

export const getMapColor = (type: NodePortType): string => `color-mix(in srgb, ${getPortColor(type)} 55%, transparent)`;

const isVideoFrame = ({ metadata }: CanvasImage): boolean => Boolean(metadata?.videoFrame || metadata?.volcengineLastFrameTaskId);

export const getImportedFileName = (item: CanvasImage): string | undefined => {
  const { metadata, file } = item;
  const isMadeHere = metadata?.source === 'generated' || Boolean(metadata?.generation || metadata?.modelLabel) || isVideoFrame(item);
  return isMadeHere ? undefined : file.name;
};

export const describeMedia = (item: CanvasImage | undefined): string | undefined => {
  if (!item) return undefined;
  if (item.mediaType !== 'audio') return `${item.naturalWidth} × ${item.naturalHeight}`;
  const duration = getMediaDurationSeconds(item);
  return duration === undefined ? undefined : formatDuration(duration);
};

export const describeToolResult = (item: CanvasImage | undefined): string | undefined => {
  const size = describeMedia(item);
  const duration = item?.mediaType === 'video' ? getMediaDurationSeconds(item) : undefined;
  return duration === undefined ? size : `${size} · ${formatDuration(duration)}`;
};

const getMediaLabel = (view: Extract<GraphNodeView, { kind: 'media' }>, item: CanvasImage | undefined): MessageKey => {
  if (view.itemId === null && !view.mediaType) return 'nodes.kind.emptySlot';
  if (view.mediaType === 'video') return 'nodes.kind.video';
  if (view.mediaType === 'audio') return 'nodes.kind.audio';
  if (item && isVideoFrame(item)) return 'nodes.kind.frame';
  return item && isSvgImage(item) ? 'nodes.kind.svg' : 'nodes.kind.picture';
};

export const getNodeTitle = (view: GraphNodeView): string | undefined => (
  (view.kind === 'media' && view.itemId !== null ? view.title : view.node?.title)?.trim() || undefined
);

const SLOT_LABELS = { image: 'nodes.kind.picture', video: 'nodes.kind.video', audio: 'nodes.kind.audio' } as const satisfies Record<string, MessageKey>;

export const getStoredKindLabel = (node: GraphNode): MessageKey => {
  if (node.kind === 'media') return node.accepts ? SLOT_LABELS[node.accepts] : 'nodes.kind.emptySlot';
  if (node.kind === 'imageTool') return TOOL_LABELS[node.tool];
  if (node.kind === 'mediaTool') return `nodes.kind.${node.settings.tool}`;
  if (node.kind === 'generate') return node.recipe.modelMode === 'video' ? 'nodes.kind.generateVideo' : 'nodes.kind.generateImage';
  return `nodes.kind.${node.kind}`;
};

export const getNodeKindLabel = (view: GraphNodeView, item?: CanvasImage): MessageKey => {
  if (view.kind === 'media') return getMediaLabel(view, item);
  return getStoredKindLabel(view.node);
};

const getSavedModelLabel = ({ metadata }: CanvasImage): string | undefined => metadata?.generation?.modelLabel ?? metadata?.modelLabel;

const findModelId = (label: string | undefined): string | undefined => (
  FAL_MODEL_OPTIONS.find(option => option.label === label)?.value
  ?? STEM_SEPARATION_MODELS.find(option => option.label === label)?.value
);

export type NodeDetails = { modelName?: string; prompt: string };

export const getNodeDetails = (view: GraphNodeView, item: CanvasImage | undefined, mapModels: ModelOptionMapper): NodeDetails | undefined => {
  if (item?.metadata?.source === 'imported') return undefined;
  const recipe = view.kind === 'generate' || view.kind === 'imageTool' ? view.node.recipe : undefined;
  const generation = item?.metadata?.generation;
  const label = item && getSavedModelLabel(item);
  const modelId = (generation && getSavedModelId(generation)) || findModelId(label);
  const modelName = label ? mapModels([{ value: modelId ?? label, label }])[0]?.label : getNodeModelName(view, [], mapModels);
  const stemPrompt = view.kind === 'separateStems' && view.node.kind === 'separateStems' ? view.node.settings.prompt : undefined;
  const prompt = (item ? generation?.prompt ?? item.metadata?.audioStem?.description ?? item.metadata?.prompt : recipe?.prompt ?? stemPrompt)?.trim() ?? '';
  return modelName || prompt ? { modelName, prompt } : undefined;
};

export const getNodeModelName = (view: GraphNodeView, results: readonly CanvasImage[], mapModels: ModelOptionMapper): string | undefined => {
  if (view.kind === 'mediaTool' || view.kind === 'transcribe') return undefined;
  if (view.kind === 'separateStems' && view.node.kind === 'separateStems') {
    const { modelId } = view.node.settings;
    return mapModels([{ value: modelId, label: getStemSeparationModelLabel(modelId) }])[0]?.label;
  }
  const savedLabel = results.map(getSavedModelLabel).find(label => label?.trim());
  const isProducing = view.kind === 'generate' || view.kind === 'imageTool';
  if (!isProducing && (!savedLabel || results.some(isVideoFrame))) return undefined;
  const modelId = isProducing ? view.node.recipe?.modelId : findModelId(savedLabel);
  const label = savedLabel ?? FAL_MODEL_OPTIONS.find(option => option.value === modelId)?.label ?? modelId;
  if (!label) return undefined;
  return mapModels([{ value: modelId || label, label }])[0]?.label;
};
