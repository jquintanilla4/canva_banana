import type { CanvasMediaType } from '../../types';
import { GOOGLE_PICKER_ID, type NodeModels } from '../../hooks/useNodeModels';
import { createDefaultStemSettings } from '../stemSeparationConfig';
import { createToolSettings, MEDIA_TOOLS } from './mediaTools';
import { stableJson } from './recipeSignature';
import { createAiTextNode } from './textDrafts';
import { IMAGE_TOOLS } from './toolModels';
import type { GraphNode, ImageToolKind, MediaToolKind } from './types';

export type AddChoice = 'image' | 'video' | 'text' | 'aiText' | 'media' | 'autoDownload' | 'transcribe' | 'separateStems' | ImageToolKind | MediaToolKind | typeof GOOGLE_PICKER_ID;

export const DUPLICATE_OFFSET = { x: 32, y: 32 };

type RecipeMaker = Pick<NodeModels, 'createRecipe' | 'createToolRecipe'>;

export const isToolChoice = (choice: AddChoice): choice is ImageToolKind => IMAGE_TOOLS.some(tool => tool === choice);

export const isMediaToolChoice = (choice: AddChoice): choice is MediaToolKind => MEDIA_TOOLS.some(tool => tool === choice);

const ITEM_TOOLS = {
  image: ['crop', 'resize', 'rotate'],
  video: ['captureFrame', 'trim', 'extractAudio', 'separateStems', 'transcribe'],
  audio: ['trim', 'separateStems', 'transcribe'],
} as const satisfies Record<CanvasMediaType, readonly (MediaToolKind | 'transcribe' | 'separateStems')[]>;

export type ItemToolChoice = MediaToolKind | 'transcribe' | 'separateStems';

export const listItemTools = (mediaType: CanvasMediaType): readonly ItemToolChoice[] => ITEM_TOOLS[mediaType];

const createToolNode = (id: string, tool: MediaToolKind, atSeconds: number): GraphNode => {
  const settings = createToolSettings(tool);
  return { id, kind: 'mediaTool', settings: settings.tool === 'captureFrame' && atSeconds > 0 ? { ...settings, at: 'time', seconds: Number(atSeconds.toFixed(2)) } : settings };
};

export const createChosenNode = (choice: AddChoice, models: RecipeMaker, atSeconds = 0): GraphNode => {
  const id = crypto.randomUUID();
  if (choice === 'text') return { id, kind: 'text', text: '' };
  if (choice === 'aiText') return createAiTextNode(id);
  if (choice === 'media') return { id, kind: 'media', itemId: null };
  if (choice === 'autoDownload' || choice === 'transcribe') return { id, kind: choice };
  if (choice === 'separateStems') return { id, kind: 'separateStems', settings: createDefaultStemSettings() };
  if (isMediaToolChoice(choice)) return createToolNode(id, choice, atSeconds);
  if (isToolChoice(choice)) return { id, kind: 'imageTool', tool: choice, recipe: models.createToolRecipe(choice) };
  return { id, kind: 'generate', recipe: models.createRecipe(choice) };
};

const listAddChoices = (node: GraphNode): readonly AddChoice[] => {
  if (node.kind === 'imageTool') return [node.tool];
  if (node.kind === 'mediaTool') return [node.settings.tool];
  if (node.kind !== 'generate') return [node.kind];
  return node.recipe.modelMode === 'video' ? ['video'] : ['image', GOOGLE_PICKER_ID];
};

const signNode = (node: GraphNode): string => stableJson({ ...node, id: '', createdAt: undefined });

export const isFreshNode = (node: GraphNode, models: RecipeMaker): boolean => (
  listAddChoices(node).some(choice => signNode(createChosenNode(choice, models)) === signNode(node))
);
