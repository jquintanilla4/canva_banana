import type { CameraSettingsSelection } from '../../utils/cameraSettings';
import type { StemSeparationSettings } from '../stemSeparationSettings';
import type {
  CanvasMediaType, GenerationFalOptions, GenerationInputs, GenerationJimengOptions, GenerationProviderId, GenerationVolcengineOptions, Point,
} from '../../types';

export type NodePortType = 'text' | CanvasMediaType;

export type NodeInputPortId =
  | 'prompt'
  | 'source'
  | 'start'
  | 'end'
  | 'references'
  | 'elements'
  | 'sourceVideo'
  | 'sourceAudio'
  | 'text'
  | 'pictures'
  | 'files'
  | 'media';

export type DrawingKind = 'strokes' | 'regions' | 'contextWindow';

export type DrawingOwner = { itemId: string; width?: number; height?: number };

export type NodeRecipeExtras = Pick<
  GenerationInputs,
  'editAppMode' | 'editTool' | 'editPaths' | 'editPathSpace' | 'originalSourceImageId'
> & {
  drawnOn?: Partial<Record<DrawingKind, DrawingOwner>>;
  cameraSettings?: CameraSettingsSelection;
};

type NodeRecipeOptions = GenerationFalOptions & GenerationVolcengineOptions & GenerationJimengOptions;

export type NodeRecipe = {
  provider: GenerationProviderId;
  modelId: string;
  modelMode: 'image' | 'video';
  prompt: string;
  options: NodeRecipeOptions;
  extras?: NodeRecipeExtras;
};

type GraphNodeBase = { id: string; title?: string; createdAt?: number; bypassed?: true };

export type ImageToolKind = 'upscale' | 'removeBackground' | 'layerize';

export type MediaSlotNode = GraphNodeBase & { kind: 'media'; itemId: null; accepts?: CanvasMediaType };
export type TextNode = GraphNodeBase & { kind: 'text'; text: string };
export type TextDraftInfo = { signature?: string; modelId?: string; isEdited?: true };
export type AiTextNode = GraphNodeBase & {
  kind: 'aiText';
  instruction: string;
  llmModelId: string;
  drafts: string[];
  pickedDraft: number;
  draftInfo?: TextDraftInfo[];
};
export type GenerateNode = GraphNodeBase & {
  kind: 'generate';
  recipe: NodeRecipe;
  adoptedGroupKey?: string;
  pickedItemId?: string;
};
export type ImageToolNode = GraphNodeBase & {
  kind: 'imageTool';
  tool: ImageToolKind;
  recipe?: NodeRecipe;
  adoptedGroupKey?: string;
  pickedItemId?: string;
};

export type SaveFolder = { id: string; name: string };
export type AutoDownloadNode = GraphNodeBase & { kind: 'autoDownload'; folder?: SaveFolder };

export type CropAspect = 'free' | 'original' | '1:1' | '4:3' | '3:4' | '3:2' | '2:3' | '16:9' | '9:16';
export type CropRect = { x: number; y: number; width: number; height: number };
export type ResizeMode = 'exact' | 'percent' | 'longestSide';
export type FrameChoice = 'first' | 'last' | 'time';

export type MediaToolSettings =
  | { tool: 'crop'; rect: CropRect; aspect: CropAspect }
  | { tool: 'resize'; mode: ResizeMode; width: number; height: number; keepRatio: boolean; percent: number; longestSide: number }
  | { tool: 'rotate'; degrees: number; flipHorizontal: boolean; flipVertical: boolean }
  | { tool: 'captureFrame'; at: FrameChoice; seconds: number }
  | { tool: 'trim'; start: number; end: number | null }
  | { tool: 'extractAudio' };

export type MediaToolKind = MediaToolSettings['tool'];
export type MediaToolSettingsOf<Tool extends MediaToolKind> = Extract<MediaToolSettings, { tool: Tool }>;

export type MediaToolNode = GraphNodeBase & {
  kind: 'mediaTool';
  settings: MediaToolSettings;
  pickedItemId?: string;
  recipe?: undefined;
  adoptedGroupKey?: undefined;
};
export type SeparateStemsNode = GraphNodeBase & {
  kind: 'separateStems';
  settings: StemSeparationSettings;
  pickedItemId?: string;
  recipe?: undefined;
  adoptedGroupKey?: undefined;
};
export type TranscribeNode = GraphNodeBase & { kind: 'transcribe'; language?: string };

export type RecipeNode = GenerateNode | ImageToolNode;
export type ProducingNode = RecipeNode | MediaToolNode | SeparateStemsNode;
export type GraphNode = MediaSlotNode | TextNode | AiTextNode | AutoDownloadNode | TranscribeNode | ProducingNode;

export type GraphEdge = {
  id: string;
  from: { nodeId: string; itemId?: string };
  to: { nodeId: string; port: NodeInputPortId; order: number };
};

export type NodeRunRecord = { runId: string; itemIds: string[]; signature: string; at: number; resultRevision?: string };

export type NodeGroupColor = NodePortType;

export type NodeGroup = { id: string; title: string; color: NodeGroupColor; nodeIds: string[] };

export type NodeGraphState = {
  version: 1;
  nodes: GraphNode[];
  edges: GraphEdge[];
  positions: Record<string, Point>;
  runs: Record<string, NodeRunRecord[]>;
  folded?: Record<string, true>;
  mediaNames?: Record<string, string>;
  groups?: NodeGroup[];
};

export const EMPTY_NODE_GRAPH: NodeGraphState = { version: 1, nodes: [], edges: [], positions: {}, runs: {} };

export const withNodeRecipe = (node: ProducingNode, recipe: NodeRecipe): ProducingNode => (
  node.kind === 'mediaTool' || node.kind === 'separateStems' ? node : { ...node, recipe }
);

export const isProducingNode = (node: GraphNode): node is ProducingNode => (
  node.kind === 'generate' || node.kind === 'imageTool' || node.kind === 'mediaTool' || node.kind === 'separateStems'
);
