import type { GenerationInputs, GenerationKind } from '../../types';
import { reconcileFlux3KeyframeTimings } from '../../utils/flux3';
import {
  getGenerationTransferOptionDefaults,
  resolveGenerationTransferOptions,
  type GenerationTransferOptions,
} from '../../utils/generationTransferSettings';
import { getHappyWanAction, isHappyWanVideoModel, resolveHappyWanSettings } from '../happyWanConfig';
import {
  CRYSTAL_UPSCALER_MODEL_ID,
  FAL_MODEL_OPTIONS,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  GPT_IMAGE_26_MODEL_ID,
  IDEOGRAM_46_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  SEEDVR_UPSCALER_MODEL_ID,
  getFalNumImageMaxForModel,
  isFalVideoModelId,
  isNanoBananaEditModelId,
  isRecraftV4ProModel,
  isVideoNegativePromptModelId,
  normalizeFalModelId,
  normalizeMiniMaxH3AspectRatioForVariant,
  type FalModelId,
} from '../modelConfig';
import { getNanoBananaAspectRatioOptionsForProvider } from '../nanoBananaAspectRatioPolicy';
import { isNanoBanana3Model, resolveNanoBanana3Settings } from '../nanoBanana3Config';
import { SEEDREAM_55_JIMENG_CANVAS_MODEL_ID } from '../seedream55Config';
import { normalizeSeedanceSelections } from '../seedanceSelections';
import { normalizeSnapshotImageMetadata } from '../snapshotService';
import { buildNodeProviderInput } from './providerInput';
import { getRecipeSelectorModelId } from './recipeModel';
import type { NodeRecipe } from './types';

export type RecipeInputIds = Pick<
  GenerationInputs,
  | 'primaryImageId'
  | 'videoLastFrameImageId'
  | 'referenceImageIds'
  | 'referenceVideoIds'
  | 'referenceAudioIds'
  | 'elementImageIds'
  | 'sourceVideoId'
  | 'sourceAudioId'
>;

type RecipeInputs = { prompt: string; ids: RecipeInputIds; kind?: GenerationKind };

const RUN_SPECIFIC_OPTION_KEYS = [
  'canvasModel',
  'flux2MaxImageSize',
  'heygenEndTime',
  'heygenStartTime',
  'heygenTimingResolved',
  'ideogram45EditPrecision',
  'ideogram45Quality',
  'klingO1KeepAudio',
  'klingO1Variant',
] as const satisfies readonly (keyof GenerationTransferOptions)[];

const SHARED_OPTION_DEFAULTS = {
  aspectRatioSelection: 'default',
  creativity: 0,
  imageSizeSelection: 'default',
  noiseScale: 0.1,
  numImages: 1,
  resolutionSelection: '1K',
  scaleFactor: 2,
  videoDuration: '5',
} as const satisfies GenerationTransferOptions;

export const BASE_RECIPE_OPTIONS: Readonly<GenerationTransferOptions> = Object.freeze({
  ...Object.assign({}, ...FAL_MODEL_OPTIONS.map(({ value }) => getGenerationTransferOptionDefaults(value))) as GenerationTransferOptions,
  ...getGenerationTransferOptionDefaults(FAL_SEEDANCE_25_VIDEO_MODEL_ID),
  ...SHARED_OPTION_DEFAULTS,
  videoDuration: '6',
  happyWan: resolveHappyWanSettings(undefined),
  nanoBanana3: resolveNanoBanana3Settings(undefined),
  negativePrompt: '',
});

const pickOptions = (options: GenerationTransferOptions, keys: readonly string[]): GenerationTransferOptions => (
  Object.fromEntries(Object.entries(options).filter(([key]) => keys.includes(key)))
);

export const dropRunSpecificOptions = (options: GenerationTransferOptions): GenerationTransferOptions => (
  Object.fromEntries(Object.entries(options).filter(([key, value]) => (
    value !== undefined && value !== 'placeholder' && !(RUN_SPECIFIC_OPTION_KEYS as readonly string[]).includes(key)
  )))
);

export const isUpscalerModel = (modelId: string | undefined): boolean => (
  modelId === CRYSTAL_UPSCALER_MODEL_ID || modelId === SEEDVR_UPSCALER_MODEL_ID
);

export const getRecipeRunKind = (
  { modelId, modelMode, options }: Pick<NodeRecipe, 'modelId' | 'modelMode' | 'options'>,
  ids: RecipeInputIds,
): GenerationKind => {
  if (modelMode === 'video') return 'video';
  if (isUpscalerModel(modelId)) return 'upscale';
  if (isRecraftV4ProModel(modelId)) return 'text_to_image';
  if (isNanoBanana3Model(modelId)) {
    const { mode } = resolveNanoBanana3Settings(options.nanoBanana3);
    if (mode === 'upsample') return 'upscale';
    if (mode === 'layers') return 'layerize';
  }
  return ids.primaryImageId ? 'image_edit' : 'text_to_image';
};

export const buildRecipeGeneration = (recipe: NodeRecipe, { prompt, ids, kind }: RecipeInputs): GenerationInputs => ({
  kind: kind ?? getRecipeRunKind(recipe, ids),
  prompt,
  modelId: recipe.modelId,
  modelMode: recipe.modelMode,
  ...ids,
  ...buildNodeProviderInput(recipe, recipe.options),
});

export const readSavedOptions = ({ falOptions, volcengineOptions, jimengOptions }: GenerationInputs): GenerationTransferOptions => {
  const saved: GenerationTransferOptions = { ...falOptions, ...volcengineOptions, ...jimengOptions };
  if (saved.grokImageAspectRatio === undefined) return saved;
  const { aspectRatioSelection: _copiedRatio, ...options } = saved;
  return options;
};

const OPTION_KEYS_SAVED_METADATA_DROPS = [
  'nanoBananaThinkingLevel',
  'nanoBananaWebSearch',
] as const satisfies readonly (keyof GenerationTransferOptions)[];

const sanitizeGeneration = (generation: GenerationInputs): GenerationInputs => {
  const { falOptions, volcengineOptions, jimengOptions } = normalizeSnapshotImageMetadata({ source: 'generated', generation })?.generation ?? {};
  const dropped = pickOptions(generation.falOptions ?? {}, OPTION_KEYS_SAVED_METADATA_DROPS);
  return { ...generation, falOptions: { ...falOptions, ...dropped }, volcengineOptions, jimengOptions };
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const getListedAspectRatio = (
  modelId: FalModelId,
  selection: NonNullable<GenerationTransferOptions['aspectRatioSelection']>,
): NonNullable<GenerationTransferOptions['aspectRatioSelection']> => (
  getNanoBananaAspectRatioOptionsForProvider(modelId, 'fal').some(({ value }) => value === selection) ? selection : 'default'
);

const applySelectionRules = (
  modelId: FalModelId,
  options: GenerationTransferOptions,
  { prompt, ids }: RecipeInputs,
): GenerationTransferOptions => {
  const complete = { ...BASE_RECIPE_OPTIONS, ...options } as Required<GenerationTransferOptions>;
  return {
    ...options,
    ...normalizeSeedanceSelections(modelId, {
      seedance2Variant: complete.seedance2Variant,
      seedance2JimengModelVersion: complete.seedance2JimengModelVersion,
      seedance2VolcengineModel: complete.seedance2VolcengineModel,
      seedance2AspectRatio: complete.seedance2AspectRatio,
      seedance2Resolution: complete.seedance2Resolution,
      seedance2Duration: complete.seedance2Duration,
      seedance2CameraFixed: complete.seedance2CameraFixed,
      seedance25AspectRatio: complete.seedance25AspectRatio,
      seedance25Duration: complete.seedance25Duration,
    }, Boolean(ids.primaryImageId)),
    ...(isFalVideoModelId(modelId) ? {} : { aspectRatioSelection: getListedAspectRatio(modelId, complete.aspectRatioSelection) }),
    numImages: clamp(Math.floor(complete.numImages), 1, getFalNumImageMaxForModel(modelId)),
    scaleFactor: clamp(Math.round(complete.scaleFactor), 1, 10),
    noiseScale: clamp(Math.round(complete.noiseScale * 10) / 10, 0.1, 1),
    creativity: clamp(complete.creativity, 0, 10),
    negativePrompt: isVideoNegativePromptModelId(modelId) ? complete.negativePrompt : '',
    ...(modelId === MINIMAX_H3_VIDEO_MODEL_ID ? {
      miniMaxH3AspectRatio: normalizeMiniMaxH3AspectRatioForVariant(complete.miniMaxH3Variant, complete.miniMaxH3AspectRatio),
    } : {}),
    ...(isHappyWanVideoModel(modelId) ? {
      happyWan: { ...complete.happyWan, action: getHappyWanAction(prompt, Boolean(ids.sourceVideoId), complete.happyWan.action) },
    } : {}),
    ...(modelId === FLUX_3_VIDEO_MODEL_ID && complete.flux3Variant === 'keyframes' ? {
      flux3KeyframeTimings: reconcileFlux3KeyframeTimings(ids.referenceImageIds ?? [], complete.flux3KeyframeTimings, complete.flux3Duration),
    } : {}),
  };
};

export const completeRecipeOptions = (recipe: NodeRecipe, inputs: RecipeInputs): GenerationTransferOptions => {
  const supplied = dropRunSpecificOptions(recipe.options);
  const modelId = getRecipeSelectorModelId(recipe);
  const { falOptions } = sanitizeGeneration({ ...buildRecipeGeneration(recipe, inputs), falOptions: supplied });
  const known = {
    ...BASE_RECIPE_OPTIONS,
    ...supplied,
    ...SHARED_OPTION_DEFAULTS,
    ...pickOptions(falOptions ?? {}, Object.keys(SHARED_OPTION_DEFAULTS)),
  };
  if (!modelId) return known;
  const generation = sanitizeGeneration(buildRecipeGeneration({ ...recipe, options: supplied }, inputs));
  const resolved = dropRunSpecificOptions(resolveGenerationTransferOptions(generation, modelId));
  const ownRatio = resolved.grokImageAspectRatio === undefined ? {} : { aspectRatioSelection: known.aspectRatioSelection };
  return applySelectionRules(modelId, { ...known, ...resolved, ...ownRatio }, inputs);
};

const CONDITIONAL_OPTION_KEYS: Partial<Record<FalModelId, readonly (keyof GenerationTransferOptions)[]>> = {
  [CRYSTAL_UPSCALER_MODEL_ID]: ['scaleFactor', 'creativity'],
  [SEEDVR_UPSCALER_MODEL_ID]: ['scaleFactor', 'noiseScale'],
  [FLUX_3_TEXT_TO_IMAGE_MODEL_ID]: ['fluxImageBoundingBoxes'],
  [GPT_IMAGE_26_MODEL_ID]: ['gptImage26FrameCount', 'gptImage26FrameDurationMs'],
  [SEEDREAM_55_JIMENG_CANVAS_MODEL_ID]: ['aspectRatioSelection'],
  [IDEOGRAM_46_MODEL_ID]: ['ideogram46ContextWindowBox'],
};

const getRelevantOptionKeys = (modelId: FalModelId): readonly string[] => [
  ...Object.keys(resolveGenerationTransferOptions(buildRecipeGeneration(
    { provider: 'fal', modelId, modelMode: isFalVideoModelId(modelId) ? 'video' : 'image', prompt: '', options: {} },
    { prompt: '', ids: {} },
  ), modelId)),
  ...(CONDITIONAL_OPTION_KEYS[modelId] ?? []),
  ...(isVideoNegativePromptModelId(modelId) ? ['negativePrompt'] : []),
];

export const pickSentOptions = (recipe: NodeRecipe, completed: GenerationTransferOptions): GenerationTransferOptions => {
  const modelId = getRecipeSelectorModelId(recipe);
  if (modelId) return { ...BASE_RECIPE_OPTIONS, ...pickOptions(completed, getRelevantOptionKeys(modelId)) };
  return recipe.provider === 'google' && isNanoBananaEditModelId(normalizeFalModelId(recipe.modelId))
    ? { ...BASE_RECIPE_OPTIONS, ...pickOptions(completed, ['aspectRatioSelection']) }
    : BASE_RECIPE_OPTIONS;
};

const CARRIED_OPTION_KEYS = ['fluxImageBoundingBoxes', 'negativePrompt'] as const satisfies readonly (keyof GenerationTransferOptions)[];

export const pickCarriedOptions = (options: GenerationTransferOptions): GenerationTransferOptions => (
  pickOptions(options, CARRIED_OPTION_KEYS)
);
