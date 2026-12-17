import { getSeedance2VolcengineModelCapabilities } from './volcengineModels';
import type { PromptBarControlsInput } from './promptBarConfig';
import {
  CRYSTAL_UPSCALER_MODEL_ID,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  KLING_V3_CONTROL_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  SEEDANCE_15_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SEEDVR_UPSCALER_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  isJimengSeedance2VideoModel,
  isKlingO3VideoModelId,
  isNanoBananaEditModelId,
  isSeedance2VideoModel as isSeedance2VideoModelId,
  type FalModelMode,
} from './modelConfig';
import type { UseFalSettingsResult } from '../hooks/useFalSettings';
import type { ImageDimensions } from '../types';
import { resolveHappyWanSettings, type HappyWanSettings } from './happyWanConfig';
import { isKlingV4VideoModel } from './klingV4Config';
import { isKlingV45VideoModel } from './klingV45Config';
import { isMuseVideo2Model } from './museVideo2Config';

type PromptBarModelFlagKey =
  | 'isVideoMode' | 'usingFal' | 'isNanoBananaModel'
  | 'isFlux3ImageModel' | 'isUpscaleModel'
  | 'isKlingVideoModel' | 'isKlingV4VideoModel' | 'isKlingV45VideoModel' | 'isMuseVideo2Model' | 'isKlingV3VideoModel' | 'isKlingO3VideoModel' | 'isKlingV3ControlVideoModel'
  | 'isWanAnimateVideoModel' | 'isLipsyncVideoModel' | 'isHeygenV3LipsyncVideoModel'
  | 'isGrokImagineVideoModel' | 'isVeo31VideoModel' | 'isWan27VideoModel'
  | 'isMiniMaxH3VideoModel' | 'isFlux3VideoModel' | 'isSeedance15VideoModel' | 'isSeedance2VideoModel'
  | 'isFalSeedance2VideoModel' | 'isSeedance25VideoModel' | 'isJimengSeedance2VideoModel'
  | 'isJimengSeedance25VideoModel' | 'isJimengMultiframeVideoModel';

export type PromptBarModelFlags = Pick<PromptBarControlsInput, PromptBarModelFlagKey>;

// Every model flag derives from the active model id, matching the useFalSettings
// derivations. All flags are mode-gated: a stale video-mode selection can no longer
// leak video controls into image mode (previously possible for the Jimeng flags).
export const derivePromptBarModelFlags = (
  apiProvider: 'google' | 'fal',
  modelId: string,
  modelMode: FalModelMode,
): PromptBarModelFlags => {
  const isVideoMode = modelMode === 'video';
  return {
    isVideoMode,
    usingFal: apiProvider === 'fal',
    isNanoBananaModel: !isVideoMode && isNanoBananaEditModelId(modelId),
    isFlux3ImageModel: !isVideoMode && modelId === FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
    isUpscaleModel: !isVideoMode && (modelId === CRYSTAL_UPSCALER_MODEL_ID || modelId === SEEDVR_UPSCALER_MODEL_ID),
    isKlingVideoModel: isVideoMode && modelId === KLING_VIDEO_MODEL_ID,
    isKlingV4VideoModel: isVideoMode && isKlingV4VideoModel(modelId),
    isKlingV45VideoModel: isVideoMode && isKlingV45VideoModel(modelId),
    isMuseVideo2Model: isVideoMode && isMuseVideo2Model(modelId),
    isKlingV3VideoModel: isVideoMode && modelId === KLING_V3_VIDEO_MODEL_ID,
    isKlingO3VideoModel: isVideoMode && isKlingO3VideoModelId(modelId),
    isKlingV3ControlVideoModel: isVideoMode && modelId === KLING_V3_CONTROL_VIDEO_MODEL_ID,
    isWanAnimateVideoModel: isVideoMode && modelId === WAN_ANIMATE_MODEL_ID,
    isLipsyncVideoModel: isVideoMode && modelId === SYNC_LIPSYNC_MODEL_ID,
    isHeygenV3LipsyncVideoModel: isVideoMode && modelId === HEYGEN_V3_LIPSYNC_MODEL_ID,
    isGrokImagineVideoModel: isVideoMode && modelId === GROK_IMAGINE_VIDEO_MODEL_ID,
    isVeo31VideoModel: isVideoMode && modelId === VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
    isWan27VideoModel: isVideoMode && modelId === WAN_27_VIDEO_MODEL_ID,
    isMiniMaxH3VideoModel: isVideoMode && modelId === MINIMAX_H3_VIDEO_MODEL_ID,
    isFlux3VideoModel: isVideoMode && modelId === FLUX_3_VIDEO_MODEL_ID,
    isSeedance15VideoModel: isVideoMode && modelId === SEEDANCE_15_VIDEO_MODEL_ID,
    isSeedance2VideoModel: isVideoMode && isSeedance2VideoModelId(modelId),
    isFalSeedance2VideoModel: isVideoMode && modelId === FAL_SEEDANCE_2_VIDEO_MODEL_ID,
    isSeedance25VideoModel: isVideoMode && (modelId === FAL_SEEDANCE_25_VIDEO_MODEL_ID || modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID),
    isJimengSeedance2VideoModel: isVideoMode && (
      isJimengSeedance2VideoModel(modelId)
      || modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID
      || modelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID
    ),
    isJimengSeedance25VideoModel: isVideoMode && modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
    isJimengMultiframeVideoModel: isVideoMode && modelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  };
};

const PROMPT_BAR_VALUE_KEYS = [
  'falVideoDuration', 'klingVariant',
  'happyWan', 'klingV4Variant', 'klingV4Resolution', 'klingV4AspectRatio', 'klingV4Duration',
  'klingV45Resolution', 'klingV45AspectRatio', 'klingV45Duration',
  'museVideo2Variant', 'museVideo2Resolution', 'museVideo2AspectRatio', 'museVideo2Duration',
  'klingV3Duration', 'klingV3GenerateAudio', 'klingV3CfgScale', 'klingV3MultiPromptEnabled', 'klingV3Shot1Duration', 'klingV3Shot2Duration',
  'klingO3Variant', 'klingO3Duration', 'klingO3GenerateAudio', 'klingO3KeepAudio',
  'klingV3ControlKeepSound', 'klingV3ControlOrientation',
  'wanTargetResolution', 'wanCreativity',
  'wanAnimateVariant', 'wanAnimateSteps', 'wanAnimateResolution', 'wanAnimateShift', 'wanAnimateQuality', 'wanAnimateUseTurbo',
  'lipsyncSyncMode',
  'heygenEnableCaption', 'heygenEnableDynamicDuration', 'heygenDisableMusicTrack', 'heygenEnableSpeechEnhancement',
  'grokImagineVideoDuration', 'grokImagineVideoResolution', 'grokImagineVideoAspectRatio',
  'veo31Variant', 'veo31Duration', 'veo31Resolution', 'veo31AspectRatio', 'veo31GenerateAudio',
  'wan27VideoResolution', 'wan27VideoDuration', 'wan27VideoAspectRatio', 'wan27VideoPromptExpansion', 'wan27VideoVariant', 'wan27VideoAudioSetting',
  'miniMaxH3Variant', 'miniMaxH3AspectRatio', 'miniMaxH3Duration',
  'flux3Variant', 'flux3AspectRatio', 'flux3Resolution', 'flux3Duration', 'flux3GenerateAudio', 'flux3KeyframeTimings',
  'seedance15AspectRatio', 'seedance15Resolution', 'seedance15Duration', 'seedance15CameraFixed', 'seedance15Audio',
  'seedance2Variant', 'seedance2JimengModelVersion', 'seedance2VolcengineModel',
  'seedance2AspectRatio', 'seedance2Resolution', 'seedance2Duration',
  'jimengMultiframeDuration', 'jimengMultiframeResolution',
  'seedance2GenerateAudio', 'seedance2CameraFixed', 'seedance2OutputFormat', 'seedanceArkSettings',
  'seedance25Variant', 'seedance25AspectRatio', 'seedance25Resolution', 'seedance25Duration', 'seedance25GenerateAudio', 'seedance25Draft',
  'flux3ImageAspectRatio', 'flux3ImageResolution',
  'recraftImageSize', 'recraftBackgroundColor', 'recraftColors',
  'grokImageAspectRatio', 'grokImageResolution', 'grokImageQuality', 'grokImageOutputFormat',
  'grokImagePassthrough', 'grokImageEnableSafetyChecker',
  'seedream55Background',
  'seedream55OutputFormat',
  'gptImage26Quality',
  'gptImage26Background',
  'gptImage26ReasoningEffort',
  'gptImage26FrameCount',
  'gptImage26FrameDurationMs',
  'gptImage26OutputFormat',
  'gptImage25Variant', 'gptImage25Background', 'gptImage25Quality',
  'tokenHubGptImage25Variant', 'tokenHubGptImage25Background', 'tokenHubGptImage25Quality',
  'tokenHubNanoBananaThinkingLevel',
  'krea3Variant', 'krea3ReasoningLevel',
  'nanoBananaWebSearch', 'nanoBananaThinkingLevel', 'nanoBanana3',
  'ideogram46Quality', 'ideogram46EditPrecision', 'ideogram46Background', 'ideogram46PromptExpansion',
  'ideogram46AnnotationMode', 'ideogram46ContextWindow', 'ideogram46ContextWindowBox',
  'falScaleFactor', 'falCreativity', 'falNoiseScale',
  'falImageSizeSelection', 'falAspectRatioSelection', 'falResolutionSelection', 'falNumImages',
] as const;

type PromptBarValueKey = typeof PROMPT_BAR_VALUE_KEYS[number];
export type PromptBarSettingsValues = Pick<PromptBarControlsInput, PromptBarValueKey>;

type PromptBarHandlerKey = Extract<keyof PromptBarControlsInput, `on${string}`>;
export type PromptBarHandlerSet = Pick<PromptBarControlsInput, PromptBarHandlerKey>;

// The footer bar reads every value straight from live fal state — key names match 1:1.
const pickFooterPromptBarValues = (fal: UseFalSettingsResult): PromptBarSettingsValues => {
  const values = {} as { [Key in PromptBarValueKey]: PromptBarSettingsValues[Key] };
  for (const key of PROMPT_BAR_VALUE_KEYS) {
    (values as Record<string, unknown>)[key] = fal[key];
  }
  return values;
};

type FooterFlux3Handlers = {
  onFlux3DurationChange: (value: string) => void;
  onFlux3KeyframeTimingChange: (imageId: string, timestampSeconds: number) => void;
};

// Footer handlers map straight onto the useFalSettings handler surface; Flux 3
// duration/keyframe edits run through useFlux3PromptState instead.
const createFooterPromptBarHandlers = (
  fal: UseFalSettingsResult,
  flux3: FooterFlux3Handlers,
): PromptBarHandlerSet => ({
  onFalVideoDurationChange: fal.handleFalVideoDurationChange,
  onKlingVariantChange: fal.handleKlingVariantChange,
  onHappyWanChange: fal.updateHappyWan,
  onKlingV4VariantChange: fal.handleKlingV4VariantChange,
  onKlingV4ResolutionChange: fal.handleKlingV4ResolutionChange,
  onKlingV4AspectRatioChange: fal.handleKlingV4AspectRatioChange,
  onKlingV4DurationChange: fal.handleKlingV4DurationChange,
  onKlingV45ResolutionChange: fal.handleKlingV45ResolutionChange,
  onKlingV45AspectRatioChange: fal.handleKlingV45AspectRatioChange,
  onKlingV45DurationChange: fal.handleKlingV45DurationChange,
  onMuseVideo2VariantChange: fal.handleMuseVideo2VariantChange,
  onMuseVideo2ResolutionChange: fal.handleMuseVideo2ResolutionChange,
  onMuseVideo2AspectRatioChange: fal.handleMuseVideo2AspectRatioChange,
  onMuseVideo2DurationChange: fal.handleMuseVideo2DurationChange,
  onKlingV3DurationChange: fal.handleKlingV3DurationChange,
  onKlingV3GenerateAudioChange: fal.handleKlingV3GenerateAudioChange,
  onKlingV3CfgScaleChange: fal.handleKlingV3CfgScaleChange,
  onKlingV3MultiPromptEnabledChange: fal.handleKlingV3MultiPromptEnabledChange,
  onKlingV3Shot1DurationChange: fal.handleKlingV3Shot1DurationChange,
  onKlingV3Shot2DurationChange: fal.handleKlingV3Shot2DurationChange,
  onKlingO3VariantChange: fal.handleKlingO3VariantChange,
  onKlingO3DurationChange: fal.handleKlingO3DurationChange,
  onKlingO3GenerateAudioChange: fal.handleKlingO3GenerateAudioChange,
  onKlingO3KeepAudioChange: fal.handleKlingO3KeepAudioChange,
  onKlingV3ControlKeepSoundChange: fal.handleKlingV3ControlKeepSoundChange,
  onKlingV3ControlOrientationChange: fal.handleKlingV3ControlOrientationChange,
  onWanTargetResolutionChange: fal.handleWanTargetResolutionChange,
  onWanCreativityChange: fal.handleWanCreativityChange,
  onWanAnimateVariantChange: fal.handleWanAnimateVariantChange,
  onWanAnimateStepsChange: fal.handleWanAnimateStepsChange,
  onWanAnimateResolutionChange: fal.handleWanAnimateResolutionChange,
  onWanAnimateShiftChange: fal.handleWanAnimateShiftChange,
  onWanAnimateQualityChange: fal.handleWanAnimateQualityChange,
  onWanAnimateTurboChange: fal.handleWanAnimateTurboChange,
  onLipsyncSyncModeChange: fal.handleLipsyncSyncModeChange,
  onHeygenEnableCaptionChange: fal.handleHeygenEnableCaptionChange,
  onHeygenEnableDynamicDurationChange: fal.handleHeygenEnableDynamicDurationChange,
  onHeygenDisableMusicTrackChange: fal.handleHeygenDisableMusicTrackChange,
  onHeygenEnableSpeechEnhancementChange: fal.handleHeygenEnableSpeechEnhancementChange,
  onGrokImagineVideoDurationChange: fal.handleGrokImagineVideoDurationChange,
  onGrokImagineVideoResolutionChange: fal.handleGrokImagineVideoResolutionChange,
  onGrokImagineVideoAspectRatioChange: fal.handleGrokImagineVideoAspectRatioChange,
  onVeo31VariantChange: fal.handleVeo31VariantChange,
  onVeo31DurationChange: fal.handleVeo31DurationChange,
  onVeo31ResolutionChange: fal.handleVeo31ResolutionChange,
  onVeo31AspectRatioChange: fal.handleVeo31AspectRatioChange,
  onVeo31GenerateAudioChange: fal.handleVeo31GenerateAudioChange,
  onWan27VideoResolutionChange: fal.handleWan27VideoResolutionChange,
  onWan27VideoDurationChange: fal.handleWan27VideoDurationChange,
  onWan27VideoAspectRatioChange: fal.handleWan27VideoAspectRatioChange,
  onWan27VideoPromptExpansionChange: fal.handleWan27VideoPromptExpansionChange,
  onWan27VideoVariantChange: fal.handleWan27VideoVariantChange,
  onWan27VideoAudioSettingChange: fal.handleWan27VideoAudioSettingChange,
  onMiniMaxH3VariantChange: fal.handleMiniMaxH3VariantChange,
  onMiniMaxH3AspectRatioChange: fal.handleMiniMaxH3AspectRatioChange,
  onMiniMaxH3DurationChange: fal.handleMiniMaxH3DurationChange,
  onFlux3VariantChange: fal.handleFlux3VariantChange,
  onFlux3AspectRatioChange: fal.handleFlux3AspectRatioChange,
  onFlux3ResolutionChange: fal.handleFlux3ResolutionChange,
  onFlux3DurationChange: flux3.onFlux3DurationChange,
  onFlux3GenerateAudioChange: fal.handleFlux3GenerateAudioChange,
  onFlux3KeyframeTimingChange: flux3.onFlux3KeyframeTimingChange,
  onSeedance15AspectRatioChange: fal.handleSeedance15AspectRatioChange,
  onSeedance15ResolutionChange: fal.handleSeedance15ResolutionChange,
  onSeedance15DurationChange: fal.handleSeedance15DurationChange,
  onSeedance15CameraFixedChange: fal.handleSeedance15CameraFixedChange,
  onSeedance15AudioChange: fal.handleSeedance15AudioChange,
  onSeedance2VariantChange: fal.handleSeedance2VariantChange,
  onSeedance2JimengModelVersionChange: fal.handleSeedance2JimengModelVersionChange,
  onSeedance2VolcengineModelChange: fal.handleSeedance2VolcengineModelChange,
  onSeedance2AspectRatioChange: fal.handleSeedance2AspectRatioChange,
  onSeedance2ResolutionChange: fal.handleSeedance2ResolutionChange,
  onSeedance2DurationChange: fal.handleSeedance2DurationChange,
  onJimengMultiframeDurationChange: fal.setJimengMultiframeDuration,
  onJimengMultiframeResolutionChange: fal.setJimengMultiframeResolution,
  onSeedance2GenerateAudioChange: fal.handleSeedance2GenerateAudioChange,
  onSeedance2CameraFixedChange: fal.handleSeedance2CameraFixedChange,
  onSeedance2OutputFormatChange: fal.handleSeedance2OutputFormatChange,
  onSeedanceArkSettingsChange: fal.setSeedanceArkSettings,
  onSeedance25VariantChange: fal.handleSeedance25VariantChange,
  onSeedance25AspectRatioChange: fal.handleSeedance25AspectRatioChange,
  onSeedance25ResolutionChange: fal.handleSeedance25ResolutionChange,
  onSeedance25DurationChange: fal.handleSeedance25DurationChange,
  onSeedance25GenerateAudioChange: fal.handleSeedance25GenerateAudioChange,
  onSeedance25DraftChange: fal.handleSeedance25DraftChange,
  onFlux3ImageAspectRatioChange: fal.handleFlux3ImageAspectRatioChange,
  onFlux3ImageResolutionChange: fal.handleFlux3ImageResolutionChange,
  onRecraftImageSizeChange: fal.handleRecraftImageSizeChange,
  onRecraftBackgroundColorChange: fal.handleRecraftBackgroundColorChange,
  onRecraftColorChange: fal.handleRecraftColorChange,
  onRecraftAddColor: fal.handleRecraftAddColor,
  onRecraftRemoveColor: fal.handleRecraftRemoveColor,
  onRecraftColorsChange: fal.handleRecraftColorsChange,
  onNanoBananaWebSearchChange: fal.handleNanoBananaWebSearchChange,
  onNanoBananaThinkingLevelChange: fal.handleNanoBananaThinkingLevelChange,
  onNanoBanana3Change: fal.handleNanoBanana3Change,
  onSeedream55BackgroundChange: fal.handleSeedream55BackgroundChange,
  onSeedream55OutputFormatChange: fal.handleSeedream55OutputFormatChange,
  onGptImage26QualityChange: fal.handleGptImage26QualityChange,
  onGptImage26BackgroundChange: fal.handleGptImage26BackgroundChange,
  onGptImage26ReasoningEffortChange: fal.handleGptImage26ReasoningEffortChange,
  onGptImage26FrameCountChange: fal.handleGptImage26FrameCountChange,
  onGptImage26FrameDurationMsChange: fal.handleGptImage26FrameDurationMsChange,
  onGptImage26OutputFormatChange: fal.handleGptImage26OutputFormatChange,
  onGptImage25QualityChange: fal.handleGptImage25QualityChange,
  onIdeogram46QualityChange: fal.handleIdeogram46QualityChange,
  onIdeogram46EditPrecisionChange: fal.handleIdeogram46EditPrecisionChange,
  onIdeogram46BackgroundChange: fal.handleIdeogram46BackgroundChange,
  onIdeogram46PromptExpansionChange: fal.handleIdeogram46PromptExpansionChange,
  onIdeogram46AnnotationModeChange: fal.handleIdeogram46AnnotationModeChange,
  onIdeogram46ContextWindowChange: fal.handleIdeogram46ContextWindowChange,
  onIdeogram46ContextWindowBoxChange: fal.handleIdeogram46ContextWindowBoxChange,
  onGptImage25BackgroundChange: fal.handleGptImage25BackgroundChange,
  onGptImage25VariantChange: fal.handleGptImage25VariantChange,
  onTokenHubGptImage25QualityChange: fal.handleTokenHubGptImage25QualityChange,
  onTokenHubGptImage25BackgroundChange: fal.handleTokenHubGptImage25BackgroundChange,
  onTokenHubGptImage25VariantChange: fal.handleTokenHubGptImage25VariantChange,
  onTokenHubNanoBananaThinkingLevelChange: fal.handleTokenHubNanoBananaThinkingLevelChange,
  onKrea3VariantChange: fal.handleKrea3VariantChange,
  onKrea3ReasoningLevelChange: fal.handleKrea3ReasoningLevelChange,
  onGrokImageAspectRatioChange: fal.handleGrokImageAspectRatioChange,
  onGrokImageResolutionChange: fal.handleGrokImageResolutionChange,
  onGrokImageQualityChange: fal.handleGrokImageQualityChange,
  onGrokImageOutputFormatChange: fal.handleGrokImageOutputFormatChange,
  onGrokImagePassthroughChange: fal.handleGrokImagePassthroughChange,
  onGrokImageEnableSafetyCheckerChange: fal.handleGrokImageEnableSafetyCheckerChange,
  onFalScaleFactorChange: fal.handleFalScaleFactorChange,
  onFalCreativityChange: fal.handleFalCreativityChange,
  onFalNoiseScaleChange: fal.handleFalNoiseScaleChange,
  onFalImageSizeChange: fal.handleFalImageSizeChange,
  onFalAspectRatioChange: fal.handleFalAspectRatioChange,
  onFalResolutionChange: fal.handleFalResolutionChange,
  onFalNumImagesChange: fal.handleFalNumImagesChange,
});

const deriveFirstFrameFlags = (
  modelId: string,
  flags: PromptBarModelFlags,
  values: PromptBarSettingsValues,
  hasFirstFrameImage: boolean,
  hasLastFrameImage = false,
) => ({
  klingV45UsesSourceAspectRatio: flags.isKlingV45VideoModel === true
    && (hasFirstFrameImage || hasLastFrameImage),
  miniMaxH3UsesSourceAspectRatio: flags.isMiniMaxH3VideoModel === true
    && values.miniMaxH3Variant === 'standard'
    && hasFirstFrameImage,
  seedance2HasFirstFrame: modelId === SEEDANCE_2_VIDEO_MODEL_ID
    && values.seedance2Variant === 'smart'
    && getSeedance2VolcengineModelCapabilities(values.seedance2VolcengineModel).family === '2.5'
    && hasFirstFrameImage,
  seedance25UsesSourceAspectRatio: flags.isSeedance25VideoModel === true
    && modelId === FAL_SEEDANCE_25_VIDEO_MODEL_ID
    && values.seedance25Variant === 'smart'
    && hasFirstFrameImage,
});

export type FooterPromptBarInputParams = {
  apiProvider: 'google' | 'fal';
  tokenHubSeedanceEnabled?: boolean;
  fal: UseFalSettingsResult;
  flux3: FooterFlux3Handlers & { keyframeError?: string };
  hasFirstFrameImage: boolean;
  hasLastFrameImage?: boolean;
  nanoBanana3Prompt?: string;
  nanoBanana3HasCanvasVideo?: boolean;
  ideogram46HasMask?: boolean;
  ideogram46SourceDimensions?: ImageDimensions;
  onIdeogram46ContextWindowBoxReset?: () => void;
  happyWanAction?: HappyWanSettings['action'];
  isLoading: boolean;
  shouldValidateFalOptions: boolean;
  isNumImagesInvalid: boolean;
};

export const buildFooterPromptBarControlsInput = ({
  apiProvider,
  tokenHubSeedanceEnabled,
  fal,
  flux3,
  hasFirstFrameImage,
  hasLastFrameImage,
  nanoBanana3Prompt,
  nanoBanana3HasCanvasVideo,
  ideogram46HasMask,
  ideogram46SourceDimensions,
  onIdeogram46ContextWindowBoxReset,
  happyWanAction,
  isLoading,
  shouldValidateFalOptions,
  isNumImagesInvalid,
}: FooterPromptBarInputParams): PromptBarControlsInput => {
  const flags = derivePromptBarModelFlags(apiProvider, fal.falModelId, fal.falModelMode);
  const values = pickFooterPromptBarValues(fal);
  return {
    apiProvider,
    tokenHubSeedanceEnabled,
    falModelId: fal.falModelId,
    falModelMode: fal.falModelMode,
    ...flags,
    ...values,
    ...(happyWanAction ? { happyWan: { ...resolveHappyWanSettings(fal.happyWan), action: happyWanAction } } : {}),
    ...deriveFirstFrameFlags(fal.falModelId, flags, values, hasFirstFrameImage, hasLastFrameImage),
    gptImage26IsEditing: hasFirstFrameImage,
    ideogram46IsEditing: hasFirstFrameImage,
    nanoBanana3Prompt,
    nanoBanana3IsEditing: hasFirstFrameImage,
    nanoBanana3HasCanvasVideo: Boolean(nanoBanana3HasCanvasVideo),
    ideogram46HasMask,
    ideogram46SourceDimensions,
    krea3IsEditing: hasFirstFrameImage,
    flux3KeyframeError: flux3.keyframeError,
    isLoading,
    ...createFooterPromptBarHandlers(fal, flux3),
    ...(onIdeogram46ContextWindowBoxReset ? { onIdeogram46ContextWindowBoxReset } : {}),
    shouldValidateFalOptions,
    isNumImagesInvalid,
  };
};
