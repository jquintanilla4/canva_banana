import { GOOGLE_PICKER_ID, type NodeModels } from '../../hooks/useNodeModels';
import { stableJson } from './recipeSignature';
import { createAiTextNode } from './textDrafts';
import { IMAGE_TOOLS } from './toolModels';
import type { GraphNode, ImageToolKind } from './types';

export type AddChoice = 'image' | 'video' | 'text' | 'aiText' | 'media' | 'autoDownload' | ImageToolKind | typeof GOOGLE_PICKER_ID;

export const DUPLICATE_OFFSET = { x: 32, y: 32 };

type RecipeMaker = Pick<NodeModels, 'createRecipe' | 'createToolRecipe'>;

export const isToolChoice = (choice: AddChoice): choice is ImageToolKind => IMAGE_TOOLS.some(tool => tool === choice);

export const createChosenNode = (choice: AddChoice, models: RecipeMaker): GraphNode => {
  const id = crypto.randomUUID();
  if (choice === 'text') return { id, kind: 'text', text: '' };
  if (choice === 'aiText') return createAiTextNode(id);
  if (choice === 'media') return { id, kind: 'media', itemId: null };
  if (choice === 'autoDownload') return { id, kind: 'autoDownload' };
  if (isToolChoice(choice)) return { id, kind: 'imageTool', tool: choice, recipe: models.createToolRecipe(choice) };
  return { id, kind: 'generate', recipe: models.createRecipe(choice) };
};

const listAddChoices = (node: GraphNode): readonly AddChoice[] => {
  if (node.kind === 'imageTool') return [node.tool];
  if (node.kind !== 'generate') return [node.kind];
  return node.recipe.modelMode === 'video' ? ['video'] : ['image', GOOGLE_PICKER_ID];
};

const signNode = (node: GraphNode): string => stableJson({ ...node, id: '', createdAt: undefined });

export const isFreshNode = (node: GraphNode, models: RecipeMaker): boolean => (
  listAddChoices(node).some(choice => signNode(createChosenNode(choice, models)) === signNode(node))
);
