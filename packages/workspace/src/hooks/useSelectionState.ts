import { getSeedance2VolcengineModelCapabilities } from '../services/volcengineModels';
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  DEFAULT_MAX_REFERENCE_IMAGES,
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  getMaxReferenceImages,
  getProviderSafeSeedance2Variant,
  INFINITALK_VIDEO_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  SCAIL_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  SEEDANCE_15_VIDEO_MODEL_ID,
  isKlingO3VideoModelId,
} from '../services/modelConfig';
import { Tool, type ApiProviderId, type CanvasImage } from '../types';
import { getModelReferenceCapabilities } from '../services/modelReferenceCapabilities';
import type { UseFalSettingsResult } from './useFalSettings';
import {
  getSeedance2VolcengineExtendReferenceLimits,
  getSeedance2VolcengineReferenceLimits,
  limitEffectiveSeedanceReferenceIds,
} from '../utils/seedanceReferences';
import {
  SEEDANCE25_REFERENCE_AUDIO_LIMIT,
  SEEDANCE25_REFERENCE_IMAGE_LIMIT,
  SEEDANCE25_REFERENCE_TOTAL_FILE_LIMIT,
  SEEDANCE25_REFERENCE_VIDEO_LIMIT,
} from '../utils/seedance25References';
import { getFlux3ModePolicy } from '../utils/flux3';
import type { VideoFrameRole } from '../utils/videoFrameRoles';
import { useLocale } from '../localization/LocaleProvider';
import { getHappyWanReferenceLimits, isHappyWanVideoModel } from '../services/happyWanConfig';
import { isNanoBanana3Model, type NanoBanana3Settings } from '../services/nanoBanana3Config';
import { isKlingV4VideoModel, KLING_V4_REFERENCE_IMAGE_LIMIT, KLING_V4_REFERENCE_VIDEO_LIMIT, KLING_V4_REFERENCE_TOTAL_LIMIT } from '../services/klingV4Config';
import { isKlingV45VideoModel } from '../services/klingV45Config';
import {
  MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
  MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
  MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT,
  isMuseVideo2Model,
} from '../services/museVideo2Config';

type SelectionFalSettings = Pick<
  UseFalSettingsResult,
  | 'falModelId'
  | 'falModelMode'
  | 'falVideoModelId'
  | 'klingVariant'
  | 'klingO3Variant'
  | 'isKlingProVideoSelection'
  | 'isKlingO3VideoModel'
  | 'isKlingV3ControlVideoModel'
  | 'isKlingO3EditMode'
  | 'isLipsyncVideoModel'
  | 'isHeygenV3LipsyncVideoModel'
  | 'isWan27VideoModel'
  | 'isSeedance15VideoModel'
  | 'isSeedance2VideoModel'
  | 'seedance2Variant'
  | 'isVeo31VideoModel'
  | 'veo31Variant'
> & {
  isFlux3VideoModel?: UseFalSettingsResult['isFlux3VideoModel'];
  flux3Variant?: UseFalSettingsResult['flux3Variant'];
  wan27VideoVariant?: UseFalSettingsResult['wan27VideoVariant']; // Missing values fall back to Smart.
  isKlingV3VideoModel?: UseFalSettingsResult['isKlingV3VideoModel']; // Older test stubs and snapshots do not carry this flag.
  isMiniMaxH3VideoModel?: UseFalSettingsResult['isMiniMaxH3VideoModel']; // Older test stubs predate H3.
  miniMaxH3Variant?: UseFalSettingsResult['miniMaxH3Variant']; // Missing H3 state defaults to Reference elsewhere.
  klingV4Variant?: 'generate' | 'edit';
  museVideo2Variant?: 'generate' | 'continue';
  isSeedance25VideoModel?: UseFalSettingsResult['isSeedance25VideoModel']; // Seedance 2.5 is optional for older test stubs.
  seedance25Variant?: UseFalSettingsResult['seedance25Variant']; // Missing 2.5 state defaults to Reference elsewhere.
  seedance2VolcengineModel?: UseFalSettingsResult['seedance2VolcengineModel'];
  nanoBanana3?: NanoBanana3Settings;
};

type SelectionOptions = {
  images: CanvasImage[];
  apiProvider: ApiProviderId;
  fal: SelectionFalSettings;
  tool?: Tool;
  onError: (message: string) => void;
  onReferenceLimit: (maxReferenceImages: number) => void;
};

export type SelectionStateResult = {
  selectedImageIds: string[];
  referenceImageIds: string[];
  referenceVideoIds: string[];
  referenceAudioIds: string[];
  seedanceReferenceOrderIds: string[];
  elementImageIds: string[];
  videoLastFrameImageId: string | null;
  sourceVideoId: string | null;
  sourceAudioId: string | null;
  primaryImageId: string | null;
  primaryImage: CanvasImage | null;
  primarySelectionMediaType: CanvasImage['mediaType'] | null;
  activePrimaryImage: (CanvasImage & { element: HTMLImageElement }) | null;
  hasSingleImageSelected: boolean;
  setSelectedImageIds: Dispatch<SetStateAction<string[]>>;
  setReferenceImageIds: Dispatch<SetStateAction<string[]>>;
  setReferenceVideoIds: Dispatch<SetStateAction<string[]>>;
  setReferenceAudioIds: Dispatch<SetStateAction<string[]>>;
  setSeedanceReferenceOrderIds: Dispatch<SetStateAction<string[]>>;
  setElementImageIds: Dispatch<SetStateAction<string[]>>;
  setVideoLastFrameImageId: Dispatch<SetStateAction<string | null>>;
  setSourceVideoId: Dispatch<SetStateAction<string | null>>;
  setSourceAudioId: Dispatch<SetStateAction<string | null>>;
  handleImageSelection: (imageId: string | null, options?: { multi?: boolean; reference?: boolean; lastFrame?: boolean; element?: boolean }) => void;
  replaceCanvasSelection: (imageIds: string[]) => void;
};

const isImageCanvasMedia = (img: CanvasImage | null | undefined): img is CanvasImage & { element: HTMLImageElement } =>
  !!img && img.mediaType === 'image';

const WAN_27_REFERENCE_IMAGE_LIMIT = 20; // Wan reference accepts multiple images.
const WAN_27_REFERENCE_VIDEO_LIMIT = 20; // Wan reference accepts multiple videos.
const WAN_27_EDIT_IMAGE_LIMIT = 1; // Wan edit accepts one optional reference image.
const NO_REFERENCE_LIMIT = 0; // Non-reference modes should not keep video/audio refs.

export const useSelectionState = (options: SelectionOptions): SelectionStateResult & {
  assignVideoFrame: (role: VideoFrameRole, image: CanvasImage, videoId: string) => string[] | null;
  removeVideoFrame: (role: VideoFrameRole, id: string) => boolean;
} => {
  const { images, apiProvider, fal, tool = Tool.SELECTION, onError, onReferenceLimit } = options;
  const {
    falModelId,
    falModelMode,
    falVideoModelId,
    klingVariant,
    klingO3Variant,
    isKlingProVideoSelection,
    isKlingV3VideoModel = false,
    isKlingO3VideoModel,
    isKlingV3ControlVideoModel,
    isKlingO3EditMode,
    isLipsyncVideoModel,
    isHeygenV3LipsyncVideoModel,
    isWan27VideoModel,
    isMiniMaxH3VideoModel,
    miniMaxH3Variant,
    klingV4Variant = 'generate',
    museVideo2Variant = 'generate',
    isFlux3VideoModel = false,
    flux3Variant = 'smart',
    wan27VideoVariant,
    isSeedance15VideoModel,
    isSeedance2VideoModel,
    seedance2Variant,
    isSeedance25VideoModel = false,
    seedance25Variant = 'reference',
    seedance2VolcengineModel = 'standard',
    isVeo31VideoModel,
    veo31Variant,
    nanoBanana3,
  } = fal;
  const isFalProvider = apiProvider === 'fal'; // Fal-only caps should not affect Google selection.
  const { t } = useLocale();
  const isHappyWan = isFalProvider && falModelMode === 'video' && isHappyWanVideoModel(falVideoModelId);
  const isNanoBanana3CreateMode = isFalProvider && falModelMode === 'image' && isNanoBanana3Model(falModelId) && (nanoBanana3?.mode ?? 'create') === 'create';
  const isKlingV4 = isFalProvider && falModelMode === 'video' && isKlingV4VideoModel(falVideoModelId);
  const isKlingV45Mode = isFalProvider && falModelMode === 'video' && isKlingV45VideoModel(falVideoModelId);
  const isKlingV4GenerateMode = isKlingV4 && klingV4Variant === 'generate';
  const isKlingV4EditMode = isKlingV4 && klingV4Variant === 'edit';
  const isMuseVideo2 = isFalProvider && falModelMode === 'video' && isMuseVideo2Model(falVideoModelId);
  const isMuseVideo2GenerateMode = isMuseVideo2 && museVideo2Variant === 'generate';
  const isMuseVideo2ContinueMode = isMuseVideo2 && museVideo2Variant === 'continue';

  const isKlingO3VideoInputMode = isKlingO3EditMode;
  const isWanVideoInputMode =
    apiProvider === 'fal'
    && falModelMode === 'video'
    && (
      falVideoModelId === WAN_VISION_ENHANCER_MODEL_ID
      || falVideoModelId === WAN_ANIMATE_MODEL_ID
    );
  const isVeo31ExtendMode = isVeo31VideoModel && veo31Variant === 'extend';
  const flux3ModePolicy = getFlux3ModePolicy(flux3Variant);
  const isFlux3ExtendMode = isFlux3VideoModel && flux3ModePolicy.inputKind === 'source-video';
  const isFlux3KeyframesMode = isFlux3VideoModel && flux3ModePolicy.inputKind === 'keyframe-images';
  const isFlux3FflfMode = isFlux3VideoModel && flux3ModePolicy.inputKind === 'first-last-images';
  const isScailVideoModel = apiProvider === 'fal'
    && falModelMode === 'video'
    && falVideoModelId === SCAIL_VIDEO_MODEL_ID;
  const isWan27ReferenceMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isWan27VideoModel
    && wan27VideoVariant === 'reference';
  const isWan27EditMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isWan27VideoModel
    && wan27VideoVariant === 'edit';
  const isWan27SmartMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isWan27VideoModel
    && !isWan27ReferenceMode
    && !isWan27EditMode;
  const isAudioInputMode = isLipsyncVideoModel || isHeygenV3LipsyncVideoModel || isWan27SmartMode;
  const isKlingV3ControlVideoInputMode = isKlingV3ControlVideoModel;
  const effectiveSeedance2Variant = getProviderSafeSeedance2Variant(falVideoModelId, seedance2Variant); // Provider transitions remain Reference-capable before settings state normalizes.
  const isSeedance2ReferenceMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isSeedance2VideoModel
    && effectiveSeedance2Variant === 'reference';
  const isVolcengineSeedance2Mode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isSeedance2VideoModel
    && falVideoModelId === SEEDANCE_2_VIDEO_MODEL_ID; // Edit/Extend only exist on the Volcengine backend.
  const isSeedance2EditMode = isVolcengineSeedance2Mode && seedance2Variant === 'edit';
  const isSeedance2ExtendMode = isVolcengineSeedance2Mode && seedance2Variant === 'extend';
  const isSeedance25ReferenceMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isSeedance25VideoModel
    && seedance25Variant === 'reference';
  const isMiniMaxH3ReferenceMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isMiniMaxH3VideoModel
    && miniMaxH3Variant === 'reference';
  const [selectedImageIds, setSelectedImageIds] = useState<string[]>([]);
  const happyWanSourceVideoId = isHappyWan && selectedImageIds.length === 1
    && images.some(image => image.id === selectedImageIds[0] && image.mediaType === 'video') ? selectedImageIds[0] : null;
  const nanoBanana3SourceVideoId = isNanoBanana3CreateMode
    ? selectedImageIds.find(id => images.some(image => image.id === id && image.mediaType === 'video')) ?? null
    : null;
  const happyWanUsesSource = happyWanSourceVideoId !== null;
  const happyWanAction = isHappyWan ? happyWanUsesSource ? 'edit' : 'generate' : undefined;
  const isMultimodalReferenceMode = isHappyWan || isKlingV4GenerateMode || isMuseVideo2GenerateMode || isSeedance2ReferenceMode || isSeedance2EditMode || isSeedance2ExtendMode || isSeedance25ReferenceMode || isMiniMaxH3ReferenceMode || isFlux3KeyframesMode;
  const multimodalReferenceLabel = isMuseVideo2GenerateMode ? 'Muse Video 2' : isKlingV4GenerateMode ? 'Kling v4' : isFlux3KeyframesMode ? 'Flux 3 Keyframes' : isMiniMaxH3ReferenceMode ? 'MiniMax H3' : isSeedance25ReferenceMode || (isVolcengineSeedance2Mode && getSeedance2VolcengineModelCapabilities(seedance2VolcengineModel).family === '2.5') ? 'Seedance 2.5' : 'Seedance 2';
  const volcengineReferenceLimits = useMemo(
    () => getSeedance2VolcengineReferenceLimits(isVolcengineSeedance2Mode ? seedance2VolcengineModel : undefined),
    [isVolcengineSeedance2Mode, seedance2VolcengineModel],
  );
  const extendReferenceLimits = useMemo(() => getSeedance2VolcengineExtendReferenceLimits(seedance2VolcengineModel), [seedance2VolcengineModel]);
  const extendReferenceError = extendReferenceLimits.images > 0
    ? 'Seedance 2.5 Extend supports video clips and reference images.'
    : 'Seedance 2 Extend supports video clips only.';
  const multimodalReferenceLimits = useMemo(() => happyWanAction ? getHappyWanReferenceLimits(happyWanAction)
    : isMuseVideo2GenerateMode
    ? {
        images: MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
        videos: MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT,
        audios: MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
      }
    : isKlingV4GenerateMode
    ? { images: KLING_V4_REFERENCE_IMAGE_LIMIT, videos: KLING_V4_REFERENCE_VIDEO_LIMIT, audios: 0 }
    : isFlux3KeyframesMode
    ? { images: flux3ModePolicy.maxImages, videos: 0, audios: 0 }
    : isSeedance25ReferenceMode
    ? { images: SEEDANCE25_REFERENCE_IMAGE_LIMIT, videos: SEEDANCE25_REFERENCE_VIDEO_LIMIT, audios: SEEDANCE25_REFERENCE_AUDIO_LIMIT }
    : isSeedance2ExtendMode
      ? extendReferenceLimits
      : { images: volcengineReferenceLimits.images, videos: volcengineReferenceLimits.videos, audios: volcengineReferenceLimits.audios }, [extendReferenceLimits, flux3ModePolicy.maxImages, happyWanAction, isKlingV4GenerateMode, isMuseVideo2GenerateMode, isFlux3KeyframesMode, isSeedance25ReferenceMode, isSeedance2ExtendMode, volcengineReferenceLimits]);
  const multimodalReferenceTotalLimit = happyWanAction || isMuseVideo2GenerateMode
    ? multimodalReferenceLimits.images + multimodalReferenceLimits.videos + multimodalReferenceLimits.audios
    : isKlingV4GenerateMode ? KLING_V4_REFERENCE_TOTAL_LIMIT : isFlux3KeyframesMode ? flux3ModePolicy.maxImages : isSeedance25ReferenceMode
    ? SEEDANCE25_REFERENCE_TOTAL_FILE_LIMIT
    : isSeedance2ExtendMode
      ? extendReferenceLimits.total
      : volcengineReferenceLimits.total;
  const isVideoInputMode = isKlingO3VideoInputMode
    || isKlingV4EditMode
    || isMuseVideo2ContinueMode
    || isWanVideoInputMode
    || isAudioInputMode
    || falModelId === INFINITALK_VIDEO_MODEL_ID
    || isKlingV3ControlVideoInputMode
    || isVeo31ExtendMode
    || isFlux3ExtendMode
    || isScailVideoModel
    || isWan27EditMode;
  const isKlingO3ReferenceMode = isKlingO3VideoModel && klingO3Variant === 'reference';
  const isKlingV3SmartMode = apiProvider === 'fal' && falModelMode === 'video' && isKlingV3VideoModel;
  const isSeedance15FflfMode = isSeedance15VideoModel;
  const isSeedance2SmartMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isSeedance2VideoModel
    && seedance2Variant === 'smart';
  const isSeedance25SmartMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isSeedance25VideoModel
    && seedance25Variant === 'smart';
  const isFalSeedance2SmartMode = isSeedance2SmartMode && falModelId === FAL_SEEDANCE_2_VIDEO_MODEL_ID; // The FAL endpoints drop references at submit; Volcengine/Jimeng keep their own behavior.
  const isMiniMaxH3StandardMode = apiProvider === 'fal'
    && falModelMode === 'video'
    && isMiniMaxH3VideoModel
    && miniMaxH3Variant === 'standard';
  const isVeo31TailCapable = isVeo31VideoModel && veo31Variant === 'i2v-fflf';
  const isFlux3TailCapable = isFlux3FflfMode;

  const [referenceImageIds, setReferenceImageIds] = useState<string[]>([]);
  const [storedReferenceVideoIds, setReferenceVideoIds] = useState<string[]>([]);
  const referenceVideoIds = useMemo(() => happyWanSourceVideoId
    ? storedReferenceVideoIds.filter(id => id !== happyWanSourceVideoId)
    : storedReferenceVideoIds, [happyWanSourceVideoId, storedReferenceVideoIds]);
  const [referenceAudioIds, setReferenceAudioIds] = useState<string[]>([]);
  const [seedanceReferenceOrderIds, setSeedanceReferenceOrderIds] = useState<string[]>([]);
  const [elementImageIds, setElementImageIds] = useState<string[]>([]);
  const [videoLastFrameImageId, setVideoLastFrameImageId] = useState<string | null>(null);
  const [storedSourceVideoId, setSourceVideoId] = useState<string | null>(null);
  const sourceVideoId = isHappyWan ? happyWanSourceVideoId : isNanoBanana3CreateMode ? nanoBanana3SourceVideoId : storedSourceVideoId;
  const [sourceAudioId, setSourceAudioId] = useState<string | null>(null);
  const externalSelectionRevision = useRef(0);
  const keyframesSelectionRevision = useRef(0);
  const wasFlux3KeyframesMode = useRef(isFlux3KeyframesMode);
  const setSelectedImageIdsForConsumer = useCallback<Dispatch<SetStateAction<string[]>>>((value) => {
    externalSelectionRevision.current += 1; // Transfers mark intentional destination inputs before the mode-change cleanup runs.
    setSelectedImageIds(value);
  }, []);

  const primaryImageId = useMemo(() => selectedImageIds[0] ?? null, [selectedImageIds]);
  const hasSingleImageSelected = selectedImageIds.length === 1;

  const primaryImage = useMemo(() => {
    if (!primaryImageId) {
      return null;
    }
    return images.find(img => img.id === primaryImageId) || null;
  }, [images, primaryImageId]);
  const primarySelectionMediaType = primaryImage?.mediaType ?? null;
  const activePrimaryImage = useMemo(() => (
    isImageCanvasMedia(primaryImage) ? primaryImage : null
  ), [primaryImage]);

  // Ensure selections stay valid when images are deleted or imported.
  useEffect(() => {
    const imageIdSet = new Set(images.map(img => img.id));
    if (
      imageIdSet.size === images.length
      && selectedImageIds.length === 0
      && referenceImageIds.length === 0
      && referenceVideoIds.length === 0
      && referenceAudioIds.length === 0
      && seedanceReferenceOrderIds.length === 0
      && elementImageIds.length === 0
      && !videoLastFrameImageId
      && !sourceVideoId
      && !sourceAudioId
    ) {
      return;
    }

    setSelectedImageIds(prevIds => prevIds.filter(id => imageIdSet.has(id)));
    setReferenceImageIds(prevIds => prevIds.filter(id => imageIdSet.has(id)));
    setReferenceVideoIds(prevIds => prevIds.filter(id => imageIdSet.has(id)));
    setReferenceAudioIds(prevIds => prevIds.filter(id => imageIdSet.has(id)));
    setSeedanceReferenceOrderIds(prevIds => prevIds.filter(id => imageIdSet.has(id))); // Dropped assets should also leave the Seedance label order.
    setElementImageIds(prevIds => prevIds.filter(id => imageIdSet.has(id)));
    setVideoLastFrameImageId(prevId => (prevId && imageIdSet.has(prevId) ? prevId : null));
    setSourceVideoId(prevId => (prevId && imageIdSet.has(prevId) ? prevId : null));
    setSourceAudioId(prevId => (prevId && imageIdSet.has(prevId) ? prevId : null));
  }, [elementImageIds.length, images, referenceAudioIds.length, referenceImageIds.length, referenceVideoIds.length, seedanceReferenceOrderIds.length, selectedImageIds.length, videoLastFrameImageId, sourceVideoId, sourceAudioId]);
  useEffect(() => {
    if (isFlux3KeyframesMode) {
      keyframesSelectionRevision.current = externalSelectionRevision.current;
    }
  });
  useEffect(() => {
    const leftFlux3KeyframesMode = wasFlux3KeyframesMode.current && !isFlux3KeyframesMode;
    wasFlux3KeyframesMode.current = isFlux3KeyframesMode;
    if (!leftFlux3KeyframesMode || externalSelectionRevision.current !== keyframesSelectionRevision.current) {
      return;
    }

    setSelectedImageIds([]);
    setReferenceImageIds([]);
    setReferenceVideoIds([]);
    setReferenceAudioIds([]);
    setSeedanceReferenceOrderIds([]);
    setVideoLastFrameImageId(null);
  }, [isFlux3KeyframesMode]);

  const referenceLimits = useMemo(() => {
    if (isMultimodalReferenceMode) {
      return {
        ...multimodalReferenceLimits,
      };
    }
    if (isMuseVideo2ContinueMode) {
      return {
        images: MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
        videos: NO_REFERENCE_LIMIT,
        audios: MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
      };
    }
    if (isKlingV45Mode) {
      return {
        images: NO_REFERENCE_LIMIT,
        videos: NO_REFERENCE_LIMIT,
        audios: NO_REFERENCE_LIMIT,
      };
    }
    if (isMiniMaxH3StandardMode) {
      return {
        images: NO_REFERENCE_LIMIT,
        videos: NO_REFERENCE_LIMIT,
        audios: NO_REFERENCE_LIMIT,
      }; // H3 Standard drops references at submit, so retained tags must clear here instead of silently vanishing.
    }
    if (isSeedance25SmartMode) {
      return {
        images: NO_REFERENCE_LIMIT,
        videos: NO_REFERENCE_LIMIT,
        audios: NO_REFERENCE_LIMIT,
      }; // Seedance 2.5 Smart drops references at submit, so retained tags must clear here instead of silently vanishing.
    }
    if (isFalSeedance2SmartMode) {
      return {
        images: NO_REFERENCE_LIMIT,
        videos: NO_REFERENCE_LIMIT,
        audios: NO_REFERENCE_LIMIT,
      }; // Seedance 2 (FAL) Smart drops references at submit, so retained tags must clear here instead of silently vanishing.
    }
    if (isFlux3VideoModel && !isFlux3KeyframesMode) {
      return {
        images: NO_REFERENCE_LIMIT,
        videos: NO_REFERENCE_LIMIT,
        audios: NO_REFERENCE_LIMIT,
      }; // Only Flux 3 Keyframes accepts reference media.
    }
    if (isWan27ReferenceMode) {
      return {
        images: WAN_27_REFERENCE_IMAGE_LIMIT,
        videos: WAN_27_REFERENCE_VIDEO_LIMIT,
        audios: NO_REFERENCE_LIMIT,
      };
    }
    if (isWan27EditMode) {
      return {
        images: WAN_27_EDIT_IMAGE_LIMIT,
        videos: NO_REFERENCE_LIMIT,
        audios: NO_REFERENCE_LIMIT,
      };
    }
    const maxReferenceImages = isFalProvider
      ? getModelReferenceCapabilities(falModelId, tool).availableReferenceSlots : DEFAULT_MAX_REFERENCE_IMAGES;
    return {
      images: maxReferenceImages,
      videos: NO_REFERENCE_LIMIT,
      audios: NO_REFERENCE_LIMIT,
    };
  }, [falModelId, isFalProvider, isFalSeedance2SmartMode, isFlux3KeyframesMode, isFlux3VideoModel, isKlingV45Mode, isMiniMaxH3StandardMode, isMultimodalReferenceMode, isMuseVideo2ContinueMode, isSeedance25SmartMode, isWan27EditMode, isWan27ReferenceMode, multimodalReferenceLimits, tool]);

  const assignVideoFrame = useCallback((role: VideoFrameRole, image: CanvasImage, videoId: string): string[] | null => {
    const sourceIsInput = (sourceVideoId === videoId && (isVideoInputMode || happyWanUsesSource))
      || isSeedance2EditMode || isSeedance2ExtendMode;
    const remainingSelection = selectedImageIds.filter(id => id !== videoId || sourceIsInput);
    if (role === 'start') {
      if (isWan27SmartMode && sourceVideoId === videoId) setSourceVideoId(null);
      setSelectedImageIds([image.id]);
      return [image.id];
    }
    if (role === 'end') {
      setVideoLastFrameImageId(image.id);
      setSelectedImageIds(remainingSelection);
      return remainingSelection;
    }

    const maxImages = isKlingO3VideoModel
      ? Math.max(0, getMaxReferenceImages(falModelId) - elementImageIds.length)
      : referenceLimits.images;
    if (referenceImageIds.length >= maxImages) {
      onReferenceLimit(maxImages);
      return null;
    }
    const nextSelection = remainingSelection;
    const nextReferenceImageIds = [...referenceImageIds, image.id];
    if (isMultimodalReferenceMode) {
      const { violation } = limitEffectiveSeedanceReferenceIds({
        images: [...images, image],
        selectedImageIds: happyWanUsesSource ? [] : nextSelection,
        referenceImageIds: nextReferenceImageIds,
        referenceVideoIds,
        referenceAudioIds,
        orderedReferenceIds: seedanceReferenceOrderIds,
        limits: { ...multimodalReferenceLimits, total: multimodalReferenceTotalLimit },
      });
      if (violation) {
        onReferenceLimit(maxImages);
        return null;
      }
    }
    if (isKlingV4GenerateMode) setVideoLastFrameImageId(null);
    setSelectedImageIds(nextSelection);
    setReferenceImageIds(nextReferenceImageIds);
    return nextSelection;
  }, [elementImageIds.length, falModelId, happyWanUsesSource, images, isKlingO3VideoModel, isKlingV4GenerateMode,
    isMultimodalReferenceMode, isSeedance2EditMode, isSeedance2ExtendMode, isVideoInputMode, isWan27SmartMode, multimodalReferenceLimits, multimodalReferenceTotalLimit,
    onReferenceLimit, referenceAudioIds, referenceImageIds, referenceLimits.images, referenceVideoIds,
    seedanceReferenceOrderIds, selectedImageIds, sourceVideoId]);

  const removeVideoFrame = useCallback((role: VideoFrameRole, id: string): boolean => {
    if (role === 'start') {
      if (primaryImageId !== id) return false;
      setSelectedImageIds(ids => ids.filter(frameId => frameId !== id));
      return true;
    }
    if (role === 'end') {
      if (videoLastFrameImageId !== id) return false;
      setVideoLastFrameImageId(null);
      return true;
    }
    const inReferences = referenceImageIds.includes(id);
    const inSelection = (isMultimodalReferenceMode || isMuseVideo2ContinueMode) && selectedImageIds.includes(id);
    if (!inReferences && !inSelection) return false;
    if (inReferences) setReferenceImageIds(ids => ids.filter(frameId => frameId !== id));
    if (inSelection) setSelectedImageIds(ids => ids.filter(frameId => frameId !== id));
    return true;
  }, [isMultimodalReferenceMode, isMuseVideo2ContinueMode, primaryImageId, referenceImageIds, selectedImageIds, videoLastFrameImageId]);

  useEffect(() => {
    if (referenceVideoIds.length > referenceLimits.videos) {
      if (isMultimodalReferenceMode) {
        onError(`${multimodalReferenceLabel} reference supports up to ${multimodalReferenceLimits.videos} videos.`);
      }
      setReferenceVideoIds(prevIds => prevIds.slice(0, referenceLimits.videos));
    }
    if (referenceAudioIds.length > referenceLimits.audios) {
      if (isMultimodalReferenceMode) {
        onError(`${multimodalReferenceLabel} reference supports up to ${multimodalReferenceLimits.audios} audio tracks.`);
      }
      setReferenceAudioIds(prevIds => prevIds.slice(0, referenceLimits.audios));
    }
    if (isKlingO3VideoModel) {
      return;
    }
    if (referenceImageIds.length > referenceLimits.images) {
      onReferenceLimit(referenceLimits.images);
      setReferenceImageIds(prevIds => prevIds.slice(0, referenceLimits.images));
    }
  }, [isKlingO3VideoModel, isMultimodalReferenceMode, multimodalReferenceLabel, onError, onReferenceLimit, referenceAudioIds.length, referenceImageIds.length, referenceLimits, referenceVideoIds.length]);

  useEffect(() => {
    if ((!isSeedance25SmartMode && !isFalSeedance2SmartMode && !isKlingV45Mode) || selectedImageIds.length <= 1) {
      return;
    }
    const primarySelection = images.find(image => image.id === selectedImageIds[0]);
    if (!isImageCanvasMedia(primarySelection)) {
      return;
    }
    setSelectedImageIds(prevIds => prevIds.length > 1 ? [prevIds[0]] : prevIds);
    onReferenceLimit(0);
  }, [images, isFalSeedance2SmartMode, isKlingV45Mode, isSeedance25SmartMode, onReferenceLimit, selectedImageIds]);

  useEffect(() => {
    if (!primaryImageId) {
      return;
    }
    setReferenceImageIds(prevIds => prevIds.filter(id => id !== primaryImageId)); // The primary occupies its own input slot.
  }, [primaryImageId]);

  useEffect(() => {
    const effectiveSeedanceReferenceIds = isMultimodalReferenceMode
      ? Array.from(new Set([
        ...(happyWanUsesSource ? [] : selectedImageIds),
        ...referenceImageIds,
        ...referenceVideoIds,
        ...referenceAudioIds,
      ]))
      : [];

    setSeedanceReferenceOrderIds(prevIds => {
      if (effectiveSeedanceReferenceIds.length === 0) {
        return prevIds.length === 0 ? prevIds : []; // Empty selections should also clear the order cache.
      }
      const effectiveSeedanceReferenceIdSet = new Set(effectiveSeedanceReferenceIds); // Only keep ids that still count as active refs.
      const preservedIds = prevIds.filter(id => effectiveSeedanceReferenceIdSet.has(id)); // Existing picks keep their place.
      const preservedIdSet = new Set(preservedIds); // New ids append after preserved ones.
      const appendedIds = effectiveSeedanceReferenceIds.filter(id => !preservedIdSet.has(id));
      const nextIds = [...preservedIds, ...appendedIds];
      const isUnchanged = nextIds.length === prevIds.length && nextIds.every((id, index) => id === prevIds[index]); // Avoid extra state churn when nothing moved.
      return isUnchanged ? prevIds : nextIds;
    });
  }, [happyWanUsesSource, isMultimodalReferenceMode, referenceAudioIds, referenceImageIds, referenceVideoIds, selectedImageIds]);

  useEffect(() => {
    if (!isMultimodalReferenceMode) {
      return;
    }
    const { acceptedReferenceIds, violation } = limitEffectiveSeedanceReferenceIds({
      images,
      selectedImageIds: happyWanUsesSource ? [] : selectedImageIds,
      referenceImageIds,
      referenceVideoIds,
      referenceAudioIds,
      orderedReferenceIds: seedanceReferenceOrderIds,
      limits: { ...multimodalReferenceLimits, total: multimodalReferenceTotalLimit },
    });
    if (!violation) {
      return;
    }
    const acceptedReferenceIdSet = new Set(acceptedReferenceIds);
    const keepAcceptedIds = (ids: string[]) => ids.filter(id => acceptedReferenceIdSet.has(id));
    if (!happyWanUsesSource) setSelectedImageIds(keepAcceptedIds);
    setReferenceImageIds(keepAcceptedIds);
    setReferenceVideoIds(keepAcceptedIds);
    setReferenceAudioIds(keepAcceptedIds);
    const rejectionMessage = happyWanAction ? t('model.status.refsLimit', { model: 'HappyWan', ...multimodalReferenceLimits })
      : isSeedance2ExtendMode && (violation === 'audios' || (violation === 'images' && !extendReferenceLimits.images))
      ? extendReferenceError
      : violation === 'total'
        ? `${multimodalReferenceLabel} reference supports up to ${multimodalReferenceTotalLimit} total files.`
        : `${multimodalReferenceLabel} reference supports up to ${multimodalReferenceLimits[violation]} ${violation === 'audios' ? 'audio tracks' : violation}.`;
    onError(rejectionMessage);
  }, [
    extendReferenceError,
    extendReferenceLimits.images,
    happyWanAction,
    happyWanUsesSource,
    t,
    images,
    isMultimodalReferenceMode,
    isSeedance2ExtendMode,
    multimodalReferenceLabel,
    multimodalReferenceLimits,
    multimodalReferenceTotalLimit,
    onError,
    referenceAudioIds,
    referenceImageIds,
    referenceVideoIds,
    seedanceReferenceOrderIds,
    selectedImageIds,
  ]);

  // Clear sourceVideoId when leaving a video input mode (Kling O3 / Wan / Scail / Lip Sync / HeyGen).
  useEffect(() => {
    if (!isVideoInputMode && storedSourceVideoId) {
      setSourceVideoId(null);
    }
  }, [isVideoInputMode, storedSourceVideoId]);

  useEffect(() => {
    if ((isKlingV4EditMode || isMuseVideo2ContinueMode) && primarySelectionMediaType === 'video') {
      setSourceVideoId(primaryImageId);
    }
  }, [isKlingV4EditMode, isMuseVideo2ContinueMode, primaryImageId, primarySelectionMediaType]);

  useEffect(() => {
    if (happyWanSourceVideoId) {
      setReferenceVideoIds(ids => ids.includes(happyWanSourceVideoId) ? ids.filter(id => id !== happyWanSourceVideoId) : ids);
    }
  }, [happyWanSourceVideoId]);

  // Clear sourceAudioId when leaving audio-input modes.
  useEffect(() => {
    if (!isAudioInputMode && sourceAudioId) {
      setSourceAudioId(null);
    }
  }, [isAudioInputMode, sourceAudioId]);

  useEffect(() => {
    if (!isKlingO3VideoModel) {
      if (elementImageIds.length > 0) {
        setElementImageIds([]);
      }
      return;
    }
    const baseMaxReferenceImages = getMaxReferenceImages(falModelId);
    const maxReferences = Math.max(0, baseMaxReferenceImages - elementImageIds.length);
    setReferenceImageIds(prev => {
      if (prev.length <= maxReferences) {
        return prev;
      }
      onReferenceLimit(maxReferences);
      return prev.slice(0, maxReferences);
    });
  }, [elementImageIds.length, falModelId, isKlingO3VideoModel, onReferenceLimit]);

  useEffect(() => {
    if (!isKlingO3VideoModel) {
      return;
    }
    const baseMaxReferenceImages = getMaxReferenceImages(falModelId);
    const maxElements = Math.max(0, baseMaxReferenceImages - referenceImageIds.length);
    setElementImageIds(prev => {
      if (prev.length <= maxElements) {
        return prev;
      }
      onReferenceLimit(maxElements);
      return prev.slice(0, maxElements);
    });
  }, [falModelId, isKlingO3VideoModel, onReferenceLimit, referenceImageIds.length]);

  const handleImageSelection = useCallback((
    imageId: string | null,
    selectionOptions: { multi?: boolean; reference?: boolean; lastFrame?: boolean; element?: boolean } = {},
  ) => {
    const { multi = false, reference = false, lastFrame = false, element = false } = selectionOptions;
    const targetImage = imageId ? images.find(img => img.id === imageId) : null;
    const isKlingVideoSelection = apiProvider === 'fal'
      && falModelMode === 'video'
      && falVideoModelId === KLING_VIDEO_MODEL_ID;
    const isKlingO3VideoSelection = apiProvider === 'fal'
      && falModelMode === 'video'
      && isKlingO3VideoModelId(falVideoModelId);

    if (reference && happyWanUsesSource && imageId === sourceVideoId) return;

    if (reference && isKlingV4EditMode && imageId && targetImage?.mediaType !== 'image') {
      onError('Kling v4 Edit supports still image references only. Click a video to select it as the source.');
      return;
    }

    if (reference && isMuseVideo2ContinueMode && imageId && targetImage?.mediaType === 'video') {
      onError(t('model.museVideo2.continueNoVideoRef'));
      return;
    }

    if (reference && isSeedance2ExtendMode && imageId && targetImage?.mediaType !== 'video'
      && (!extendReferenceLimits.images || !isImageCanvasMedia(targetImage))) {
      onError(extendReferenceError);
      return;
    }

    if (reference && isMultimodalReferenceMode && targetImage?.mediaType === 'video') {
      if (!imageId) {
        setReferenceVideoIds([]);
        return;
      }
      setReferenceVideoIds(prevIds => {
        if (prevIds.includes(imageId)) {
          return prevIds.filter(id => id !== imageId);
        }
        if (prevIds.length < multimodalReferenceLimits.videos) {
          return [...prevIds, imageId];
        }
        onError(happyWanAction ? t('model.status.refsLimit', { model: 'HappyWan', ...multimodalReferenceLimits })
          : `${multimodalReferenceLabel} reference supports up to ${multimodalReferenceLimits.videos} videos.`);
        return prevIds;
      });
      return;
    }

    if (reference && isWan27ReferenceMode && targetImage?.mediaType === 'video') {
      if (!imageId) {
        setReferenceVideoIds([]);
        return;
      }
      setReferenceVideoIds(prevIds => {
        if (prevIds.includes(imageId)) {
          return prevIds.filter(id => id !== imageId);
        }
        if (prevIds.length < WAN_27_REFERENCE_VIDEO_LIMIT) {
          return [...prevIds, imageId];
        }
        onError(`Wan 2.7 Reference supports up to ${WAN_27_REFERENCE_VIDEO_LIMIT} videos.`);
        return prevIds;
      });
      return;
    }

    if (reference && isWan27ReferenceMode && targetImage?.mediaType === 'audio') {
      onError('Wan 2.7 Reference supports image and video references only.');
      return;
    }

    if (reference && isWan27EditMode && !imageId) {
      setReferenceImageIds([]);
      return;
    }

    if (reference && isWan27EditMode && targetImage?.mediaType !== 'image') {
      onError('Wan 2.7 Edit supports one still reference image.');
      return;
    }

    if (reference && (isMultimodalReferenceMode || isMuseVideo2ContinueMode) && targetImage?.mediaType === 'audio') {
      if (!imageId) {
        setReferenceAudioIds([]);
        return;
      }
      setReferenceAudioIds(prevIds => {
        if (prevIds.includes(imageId)) {
          return prevIds.filter(id => id !== imageId);
        }
        const maxAudios = isMuseVideo2ContinueMode ? MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT : multimodalReferenceLimits.audios;
        if (prevIds.length < maxAudios) {
          return [...prevIds, imageId];
        }
        onError(happyWanAction ? t('model.status.refsLimit', { model: 'HappyWan', ...multimodalReferenceLimits })
          : isMuseVideo2ContinueMode
            ? t('model.museVideo2.audioReferenceLimit', { max: MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT })
            : `${multimodalReferenceLabel} reference supports up to ${maxAudios} audio tracks.`);
        return prevIds;
      });
      return;
    }

    if (reference && imageId && !isImageCanvasMedia(targetImage)) {
      onError('Reference images must be still images.');
      return;
    }
    if (element && targetImage?.mediaType === 'video') {
      onError('Element images must be still images.');
      return;
    }

    if (lastFrame) {
      if (happyWanAction !== 'generate' && !isKlingV4GenerateMode && !isKlingV45Mode && !isKlingProVideoSelection && !isKlingV3SmartMode && !isKlingO3ReferenceMode && !isWan27SmartMode && !isSeedance15FflfMode && !isSeedance2SmartMode && !isSeedance25SmartMode && !isMiniMaxH3StandardMode && !isVeo31TailCapable && !isFlux3TailCapable) {
        return;
      }
      if (!imageId) {
        setVideoLastFrameImageId(null);
        return;
      }
      if (!isImageCanvasMedia(targetImage)) {
        onError('Ending frame must be a still image.');
        return;
      }
      if (primaryImageId && imageId === primaryImageId) {
        setVideoLastFrameImageId(null);
        return;
      }
      setVideoLastFrameImageId(prevId => (prevId === imageId ? null : imageId));
      return;
    }

    if (reference && isKlingVideoSelection) {
      if (klingVariant === 'pro') {
        if (!isImageCanvasMedia(targetImage)) {
          onError('Ending frame must be a still image.');
          return;
        }
        if (primaryImageId && imageId === primaryImageId) {
          setVideoLastFrameImageId(null);
          return;
        }
        setVideoLastFrameImageId(prevId => (prevId === imageId ? null : imageId ?? null));
      }
      return;
    }

    if (element) {
      if (!isKlingO3VideoSelection) {
        return;
      }
      if (primaryImageId && imageId === primaryImageId) {
        return;
      }
      if (!imageId) {
        setElementImageIds([]);
        return;
      }
      const baseMaxReferenceImages = getMaxReferenceImages(falModelId);
      const maxElements = Math.max(0, baseMaxReferenceImages - referenceImageIds.length);
      setReferenceImageIds(prev => prev.filter(id => id !== imageId));
      setElementImageIds(prevIds => {
        if (prevIds.includes(imageId)) {
          return prevIds.filter(id => id !== imageId);
        }
        if (prevIds.length < maxElements) {
          return [...prevIds, imageId];
        }
        onReferenceLimit(maxElements);
        return prevIds;
      });
      return;
    }

    if (reference) {
      if (primaryImageId && imageId === primaryImageId && !isMultimodalReferenceMode && !isWan27ReferenceMode) {
        return;
      }
      if (!imageId) {
        setReferenceImageIds([]);
        return;
      }
      if (isMultimodalReferenceMode) {
        setReferenceImageIds(prevIds => {
          if (prevIds.includes(imageId)) {
            return prevIds.filter(id => id !== imageId);
          }
          if (prevIds.length < multimodalReferenceLimits.images) {
            return [...prevIds, imageId];
          }
          onError(happyWanAction ? t('model.status.refsLimit', { model: 'HappyWan', ...multimodalReferenceLimits })
            : `${multimodalReferenceLabel} reference supports up to ${multimodalReferenceLimits.images} images.`);
          return prevIds;
        });
        return;
      }
      if (isWan27ReferenceMode) {
        setReferenceImageIds(prevIds => {
          if (prevIds.includes(imageId)) {
            return prevIds.filter(id => id !== imageId);
          }
          if (prevIds.length < WAN_27_REFERENCE_IMAGE_LIMIT) {
            return [...prevIds, imageId];
          }
          onReferenceLimit(WAN_27_REFERENCE_IMAGE_LIMIT);
          return prevIds;
        });
        return;
      }
      if (isWan27EditMode) {
        setReferenceImageIds(prevIds => {
          if (prevIds.includes(imageId)) {
            return prevIds.filter(id => id !== imageId);
          }
          if (prevIds.length < WAN_27_EDIT_IMAGE_LIMIT) {
            return [imageId];
          }
          onError('Wan 2.7 Edit supports one reference image.');
          return prevIds;
        });
        return;
      }
      // Reference images power Kling prompts; enforce per-model limits.
      const baseMaxReferenceImages = isFalProvider ? getMaxReferenceImages(falModelId) : DEFAULT_MAX_REFERENCE_IMAGES; // Google should not inherit Fal model caps.
      const maxReferenceImages = isKlingO3VideoSelection
        ? Math.max(0, baseMaxReferenceImages - elementImageIds.length)
        : isFalProvider ? getModelReferenceCapabilities(falModelId, tool).availableReferenceSlots : baseMaxReferenceImages;
      const isAlreadyReference = referenceImageIds.includes(imageId);
      if (!isAlreadyReference) {
        setElementImageIds(prev => prev.filter(id => id !== imageId));
      }
      setReferenceImageIds(prevIds => {
        if (prevIds.includes(imageId)) {
          return prevIds.filter(id => id !== imageId);
        }
        if (prevIds.length < maxReferenceImages) {
          return [...prevIds, imageId];
        }
        onReferenceLimit(maxReferenceImages);
        return prevIds;
      });
      return;
    }

    if (!imageId) {
      if (!multi) {
        setSelectedImageIds([]);
        setReferenceImageIds([]);
        setReferenceVideoIds([]);
        setReferenceAudioIds([]);
        setElementImageIds([]);
        setVideoLastFrameImageId(null);
        setSourceVideoId(null);
        setSourceAudioId(null);
      }
      return;
    }

    if (multi) {
      setReferenceImageIds([]);
      if (!isMultimodalReferenceMode && !isWan27ReferenceMode) {
        setReferenceVideoIds([]);
        setReferenceAudioIds([]);
      }
      if (isWan27ReferenceMode) {
        setReferenceAudioIds([]);
      }
      if (!isKlingO3VideoSelection) {
        setElementImageIds([]);
      }
      setVideoLastFrameImageId(null);
      setSelectedImageIds(prevIds => {
        let nextSelectedIds: string[];
        if (prevIds.includes(imageId)) {
          nextSelectedIds = prevIds.filter(id => id !== imageId);
        } else {
          nextSelectedIds = [...prevIds, imageId];
        }
        if (isAudioInputMode && targetImage?.mediaType === 'video') {
          setSourceVideoId(prevId => (prevId === imageId && !nextSelectedIds.includes(imageId)) ? null : imageId);
        }
        if (isAudioInputMode && targetImage?.mediaType === 'audio') {
          setSourceAudioId(prevId => (prevId === imageId && !nextSelectedIds.includes(imageId)) ? null : imageId);
        }
        return nextSelectedIds;
      });
      return;
    }

    if (primaryImageId === imageId && selectedImageIds.length === 1) {
      setReferenceImageIds([]);
      if (!isMultimodalReferenceMode && !isWan27ReferenceMode) {
        setReferenceVideoIds([]);
        setReferenceAudioIds([]);
      }
      if (isWan27ReferenceMode) {
        setReferenceAudioIds([]);
      }
      if (!isKlingO3VideoSelection) {
        setElementImageIds([]);
      }
      setVideoLastFrameImageId(null);
      // Clicking the same item again in video input mode clears sourceVideoId
      if (isVideoInputMode && targetImage?.mediaType === 'video' && sourceVideoId === imageId) {
        setSourceVideoId(null);
      }
      // Clicking the same audio again in audio-input mode clears sourceAudioId
      if (isAudioInputMode && targetImage?.mediaType === 'audio' && sourceAudioId === imageId) {
        setSourceAudioId(null);
      }
      return;
    }

    // In video input modes, single-clicking a video sets it as the source video
    if ((isVideoInputMode || isHappyWan) && targetImage?.mediaType === 'video') {
      if (!isHappyWan) setSourceVideoId(imageId);
      setSelectedImageIds([imageId]);
      return;
    }

    // In audio-input modes, single-clicking audio sets it as the source audio
    if (isAudioInputMode && targetImage?.mediaType === 'audio') {
      setSourceAudioId(imageId);
      setSelectedImageIds([imageId]);
      return;
    }

    setSelectedImageIds([imageId]);
    if (isWan27VideoModel && targetImage?.mediaType !== 'audio') {
      setSourceAudioId(null);
    }
    setReferenceImageIds([]);
    if (!isMultimodalReferenceMode && !isWan27ReferenceMode) {
      setReferenceVideoIds([]);
      setReferenceAudioIds([]);
    }
    if (isWan27ReferenceMode) {
      setReferenceAudioIds([]);
    }
    if (!isKlingO3VideoSelection) {
      setElementImageIds([]);
    }
    if (videoLastFrameImageId && videoLastFrameImageId === imageId) {
      setVideoLastFrameImageId(null);
    }
  }, [
    apiProvider,
    falModelId,
    falModelMode,
    falVideoModelId,
    happyWanAction,
    happyWanUsesSource,
    t,
    images,
    isHappyWan,
    isKlingProVideoSelection,
    isKlingV4GenerateMode,
    isKlingV45Mode,
    isKlingV4EditMode,
    isMuseVideo2ContinueMode,
    isKlingV3SmartMode,
    isKlingO3ReferenceMode,
    isWan27EditMode,
    isWan27VideoModel,
    isWan27SmartMode,
    isSeedance15FflfMode,
    isSeedance2SmartMode,
    isSeedance25SmartMode,
    isMiniMaxH3StandardMode,
    isVeo31TailCapable,
    isFlux3TailCapable,
    klingVariant,
    onError,
    onReferenceLimit,
    primaryImageId,
    falModelId,
    referenceAudioIds.length,
    referenceImageIds.length,
    referenceVideoIds.length,
    elementImageIds.length,
    selectedImageIds.length,
    videoLastFrameImageId,
    isKlingO3VideoInputMode,
    isVideoInputMode,
    sourceVideoId,
    isAudioInputMode,
    sourceAudioId,
    isMultimodalReferenceMode,
    isSeedance2ExtendMode,
    extendReferenceError,
    extendReferenceLimits.images,
    multimodalReferenceLabel,
    multimodalReferenceLimits,
    isWan27ReferenceMode,
    tool,
  ]);

  const replaceCanvasSelection = useCallback((imageIds: string[]) => {
    setSelectedImageIds([...imageIds]); // Replace media selection without toggling each item.
    setReferenceImageIds([]); // Marquee selection exits reference-image roles.
    setReferenceVideoIds([]); // Marquee selection exits reference-video roles.
    setReferenceAudioIds([]); // Marquee selection exits reference-audio roles.
    setElementImageIds([]); // Marquee selection exits element-image roles.
    setVideoLastFrameImageId(null); // Marquee selection exits tail-frame selection.
  }, []);

  return {
    selectedImageIds,
    referenceImageIds,
    referenceVideoIds,
    referenceAudioIds,
    seedanceReferenceOrderIds,
    elementImageIds,
    videoLastFrameImageId,
    sourceVideoId,
    sourceAudioId,
    primaryImageId,
    primaryImage,
    primarySelectionMediaType,
    activePrimaryImage,
    hasSingleImageSelected,
    setSelectedImageIds: setSelectedImageIdsForConsumer,
    setReferenceImageIds,
    setReferenceVideoIds,
    setReferenceAudioIds,
    setSeedanceReferenceOrderIds,
    setElementImageIds,
    setVideoLastFrameImageId,
    setSourceVideoId,
    setSourceAudioId,
    handleImageSelection,
    assignVideoFrame,
    removeVideoFrame,
    replaceCanvasSelection,
  };
};
