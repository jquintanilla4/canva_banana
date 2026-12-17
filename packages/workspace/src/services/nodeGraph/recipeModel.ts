import type { Translate } from '../../../../localization/index.mjs';
import { isJimengVideoModel } from '../videoModelInputProfiles';
import {
  INFINITALK_VIDEO_MODEL_ID,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  getFalModelLabel,
  isFalImageModelId,
  isFalVideoModelId,
  isRemovedHailuoModelId,
  isRemovedOneToAllAnimateModelId,
  isRetiredVideoModelId,
  isUnavailableLegacyTransferModelId,
  normalizeFalModelId,
  type FalModelId,
} from '../modelConfig';
import { isRetiredImageModelId } from '../fal/models';
import type { NodeRecipe } from './types';

export const isRetiredRecipeModel = (modelId: string | undefined): boolean => (
  isRetiredVideoModelId(modelId)
  || isRetiredImageModelId(modelId)
  || isUnavailableLegacyTransferModelId(modelId)
  || modelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID
);

export const getRecipeSelectorModelId = ({ provider, modelId }: Pick<NodeRecipe, 'provider' | 'modelId'>): FalModelId | undefined => (
  provider === 'google' || isRetiredRecipeModel(modelId) ? undefined : normalizeFalModelId(modelId)
);

export const offersRecipeModel = (recipe: Pick<NodeRecipe, 'provider' | 'modelId' | 'modelMode'>): boolean => {
  if (recipe.provider === 'google') return recipe.modelMode === 'image';
  const modelId = getRecipeSelectorModelId(recipe);
  return recipe.modelMode === 'video' ? isFalVideoModelId(modelId) : isFalImageModelId(modelId);
};

export const isRetiredRecipe = (recipe: Pick<NodeRecipe, 'provider' | 'modelId'> | undefined): boolean => (
  recipe !== undefined && recipe.provider !== 'google' && isRetiredRecipeModel(recipe.modelId)
);

export const usesJimengVideoModel = (recipe: Pick<NodeRecipe, 'modelId'> | undefined): boolean => (
  recipe !== undefined && isJimengVideoModel(recipe.modelId)
);

const getUnavailableVideoModelName = (modelId: string): string | null => {
  if (modelId === INFINITALK_VIDEO_MODEL_ID || modelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID) return getFalModelLabel(modelId);
  if (isRemovedOneToAllAnimateModelId(modelId)) return '1-to-All Animate';
  return isRemovedHailuoModelId(modelId) ? 'Hailuo 2.3' : null;
};

export const getUnavailableVideoModelOption = (modelId: string, t: Translate) => {
  const model = getUnavailableVideoModelName(modelId);
  return model ? { value: modelId, label: t('prompt.unavailableModel', { model }), disabled: true } : null;
};
