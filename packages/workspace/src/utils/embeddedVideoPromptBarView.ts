import type { Translate } from '../../../localization/index.mjs';
import { englishMessage } from '../localization/uiMessage';
import type { CanvasImage, CanvasVideoPromptBar, GenerationInputs, VideoPromptAreaMembership } from '../types';
import {
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  INFINITALK_VIDEO_MODEL_ID,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  getFalModelLabel,
  getProviderSafeSeedance2Variant,
  isRemovedHailuoModelId,
  isRemovedOneToAllAnimateModelId,
  isSeedance2DurationSelectionValue,
  normalizeJimengSeedance25AspectRatio,
  normalizeJimengSeedance25Duration,
} from '../services/modelConfig';
import { isHappyWanVideoModel, resolveEmbeddedHappyWanSettings } from '../services/happyWanConfig';
import { getActiveVolcengineSettings, getVolcengineAssetCounts, getVolcengineAssetMentions } from '../services/volcengineSettings';
import { getSeedanceVideoPickerModelId, resolveSeedanceVideoPickerSelection } from '../services/seedanceVideoPicker';
import { buildEmbeddedFlux3PromptState } from './embeddedFlux3';
import { buildEmbeddedVideoGenerationOverrides, getEmbeddedVideoPromptBarModelId } from './videoPromptAreas';
import {
  applyEmbeddedSeedanceModel,
  buildEmbeddedVideoGenerationProviderInput,
  getEmbeddedSeedanceModel,
  getJimengSafeSeedance2Resolution,
  isEmbeddedSeedanceEditMode,
  isEmbeddedSeedanceReferenceMode,
} from './embeddedVideoRouting';
import { getJimengMultiframeDisabledReason } from './jimengMultiframe';

export const normalizeEmbeddedPromptBarForModel = (bar: CanvasVideoPromptBar, modelId: string): CanvasVideoPromptBar => {
  const seedance = resolveSeedanceVideoPickerSelection(modelId, getEmbeddedSeedanceModel(bar));
  if (seedance) return applyEmbeddedSeedanceModel({ ...bar, modelId: seedance.modelId }, seedance.model);
  if (modelId === FAL_SEEDANCE_25_VIDEO_MODEL_ID) {
    return {
      ...bar,
      modelId,
      falOptions: {
        ...(bar.falOptions ?? {}),
        seedance25Variant: bar.falOptions?.seedance25Variant ?? 'reference',
        seedance25AspectRatio: bar.falOptions?.seedance25AspectRatio ?? 'adaptive',
        seedance25Resolution: bar.falOptions?.seedance25Resolution ?? '720p',
        seedance25Duration: bar.falOptions?.seedance25Duration ?? 'auto',
        seedance25GenerateAudio: bar.falOptions?.seedance25GenerateAudio ?? true,
      },
    };
  }
  if (modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID) {
    return {
      ...bar,
      modelId,
      falOptions: {
        ...(bar.falOptions ?? {}),
        seedance25Variant: bar.falOptions?.seedance25Variant ?? 'reference',
        seedance25AspectRatio: normalizeJimengSeedance25AspectRatio(bar.falOptions?.seedance25AspectRatio ?? '16:9'),
        seedance25Resolution: bar.falOptions?.seedance25Resolution ?? '720p',
        seedance25Duration: normalizeJimengSeedance25Duration(bar.falOptions?.seedance25Duration ?? '5'),
        seedance25GenerateAudio: false,
      },
    };
  }
  if (modelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID) {
    return {
      ...bar,
      modelId,
      falOptions: {
        ...(bar.falOptions ?? {}),
        multiframeDuration: bar.falOptions?.multiframeDuration ?? '3',
        multiframeResolution: bar.falOptions?.multiframeResolution ?? '720p',
      },
    };
  }
  if (modelId !== FAL_SEEDANCE_2_VIDEO_MODEL_ID && modelId !== JIMENG_SEEDANCE_2_VIDEO_MODEL_ID) {
    return { ...bar, modelId };
  }
  const seedance2Variant = getProviderSafeSeedance2Variant(modelId, bar.seedance2Variant);
  const seedance2Duration = isSeedance2DurationSelectionValue(bar.seedance2Duration) ? bar.seedance2Duration : '5';
  const falSeedance2Resolution = bar.seedance2Resolution === '4k'
    ? '1080p'
    : bar.seedance2Resolution;
  if (modelId === FAL_SEEDANCE_2_VIDEO_MODEL_ID) {
    return {
      ...bar,
      modelId,
      seedance2Variant,
      seedance2Resolution: falSeedance2Resolution,
      seedance2Duration,
      falOptions: bar.falOptions ? { ...bar.falOptions, seedance2Variant, seedance2Resolution: falSeedance2Resolution, seedance2Duration } : bar.falOptions,
    };
  }
  const modelVersion = bar.seedance2JimengModelVersion ?? bar.falOptions?.seedance2JimengModelVersion ?? 'seedance2.0fast';
  const seedance2AspectRatio = bar.seedance2AspectRatio === 'adaptive' ? '16:9' : bar.seedance2AspectRatio;
  const seedance2Resolution = getJimengSafeSeedance2Resolution(bar.seedance2Resolution, modelVersion);
  return {
    ...bar,
    modelId,
    seedance2Variant,
    seedance2JimengModelVersion: modelVersion,
    seedance2AspectRatio,
    seedance2Resolution,
    seedance2Duration,
    falOptions: bar.falOptions
      ? { ...bar.falOptions, seedance2Variant, seedance2JimengModelVersion: modelVersion, seedance2AspectRatio, seedance2Resolution, seedance2Duration }
      : bar.falOptions,
  };
};

export const getUnavailableVideoModelOption = (modelId: string, t: Translate) => {
  const model = modelId === INFINITALK_VIDEO_MODEL_ID || modelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID
    ? getFalModelLabel(modelId)
    : isRemovedOneToAllAnimateModelId(modelId) ? '1-to-All Animate'
      : isRemovedHailuoModelId(modelId) ? 'Hailuo 2.3' : null;
  return model ? { value: modelId, label: t('prompt.unavailableModel', { model }), disabled: true } : null;
};

export const describeEmbeddedVideoPromptBar = (
  bar: CanvasVideoPromptBar,
  barMembership: VideoPromptAreaMembership | null | undefined,
  images: readonly CanvasImage[],
  t: Translate = englishMessage,
) => {
  const selectedEmbeddedModelId = bar.modelId ?? SEEDANCE_2_VIDEO_MODEL_ID;
  const selectedSeedanceModel = getEmbeddedSeedanceModel(bar);
  const selectedPickerId = getSeedanceVideoPickerModelId(selectedEmbeddedModelId, selectedSeedanceModel);
  const removedEmbeddedModelOption = getUnavailableVideoModelOption(selectedEmbeddedModelId, t);
  const arkAssets = selectedEmbeddedModelId === SEEDANCE_2_VIDEO_MODEL_ID
    ? getActiveVolcengineSettings(selectedSeedanceModel, bar.seedance2Variant, bar.seedanceArkSettings ?? bar.falOptions?.seedanceArkSettings).assets
    : undefined;
  const arkAssetCounts = getVolcengineAssetCounts(arkAssets);
  const arkAssetMentions = getVolcengineAssetMentions(arkAssets, {
    image: barMembership?.acceptedImageIds.length ?? 0,
    video: barMembership?.acceptedVideoIds.length ?? 0,
    audio: barMembership?.acceptedAudioIds.length ?? 0,
  });
  const usableEmbeddedMediaCount = barMembership
    ? Number(Boolean(barMembership.primaryImageId))
      + barMembership.acceptedImageIds.length
      + barMembership.acceptedVideoIds.length
      + barMembership.acceptedAudioIds.length
      + (barMembership.elementImageIds?.length ?? 0)
      + Number(Boolean(barMembership.tailImageId))
      + Number(Boolean(barMembership.sourceVideoId))
      + Number(Boolean(barMembership.sourceAudioId))
    : 0;
  const happyWanAction = isHappyWanVideoModel(bar.modelId)
    ? resolveEmbeddedHappyWanSettings(bar, Boolean(barMembership?.sourceVideoId)).action : undefined;
  const rawEmbeddedMedia = barMembership
    ? barMembership.orderedMediaIds
      .map(mediaId => images.find(image => image.id === mediaId))
      .filter((media): media is CanvasImage => media !== undefined)
    : [];
  const rawEmbeddedMediaCount = rawEmbeddedMedia.length;
  const rawEmbeddedStillImageCount = rawEmbeddedMedia.filter(media => media.mediaType === 'image').length;
  const isKlingV3EmbeddedModel = selectedEmbeddedModelId === KLING_V3_VIDEO_MODEL_ID;
  const showEmbeddedNegativePrompt = isKlingV3EmbeddedModel
    || selectedEmbeddedModelId.includes('/wan/v2.7')
    || selectedEmbeddedModelId.includes('/veo3.1')
    || selectedEmbeddedModelId.includes('/kling-video/v2.5-turbo');
  const jimengMultiframeDisabledReason = selectedEmbeddedModelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID && barMembership
    ? getJimengMultiframeDisabledReason(
      bar.prompt,
      rawEmbeddedMediaCount,
      rawEmbeddedStillImageCount,
    )
    : null;
  return {
    selectedEmbeddedModelId,
    selectedSeedanceModel,
    selectedPickerId,
    removedEmbeddedModelOption,
    arkAssetCounts,
    arkAssetMentions,
    usableEmbeddedMediaCount,
    happyWanAction,
    isKlingV3EmbeddedModel,
    showEmbeddedNegativePrompt,
    jimengMultiframeDisabledReason,
  };
};

export const isEmbeddedVideoPromptBarSubmitBlocked = (
  bar: CanvasVideoPromptBar,
  barMembership: VideoPromptAreaMembership | null | undefined,
  images: readonly CanvasImage[],
  videoPromptBarSubmitError: string | null,
): boolean => {
  const {
    removedEmbeddedModelOption, jimengMultiframeDisabledReason, selectedEmbeddedModelId, arkAssetCounts,
    usableEmbeddedMediaCount, arkAssetMentions, isKlingV3EmbeddedModel,
  } = describeEmbeddedVideoPromptBar(bar, barMembership, images);
  return Boolean(removedEmbeddedModelOption) || !barMembership || videoPromptBarSubmitError !== null || jimengMultiframeDisabledReason !== null || (
    isEmbeddedSeedanceEditMode(bar, selectedEmbeddedModelId)
      ? barMembership.acceptedVideoIds.length + arkAssetCounts.video === 0
      : isEmbeddedSeedanceReferenceMode(bar, selectedEmbeddedModelId) && usableEmbeddedMediaCount + arkAssetMentions.length === 0
  ) || (
    selectedEmbeddedModelId === MINIMAX_H3_VIDEO_MODEL_ID
      && (bar.falOptions?.miniMaxH3Variant ?? 'reference') === 'reference'
      && usableEmbeddedMediaCount === 0
  ) || (
    isKlingV3EmbeddedModel
      && Boolean(bar.klingV3MultiPromptEnabled)
      && (!bar.prompt.trim() || !bar.klingV3MultiPrompt?.trim())
  );
};

export const buildEmbeddedVideoRunInputs = (bar: CanvasVideoPromptBar, membership: VideoPromptAreaMembership): GenerationInputs | null => {
  const targetModelId = getEmbeddedVideoPromptBarModelId(bar.modelId);
  const isFlux3 = targetModelId === FLUX_3_VIDEO_MODEL_ID;
  const flux3State = buildEmbeddedFlux3PromptState(bar, membership);
  if (isFlux3 && flux3State.runPlan.error) return null;
  const generationOverrides = isFlux3 ? flux3State.generationOverrides : buildEmbeddedVideoGenerationOverrides(membership);
  const baseProviderInput = buildEmbeddedVideoGenerationProviderInput(bar, targetModelId, Boolean(generationOverrides.primaryImageId), generationOverrides.sourceVideoId);
  const providerInput = isFlux3 && baseProviderInput.falOptions
    ? { ...baseProviderInput, falOptions: { ...baseProviderInput.falOptions, flux3KeyframeTimings: flux3State.runPlan.keyframeTimings } }
    : baseProviderInput;
  return {
    kind: 'video',
    prompt: bar.prompt,
    ...providerInput,
    modelId: targetModelId,
    modelMode: 'video',
    ...generationOverrides,
  };
};
