import { buildElementOrderLabels, buildReferenceOrderLabels } from '../../hooks/useKlingReferenceHelpers';
import { getReferenceLabelRules } from '../../hooks/useCanvasReferenceLabels';
import { buildPromptMentions } from '../../hooks/useKlingPromptMentions';
import { buildFlux3RunPlan } from '../../utils/flux3';
import { FLUX_3_VIDEO_MODEL_ID, KLING_O3_VIDEO_MODEL_IDS, SEEDANCE_2_VIDEO_MODEL_ID, isKlingV4VideoModel, isKlingV45VideoModel, isMuseVideo2Model, normalizeFalModelId } from '../modelConfig';
import { getActiveVolcengineSettings, getVolcengineAssetMentions } from '../volcengineSettings';
import { getRegions, supportsDrawing } from './drawings';
import { getRecipeCapabilities } from './nodeCapabilities';
import type { NodeRunInputIds } from './runRules';
import type { NodeRecipe } from './types';

const NO_MENTIONS: string[] = [];
const KLING_O3_MODEL_IDS: ReadonlySet<string> = new Set(KLING_O3_VIDEO_MODEL_IDS);

const listFluxVideoMentions = ({ options }: NodeRecipe, prompt: string, ids: NodeRunInputIds): string[] => buildFlux3RunPlan({
  prompt,
  variant: options.flux3Variant ?? 'smart',
  duration: options.flux3Duration ?? 'auto',
  primaryImageId: ids.primaryImageId,
  lastFrameImageId: ids.videoLastFrameImageId,
  referenceImageIds: ids.referenceImageIds,
  sourceVideoId: ids.sourceVideoId,
  keyframeTimings: options.flux3KeyframeTimings ?? [],
}).mentionOptions;

const getReferenceImageIds = (ids: NodeRunInputIds, isMultimodal: boolean): string[] => (
  isMultimodal && ids.primaryImageId ? [...new Set([ids.primaryImageId, ...ids.referenceImageIds])] : ids.referenceImageIds
);

const listAssetMentions = ({ modelId, options }: NodeRecipe, counts: { image: number; video: number; audio: number }): string[] => {
  if (modelId !== SEEDANCE_2_VIDEO_MODEL_ID) return NO_MENTIONS;
  const { assets } = getActiveVolcengineSettings(options.seedance2VolcengineModel, options.seedance2Variant ?? 'reference', options.seedanceArkSettings);
  return getVolcengineAssetMentions(assets, counts).map(({ mention }) => mention);
};

export const listMentionOptions = (recipe: NodeRecipe, prompt: string, ids: NodeRunInputIds): string[] => {
  const { klingSuggestionsEnabled, selection } = getRecipeCapabilities(recipe, { prompt, ids });
  if (!klingSuggestionsEnabled) return NO_MENTIONS;
  const modelId = normalizeFalModelId(recipe.modelId) ?? recipe.modelId;
  if (modelId === FLUX_3_VIDEO_MODEL_ID) return listFluxVideoMentions(recipe, prompt, ids);
  const isMultimodal = selection.multimodalReferenceMode;
  const isKlingO3 = KLING_O3_MODEL_IDS.has(modelId);
  const isFluxImage = supportsDrawing(recipe, 'regions');
  const { referenceVideoIds, referenceAudioIds, elementImageIds, primaryImageId, sourceVideoId, videoLastFrameImageId } = ids;
  const referenceImageIds = getReferenceImageIds(ids, isMultimodal && !isMuseVideo2Model(modelId));
  const rules = getReferenceLabelRules(selection, { suggestionsEnabled: true, labelElements: isKlingO3 });
  const { klingPromptMentions } = buildPromptMentions({
    isKlingO3VideoModel: isKlingO3,
    isKlingO3EditMode: isKlingO3 && selection.klingO3VideoInputMode,
    isKlingV4VideoModel: isKlingV4VideoModel(modelId),
    isKlingV45VideoModel: isKlingV45VideoModel(modelId),
    isMuseVideo2Model: isMuseVideo2Model(modelId),
    isMultimodalReferenceMode: isMultimodal,
    isFlux3ImageModel: isFluxImage,
    referenceOrderLabels: buildReferenceOrderLabels({
      ...rules, primaryImageId, primaryImageMediaType: primaryImageId ? 'image' : null,
      referenceImageIds, referenceVideoIds, referenceAudioIds, sourceVideoId, tailImageId: videoLastFrameImageId,
    }),
    elementOrderLabels: buildElementOrderLabels({ labelElements: rules.labelElements, elementImageIds }),
    referenceImageIds,
    hasSingleImageSelected: Boolean(primaryImageId ?? sourceVideoId),
    primarySelectionMediaType: sourceVideoId ? 'video' : primaryImageId ? 'image' : null,
  });
  return [
    ...klingPromptMentions,
    ...listAssetMentions(recipe, { image: referenceImageIds.length, video: referenceVideoIds.length, audio: referenceAudioIds.length }),
    ...(isFluxImage ? getRegions(recipe).map(({ label }) => `@${label}`) : []),
  ];
};
