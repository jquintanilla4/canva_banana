import type { UseFalSettingsResult } from '../../hooks/useFalSettings';
import { Tool, type ImageDimensions } from '../../types';
import { buildFlux3RunPlan } from '../../utils/flux3';
import { hasIdeogram46MaskPaths } from '../fal/ideogram46';
import { getHappyWanAction, isHappyWanVideoModel, resolveHappyWanSettings } from '../happyWanConfig';
import { FLUX_3_VIDEO_MODEL_ID, getFalNumImageMaxForModel, KLING_V3_VIDEO_MODEL_ID, NANO_BANANA_PRO_EDIT_MODEL_ID, SEEDANCE_2_VIDEO_MODEL_ID } from '../modelConfig';
import { buildPromptBarModelControls, type PromptBarControlsInput } from '../promptBarConfig';
import type { PromptBarControl } from '../../components/promptBarControls';
import { getActiveVolcengineSettings, getVolcengineAssetMentions } from '../volcengineSettings';
import { getModelUiCapabilities } from '../modelCapabilities';
import { isNanoBanana3Model } from '../nanoBanana3Config';
import { getNanoBananaAspectRatioOptionsForProvider } from '../nanoBananaAspectRatioPolicy';
import { buildFooterPromptBarControlsInput, type FooterPromptBarInputParams } from '../promptBarSettingsView';
import { FAL_OPTION_STATE_KEYS, isHandlerKey } from './falSettingsOptions';
import { getRecipeSelectorModelId } from './recipeModel';
import { completeRecipeOptions, type RecipeInputIds } from './recipeOptions';
import type { ImageToolKind, NodeRecipe } from './types';

export type NodeControlsContext = {
  recipe: NodeRecipe;
  tool?: ImageToolKind;
  prompt: string;
  ids: RecipeInputIds;
  tokenHubSeedanceEnabled?: boolean;
  ideogram46SourceDimensions?: ImageDimensions;
  isLoading?: boolean;
};

export type StoredControlEdit = { handler: string; args: readonly unknown[] };

const NO_IDS: readonly string[] = [];
const ignoreEdit = () => undefined;

export const ASPECT_RATIO_EDIT = 'onAspectRatioChange';

export const buildNodeControlsInput = (
  { recipe, prompt, ids, tokenHubSeedanceEnabled, ideogram46SourceDimensions, isLoading = false }: NodeControlsContext,
  fal: UseFalSettingsResult,
  flux3: FooterPromptBarInputParams['flux3'],
): PromptBarControlsInput => buildFooterPromptBarControlsInput({
  apiProvider: 'fal',
  tokenHubSeedanceEnabled,
  fal,
  flux3,
  hasFirstFrameImage: Boolean(ids.primaryImageId),
  hasLastFrameImage: Boolean(ids.videoLastFrameImageId),
  nanoBanana3Prompt: prompt,
  nanoBanana3HasCanvasVideo: Boolean(ids.sourceVideoId),
  ideogram46HasMask: Boolean(ids.primaryImageId)
    && hasIdeogram46MaskPaths(recipe.extras?.editTool ?? Tool.SELECTION, recipe.extras?.editPaths ?? [], fal.ideogram46AnnotationMode),
  ideogram46SourceDimensions,
  happyWanAction: isHappyWanVideoModel(fal.falModelId)
    ? getHappyWanAction(prompt, Boolean(ids.sourceVideoId), resolveHappyWanSettings(fal.happyWan).action)
    : undefined,
  isLoading,
  shouldValidateFalOptions: true,
  isNumImagesInvalid: !Number.isFinite(fal.falNumImages) || fal.falNumImages < 1 || fal.falNumImages > getFalNumImageMaxForModel(fal.falModelId),
});

const readStoredSettings = (context: NodeControlsContext): UseFalSettingsResult | null => {
  const { recipe, prompt, ids } = context;
  const falModelId = getRecipeSelectorModelId(recipe);
  if (!falModelId) return null;
  const options: Record<string, unknown> = completeRecipeOptions(recipe, { prompt, ids });
  const values = Object.entries(FAL_OPTION_STATE_KEYS).map(([optionKey, stateKey]) => [stateKey, options[optionKey]]);
  return { ...Object.fromEntries(values), falModelId, falModelMode: recipe.modelMode } as UseFalSettingsResult;
};

const getKeyframeError = ({ prompt, ids }: NodeControlsContext, fal: UseFalSettingsResult): string | undefined => {
  if (fal.falModelId !== FLUX_3_VIDEO_MODEL_ID) return undefined;
  return buildFlux3RunPlan({
    prompt,
    variant: fal.flux3Variant,
    duration: fal.flux3Duration,
    primaryImageId: ids.primaryImageId ?? null,
    lastFrameImageId: ids.videoLastFrameImageId ?? null,
    referenceImageIds: ids.referenceImageIds ?? NO_IDS,
    sourceVideoId: ids.sourceVideoId ?? null,
    keyframeTimings: fal.flux3KeyframeTimings,
  }).keyframeError ?? undefined;
};

export const buildStoredControlsInput = (
  context: NodeControlsContext,
  onEdit: (edit: StoredControlEdit) => void = ignoreEdit,
): PromptBarControlsInput | null => {
  const fal = readStoredSettings(context);
  if (!fal) return null;
  const controls = buildNodeControlsInput(context, fal, {
    keyframeError: getKeyframeError(context, fal), onFlux3DurationChange: ignoreEdit, onFlux3KeyframeTimingChange: ignoreEdit,
  });
  return {
    ...controls,
    ...Object.fromEntries(Object.keys(controls).filter(isHandlerKey).map(handler => [handler, (...args: unknown[]) => onEdit({ handler, args })])),
  };
};

export const applyStoredControlEdit = (controls: PromptBarControlsInput, { handler, args }: StoredControlEdit): void => {
  const target = Object.entries(controls).find(([key]) => key === handler)?.[1];
  if (typeof target === 'function') Reflect.apply(target, undefined, args);
};

const buildGoogleControls = ({ options: { aspectRatioSelection } }: NodeRecipe, onEdit: (edit: StoredControlEdit) => void): PromptBarControl[] => {
  const options = getNanoBananaAspectRatioOptionsForProvider(NANO_BANANA_PRO_EDIT_MODEL_ID, 'google');
  return [{
    id: 'fal-aspect-ratio-select', ariaLabel: { key: 'picker.aspectRatio' }, options, disabled: false,
    value: aspectRatioSelection ?? options[0].value, onChange: value => onEdit({ handler: ASPECT_RATIO_EDIT, args: [value] }),
  }];
};

const hasSavedSecondShot = ({ modelId, options }: NodeRecipe): boolean => (
  modelId === KLING_V3_VIDEO_MODEL_ID && options.klingV3MultiPromptEnabled === true
);

export const getExtraPromptFields = (recipe: NodeRecipe, controls: PromptBarControlsInput | null): { secondShot: boolean; negative: boolean } => ({
  secondShot: controls ? controls.isKlingV3VideoModel && controls.klingV3MultiPromptEnabled : hasSavedSecondShot(recipe),
  negative: getModelUiCapabilities(recipe.modelId).showNegativePrompt,
});

const getAssetMentions = ({ recipe: { modelId, options }, ids }: NodeControlsContext) => (
  modelId === SEEDANCE_2_VIDEO_MODEL_ID ? getVolcengineAssetMentions(
    getActiveVolcengineSettings(options.seedance2VolcengineModel, options.seedance2Variant ?? 'reference', options.seedanceArkSettings).assets,
    { image: ids.referenceImageIds?.length ?? 0, video: ids.referenceVideoIds?.length ?? 0, audio: ids.referenceAudioIds?.length ?? 0 },
  ) : undefined
);

const TOOL_MODE_CONTROL_ID = 'fal-nano-banana-3-mode-select';

const keepToolControls = (tool: ImageToolKind, { modelId }: NodeRecipe, controls: readonly PromptBarControl[]): readonly PromptBarControl[] => {
  if (isNanoBanana3Model(modelId)) return controls.filter(({ id }) => id !== TOOL_MODE_CONTROL_ID);
  return tool === 'layerize' ? [] : controls;
};

export const buildNodeModelControls = (
  context: NodeControlsContext,
  controlsInput: PromptBarControlsInput | null = buildStoredControlsInput(context),
  onEdit: (edit: StoredControlEdit) => void = ignoreEdit,
): readonly PromptBarControl[] => {
  if (context.recipe.provider === 'google') return buildGoogleControls(context.recipe, onEdit);
  const controls = controlsInput ? buildPromptBarModelControls(controlsInput, getAssetMentions(context)) ?? [] : [];
  return context.tool ? keepToolControls(context.tool, context.recipe, controls) : controls;
};
