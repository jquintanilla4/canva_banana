import type { CanvasImage, CanvasImageMetadata, CanvasMediaType, GenerationInputs } from '../../../types';
import { KLING_V4_VIDEO_MODEL_ID } from '../../klingV4Config';
import { FLUX_3_VIDEO_MODEL_ID, GPT_IMAGE_26_MODEL_ID } from '../../modelConfig';
import { isProducingView, type GraphView, type MediaNodeView, type ProducingNodeView } from '../deriveGraph';
import { createToolSettings } from '../mediaTools';
import { EMPTY_NODE_GRAPH, type GenerateNode, type GraphEdge, type MediaToolKind, type MediaToolNode, type MediaToolSettingsOf, type NodeGraphState } from '../types';

const freezeJson = <Value>(value: Value): Value => {
  if (value === null || typeof value !== 'object') return value;
  Object.values(value).forEach(freezeJson);
  return Object.freeze(value);
};

type ItemOptions = { mediaType?: CanvasMediaType; addedAt?: number; metadata?: CanvasImageMetadata };

export const item = (id: string, { mediaType = 'image', addedAt, metadata }: ItemOptions = {}): CanvasImage => Object.freeze({
  id,
  element: document.createElement(mediaType === 'video' ? 'video' : 'img') as HTMLImageElement | HTMLVideoElement,
  mediaType,
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  rotation: 0,
  naturalWidth: 100,
  naturalHeight: 100,
  file: new File([], `${id}.bin`),
  ...(addedAt === undefined ? {} : { addedAt }),
  ...(metadata ? { metadata: freezeJson(metadata) } : {}),
});

export const imageRecipe = (overrides: Partial<GenerationInputs> = {}): GenerationInputs => ({
  kind: 'text_to_image',
  prompt: 'A red fox',
  provider: 'fal',
  modelId: GPT_IMAGE_26_MODEL_ID,
  modelLabel: 'GPT Image 2.6',
  modelMode: 'image',
  falOptions: { gptImage26Quality: 'high', numImages: 2 },
  ...overrides,
});

export const videoRecipe = (overrides: Partial<GenerationInputs> = {}): GenerationInputs => ({
  kind: 'video',
  prompt: 'The fox runs',
  provider: 'fal',
  modelId: FLUX_3_VIDEO_MODEL_ID,
  modelMode: 'video',
  falOptions: { flux3Variant: 'smart', flux3Duration: '5' },
  ...overrides,
});

export const made = (id: string, generation: GenerationInputs, options: Omit<ItemOptions, 'metadata'> = {}): CanvasImage => (
  item(id, { ...options, metadata: { source: 'generated', generation } })
);

export const frameOf = (id: string, video: CanvasImage, addedAt?: number): CanvasImage => item(id, {
  addedAt,
  metadata: {
    source: 'derived',
    videoFrame: { sourceVideoId: video.id, time: 1.5 },
    generation: video.metadata?.generation,
  },
});

export const graphOf = (overrides: Partial<NodeGraphState> = {}): NodeGraphState => freezeJson({ ...EMPTY_NODE_GRAPH, ...overrides });

export const generateNode = (id: string, overrides: Partial<GenerateNode> = {}): GenerateNode => ({
  id,
  kind: 'generate',
  recipe: { provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image', prompt: 'Edited', options: {} },
  ...overrides,
});

export const videoNode = (id: string, overrides: Partial<GenerateNode> = {}): GenerateNode => generateNode(id, {
  recipe: { provider: 'fal', modelId: FLUX_3_VIDEO_MODEL_ID, modelMode: 'video', prompt: '', options: {} },
  ...overrides,
});

export const toolNode = <Tool extends MediaToolKind>(
  id: string, tool: Tool, settings: Partial<MediaToolSettingsOf<Tool>> = {}, overrides: Partial<MediaToolNode> = {},
): MediaToolNode => ({
  id, kind: 'mediaTool', settings: { ...createToolSettings(tool), ...settings }, ...overrides,
});

export const klingNode = (id: string): GenerateNode => videoNode(id, {
  recipe: { provider: 'fal', modelId: KLING_V4_VIDEO_MODEL_ID, modelMode: 'video', prompt: '', options: {} },
});

export const wire = (id: string, from: GraphEdge['from'], nodeId: string, port: GraphEdge['to']['port'], order = 0): GraphEdge => ({
  id, from, to: { nodeId, port, order },
});

export const nodeOf = (view: GraphView, itemId: string): string => view.nodeIdByItemId.get(itemId) ?? 'missing';

export const producing = (view: GraphView, nodeId: string): ProducingNodeView => {
  const node = view.nodes.find(candidate => candidate.id === nodeId);
  if (!node || !isProducingView(node)) throw new Error(`No producing node ${nodeId}`);
  return node;
};

export const media = (view: GraphView, nodeId: string): MediaNodeView => {
  const node = view.nodes.find(candidate => candidate.id === nodeId);
  if (node?.kind !== 'media') throw new Error(`No media node ${nodeId}`);
  return node;
};

export const runsOf = (view: GraphView, nodeId: string): string[][] => producing(view, nodeId).results.map(run => run.itemIds);

export const inputsOf = (view: GraphView, nodeId: string) => view.edges
  .filter(edge => edge.to.nodeId === nodeId)
  .map(({ from, to }) => ({ port: to.port, order: to.order, itemId: from.itemId, nodeId: from.nodeId }));

export const sequentialIds = (prefix = 'new'): (() => string) => {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}-${next}`;
  };
};
