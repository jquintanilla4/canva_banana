import { useMemo } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import type { PromptBarControlOption } from '../components/promptBarControls';
import type { BlindTestMapping } from '../services/blindTestService';
import { blindModelNames, PLAIN_MODEL_NAMES, type ModelNames } from '../services/canvasAgent/modelNames';
import { FAL_MODEL_OPTIONS, NANO_BANANA_PRO_EDIT_MODEL_ID, type FalModelMode } from '../services/modelConfig';
import { getRecipeProvider } from '../services/nodeGraph/providerInput';
import { getRecipeSelectorModelId } from '../services/nodeGraph/recipeModel';
import { BASE_RECIPE_OPTIONS, completeRecipeOptions, isUpscalerModel } from '../services/nodeGraph/recipeOptions';
import { getToolModelIds, getToolOptions } from '../services/nodeGraph/toolModels';
import type { GraphNode, ImageToolKind, NodeRecipe } from '../services/nodeGraph/types';
import { getPromptBarModelOptions } from '../services/promptBarConfig';
import { getSeedanceVideoPickerModelId, withSelectedSeedanceVideoPickerOption } from '../services/seedanceVideoPicker';
import { SEEDREAM_55_JIMENG_CANVAS_MODEL_ID } from '../services/seedream55Config';
import type { Seedance2VolcengineModel } from '../types';
import { createWritingCatalog } from '../services/canvasAgent/writingCatalog';
import { writingProvider } from '../services/canvasAgent/writingModels';
import { useChatGPT, useChatGPTModels } from './useChatGPT';
import { useCanvasAgentModels } from './useCanvasAgentModels';

export const GOOGLE_PICKER_ID = 'google';
export const GOOGLE_LABEL = 'Google';

type NewNodeModel = FalModelMode | typeof GOOGLE_PICKER_ID;

type MapModelOptions = <T extends { value: string; label: string }>(options: ReadonlyArray<T>) => ReadonlyArray<T>;

export type NodeModels = {
  tokenHubSeedanceEnabled: boolean;
  hasGoogle: boolean;
  isBlind: boolean;
  names: ModelNames;
  isKeyMissing: (recipe: NodeRecipe | undefined) => boolean;
  mapModels: MapModelOptions;
  writing: ReturnType<typeof createWritingCatalog>;
  getSelectedId: (recipe: NodeRecipe) => string;
  list: (recipe: NodeRecipe, savedName?: string) => readonly PromptBarControlOption[];
  createRecipe: (model: NewNodeModel) => NodeRecipe;
  switchMode: (recipe: NodeRecipe, mode: FalModelMode) => NodeRecipe;
  createToolRecipe: (tool: ImageToolKind, modelId?: string, options?: NodeRecipe['options']) => NodeRecipe | undefined;
  listToolModels: (tool: ImageToolKind, recipe?: NodeRecipe, savedName?: string) => readonly PromptBarControlOption[];
  scrub: (text: string, modelName?: string) => string;
};

type NodeModelsArgs = {
  nodes: readonly GraphNode[];
  mapModelOptions: MapModelOptions;
  blindTestMapping: BlindTestMapping | undefined;
  tokenHubSeedanceEnabled: boolean;
  hasJimengSeedream55: boolean;
  hasGoogle: boolean;
  imageModelId: string;
  videoModelId: string;
  seedance2VolcengineModel: Seedance2VolcengineModel;
  t: Translate;
};

const buildGoogleRecipe = (prompt = ''): NodeRecipe => ({
  provider: 'google', modelId: NANO_BANANA_PRO_EDIT_MODEL_ID, modelMode: 'image', prompt, options: BASE_RECIPE_OPTIONS,
});

export const withGoogleModel = (recipe: NodeRecipe): NodeRecipe => (
  recipe.provider === 'google' ? recipe : { ...buildGoogleRecipe(recipe.prompt), ...(recipe.extras ? { extras: recipe.extras } : {}) }
);

const buildModelRecipe = (modelId: string, modelMode: FalModelMode, options: NodeRecipe['options']): NodeRecipe => {
  const recipe: NodeRecipe = { provider: getRecipeProvider({ provider: 'fal', modelId }), modelId, modelMode, prompt: '', options };
  return { ...recipe, options: completeRecipeOptions(recipe, { prompt: '', ids: {} }) };
};

export function useNodeModels({
  nodes, mapModelOptions, blindTestMapping, tokenHubSeedanceEnabled, hasJimengSeedream55, hasGoogle, imageModelId, videoModelId, seedance2VolcengineModel, t,
}: NodeModelsArgs): NodeModels {
  const needsChatGPT = nodes.some(node => node.kind === 'aiText' && writingProvider(node.llmModelId) === 'chatgpt');
  const account = useChatGPT(needsChatGPT);
  useChatGPTModels(needsChatGPT, account);
  const { list: writingList } = useCanvasAgentModels(false);
  const { active, pending, catalog } = account;
  const writing = useMemo(() => createWritingCatalog(writingList, { active, pending, catalog }, t), [active, pending, catalog, writingList, t]);
  return useMemo(() => {
    const names = blindTestMapping ? blindModelNames(blindTestMapping) : PLAIN_MODEL_NAMES;
    const getSelectedId = (recipe: NodeRecipe): string => {
      if (recipe.provider === 'google') return GOOGLE_PICKER_ID;
      const modelId = getRecipeSelectorModelId(recipe);
      return modelId ? getSeedanceVideoPickerModelId(modelId, recipe.options.seedance2VolcengineModel) : recipe.modelId;
    };
    const getUnavailableOption = (modelId: string, savedName: string | undefined): PromptBarControlOption => ({
      value: modelId,
      label: t('prompt.unavailableModel', { model: FAL_MODEL_OPTIONS.find(({ value }) => value === modelId)?.label ?? savedName ?? modelId }),
      disabled: true,
    });
    const list = (recipe: NodeRecipe, savedName?: string): readonly PromptBarControlOption[] => {
      const selectedId = getSelectedId(recipe);
      const known = getPromptBarModelOptions(recipe.modelMode, tokenHubSeedanceEnabled).filter(({ value }) => (
        value !== SEEDREAM_55_JIMENG_CANVAS_MODEL_ID || hasJimengSeedream55 || selectedId === value
      ));
      const options = withSelectedSeedanceVideoPickerOption(known, selectedId);
      const offersGoogle = recipe.modelMode === 'image' && (hasGoogle || recipe.provider === 'google');
      const all = offersGoogle ? [...options, { value: GOOGLE_PICKER_ID, label: GOOGLE_LABEL }] : options;
      const shown = all.some(({ value }) => value === selectedId) ? all : [getUnavailableOption(selectedId, savedName), ...all];
      return mapModelOptions(shown);
    };
    const createRecipe = (model: NewNodeModel): NodeRecipe => {
      if (model === GOOGLE_PICKER_ID) return buildGoogleRecipe();
      const footerModelId = model === 'video' ? videoModelId : imageModelId;
      const modelId = isUpscalerModel(footerModelId) ? getPromptBarModelOptions('image')[0].value : footerModelId;
      return buildModelRecipe(modelId, model, { ...BASE_RECIPE_OPTIONS, seedance2VolcengineModel });
    };
    const createToolRecipe = (tool: ImageToolKind, modelId?: string, options: NodeRecipe['options'] = BASE_RECIPE_OPTIONS): NodeRecipe | undefined => {
      const offered = getToolModelIds(tool);
      const chosen = offered.find(id => id === (modelId ?? imageModelId)) ?? offered[0];
      return chosen && buildModelRecipe(chosen, 'image', getToolOptions(tool, chosen, options));
    };
    const listToolModels = (tool: ImageToolKind, recipe?: NodeRecipe, savedName?: string): readonly PromptBarControlOption[] => {
      const offered: readonly string[] = getToolModelIds(tool);
      const known = getPromptBarModelOptions('image').filter(({ value }) => offered.includes(value));
      const selectedId = recipe && getSelectedId(recipe);
      const ordered = offered.flatMap(id => known.find(({ value }) => value === id) ?? []);
      return mapModelOptions(selectedId === undefined || offered.includes(selectedId) ? ordered : [getUnavailableOption(selectedId, savedName), ...ordered]);
    };
    return {
      createToolRecipe,
      listToolModels,
      tokenHubSeedanceEnabled,
      hasGoogle,
      isBlind: names.hidden,
      names,
      isKeyMissing: recipe => recipe?.provider === 'google' && !hasGoogle,
      mapModels: mapModelOptions,
      writing,
      getSelectedId,
      list,
      createRecipe,
      switchMode: (recipe, mode) => {
        if (recipe.modelMode === mode) return recipe;
        const { provider, modelId } = createRecipe(mode);
        const switched: NodeRecipe = { ...recipe, provider, modelId, modelMode: mode, options: { ...recipe.options, seedance2VolcengineModel } };
        return { ...switched, options: completeRecipeOptions(switched, { prompt: recipe.prompt, ids: {} }) };
      },
      scrub: (text, modelName) => names.scrub(text, modelName),
    };
  }, [blindTestMapping, hasGoogle, hasJimengSeedream55, imageModelId, mapModelOptions, seedance2VolcengineModel, t, tokenHubSeedanceEnabled, videoModelId, writing]);
}
