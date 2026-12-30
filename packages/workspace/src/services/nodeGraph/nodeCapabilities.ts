import { getHappyWanAction, isHappyWanVideoModel, resolveHappyWanSettings } from '../happyWanConfig';
import { getModelUiCapabilities, type ModelUiCapabilities } from '../modelCapabilities';
import { isNanoBanana3Model, resolveNanoBanana3Settings } from '../nanoBanana3Config';
import type { RecipeInputIds } from './recipeOptions';
import type { NodeRecipe } from './types';

type RecipeSituation = { prompt?: string; ids?: RecipeInputIds };

export const getRecipeCapabilities = ({ modelId, options }: NodeRecipe, { prompt = '', ids = {} }: RecipeSituation = {}): ModelUiCapabilities => (
  getModelUiCapabilities(modelId, {
    klingVariant: options.klingVariant,
    klingO3Variant: options.klingO3Variant,
    klingV4Variant: options.klingV4Variant,
    museVideo2Variant: options.museVideo2Variant,
    veo31Variant: options.veo31Variant,
    wan27VideoVariant: options.wan27VideoVariant,
    miniMaxH3Variant: options.miniMaxH3Variant,
    flux3Variant: options.flux3Variant,
    seedance2Variant: options.seedance2Variant,
    seedance25Variant: options.seedance25Variant,
    seedance2VolcengineModel: options.seedance2VolcengineModel,
    ...(isHappyWanVideoModel(modelId) ? {
      happyWanAction: getHappyWanAction(prompt, Boolean(ids.sourceVideoId), resolveHappyWanSettings(options.happyWan).action),
    } : {}),
    ...(isNanoBanana3Model(modelId) ? { nanoBanana3Mode: resolveNanoBanana3Settings(options.nanoBanana3).mode } : {}),
    hasActivePrimaryImage: Boolean(ids.primaryImageId),
    hasPrimarySelection: Boolean(ids.primaryImageId ?? ids.sourceVideoId),
  })
);
