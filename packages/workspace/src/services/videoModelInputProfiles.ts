import type { GenerationFalOptions, GenerationProviderId, Seedance2Variant, VideoModelInputProfile } from '../types';
import { getFlux3ModePolicy } from '../utils/flux3';
import {
  SEEDANCE_REFERENCE_AUDIO_LIMIT,
  SEEDANCE_REFERENCE_IMAGE_LIMIT,
  SEEDANCE_REFERENCE_VIDEO_LIMIT,
  getSeedance2VolcengineExtendReferenceLimits,
  getSeedance2VolcengineReferenceLimits,
} from '../utils/seedanceReferences';
import {
  SEEDANCE25_REFERENCE_AUDIO_LIMIT,
  SEEDANCE25_REFERENCE_IMAGE_LIMIT,
  SEEDANCE25_REFERENCE_VIDEO_LIMIT,
} from '../utils/seedance25References';
import { getHappyWanProvider, getHappyWanReferenceLimits, isHappyWanVideoModel } from './happyWanConfig';
import { isKlingV4VideoModel } from './klingV4Config';
import { isKlingV45VideoModel } from './klingV45Config';
import {
  MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
  MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
  MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT,
  isMuseVideo2Model,
} from './museVideo2Config';
import {
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  INFINITALK_VIDEO_MODEL_ID,
  JIMENG_MULTIFRAME_MAX_IMAGES,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  KLING_V3_CONTROL_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  SCAIL_VIDEO_MODEL_ID,
  SEEDANCE_15_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  getMaxReferenceImages,
  getProviderSafeSeedance2Variant,
  isKlingO3VideoModelId,
} from './modelConfig';

const SEEDANCE_2_INPUT_PROFILE: VideoModelInputProfile = {
  id: 'seedance-2-reference',
  defaultImageRole: 'reference',
  defaultVideoRole: 'reference',
  defaultAudioRole: 'reference',
  shiftImageRole: 'reference',
  altImageRole: null,
  supportedMediaTypes: ['image', 'video', 'audio'],
  maxImages: SEEDANCE_REFERENCE_IMAGE_LIMIT,
  maxVideos: SEEDANCE_REFERENCE_VIDEO_LIMIT,
  maxAudios: SEEDANCE_REFERENCE_AUDIO_LIMIT,
  maxElements: 0,
};

const SEEDANCE_2_EXTEND_INPUT_PROFILE: VideoModelInputProfile = {
  ...SEEDANCE_2_INPUT_PROFILE,
  id: 'seedance-2-extend',
  defaultImageRole: null,
  defaultAudioRole: null,
  shiftImageRole: null,
  supportedMediaTypes: ['video'],
  maxImages: 0,
  maxAudios: 0,
};

const SEEDANCE_25_INPUT_PROFILE: VideoModelInputProfile = {
  ...SEEDANCE_2_INPUT_PROFILE,
  id: 'seedance-2.5-reference',
  maxImages: SEEDANCE25_REFERENCE_IMAGE_LIMIT,
  maxVideos: SEEDANCE25_REFERENCE_VIDEO_LIMIT,
  maxAudios: SEEDANCE25_REFERENCE_AUDIO_LIMIT,
};

const JIMENG_VIDEO_MODEL_IDS: readonly string[] = [JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, JIMENG_SEEDANCE_25_VIDEO_MODEL_ID, JIMENG_MULTIFRAME_VIDEO_MODEL_ID];

export const isJimengVideoModel = (modelId: string): boolean => JIMENG_VIDEO_MODEL_IDS.includes(modelId);

export const getVideoModelProvider = (modelId: string): GenerationProviderId => {
  if (modelId === SEEDANCE_2_VIDEO_MODEL_ID) return 'volcengine';
  return isJimengVideoModel(modelId) ? 'jimeng' : getHappyWanProvider(modelId);
};

const imageOnlyProfile = (
  id: string,
  options: Partial<VideoModelInputProfile> = {},
): VideoModelInputProfile => ({
  id,
  defaultImageRole: 'primary',
  defaultVideoRole: null,
  defaultAudioRole: null,
  shiftImageRole: null,
  altImageRole: null,
  supportedMediaTypes: ['image'],
  maxImages: 1,
  maxVideos: 0,
  maxAudios: 0,
  maxElements: 0,
  supportsTextOnly: false,
  ...options,
});

export const getVideoModelInputProfile = (
  modelId: string | undefined,
  variant?: Seedance2Variant,
  falOptions?: GenerationFalOptions,
): VideoModelInputProfile => {
  const resolvedModelId = modelId ?? SEEDANCE_2_VIDEO_MODEL_ID;

  if (isHappyWanVideoModel(resolvedModelId)) {
    const limits = getHappyWanReferenceLimits('generate');
    return imageOnlyProfile(resolvedModelId, {
      defaultImageRole: 'primary',
      shiftImageRole: 'tail',
      altImageRole: 'reference',
      defaultVideoRole: 'sourceVideo',
      defaultAudioRole: 'reference',
      videoReferencesAfterSource: true,
      supportedMediaTypes: ['image', 'video', 'audio'],
      maxImages: limits.images,
      maxVideos: limits.videos,
      maxAudios: limits.audios,
      supportsTextOnly: true,
    });
  }

  if (isKlingV45VideoModel(resolvedModelId)) {
    return imageOnlyProfile(resolvedModelId, {
      shiftImageRole: 'tail',
      maxImages: 2,
      supportsTextOnly: true,
    });
  }

  if (isKlingV4VideoModel(resolvedModelId)) {
    const isEditMode = falOptions?.klingV4Variant === 'edit';
    return imageOnlyProfile(resolvedModelId, {
      defaultImageRole: 'reference',
      defaultVideoRole: isEditMode ? 'sourceVideo' : 'reference',
      shiftImageRole: 'reference',
      supportedMediaTypes: ['image', 'video'],
      maxImages: 10,
      maxVideos: isEditMode ? 1 : 5,
      supportsTextOnly: !isEditMode,
    });
  }

  if (isMuseVideo2Model(resolvedModelId)) {
    const isContinueMode = falOptions?.museVideo2Variant === 'continue';
    return imageOnlyProfile(resolvedModelId, {
      defaultImageRole: 'reference',
      defaultVideoRole: isContinueMode ? 'sourceVideo' : 'reference',
      defaultAudioRole: 'reference',
      shiftImageRole: 'reference',
      supportedMediaTypes: ['image', 'video', 'audio'],
      maxImages: MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
      maxVideos: isContinueMode ? 1 : MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT,
      maxAudios: MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
      supportsTextOnly: !isContinueMode,
    });
  }

  if (resolvedModelId === FLUX_3_VIDEO_MODEL_ID) {
    const policy = getFlux3ModePolicy(falOptions?.flux3Variant ?? 'smart');
    return imageOnlyProfile(resolvedModelId, {
      defaultImageRole: policy.defaultImageRole,
      defaultVideoRole: policy.defaultVideoRole,
      shiftImageRole: policy.shiftImageRole,
      supportedMediaTypes: policy.inputKind === 'source-video' ? ['video'] : ['image'],
      maxImages: policy.maxImages,
      maxVideos: policy.maxVideos,
      supportsTextOnly: policy.supportsTextOnly,
    });
  }

  if (resolvedModelId === SEEDANCE_2_VIDEO_MODEL_ID || resolvedModelId === FAL_SEEDANCE_2_VIDEO_MODEL_ID) {
    const safeVariant = variant ? getProviderSafeSeedance2Variant(resolvedModelId, variant) : variant;
    const limits = getSeedance2VolcengineReferenceLimits(resolvedModelId === SEEDANCE_2_VIDEO_MODEL_ID ? falOptions?.seedance2VolcengineModel ?? 'standard' : undefined);
    const referenceProfile = { ...SEEDANCE_2_INPUT_PROFILE, maxImages: limits.images, maxVideos: limits.videos, maxAudios: limits.audios };
    if (safeVariant === 'smart') {
      return imageOnlyProfile(resolvedModelId, { shiftImageRole: 'tail', maxImages: 2, supportsTextOnly: resolvedModelId === FAL_SEEDANCE_2_VIDEO_MODEL_ID });
    }
    if (safeVariant === 'edit') {
      return { ...referenceProfile, id: resolvedModelId };
    }
    if (safeVariant === 'extend') {
      const limits = getSeedance2VolcengineExtendReferenceLimits(falOptions?.seedance2VolcengineModel);
      return {
        ...SEEDANCE_2_EXTEND_INPUT_PROFILE,
        id: resolvedModelId,
        defaultImageRole: limits.images ? 'reference' : null,
        shiftImageRole: limits.images ? 'reference' : null,
        supportedMediaTypes: limits.images ? ['image', 'video'] : ['video'],
        maxImages: limits.images,
        maxVideos: limits.videos,
      };
    }
    return { ...referenceProfile, id: resolvedModelId };
  }

  if (resolvedModelId === FAL_SEEDANCE_25_VIDEO_MODEL_ID || resolvedModelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID) {
    if (falOptions?.seedance25Variant === 'smart') {
      return imageOnlyProfile(resolvedModelId, { shiftImageRole: 'tail', maxImages: 2, supportsTextOnly: true });
    }
    return { ...SEEDANCE_25_INPUT_PROFILE, id: resolvedModelId };
  }

  if (resolvedModelId === MINIMAX_H3_VIDEO_MODEL_ID) {
    if (falOptions?.miniMaxH3Variant === 'standard') {
      return imageOnlyProfile(resolvedModelId, { shiftImageRole: 'tail', maxImages: 2, supportsTextOnly: true });
    }
    return { ...SEEDANCE_2_INPUT_PROFILE, id: resolvedModelId };
  }

  if (resolvedModelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID) {
    if (variant === 'smart') {
      return imageOnlyProfile(resolvedModelId, { shiftImageRole: 'tail', maxImages: 2, supportsTextOnly: true });
    }
    return { ...SEEDANCE_2_INPUT_PROFILE, id: resolvedModelId };
  }

  if (resolvedModelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID) {
    return imageOnlyProfile(resolvedModelId, {
      defaultImageRole: 'reference',
      shiftImageRole: 'reference',
      maxImages: JIMENG_MULTIFRAME_MAX_IMAGES,
      supportsTextOnly: false,
    });
  }

  if (isKlingO3VideoModelId(resolvedModelId)) {
    const isEditMode = falOptions?.klingO3Variant === 'edit';
    return imageOnlyProfile(resolvedModelId, {
      defaultImageRole: isEditMode ? 'reference' : 'primary',
      defaultVideoRole: isEditMode ? 'sourceVideo' : null,
      shiftImageRole: 'reference',
      altImageRole: 'element',
      supportedMediaTypes: ['image', 'video'],
      maxImages: getMaxReferenceImages(resolvedModelId),
      maxVideos: 1,
      maxElements: getMaxReferenceImages(resolvedModelId),
    });
  }

  if (resolvedModelId === WAN_27_VIDEO_MODEL_ID) {
    const wanVariant = falOptions?.wan27VideoVariant === 'reference'
      ? 'reference'
      : falOptions?.wan27VideoVariant === 'edit'
        ? 'edit'
        : 'smart';
    if (wanVariant === 'reference') {
      return imageOnlyProfile(resolvedModelId, {
        defaultImageRole: 'reference',
        defaultVideoRole: 'reference',
        supportedMediaTypes: ['image', 'video'],
        maxImages: 20,
        maxVideos: 20,
        supportsTextOnly: false,
      });
    }
    if (wanVariant === 'edit') {
      return imageOnlyProfile(resolvedModelId, {
        defaultImageRole: 'reference',
        defaultVideoRole: 'sourceVideo',
        supportedMediaTypes: ['image', 'video'],
        maxImages: 1,
        maxVideos: 1,
      });
    }
    return imageOnlyProfile(resolvedModelId, {
      defaultAudioRole: 'sourceAudio',
      shiftImageRole: 'tail',
      supportedMediaTypes: ['image', 'audio'],
      maxImages: 2,
      maxAudios: 1,
      supportsTextOnly: true,
    });
  }

  if (resolvedModelId === VEO_31_IMAGE_TO_VIDEO_MODEL_ID) {
    const isExtendMode = falOptions?.veo31Variant === 'extend';
    return imageOnlyProfile(resolvedModelId, {
      defaultVideoRole: isExtendMode ? 'sourceVideo' : null,
      shiftImageRole: isExtendMode ? null : 'tail',
      supportedMediaTypes: isExtendMode ? ['video'] : ['image'],
      maxImages: isExtendMode ? 0 : 2,
      maxVideos: isExtendMode ? 1 : 0,
    });
  }

  if (resolvedModelId === KLING_V3_VIDEO_MODEL_ID || resolvedModelId === KLING_VIDEO_MODEL_ID || resolvedModelId === SEEDANCE_15_VIDEO_MODEL_ID) {
    return imageOnlyProfile(resolvedModelId, {
      shiftImageRole: 'tail',
      maxImages: 2,
      supportsTextOnly: resolvedModelId === KLING_V3_VIDEO_MODEL_ID,
    });
  }

  if (resolvedModelId === GROK_IMAGINE_VIDEO_MODEL_ID) {
    return imageOnlyProfile(resolvedModelId);
  }

  if (resolvedModelId === WAN_ANIMATE_MODEL_ID || resolvedModelId === SCAIL_VIDEO_MODEL_ID || resolvedModelId === KLING_V3_CONTROL_VIDEO_MODEL_ID) {
    return imageOnlyProfile(resolvedModelId, {
      defaultVideoRole: 'sourceVideo',
      supportedMediaTypes: ['image', 'video'],
      maxVideos: 1,
    });
  }

  if (resolvedModelId === SYNC_LIPSYNC_MODEL_ID || resolvedModelId === HEYGEN_V3_LIPSYNC_MODEL_ID || resolvedModelId === INFINITALK_VIDEO_MODEL_ID) {
    return {
      id: resolvedModelId,
      defaultImageRole: null,
      defaultVideoRole: 'sourceVideo',
      defaultAudioRole: 'sourceAudio',
      shiftImageRole: null,
      altImageRole: null,
      supportedMediaTypes: ['video', 'audio'],
      maxImages: 0,
      maxVideos: 1,
      maxAudios: 1,
      maxElements: 0,
    };
  }

  return imageOnlyProfile(resolvedModelId, { supportsTextOnly: true });
};
