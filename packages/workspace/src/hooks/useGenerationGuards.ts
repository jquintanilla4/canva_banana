import { getSeedance2VolcengineModelCapabilities } from '../services/volcengineModels';
import { englishMessage, renderUiMessage } from '../localization/uiMessage';
import type { Translate } from '../../../localization/index.mjs';
import { getSeedream55ModelProvider } from '../services/seedream55Config';
import { isGptImage26Model } from '../services/gptImage26Config';
import { isTokenHubNanoBananaModel } from '../services/tokenHubNanoBananaConfig';
import {
  evaluateNanoBanana3Guards,
  isNanoBanana3Model,
  resolveNanoBanana3Settings,
  type NanoBanana3Settings,
  type NanoBanana3SourceSize,
} from '../services/nanoBanana3Config';
import {
  Tool,
  type Ideogram46ContextWindow,
  type Ideogram46ContextWindowBox,
  type Ideogram46EditPrecision,
  type ImageDimensions,
  type Seedance2Variant,
  type Seedance2VolcengineModel,
} from '../types';
import type { Flux3InputKind } from '../utils/flux3';
import type { UseFalSettingsResult } from './useFalSettings';
import type { ModelUiCapabilities } from '../services/modelCapabilities';
import {
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  GROK_IMAGINE_IMAGE_MODEL_ID,
  isGptImage25Model,
  isIdeogram46Model,
  isNanoBananaEditModelId,
  validateIdeogram46ContextWindowBox,
} from '../services/modelConfig';
import {
  getFalModelLabel,
  getFalNumImageMaxForModel,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  INFINITALK_VIDEO_MODEL_ID,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  isRecraftV4ProModel,
  SCAIL_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
  type FalModelId,
} from '../services/modelConfig';
import {
  getSeedance2VolcengineReferenceLimits,
  SEEDANCE_REFERENCE_AUDIO_LIMIT,
  SEEDANCE_REFERENCE_IMAGE_LIMIT,
  SEEDANCE_REFERENCE_VIDEO_LIMIT,
} from '../utils/seedanceReferences';
import { getJimengMultiframeDisabledReason } from '../utils/jimengMultiframe';
import { type getHappyWanInputConflict, HAPPY_WAN_PLACEHOLDERS, isHappyWanVideoModel, type HappyWanSettings } from '../services/happyWanConfig';
import { isKlingV4VideoModel } from '../services/klingV4Config';
import { isKlingV45PromptWithinLimit, isKlingV45VideoModel } from '../services/klingV45Config';
import { isMuseVideo2Model } from '../services/museVideo2Config';
import {
  SEEDANCE25_REFERENCE_AUDIO_LIMIT,
  SEEDANCE25_REFERENCE_IMAGE_LIMIT,
  SEEDANCE25_REFERENCE_VIDEO_LIMIT,
} from '../utils/seedance25References';

type Args = {
  apiProvider: 'google' | 'fal';
  appMode: 'CANVAS' | 'ANNOTATE';
  tool: Tool;
  prompt: string;
  isKlingO3EditMode: boolean;
  hasSourceVideo: boolean;
  hasSourceAudio: boolean;
  isVideoMode: boolean;
  isUpscaleModel: boolean;
  isNanoBananaModel: boolean;
  isGptImageModel?: boolean;
  isGrokModel: boolean; // Grok text-to-image flag.
  isGrokImagineVideoModel: boolean;
  isKlingVideoModel: boolean;
  isKlingV3VideoModel?: boolean;
  isKlingO3VideoModel: boolean;
  isKlingV3ControlVideoModel: boolean;
  isVeo31VideoModel: boolean;
  isMiniMaxH3VideoModel?: boolean;
  isFlux3VideoModel?: boolean;
  flux3InputKind?: Flux3InputKind;
  flux3ValidationError?: string | null;
  miniMaxH3Variant?: 'standard' | 'reference';
  miniMaxH3ReferenceAssetCount?: number;
  happyWanAction?: HappyWanSettings['action'];
  happyWanInputConflict?: ReturnType<typeof getHappyWanInputConflict>;
  klingV4Variant?: 'generate' | 'edit';
  museVideo2Variant?: 'generate' | 'continue';
  isSeedance2VideoModel: boolean;
  seedance2Variant: Seedance2Variant;
  seedance2ReferenceAssetCount: number;
  seedance2ReferenceVideoCount?: number;
  seedance2VolcengineModel?: Seedance2VolcengineModel; // Missing sub-model state defaults to the 2.0 copy.
  isSeedance25VideoModel?: boolean;
  seedance25Variant?: 'smart' | 'reference';
  seedance25ReferenceAssetCount?: number;
  wan27VideoVariant?: 'smart' | 'reference' | 'edit';
  wan27ReferenceAssetCount?: number;
  veo31Variant: 'i2v-fflf' | 'extend';
  falModelId: string;
  falNumImages: number;
  activePrimaryImage: unknown;
  hasVideoLastFrameImage?: boolean;
  primarySelectionMediaType: 'image' | 'video' | 'audio' | null;
  hasSelectedStillImage: boolean;
  selectedMediaCount: number;
  selectedStillImageCount: number;
  ideogram46EditPrecision?: Ideogram46EditPrecision;
  ideogram46ContextWindow?: Ideogram46ContextWindow;
  ideogram46ContextWindowBox?: Ideogram46ContextWindowBox;
  ideogram46HasMask?: boolean;
  ideogram46SourceDimensions?: ImageDimensions;
  nanoBanana3?: NanoBanana3Settings;
  nanoBanana3HasStrokes?: boolean;
  nanoBanana3StillInputs?: readonly NanoBanana3SourceSize[];
  nanoBanana3ReferenceImageCount?: number;
};

export type GenerationGuardsArgs = Args;

type BuildGenerationGuardArgsParams = {
  apiProvider: 'google' | 'fal';
  appMode: 'CANVAS' | 'ANNOTATE';
  tool: Tool;
  prompt: string;
  fal: UseFalSettingsResult;
  capabilities: ModelUiCapabilities;
  flux3RunPlan: { policy: { inputKind: Flux3InputKind }; error?: string | null };
  hasSourceVideo: boolean;
  hasSourceAudio: boolean;
  seedance2ReferenceAssetCount: number;
  seedance2ReferenceVideoCount: number;
  taggedReferenceImageCount: number;
  taggedReferenceVideoCount: number;
  activePrimaryImage: unknown;
  hasVideoLastFrameImage?: boolean;
  primarySelectionMediaType: 'image' | 'video' | 'audio' | null;
  hasSelectedStillImage: boolean;
  selectedMediaCount: number;
  selectedStillImageCount: number;
  ideogram46HasMask?: boolean;
  ideogram46SourceDimensions?: ImageDimensions;
  nanoBanana3HasStrokes?: boolean;
  nanoBanana3StillInputs?: readonly NanoBanana3SourceSize[];
};

// Assembles the guards' argument bag from live settings plus the capability
// registry, so App does not have to thread ~30 model flags by hand. The Args type
// itself stays unchanged — the per-model test suites construct it directly.
export const buildGenerationGuardArgs = ({
  apiProvider,
  appMode,
  tool,
  prompt,
  fal,
  capabilities,
  flux3RunPlan,
  hasSourceVideo,
  hasSourceAudio,
  seedance2ReferenceAssetCount,
  seedance2ReferenceVideoCount,
  taggedReferenceImageCount,
  taggedReferenceVideoCount,
  activePrimaryImage,
  hasVideoLastFrameImage,
  primarySelectionMediaType,
  hasSelectedStillImage,
  selectedMediaCount,
  selectedStillImageCount,
  ideogram46HasMask,
  ideogram46SourceDimensions,
  nanoBanana3HasStrokes,
  nanoBanana3StillInputs,
}: BuildGenerationGuardArgsParams): GenerationGuardsArgs => ({
  apiProvider,
  appMode,
  tool,
  prompt,
  isKlingO3EditMode: fal.isKlingO3EditMode,
  hasSourceVideo,
  hasSourceAudio,
  isVideoMode: fal.isVideoMode,
  isUpscaleModel: fal.isUpscaleModel,
  isNanoBananaModel: !fal.isVideoMode && isNanoBananaEditModelId(fal.falModelId),
  isGptImageModel: !fal.isVideoMode && (isGptImage25Model(fal.falModelId) || isGptImage26Model(fal.falModelId)),
  isGrokModel: !fal.isVideoMode && fal.falModelId === GROK_IMAGINE_IMAGE_MODEL_ID, // Grok text-to-image.
  isGrokImagineVideoModel: fal.isGrokImagineVideoModel,
  isKlingVideoModel: fal.isKlingVideoModel,
  isKlingV3VideoModel: fal.isKlingV3VideoModel,
  isKlingO3VideoModel: fal.isKlingO3VideoModel,
  isKlingV3ControlVideoModel: fal.isKlingV3ControlVideoModel,
  isVeo31VideoModel: fal.isVeo31VideoModel,
  isMiniMaxH3VideoModel: fal.isMiniMaxH3VideoModel,
  isFlux3VideoModel: fal.isFlux3VideoModel,
  flux3InputKind: flux3RunPlan.policy.inputKind,
  flux3ValidationError: flux3RunPlan.error,
  miniMaxH3Variant: fal.miniMaxH3Variant,
  miniMaxH3ReferenceAssetCount: capabilities.selection.miniMaxH3ReferenceMode ? seedance2ReferenceAssetCount : 0,
  happyWanAction: capabilities.selection.happyWanAction,
  klingV4Variant: fal.klingV4Variant,
  museVideo2Variant: fal.museVideo2Variant,
  isSeedance2VideoModel: fal.isSeedance2VideoModel,
  seedance2Variant: fal.seedance2Variant,
  seedance2ReferenceAssetCount,
  seedance2ReferenceVideoCount,
  seedance2VolcengineModel: fal.seedance2VolcengineModel,
  isSeedance25VideoModel: fal.isSeedance25VideoModel,
  seedance25Variant: fal.seedance25Variant,
  seedance25ReferenceAssetCount: capabilities.selection.seedance25ReferenceMode ? seedance2ReferenceAssetCount : 0,
  wan27VideoVariant: fal.wan27VideoVariant,
  wan27ReferenceAssetCount: capabilities.selection.wan27ReferenceMode ? taggedReferenceImageCount + taggedReferenceVideoCount : 0,
  veo31Variant: fal.veo31Variant,
  falModelId: fal.falModelId,
  falNumImages: fal.falNumImages,
  activePrimaryImage,
  hasVideoLastFrameImage,
  primarySelectionMediaType,
  hasSelectedStillImage,
  selectedMediaCount,
  selectedStillImageCount,
  ideogram46EditPrecision: fal.ideogram46EditPrecision,
  ideogram46ContextWindow: fal.ideogram46ContextWindow,
  ideogram46ContextWindowBox: fal.ideogram46ContextWindowBox,
  ideogram46HasMask,
  ideogram46SourceDimensions,
  nanoBanana3: fal.nanoBanana3,
  nanoBanana3HasStrokes,
  nanoBanana3StillInputs,
  nanoBanana3ReferenceImageCount: taggedReferenceImageCount,
});

export type GenerationGuardsResult = {
  submitDisabled: boolean;
  submitDisabledReason: string | null;
  generationBlockedReason: string | null;
  promptPlaceholderText: string;
  disablePromptInput: boolean;
  shouldValidateFalOptions: boolean;
  isNumImagesInvalid: boolean;
  isTextToImage: boolean;
  promptEmpty: boolean;
};

export function useGenerationGuards({
  apiProvider,
  appMode,
  tool,
  prompt,
  isKlingO3EditMode,
  hasSourceVideo,
  hasSourceAudio,
  isVideoMode,
  isUpscaleModel,
  isNanoBananaModel,
  isGptImageModel = false,
  isGrokModel, // Grok text-to-image flag.
  isGrokImagineVideoModel,
  isKlingVideoModel,
  isKlingV3VideoModel = false,
  isKlingO3VideoModel,
  isKlingV3ControlVideoModel,
  isVeo31VideoModel,
  isMiniMaxH3VideoModel = false,
  isFlux3VideoModel = false,
  flux3InputKind = 'optional-start-image',
  flux3ValidationError = null,
  miniMaxH3Variant = 'reference',
  miniMaxH3ReferenceAssetCount = 0,
  happyWanAction = 'generate',
  happyWanInputConflict,
  klingV4Variant = 'generate',
  museVideo2Variant = 'generate',
  isSeedance2VideoModel,
  seedance2Variant,
  seedance2ReferenceAssetCount,
  seedance2ReferenceVideoCount = 0,
  seedance2VolcengineModel = 'standard',
  isSeedance25VideoModel = false,
  seedance25Variant = 'reference',
  seedance25ReferenceAssetCount = 0,
  wan27VideoVariant,
  wan27ReferenceAssetCount = 0,
  veo31Variant,
  falModelId,
  falNumImages,
  activePrimaryImage,
  hasVideoLastFrameImage = false,
  primarySelectionMediaType,
  hasSelectedStillImage,
  selectedMediaCount,
  selectedStillImageCount,
  ideogram46EditPrecision,
  ideogram46ContextWindow,
  ideogram46ContextWindowBox,
  ideogram46HasMask = false,
  ideogram46SourceDimensions,
  nanoBanana3,
  nanoBanana3HasStrokes = false,
  nanoBanana3StillInputs,
  nanoBanana3ReferenceImageCount = 0,
}: Args, t: Translate = englishMessage): GenerationGuardsResult {
  const isKlingO3VideoInputMode = isKlingO3EditMode;
  const isHappyWan = isVideoMode && isHappyWanVideoModel(falModelId);
  const happyWanUsesSource = isHappyWan && happyWanAction !== 'generate';
  const isKlingV4 = isVideoMode && isKlingV4VideoModel(falModelId);
  const isKlingV45 = isVideoMode && isKlingV45VideoModel(falModelId);
  const isKlingV4EditMode = isKlingV4 && klingV4Variant === 'edit';
  const isMuseVideo2 = isVideoMode && isMuseVideo2Model(falModelId);
  const isMuseVideo2ContinueMode = isMuseVideo2 && museVideo2Variant === 'continue';
  const isWanVisionEnhancerVideoModel = isVideoMode && falModelId === WAN_VISION_ENHANCER_MODEL_ID;
  const isWanAnimateVideoModel = isVideoMode && falModelId === WAN_ANIMATE_MODEL_ID;
  const isFlux3ExtendMode = isVideoMode && isFlux3VideoModel && flux3InputKind === 'source-video';
  const isScailVideoModel = isVideoMode && falModelId === SCAIL_VIDEO_MODEL_ID;
  const isLipsyncVideoModel = isVideoMode && falModelId === SYNC_LIPSYNC_MODEL_ID;
  const isHeygenV3LipsyncVideoModel = isVideoMode && falModelId === HEYGEN_V3_LIPSYNC_MODEL_ID;
  const isWan27VideoModel = isVideoMode && falModelId === WAN_27_VIDEO_MODEL_ID;
  const isKlingV3SmartVideoModel = isVideoMode && (isKlingV3VideoModel || falModelId === KLING_V3_VIDEO_MODEL_ID);
  const isJimengMultiframeVideoModel = isVideoMode && falModelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID;
  const isWan27ReferenceMode = isWan27VideoModel && wan27VideoVariant === 'reference';
  const isWan27EditMode = isWan27VideoModel && wan27VideoVariant === 'edit';
  const isVeo31ExtendMode = isVeo31VideoModel && veo31Variant === 'extend';
  const isSeedance2ReferenceMode = isSeedance2VideoModel && seedance2Variant === 'reference';
  const isVolcengineSeedance2VideoModel = isSeedance2VideoModel && falModelId === SEEDANCE_2_VIDEO_MODEL_ID; // Edit/Extend only exist on the Volcengine backend.
  const isSeedance2EditMode = isVolcengineSeedance2VideoModel && seedance2Variant === 'edit';
  const isSeedance2ExtendMode = isVolcengineSeedance2VideoModel && seedance2Variant === 'extend';
  const isVolcengineSeedance25Model = isVolcengineSeedance2VideoModel && getSeedance2VolcengineModelCapabilities(seedance2VolcengineModel).family === '2.5';
  const seedance2VolcengineLabel = isVolcengineSeedance25Model ? 'Seedance 2.5' : 'Seedance 2';
  const seedance2VolcengineReferenceLimits = getSeedance2VolcengineReferenceLimits(isVolcengineSeedance2VideoModel ? seedance2VolcengineModel : undefined);
  const isSeedance25ReferenceMode = isSeedance25VideoModel && seedance25Variant === 'reference';
  const isJimengReferenceMode = (
    falModelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID && isSeedance2ReferenceMode
  ) || (
    falModelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID && isSeedance25ReferenceMode
  ); // Dreamina multimodal prompts are optional for both supported Seedance families.
  const isMiniMaxH3ReferenceMode = isMiniMaxH3VideoModel && miniMaxH3Variant === 'reference';
  const isWanVideoInputMode = isWanVisionEnhancerVideoModel || isWanAnimateVideoModel;
  const isAudioInputMode = isLipsyncVideoModel || isHeygenV3LipsyncVideoModel;
  const isFalVideoInputMode = isWanVideoInputMode
    || happyWanUsesSource
    || isKlingV4EditMode
    || isMuseVideo2ContinueMode
    || isAudioInputMode
    || isKlingV3ControlVideoModel
    || isVeo31ExtendMode
    || isFlux3ExtendMode
    || isScailVideoModel
    || isWan27EditMode;
  const isVideoInputMode = isKlingO3VideoInputMode || isFalVideoInputMode;
  const hasPrimaryImage = Boolean(activePrimaryImage);
  const hasSeedance2SmartUnsupportedSelection = apiProvider === 'fal'
    && isVideoMode
    && isSeedance2VideoModel
    && !isSeedance2ReferenceMode
    && !isSeedance2EditMode
    && !isSeedance2ExtendMode
    && primarySelectionMediaType !== null
    && !hasPrimaryImage;
  const hasSeedance25SmartUnsupportedSelection = apiProvider === 'fal'
    && isVideoMode
    && isSeedance25VideoModel
    && !isSeedance25ReferenceMode
    && primarySelectionMediaType !== null
    && !hasPrimaryImage;
  const hasMiniMaxH3StandardUnsupportedSelection = apiProvider === 'fal'
    && isVideoMode
    && isMiniMaxH3VideoModel
    && !isMiniMaxH3ReferenceMode
    && primarySelectionMediaType !== null
    && !hasPrimaryImage;
  const hasFlux3SmartUnsupportedSelection = apiProvider === 'fal'
    && isVideoMode
    && isFlux3VideoModel
    && flux3InputKind === 'optional-start-image'
    && (
      selectedMediaCount > 1
      || (primarySelectionMediaType !== null && !hasPrimaryImage)
    );
  const flux3SmartUnsupportedSelectionReason = hasFlux3SmartUnsupportedSelection
    ? 'Flux 3 Smart supports at most one selected still image. Clear extra images, videos, or audio.'
    : null;
  const hasWan27SmartUnsupportedSelection = apiProvider === 'fal'
    && isVideoMode
    && isWan27VideoModel
    && !isWan27ReferenceMode
    && !isWan27EditMode
    && primarySelectionMediaType === 'video'
    && !hasPrimaryImage;
  const hasKlingV3UnsupportedSelection = apiProvider === 'fal'
    && isVideoMode
    && isKlingV3SmartVideoModel
    && primarySelectionMediaType !== null
    && !hasPrimaryImage;
  const hasKlingV45UnsupportedSelection = apiProvider === 'fal'
    && isVideoMode
    && isKlingV45
    && primarySelectionMediaType !== null
    && !hasPrimaryImage;
  const klingV45PromptTooLong = apiProvider === 'fal'
    && isVideoMode
    && isKlingV45
    && !isKlingV45PromptWithinLimit(prompt);
  // Central place for prompt bar UX rules (disable states, placeholders) based on model/tool constraints.
  return (() => {
    const usingFal = apiProvider === 'fal';
    const isCanvasGenerationTool = tool === Tool.SELECTION || tool === Tool.FREE_SELECTION
      || (tool === Tool.BOUNDING_BOXES && usingFal && !isVideoMode && falModelId === FLUX_3_TEXT_TO_IMAGE_MODEL_ID);
    const hasPrimaryVideoSelected = primarySelectionMediaType === 'video';
    const isGrokImagineVideoEditMode = isGrokImagineVideoModel && hasPrimaryVideoSelected;
    const hasWanAnimateStillImage = isWanAnimateVideoModel ? hasSelectedStillImage : hasPrimaryImage;
    const hasScailStillImage = isScailVideoModel ? hasSelectedStillImage : hasPrimaryImage;
    const hasKlingV3ControlStillImage = isKlingV3ControlVideoModel ? hasSelectedStillImage : hasPrimaryImage;
    const isRecraftTextToImage = usingFal && !isVideoMode && isRecraftV4ProModel(falModelId); // Recraft t2i is Fal-only.
    const isTextToImage = (!hasPrimaryImage || isRecraftTextToImage) && !(isVideoMode && (
      (isVideoInputMode && hasSourceVideo) || isGrokImagineVideoEditMode
    ));
    const isSeedream55 = usingFal && !isVideoMode && Boolean(getSeedream55ModelProvider(falModelId));
    const isNanoBanana3 = usingFal && !isVideoMode && isNanoBanana3Model(falModelId);
    const nb3Settings = isNanoBanana3 ? resolveNanoBanana3Settings(nanoBanana3) : undefined;
    const promptEmpty = prompt.trim().length === 0;
    const isIdeogram46 = usingFal && !isVideoMode && isIdeogram46Model(falModelId);
    const shouldValidateFalOptions = usingFal
      && !isVideoMode
      && (isNanoBananaModel || (isNanoBanana3 && nb3Settings?.mode === 'create') || isGrokModel || isGptImageModel || isIdeogram46
        || isTokenHubNanoBananaModel(falModelId) || isSeedream55);
    const nb3Guard = nb3Settings
      ? evaluateNanoBanana3Guards({
          settings: nb3Settings,
          appMode,
          prompt,
          stillInputs: nanoBanana3StillInputs ?? [],
          selectedStillImageCount,
          hasPrimaryImage,
          hasSourceVideo,
          hasStrokes: nanoBanana3HasStrokes,
          selectedMediaCount,
          referenceImageCount: nanoBanana3ReferenceImageCount,
          uniqueStillImageCount: nanoBanana3StillInputs?.length ?? selectedStillImageCount,
          shortcut: t('prompt.generateShortcut'),
        })
      : null;
    const nanoBanana3ValidationError = nb3Guard?.error ? renderUiMessage(nb3Guard.error, t) : null;
    const ideogram46ValidationError = (() => {
      if (!isIdeogram46 || isTextToImage || ideogram46EditPrecision !== 'high') return null;
      if (ideogram46ContextWindow === 'auto' && !ideogram46HasMask) {
        return t('model.status.ideogramAutoContextRequiresMask');
      }
      if (ideogram46ContextWindow === 'box') {
        const boxCheck = validateIdeogram46ContextWindowBox(ideogram46ContextWindowBox, ideogram46SourceDimensions);
        if (boxCheck.valid === false) return t(boxCheck.reasonKey);
      }
      return null;
    })();
    const falNumImageMax = getFalNumImageMaxForModel(falModelId); // Read output cap from active model.
    const isNumImagesInvalid =
      !Number.isFinite(falNumImages) ||
      falNumImages < 1 ||
      falNumImages > falNumImageMax;
    const hasWan27ReferenceAssets = wan27ReferenceAssetCount > 0;
    const jimengMultiframeDisabledReason = usingFal && isJimengMultiframeVideoModel
      ? getJimengMultiframeDisabledReason(prompt, selectedMediaCount, selectedStillImageCount)
      : null;
    const isWanPromptOptional = usingFal && (isWanVideoInputMode || (isWan27VideoModel && !isWan27ReferenceMode && !isWan27EditMode && hasPrimaryImage));
    const isKlingV3ControlPromptOptional = usingFal && isKlingV3ControlVideoModel; // Kling Control v3 prompt is optional.
    const isKlingV45PromptOptional = usingFal && isKlingV45 && (hasPrimaryImage || hasVideoLastFrameImage);
    const isLipsyncPromptOptional = usingFal && isAudioInputMode;
    const isNanoBanana3PromptOptional = Boolean(nb3Guard?.promptOptional);
    const requiresPrompt = !(usingFal && (isUpscaleModel || isNanoBanana3PromptOptional || isWanPromptOptional || isKlingV3ControlPromptOptional || isKlingV45PromptOptional || isLipsyncPromptOptional || isJimengReferenceMode));
    const isPromptMissing = requiresPrompt && promptEmpty;
    const requiresSelectedImageForUpscale = usingFal && isUpscaleModel && isTextToImage;
    const requiresSelectedImageForVideo = usingFal && isVideoMode && !isHappyWan && !isKlingV4 && !isKlingV45 && !isMuseVideo2 && !isKlingV3SmartVideoModel && !isMiniMaxH3VideoModel && !isFlux3VideoModel && !isSeedance2VideoModel && !isSeedance25VideoModel && !isWan27VideoModel && !isVideoInputMode && !hasPrimaryImage && !isGrokImagineVideoEditMode;
    const requiresSelectedImageForWanAnimate = usingFal && isWanAnimateVideoModel && !hasWanAnimateStillImage;
    const requiresSelectedImageForKlingV3Control = usingFal && isKlingV3ControlVideoModel && !hasKlingV3ControlStillImage;
    const requiresSelectedImageForScail = usingFal && isScailVideoModel && !hasScailStillImage;
    const requiresSourceVideoForVideoInput = usingFal && isVideoMode && (isVideoInputMode || isFlux3ExtendMode) && !hasSourceVideo;
    const requiresSourceAudioForVideoInput = usingFal && isVideoMode && isAudioInputMode && !hasSourceAudio;
    const nb3SkipsEditToolConstraint = Boolean(nb3Guard) && (nb3Settings?.mode !== 'create' || nb3Guard?.isVideoRoute === true);
    const editConstraintsActive = !isVideoMode && !isTextToImage && !isUpscaleModel && !nb3SkipsEditToolConstraint && (
      appMode === 'CANVAS' && !isCanvasGenerationTool
    );

    const retiredModelReason = usingFal && falModelId === INFINITALK_VIDEO_MODEL_ID ? t('generation.videoModelRetired') : null;
    const submitDisabled = retiredModelReason !== null || isPromptMissing ||
      (shouldValidateFalOptions && isNumImagesInvalid) ||
      ideogram46ValidationError !== null ||
      nanoBanana3ValidationError !== null ||
      (usingFal && isMiniMaxH3ReferenceMode && miniMaxH3ReferenceAssetCount === 0) ||
      (usingFal && isSeedance2ReferenceMode && seedance2ReferenceAssetCount === 0) ||
      (usingFal && isSeedance2EditMode && seedance2ReferenceVideoCount === 0) ||
      (usingFal && isSeedance2ExtendMode && seedance2ReferenceVideoCount === 0) ||
      (usingFal && isSeedance25ReferenceMode && seedance25ReferenceAssetCount === 0) ||
      (usingFal && isWan27ReferenceMode && !hasWan27ReferenceAssets) ||
      (usingFal && isFlux3VideoModel && flux3ValidationError !== null) ||
      jimengMultiframeDisabledReason !== null ||
      (usingFal && isHappyWan && Boolean(happyWanInputConflict)) ||
      hasSeedance2SmartUnsupportedSelection ||
      hasSeedance25SmartUnsupportedSelection ||
      hasMiniMaxH3StandardUnsupportedSelection ||
      hasFlux3SmartUnsupportedSelection ||
      hasWan27SmartUnsupportedSelection ||
      hasKlingV3UnsupportedSelection ||
      hasKlingV45UnsupportedSelection ||
      klingV45PromptTooLong ||
      requiresSelectedImageForUpscale ||
      requiresSelectedImageForVideo ||
      requiresSelectedImageForWanAnimate ||
      requiresSelectedImageForKlingV3Control ||
      requiresSelectedImageForScail ||
      requiresSourceVideoForVideoInput ||
      requiresSourceAudioForVideoInput ||
      editConstraintsActive;

    const promptPlaceholderText = (() => {
      if (isVideoMode) {
        if (isHappyWan) return t(HAPPY_WAN_PLACEHOLDERS[happyWanAction]);
        if (isKlingV45) {
          if (hasKlingV45UnsupportedSelection) {
            return t('prompt.klingV45Still');
          }
          return hasPrimaryImage || hasVideoLastFrameImage
            ? t('prompt.klingV45Frames')
            : t('prompt.klingV45Text');
        }
        if (isKlingV4) {
          return isKlingV4EditMode
            ? t('prompt.klingEditSource')
            : t('prompt.klingIntro');
        }
        if (isMuseVideo2) {
          return isMuseVideo2ContinueMode
            ? t('prompt.museVideo2Continue')
            : t('prompt.museVideo2Generate');
        }
        if (flux3SmartUnsupportedSelectionReason) {
          return selectedMediaCount > 1
            ? flux3SmartUnsupportedSelectionReason
            : t('prompt.imageStartOnly', { model: 'Flux 3 Smart' });
        }
        if (isMiniMaxH3VideoModel) {
          if (isMiniMaxH3ReferenceMode) {
            return miniMaxH3ReferenceAssetCount > 0
              ? t('prompt.h3TagLimits', { images: SEEDANCE_REFERENCE_IMAGE_LIMIT, videos: SEEDANCE_REFERENCE_VIDEO_LIMIT, audios: SEEDANCE_REFERENCE_AUDIO_LIMIT })
              : t('prompt.h3References');
          }
          if (hasMiniMaxH3StandardUnsupportedSelection) {
            return t('prompt.h3StillOnly');
          }
          return hasPrimaryImage
            ? t('prompt.motionOrEnd')
            : t('prompt.videoOrImageShort');
        }
        if (isSeedance2VideoModel) {
          if (isSeedance2EditMode) {
            return seedance2ReferenceVideoCount > 0
              ? t('prompt.editTaggedVideo')
              : t('prompt.seedanceSourceNeeded', { model: seedance2VolcengineLabel });
          }
          if (isSeedance2ExtendMode) {
            return seedance2ReferenceVideoCount > 0
              ? isVolcengineSeedance25Model
                ? t('prompt.extendTaggedVideo')
                : t('prompt.chainVideo')
              : t(isVolcengineSeedance25Model ? 'prompt.seedanceExtendTagsImages' : 'prompt.seedanceExtendTags', {
                  model: seedance2VolcengineLabel,
                  videos: seedance2VolcengineReferenceLimits.videos,
                });
          }
          if (isSeedance2ReferenceMode) {
            return seedance2ReferenceAssetCount > 0
              ? t('prompt.seedanceTagLimits', { model: seedance2VolcengineLabel, images: seedance2VolcengineReferenceLimits.images, videos: seedance2VolcengineReferenceLimits.videos, audios: seedance2VolcengineReferenceLimits.audios })
              : t('prompt.seedanceTagAssets', { model: seedance2VolcengineLabel });
          }
          if (hasSeedance2SmartUnsupportedSelection) {
            return t('prompt.seedanceStill', { model: seedance2VolcengineLabel });
          }
          if (hasPrimaryImage) {
            return t('prompt.motionOrEndFrame');
          }
          return t('prompt.videoOrImage');
        }
        if (isSeedance25VideoModel) {
          if (isSeedance25ReferenceMode) {
            return seedance25ReferenceAssetCount > 0
              ? t('prompt.seedanceTagLimits', { images: SEEDANCE25_REFERENCE_IMAGE_LIMIT, videos: SEEDANCE25_REFERENCE_VIDEO_LIMIT, audios: SEEDANCE25_REFERENCE_AUDIO_LIMIT, model: 'Seedance 2.5' })
              : t('prompt.seedance25Reference');
          }
          if (hasSeedance25SmartUnsupportedSelection) {
            return t('prompt.seedance25Still');
          }
          return hasPrimaryImage
            ? t('prompt.motionOrEndFrame')
            : t('prompt.videoOrImage');
        }
        if (isWan27VideoModel) {
          if (isWan27EditMode) {
            return hasSourceVideo
              ? t('prompt.videoEdit')
              : t('prompt.wanSelectEdit');
          }
          if (isWan27ReferenceMode) {
            return hasWan27ReferenceAssets
              ? t('prompt.wanReference')
              : t('prompt.wanReferenceNeeded');
          }
          if (hasWan27SmartUnsupportedSelection) {
            return t('prompt.wanStill');
          }
          if (hasPrimaryImage) {
            return t('prompt.optionalEnd');
          }
          return t('prompt.videoOrImage');
        }
        if (isKlingV3SmartVideoModel) {
          if (hasKlingV3UnsupportedSelection) {
            return t('prompt.klingStill');
          }
          if (hasPrimaryImage) {
            return t('prompt.klingFirstShot');
          }
          return t('prompt.klingVideo');
        }
        if (isHeygenV3LipsyncVideoModel) {
          return t('prompt.heygenRange');
        }
        if (isLipsyncVideoModel) {
          return t('prompt.lipsyncInputs', { model: getFalModelLabel(falModelId as FalModelId) });
        }
        if (isWanAnimateVideoModel) {
          if (!hasSourceVideo) {
            return t('prompt.replaceCharacterVideo', { model: getFalModelLabel(falModelId as FalModelId) });
          }
          if (!hasWanAnimateStillImage) {
            return t('prompt.replaceCharacterImage', { model: getFalModelLabel(falModelId as FalModelId) });
          }
          return t('prompt.readyNoPrompt', { model: getFalModelLabel(falModelId as FalModelId) });
        }
        if (isScailVideoModel) {
          if (!hasSourceVideo) {
            return t('prompt.motionThenImage');
          }
          return hasScailStillImage
            ? t('prompt.motionApply')
            : t('prompt.animateReference');
        }
        if (isKlingV3ControlVideoModel) {
          if (!hasSourceVideo) {
            return t('prompt.motionDriver');
          }
          return hasKlingV3ControlStillImage
            ? t('prompt.motionTransfer')
            : t('prompt.motionCharacter');
        }
        if (isGrokImagineVideoEditMode) {
          return t('prompt.videoEdit');
        }
        if (hasPrimaryImage) {
          return t('prompt.motionFromImage');
        }
        if (isVideoInputMode) {
          if (isFlux3ExtendMode) {
            return hasSourceVideo
              ? t('prompt.extendVideo')
              : t('prompt.selectToExtend');
          }
          if (hasSourceVideo) {
            if (isWanVideoInputMode) {
              return t('prompt.enhanceVideo');
            }
            if (isKlingO3EditMode) {
              return t('prompt.videoEdit');
            }
            if (isKlingO3VideoModel) {
              return t('prompt.imageToScene');
            }
            return t('prompt.nextBasedOnReference');
          }
          if (isWanVideoInputMode) {
            return t('prompt.selectToEnhance');
          }
          if (isKlingO3EditMode) {
            return t('prompt.selectToEdit');
          }
          if (isKlingO3VideoModel) {
            return t('prompt.selectImageVideo');
          }
          return t('prompt.selectNextShot');
        }
        if (isGrokImagineVideoModel) {
          return t('prompt.selectImageOrVideo');
        }
        return t('prompt.selectImageDescribeVideo');
      }
      if (nb3Guard) {
        return renderUiMessage(nb3Guard.placeholder, t);
      }
      if (usingFal && isUpscaleModel) {
        return t('prompt.upscaleInputs', { model: getFalModelLabel(falModelId as FalModelId) });
      }
      return isTextToImage
        ? t('prompt.textToImage')
        : t('prompt.describeEdit');
    })();
    const disablePromptInput = usingFal && (isUpscaleModel || Boolean(nb3Guard?.disablePromptInput) || isLipsyncVideoModel || isWanAnimateVideoModel);

    const generationBlockedReason = retiredModelReason ?? ideogram46ValidationError ?? nanoBanana3ValidationError ?? flux3SmartUnsupportedSelectionReason
      ?? (usingFal && isHappyWan && happyWanInputConflict ? t(happyWanInputConflict) : null)
      ?? (usingFal && isKlingV4EditMode && !hasSourceVideo ? t('prompt.klingSourceRequired') : null)
      ?? (usingFal && isMuseVideo2ContinueMode && !hasSourceVideo ? t('prompt.museVideo2SourceRequired') : null)
      ?? (hasKlingV45UnsupportedSelection ? t('prompt.klingV45Still') : null)
      ?? (klingV45PromptTooLong ? t('generation.klingV45PromptLimit') : null)
      ?? (hasSeedance2SmartUnsupportedSelection ? t('prompt.seedanceStill', { model: seedance2VolcengineLabel }) : null)
      ?? (hasSeedance25SmartUnsupportedSelection ? t('prompt.seedance25Still') : null)
      ?? (hasMiniMaxH3StandardUnsupportedSelection ? t('prompt.h3StillOnly') : null)
      ?? (hasWan27SmartUnsupportedSelection ? t('prompt.wanStill') : null)
      ?? (hasKlingV3UnsupportedSelection ? t('prompt.klingStill') : null)
      ?? (usingFal && isFlux3VideoModel ? flux3ValidationError : null)
      ?? jimengMultiframeDisabledReason;

    return {
      submitDisabled,
      generationBlockedReason,
      submitDisabledReason: !prompt && nb3Guard?.placeholderExplainsError ? null : generationBlockedReason,
      promptPlaceholderText,
      disablePromptInput,
      shouldValidateFalOptions,
      isNumImagesInvalid,
      isTextToImage,
      promptEmpty,
    };
  })();
}
