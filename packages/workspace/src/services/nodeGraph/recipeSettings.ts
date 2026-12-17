import type { PromptBarControl } from '../../components/promptBarControls';
import type { ImageDimensions } from '../../types';
import { pickCarriedOptions } from './recipeOptions';
import { stableJson } from './recipeSignature';
import type { RunItem } from './recipe';
import type { NodeRecipe } from './types';

export const getSourceDimensions = (images: readonly RunItem[], itemId: string | undefined): ImageDimensions | undefined => {
  const image = itemId === undefined ? undefined : images.find(({ id }) => id === itemId);
  return image?.mediaType === 'image' ? { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height } : undefined;
};

export const getControlError = (controls: readonly PromptBarControl[]): string | undefined => (
  controls.map(control => (control.kind === 'volcengine-settings' ? undefined : control.errorMessage)).find(Boolean)
);

export const mergeSettings = (current: NodeRecipe, next: NodeRecipe): NodeRecipe => {
  const { negativePrompt: _negativePrompt, fluxImageBoundingBoxes: _boxes, ...options } = next.options;
  const { extras: _extras, ...settled } = next;
  const merged: NodeRecipe = {
    ...settled, prompt: current.prompt, options: { ...options, ...pickCarriedOptions(current.options) }, ...(current.extras ? { extras: current.extras } : {}),
  };
  return stableJson(merged) === stableJson(current) ? current : merged;
};

export const withPrompt = (recipe: NodeRecipe, prompt: string): NodeRecipe => {
  if (recipe.prompt === prompt) return recipe;
  const { happyWan } = recipe.options;
  return { ...recipe, prompt, ...(happyWan?.action === 'extend' ? { options: { ...recipe.options, happyWan: { ...happyWan, action: 'generate' } } } : {}) };
};
