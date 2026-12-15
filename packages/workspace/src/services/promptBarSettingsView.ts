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
  isSeedance2OutputFormatSelectionValue,
  isSeedance2VideoModel as isSeedance2VideoModelId,
  isSeedance2VolcengineModel,
  normalizeMiniMaxH3AspectRatioForVariant,
  type FalModelMode,
} from './modelConfig';
import type { UseFalSettingsResult } from '../hooks/useFalSettings';
import type { CanvasVideoPromptBar, ImageDimensions, VideoPromptAreaMembership } from '../types';
import {
  buildEmbeddedFlux3PromptState,
  updateEmbeddedFlux3Duration,
  updateEmbeddedFlux3KeyframeTiming,
  updateEmbeddedFlux3Variant,
} from '../utils/embeddedFlux3';
import { getEmbeddedVideoPromptBarModelId } from '../utils/videoPromptAreas';
import { applyEmbeddedSeedanceModel, getEmbeddedSeedanceModel, getJimengSafeSeedance2Resolution } from '../utils/embeddedVideoRouting';
import { isHappyWanVideoModel, resolveHappyWanSettings, resolveEmbeddedHappyWanSettings, type HappyWanSettings } from './happyWanConfig';
import { KLING_V4_DEFAULTS, isKlingV4VideoModel, isKlingV4Variant, isKlingV4Resolution, isKlingV4AspectRatio, isKlingV4Duration } from './klingV4Config';

// -----------------------------------------------------------------------------------
// Single source for assembling PromptBarControlsInput.
//
// The footer prompt bar reads live useFalSettings state; embedded canvas prompt bars
// overlay their own persisted options (bar.falOptions and legacy bar fields) on top of
// it. Both views used to be ~215-key literals in App.tsx that had to be edited in
// lockstep for every new model. Model flags now derive from the modelId in one place,
// and each site only supplies its value source and handler adapter.
// -----------------------------------------------------------------------------------

type PromptBarModelFlagKey =
  | 'isVideoMode' | 'usingFal' | 'isNanoBananaModel'
  | 'isFlux3ImageModel' | 'isUpscaleModel'
  | 'isKlingVideoModel' | 'isKlingV4VideoModel' | 'isKlingV3VideoModel' | 'isKlingO3VideoModel' | 'isKlingV3ControlVideoModel'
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

// Embedded bars overlay their persisted state on top of fal state. Precedence per
// field: legacy bar field (older snapshots/tests) > bar.falOptions > embedded default
// or live fal state. Image-model values pass through fal untouched — image branches
// are unreachable for video-only embedded bars.
const buildEmbeddedPromptBarValues = (
  bar: CanvasVideoPromptBar,
  fal: UseFalSettingsResult,
): PromptBarSettingsValues => {
  const options = bar.falOptions ?? {};
  return {
    falVideoDuration: options.videoDuration ?? fal.falVideoDuration,
    klingVariant: options.klingVariant ?? fal.klingVariant,
    happyWan: resolveHappyWanSettings(options.happyWan, bar.modelId),
    klingV4Variant: isKlingV4Variant(options.klingV4Variant) ? options.klingV4Variant : KLING_V4_DEFAULTS.klingV4Variant,
    klingV4Resolution: isKlingV4Resolution(options.klingV4Resolution) ? options.klingV4Resolution : KLING_V4_DEFAULTS.klingV4Resolution,
    klingV4AspectRatio: isKlingV4AspectRatio(options.klingV4AspectRatio) ? options.klingV4AspectRatio : KLING_V4_DEFAULTS.klingV4AspectRatio,
    klingV4Duration: isKlingV4Duration(options.klingV4Duration) && (options.klingV4Duration !== 'source' || options.klingV4Variant === 'edit')
      ? options.klingV4Duration : options.klingV4Variant === 'edit' ? 'source' : KLING_V4_DEFAULTS.klingV4Duration,
    klingV3Duration: bar.klingV3Duration ?? options.klingV3Duration ?? '5',
    klingV3GenerateAudio: bar.klingV3GenerateAudio ?? options.klingV3GenerateAudio ?? true,
    klingV3CfgScale: bar.klingV3CfgScale ?? options.klingV3CfgScale ?? '0.5',
    klingV3MultiPromptEnabled: bar.klingV3MultiPromptEnabled ?? options.klingV3MultiPromptEnabled ?? false,
    klingV3Shot1Duration: bar.klingV3Shot1Duration ?? options.klingV3Shot1Duration ?? '5',
    klingV3Shot2Duration: bar.klingV3Shot2Duration ?? options.klingV3Shot2Duration ?? '5',
    klingO3Variant: options.klingO3Variant ?? fal.klingO3Variant,
    klingO3Duration: options.klingO3Duration ?? fal.klingO3Duration,
    klingO3GenerateAudio: options.klingO3GenerateAudio ?? fal.klingO3GenerateAudio,
    klingO3KeepAudio: options.klingO3KeepAudio ?? fal.klingO3KeepAudio,
    klingV3ControlKeepSound: options.klingV3ControlKeepSound ?? fal.klingV3ControlKeepSound,
    klingV3ControlOrientation: options.klingV3ControlOrientation ?? fal.klingV3ControlOrientation,
    wanTargetResolution: options.wanTargetResolution ?? fal.wanTargetResolution,
    wanCreativity: options.wanCreativity ?? fal.wanCreativity,
    wanAnimateVariant: options.wanAnimateVariant ?? fal.wanAnimateVariant,
    wanAnimateSteps: options.wanAnimateSteps ?? fal.wanAnimateSteps,
    wanAnimateResolution: options.wanAnimateResolution ?? fal.wanAnimateResolution,
    wanAnimateShift: options.wanAnimateShift ?? fal.wanAnimateShift,
    wanAnimateQuality: options.wanAnimateQuality ?? fal.wanAnimateQuality,
    wanAnimateUseTurbo: options.wanAnimateUseTurbo ?? fal.wanAnimateUseTurbo,
    lipsyncSyncMode: options.lipsyncSyncMode ?? fal.lipsyncSyncMode,
    heygenEnableCaption: options.heygenEnableCaption ?? fal.heygenEnableCaption,
    heygenEnableDynamicDuration: options.heygenEnableDynamicDuration ?? fal.heygenEnableDynamicDuration,
    heygenDisableMusicTrack: options.heygenDisableMusicTrack ?? fal.heygenDisableMusicTrack,
    heygenEnableSpeechEnhancement: options.heygenEnableSpeechEnhancement ?? fal.heygenEnableSpeechEnhancement,
    grokImagineVideoDuration: options.grokImagineVideoDuration ?? fal.grokImagineVideoDuration,
    grokImagineVideoResolution: options.grokImagineVideoResolution ?? fal.grokImagineVideoResolution,
    grokImagineVideoAspectRatio: options.grokImagineVideoAspectRatio ?? fal.grokImagineVideoAspectRatio,
    veo31Variant: options.veo31Variant ?? fal.veo31Variant,
    veo31Duration: options.veo31Duration ?? fal.veo31Duration,
    veo31Resolution: options.veo31Resolution ?? fal.veo31Resolution,
    veo31AspectRatio: options.veo31AspectRatio ?? fal.veo31AspectRatio,
    veo31GenerateAudio: options.veo31GenerateAudio ?? fal.veo31GenerateAudio,
    wan27VideoResolution: options.wan27VideoResolution ?? fal.wan27VideoResolution,
    wan27VideoDuration: options.wan27VideoDuration ?? fal.wan27VideoDuration,
    wan27VideoAspectRatio: options.wan27VideoAspectRatio ?? fal.wan27VideoAspectRatio,
    wan27VideoPromptExpansion: options.wan27VideoPromptExpansion ?? fal.wan27VideoPromptExpansion,
    wan27VideoVariant: options.wan27VideoVariant ?? fal.wan27VideoVariant,
    wan27VideoAudioSetting: options.wan27VideoAudioSetting ?? fal.wan27VideoAudioSetting,
    miniMaxH3Variant: options.miniMaxH3Variant ?? 'reference',
    miniMaxH3AspectRatio: options.miniMaxH3AspectRatio ?? 'adaptive',
    miniMaxH3Duration: options.miniMaxH3Duration ?? '5',
    flux3Variant: fal.flux3Variant, // Overridden below by the embedded Flux 3 state.
    flux3AspectRatio: fal.flux3AspectRatio,
    flux3Resolution: fal.flux3Resolution,
    flux3Duration: fal.flux3Duration,
    flux3GenerateAudio: fal.flux3GenerateAudio,
    flux3KeyframeTimings: fal.flux3KeyframeTimings,
    seedance15AspectRatio: options.seedance15AspectRatio ?? fal.seedance15AspectRatio,
    seedance15Resolution: options.seedance15Resolution ?? fal.seedance15Resolution,
    seedance15Duration: options.seedance15Duration ?? fal.seedance15Duration,
    seedance15CameraFixed: options.seedance15CameraFixed ?? fal.seedance15CameraFixed,
    seedance15Audio: options.seedance15Audio ?? fal.seedance15Audio,
    seedance2Variant: bar.seedance2Variant,
    seedance2JimengModelVersion: bar.seedance2JimengModelVersion ?? options.seedance2JimengModelVersion ?? fal.seedance2JimengModelVersion,
    seedance2VolcengineModel: getEmbeddedSeedanceModel(bar),
    seedance2AspectRatio: bar.seedance2AspectRatio ?? '16:9',
    seedance2Resolution: bar.seedance2Resolution ?? '720p',
    seedance2Duration: bar.seedance2Duration ?? '5',
    jimengMultiframeDuration: options.multiframeDuration ?? fal.jimengMultiframeDuration,
    jimengMultiframeResolution: options.multiframeResolution ?? fal.jimengMultiframeResolution,
    seedance2GenerateAudio: bar.seedance2GenerateAudio,
    seedance2CameraFixed: bar.seedance2CameraFixed,
    seedance2OutputFormat: bar.seedance2OutputFormat ?? fal.seedance2OutputFormat,
    seedanceArkSettings: bar.seedanceArkSettings ?? options.seedanceArkSettings,
    seedance25Variant: options.seedance25Variant ?? 'reference',
    seedance25AspectRatio: options.seedance25AspectRatio ?? 'adaptive',
    seedance25Resolution: options.seedance25Resolution ?? '720p',
    seedance25Duration: options.seedance25Duration ?? 'auto',
    seedance25GenerateAudio: options.seedance25GenerateAudio ?? true,
    seedance25Draft: options.seedance25Draft === true,
    flux3ImageAspectRatio: fal.flux3ImageAspectRatio,
    flux3ImageResolution: fal.flux3ImageResolution,
    recraftImageSize: fal.recraftImageSize,
    recraftBackgroundColor: fal.recraftBackgroundColor,
    recraftColors: fal.recraftColors,
    nanoBananaWebSearch: fal.nanoBananaWebSearch,
    nanoBananaThinkingLevel: fal.nanoBananaThinkingLevel,
    nanoBanana3: fal.nanoBanana3,
    seedream55Background: fal.seedream55Background,
    seedream55OutputFormat: fal.seedream55OutputFormat,
    gptImage26Quality: fal.gptImage26Quality,
    gptImage26Background: fal.gptImage26Background,
    gptImage26ReasoningEffort: fal.gptImage26ReasoningEffort,
    gptImage26FrameCount: fal.gptImage26FrameCount,
    gptImage26FrameDurationMs: fal.gptImage26FrameDurationMs,
    gptImage26OutputFormat: fal.gptImage26OutputFormat,
    gptImage25Quality: fal.gptImage25Quality,
    ideogram46Quality: fal.ideogram46Quality,
    ideogram46EditPrecision: fal.ideogram46EditPrecision,
    ideogram46Background: fal.ideogram46Background,
    ideogram46PromptExpansion: fal.ideogram46PromptExpansion,
    ideogram46AnnotationMode: fal.ideogram46AnnotationMode,
    ideogram46ContextWindow: fal.ideogram46ContextWindow,
    ideogram46ContextWindowBox: fal.ideogram46ContextWindowBox,
    gptImage25Background: fal.gptImage25Background,
    gptImage25Variant: fal.gptImage25Variant,
    tokenHubGptImage25Quality: fal.tokenHubGptImage25Quality,
    tokenHubGptImage25Background: fal.tokenHubGptImage25Background,
    tokenHubGptImage25Variant: fal.tokenHubGptImage25Variant,
    tokenHubNanoBananaThinkingLevel: fal.tokenHubNanoBananaThinkingLevel,
    krea3Variant: fal.krea3Variant,
    krea3ReasoningLevel: fal.krea3ReasoningLevel,
    grokImageAspectRatio: fal.grokImageAspectRatio,
    grokImageResolution: fal.grokImageResolution,
    grokImageQuality: fal.grokImageQuality,
    grokImageOutputFormat: fal.grokImageOutputFormat,
    grokImagePassthrough: fal.grokImagePassthrough,
    grokImageEnableSafetyChecker: fal.grokImageEnableSafetyChecker,
    falScaleFactor: fal.falScaleFactor,
    falCreativity: fal.falCreativity,
    falNoiseScale: fal.falNoiseScale,
    falImageSizeSelection: fal.falImageSizeSelection,
    falAspectRatioSelection: fal.falAspectRatioSelection,
    falResolutionSelection: fal.falResolutionSelection,
    falNumImages: fal.falNumImages,
  };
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

export type EmbeddedPromptBarUpdate = (
  barId: string,
  updater: (bar: CanvasVideoPromptBar) => CanvasVideoPromptBar,
) => void;

const NOOP = () => {};

// Embedded handlers persist edits on the bar itself. Simple controls write one
// falOptions key; Kling V3/Seedance 2 legacy fields dual-write so existing snapshots
// and tests keep working; image-model handlers are inert for video-only bars.
const createEmbeddedPromptBarHandlers = (
  bar: CanvasVideoPromptBar,
  barMembership: VideoPromptAreaMembership | undefined,
  updateBar: EmbeddedPromptBarUpdate,
): PromptBarHandlerSet => {
  const updateFalOption = (key: keyof NonNullable<CanvasVideoPromptBar['falOptions']>, value: unknown) => {
    updateBar(bar.id, currentBar => ({
      ...currentBar,
      falOptions: { ...(currentBar.falOptions ?? {}), [key]: value },
    }));
  }; // Store embedded control edits with the bar.
  const updateLegacyAndFal = (patch: Partial<CanvasVideoPromptBar>, key: keyof NonNullable<CanvasVideoPromptBar['falOptions']>, value: unknown) => {
    updateBar(bar.id, currentBar => ({
      ...currentBar,
      ...patch,
      falOptions: { ...(currentBar.falOptions ?? {}), [key]: value },
    }));
  }; // Seedance/Kling legacy fields still drive existing snapshots/tests.

  return {
    onFalVideoDurationChange: value => updateFalOption('videoDuration', value),
    onKlingVariantChange: value => updateFalOption('klingVariant', value),
    onHappyWanChange: patch => updateBar(bar.id, currentBar => ({
      ...currentBar,
      falOptions: {
        ...currentBar.falOptions,
        happyWan: { ...resolveHappyWanSettings(currentBar.falOptions?.happyWan, currentBar.modelId), ...patch },
      },
    })),
    onKlingV4VariantChange: value => {
      if (!isKlingV4Variant(value)) return;
      updateBar(bar.id, currentBar => ({
        ...currentBar,
        falOptions: {
          ...(currentBar.falOptions ?? {}),
          klingV4Variant: value,
          klingV4Duration: value === 'edit' ? 'source'
            : currentBar.falOptions?.klingV4Duration === 'source' ? KLING_V4_DEFAULTS.klingV4Duration
              : currentBar.falOptions?.klingV4Duration ?? KLING_V4_DEFAULTS.klingV4Duration,
        },
      }));
    },
    onKlingV4ResolutionChange: value => {
      if (isKlingV4Resolution(value)) updateFalOption('klingV4Resolution', value);
    },
    onKlingV4AspectRatioChange: value => {
      if (isKlingV4AspectRatio(value)) updateFalOption('klingV4AspectRatio', value);
    },
    onKlingV4DurationChange: value => {
      if (!isKlingV4Duration(value)) return;
      updateBar(bar.id, currentBar => value === 'source' && currentBar.falOptions?.klingV4Variant !== 'edit'
        ? currentBar
        : { ...currentBar, falOptions: { ...(currentBar.falOptions ?? {}), klingV4Duration: value } });
    },
    onKlingV3DurationChange: value => updateLegacyAndFal({ klingV3Duration: value as CanvasVideoPromptBar['klingV3Duration'] }, 'klingV3Duration', value),
    onKlingV3GenerateAudioChange: value => updateLegacyAndFal({ klingV3GenerateAudio: value }, 'klingV3GenerateAudio', value),
    onKlingV3CfgScaleChange: value => updateLegacyAndFal({ klingV3CfgScale: value as CanvasVideoPromptBar['klingV3CfgScale'] }, 'klingV3CfgScale', value),
    onKlingV3MultiPromptEnabledChange: value => updateLegacyAndFal({ klingV3MultiPromptEnabled: value }, 'klingV3MultiPromptEnabled', value),
    onKlingV3Shot1DurationChange: value => updateLegacyAndFal({ klingV3Shot1Duration: value as CanvasVideoPromptBar['klingV3Shot1Duration'] }, 'klingV3Shot1Duration', value),
    onKlingV3Shot2DurationChange: value => updateLegacyAndFal({ klingV3Shot2Duration: value as CanvasVideoPromptBar['klingV3Shot2Duration'] }, 'klingV3Shot2Duration', value),
    onKlingO3VariantChange: value => updateFalOption('klingO3Variant', value),
    onKlingO3DurationChange: value => updateFalOption('klingO3Duration', value),
    onKlingO3GenerateAudioChange: value => updateFalOption('klingO3GenerateAudio', value),
    onKlingO3KeepAudioChange: value => updateFalOption('klingO3KeepAudio', value),
    onKlingV3ControlKeepSoundChange: value => updateFalOption('klingV3ControlKeepSound', value),
    onKlingV3ControlOrientationChange: value => updateFalOption('klingV3ControlOrientation', value),
    onWanTargetResolutionChange: value => updateFalOption('wanTargetResolution', value),
    onWanCreativityChange: value => updateFalOption('wanCreativity', Number(value)),
    onWanAnimateVariantChange: value => updateFalOption('wanAnimateVariant', value),
    onWanAnimateStepsChange: value => updateFalOption('wanAnimateSteps', value),
    onWanAnimateResolutionChange: value => updateFalOption('wanAnimateResolution', value),
    onWanAnimateShiftChange: value => updateFalOption('wanAnimateShift', value),
    onWanAnimateQualityChange: value => updateFalOption('wanAnimateQuality', value),
    onWanAnimateTurboChange: value => updateFalOption('wanAnimateUseTurbo', value),
    onLipsyncSyncModeChange: value => updateFalOption('lipsyncSyncMode', value),
    onHeygenEnableCaptionChange: value => updateFalOption('heygenEnableCaption', value),
    onHeygenEnableDynamicDurationChange: value => updateFalOption('heygenEnableDynamicDuration', value),
    onHeygenDisableMusicTrackChange: value => updateFalOption('heygenDisableMusicTrack', value),
    onHeygenEnableSpeechEnhancementChange: value => updateFalOption('heygenEnableSpeechEnhancement', value),
    onGrokImagineVideoDurationChange: value => updateFalOption('grokImagineVideoDuration', value),
    onGrokImagineVideoResolutionChange: value => updateFalOption('grokImagineVideoResolution', value),
    onGrokImagineVideoAspectRatioChange: value => updateFalOption('grokImagineVideoAspectRatio', value),
    onVeo31VariantChange: value => updateFalOption('veo31Variant', value),
    onVeo31DurationChange: value => updateFalOption('veo31Duration', value),
    onVeo31ResolutionChange: value => updateFalOption('veo31Resolution', value),
    onVeo31AspectRatioChange: value => updateFalOption('veo31AspectRatio', value),
    onVeo31GenerateAudioChange: value => updateFalOption('veo31GenerateAudio', value),
    onWan27VideoResolutionChange: value => updateFalOption('wan27VideoResolution', value),
    onWan27VideoDurationChange: value => updateFalOption('wan27VideoDuration', value),
    onWan27VideoAspectRatioChange: value => updateFalOption('wan27VideoAspectRatio', value),
    onWan27VideoPromptExpansionChange: value => updateFalOption('wan27VideoPromptExpansion', value),
    onWan27VideoVariantChange: value => updateFalOption('wan27VideoVariant', value),
    onWan27VideoAudioSettingChange: value => updateFalOption('wan27VideoAudioSetting', value),
    onMiniMaxH3VariantChange: value => {
      updateBar(bar.id, currentBar => {
        const nextVariant = value === 'standard' ? 'standard' : 'reference';
        return {
          ...currentBar,
          falOptions: {
            ...(currentBar.falOptions ?? {}),
            miniMaxH3Variant: nextVariant,
            miniMaxH3AspectRatio: normalizeMiniMaxH3AspectRatioForVariant(nextVariant, currentBar.falOptions?.miniMaxH3AspectRatio),
          },
        };
      });
    },
    onMiniMaxH3AspectRatioChange: value => updateFalOption('miniMaxH3AspectRatio', value),
    onMiniMaxH3DurationChange: value => updateFalOption('miniMaxH3Duration', value),
    onFlux3VariantChange: value => updateBar(bar.id, currentBar => updateEmbeddedFlux3Variant(currentBar, value)),
    onFlux3AspectRatioChange: value => updateFalOption('flux3AspectRatio', value),
    onFlux3ResolutionChange: value => updateFalOption('flux3Resolution', value),
    onFlux3DurationChange: value => updateBar(bar.id, currentBar => updateEmbeddedFlux3Duration(currentBar, value)),
    onFlux3GenerateAudioChange: value => updateFalOption('flux3GenerateAudio', value),
    onFlux3KeyframeTimingChange: (imageId, timestampSeconds) => updateBar(
      bar.id,
      currentBar => updateEmbeddedFlux3KeyframeTiming(currentBar, barMembership, imageId, timestampSeconds),
    ),
    onSeedance15AspectRatioChange: value => updateFalOption('seedance15AspectRatio', value),
    onSeedance15ResolutionChange: value => updateFalOption('seedance15Resolution', value),
    onSeedance15DurationChange: value => updateFalOption('seedance15Duration', value),
    onSeedance15CameraFixedChange: value => updateFalOption('seedance15CameraFixed', value),
    onSeedance15AudioChange: value => updateFalOption('seedance15Audio', value),
    onSeedance2VariantChange: value => updateLegacyAndFal({ seedance2Variant: value as CanvasVideoPromptBar['seedance2Variant'] }, 'seedance2Variant', value),
    onSeedance2JimengModelVersionChange: value => {
      updateBar(bar.id, currentBar => {
        const nextModelVersion = value as CanvasVideoPromptBar['seedance2JimengModelVersion'];
        const savedFalResolution = currentBar.falOptions?.seedance2Resolution;
        return {
          ...currentBar,
          seedance2JimengModelVersion: nextModelVersion,
          seedance2Resolution: getJimengSafeSeedance2Resolution(currentBar.seedance2Resolution, nextModelVersion),
          falOptions: {
            ...(currentBar.falOptions ?? {}),
            seedance2JimengModelVersion: nextModelVersion,
            seedance2Resolution: savedFalResolution
              ? getJimengSafeSeedance2Resolution(savedFalResolution, nextModelVersion)
              : savedFalResolution,
          },
        };
      }); // Keep the channel and its compatible resolution in one history update.
    },
    onSeedance2VolcengineModelChange: value => updateBar(bar.id, currentBar => (
      applyEmbeddedSeedanceModel(currentBar, isSeedance2VolcengineModel(value) ? value : 'standard')
    )),
    onSeedance2AspectRatioChange: value => updateLegacyAndFal({ seedance2AspectRatio: value as CanvasVideoPromptBar['seedance2AspectRatio'] }, 'seedance2AspectRatio', value),
    onSeedance2ResolutionChange: value => updateLegacyAndFal({ seedance2Resolution: value as CanvasVideoPromptBar['seedance2Resolution'] }, 'seedance2Resolution', value),
    onSeedance2DurationChange: value => updateLegacyAndFal({ seedance2Duration: value as CanvasVideoPromptBar['seedance2Duration'] }, 'seedance2Duration', value),
    onJimengMultiframeDurationChange: value => updateFalOption('multiframeDuration', value),
    onJimengMultiframeResolutionChange: value => updateFalOption('multiframeResolution', value),
    onSeedance2GenerateAudioChange: value => updateLegacyAndFal({ seedance2GenerateAudio: value }, 'seedance2GenerateAudio', value),
    onSeedance2CameraFixedChange: value => updateBar(bar.id, currentBar => ({ ...currentBar, seedance2CameraFixed: value })),
    onSeedanceArkSettingsChange: settings => updateLegacyAndFal({ seedanceArkSettings: settings }, 'seedanceArkSettings', settings),
    onSeedance2OutputFormatChange: value => updateBar(bar.id, currentBar => ({
      ...currentBar,
      seedance2OutputFormat: isSeedance2OutputFormatSelectionValue(value) ? value : 'mp4',
    })),
    onSeedance25VariantChange: value => updateFalOption('seedance25Variant', value),
    onSeedance25AspectRatioChange: value => updateFalOption('seedance25AspectRatio', value),
    onSeedance25ResolutionChange: value => updateFalOption('seedance25Resolution', value),
    onSeedance25DurationChange: value => updateFalOption('seedance25Duration', value),
    onSeedance25GenerateAudioChange: value => updateFalOption('seedance25GenerateAudio', value),
    onSeedance25DraftChange: value => updateFalOption('seedance25Draft', value),
    onFlux3ImageAspectRatioChange: NOOP,
    onFlux3ImageResolutionChange: NOOP,
    onRecraftImageSizeChange: NOOP,
    onRecraftBackgroundColorChange: NOOP,
    onRecraftColorChange: NOOP,
    onRecraftAddColor: NOOP,
    onRecraftRemoveColor: NOOP,
    onRecraftColorsChange: NOOP,
    onNanoBananaWebSearchChange: NOOP,
    onNanoBananaThinkingLevelChange: NOOP,
    onNanoBanana3Change: NOOP,
    onGptImage26QualityChange: NOOP,
    onGptImage26BackgroundChange: NOOP,
    onGptImage26ReasoningEffortChange: NOOP,
    onGptImage26FrameCountChange: value => updateFalOption('gptImage26FrameCount', Number(value)),
    onGptImage26FrameDurationMsChange: value => updateFalOption('gptImage26FrameDurationMs', Number(value)),
    onGptImage26OutputFormatChange: NOOP,
    onGptImage25QualityChange: NOOP,
    onIdeogram46QualityChange: NOOP,
    onIdeogram46EditPrecisionChange: NOOP,
    onIdeogram46BackgroundChange: NOOP,
    onIdeogram46PromptExpansionChange: NOOP,
    onIdeogram46AnnotationModeChange: NOOP,
    onIdeogram46ContextWindowChange: NOOP,
    onIdeogram46ContextWindowBoxChange: NOOP,
    onGptImage25BackgroundChange: NOOP,
    onGptImage25VariantChange: NOOP,
    onTokenHubGptImage25QualityChange: NOOP,
    onTokenHubGptImage25BackgroundChange: NOOP,
    onTokenHubGptImage25VariantChange: NOOP,
    onTokenHubNanoBananaThinkingLevelChange: NOOP,
    onKrea3VariantChange: NOOP,
    onKrea3ReasoningLevelChange: NOOP,
    onGrokImageAspectRatioChange: NOOP,
    onGrokImageResolutionChange: NOOP,
    onGrokImageQualityChange: NOOP,
    onGrokImageOutputFormatChange: NOOP,
    onGrokImagePassthroughChange: NOOP,
    onGrokImageEnableSafetyCheckerChange: NOOP,
    onFalScaleFactorChange: NOOP,
    onFalCreativityChange: NOOP,
    onFalNoiseScaleChange: NOOP,
    onFalImageSizeChange: NOOP,
    onFalAspectRatioChange: value => updateFalOption('aspectRatioSelection', value),
    onFalResolutionChange: NOOP,
    onFalNumImagesChange: NOOP,
  };
};

// The three "first frame drives the aspect ratio" flags derive from resolved values.
// The footer additionally requires the Volcengine 2.5 sub-model for Seedance 2 —
// embedded bars historically did not; that discrepancy is preserved deliberately.
const deriveFirstFrameFlags = (
  site: 'footer' | 'embedded',
  modelId: string,
  flags: PromptBarModelFlags,
  values: PromptBarSettingsValues,
  hasFirstFrameImage: boolean,
) => ({
  miniMaxH3UsesSourceAspectRatio: flags.isMiniMaxH3VideoModel === true
    && values.miniMaxH3Variant === 'standard'
    && hasFirstFrameImage,
  seedance2HasFirstFrame: modelId === SEEDANCE_2_VIDEO_MODEL_ID
    && values.seedance2Variant === 'smart'
    && (site === 'embedded' || getSeedance2VolcengineModelCapabilities(values.seedance2VolcengineModel).family === '2.5')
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
    ...deriveFirstFrameFlags('footer', fal.falModelId, flags, values, hasFirstFrameImage),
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

export type EmbeddedPromptBarInputParams = {
  bar: CanvasVideoPromptBar;
  tokenHubSeedanceEnabled?: boolean;
  barMembership: VideoPromptAreaMembership | undefined;
  fal: UseFalSettingsResult;
  updateBar: EmbeddedPromptBarUpdate;
  isLoading: boolean;
};

export const buildEmbeddedPromptBarControlsInput = ({
  bar,
  tokenHubSeedanceEnabled,
  barMembership,
  fal,
  updateBar,
  isLoading,
}: EmbeddedPromptBarInputParams): PromptBarControlsInput => {
  const modelId = getEmbeddedVideoPromptBarModelId(bar.modelId);
  const embeddedFlux3State = buildEmbeddedFlux3PromptState(bar, barMembership);
  const flags = derivePromptBarModelFlags('fal', modelId, 'video');
  const values: PromptBarSettingsValues = {
    ...buildEmbeddedPromptBarValues(bar, fal),
    ...(isHappyWanVideoModel(modelId) ? {
      happyWan: resolveEmbeddedHappyWanSettings(bar, Boolean(barMembership?.sourceVideoId)),
    } : {}),
    // Flux 3 embedded state resolves variant/duration/keyframes against the bar's area.
    flux3Variant: embeddedFlux3State.settings.flux3Variant,
    flux3AspectRatio: embeddedFlux3State.settings.flux3AspectRatio,
    flux3Resolution: embeddedFlux3State.settings.flux3Resolution,
    flux3Duration: embeddedFlux3State.settings.flux3Duration,
    flux3GenerateAudio: embeddedFlux3State.settings.flux3GenerateAudio,
    flux3KeyframeTimings: embeddedFlux3State.runPlan.keyframeTimings,
  };
  return {
    apiProvider: 'fal',
    tokenHubSeedanceEnabled,
    controlIdPrefix: bar.id, // Scope control ids to this embedded bar.
    falModelId: modelId,
    falModelMode: 'video',
    ...flags,
    ...values,
    ...deriveFirstFrameFlags('embedded', modelId, flags, values, Boolean(barMembership?.primaryImageId)),
    flux3KeyframeError: embeddedFlux3State.runPlan.keyframeError ?? undefined,
    isLoading,
    ...createEmbeddedPromptBarHandlers(bar, barMembership, updateBar),
    shouldValidateFalOptions: false,
    isNumImagesInvalid: false,
  };
};
