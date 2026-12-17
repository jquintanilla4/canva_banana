import type { VolcengineSettings } from '../services/volcengineSettings';
import { SEEDREAM_55_DEFAULTS, getSeedream55ImageSizeOptions, getSeedream55ModelProvider, isSeedream55Background, isSeedream55OutputFormat, type Seedream55Background, type Seedream55OutputFormat } from '../services/seedream55Config';
import { GPT_IMAGE_26_DEFAULTS, GPT_IMAGE_26_IMAGE_SIZE_OPTIONS, isGptImage26Model, isGptImage26Quality, isGptImage26Background, isGptImage26ReasoningEffort, isGptImage26OutputFormat, type GptImage26Quality, type GptImage26Background, type GptImage26ReasoningEffort, type GptImage26OutputFormat } from '../services/gptImage26Config';
import { getRuntimeConfig } from '../services/runtimeConfig';
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  IDEOGRAM_46_DEFAULTS,
  IDEOGRAM_46_IMAGE_SIZE_OPTIONS,
  isIdeogram46AnnotationMode,
  isIdeogram46Background,
  isIdeogram46ContextWindow,
  isIdeogram46EditPrecision,
  isIdeogram46Model,
  isIdeogram46Over2kSize,
  isIdeogram46Quality,
  normalizeIdeogram46ContextWindowBox,
  normalizeIdeogram46Quality,
} from '../services/ideogram46Config';
import { NANO_BANANA_DEFAULTS, isNanoBananaThinkingLevel } from '../services/nanoBananaConfig';
import { NANO_BANANA_3_DEFAULTS, resolveNanoBanana3Settings, type NanoBanana3Settings } from '../services/nanoBanana3Config';
import { getNanoBananaAspectRatioOptionsForProvider } from '../services/nanoBananaAspectRatioPolicy';
import { normalizeSeedanceSelections } from '../services/seedanceSelections';
import { GPT_IMAGE_25_IMAGE_SIZE_OPTIONS } from '../services/gptImage25Config';
import { TOKENHUB_GPT_IMAGE_25_DEFAULTS, TOKENHUB_GPT_IMAGE_25_IMAGE_SIZE_OPTIONS, isTokenHubGptImage25Model, isTokenHubGptImage25Variant, isTokenHubGptImage25Background, isTokenHubGptImage25Quality, type TokenHubGptImage25Variant, type TokenHubGptImage25Background, type TokenHubGptImage25Quality } from '../services/tokenHubGptImage25Config';
import { TOKENHUB_NANO_BANANA_DEFAULTS, isTokenHubNanoBananaThinkingLevel } from '../services/tokenHubNanoBananaConfig';
import { KREA_3_DEFAULTS, KREA_3_IMAGE_SIZE_OPTIONS, isKrea3Model, isKrea3Variant, isKrea3ReasoningLevel, type Krea3Variant, type Krea3ReasoningLevel } from '../services/krea3Config';
import { GROK_IMAGE_DEFAULTS, isGrokImageAspectRatio, isGrokImageResolution, isGrokImageQuality, isGrokImageOutputFormat, type GrokImageAspectRatio, type GrokImageResolution, type GrokImageQuality, type GrokImageOutputFormat } from '../services/grokImageConfig';
import { resolveHappyWanSettings, type HappyWanSettings } from '../services/happyWanConfig';
import { KLING_V4_DEFAULTS, isKlingV4VideoModel as isKlingV4VideoModelId, isKlingV4Variant, isKlingV4Resolution, isKlingV4AspectRatio, isKlingV4Duration } from '../services/klingV4Config';
import { KLING_V45_DEFAULTS, isKlingV45VideoModel as isKlingV45VideoModelId, isKlingV45Resolution, isKlingV45AspectRatio, isKlingV45Duration } from '../services/klingV45Config';
import {
  MUSE_VIDEO_2_DEFAULTS,
  isMuseVideo2AspectRatio,
  isMuseVideo2Duration,
  isMuseVideo2Model as isMuseVideo2ModelId,
  isMuseVideo2Resolution,
  isMuseVideo2Variant,
} from '../services/museVideo2Config';
import type {
  KlingV4Variant,
  KlingV4Resolution,
  KlingV4AspectRatio,
  KlingV4Duration,
  KlingV45Resolution,
  KlingV45AspectRatio,
  KlingV45Duration,
  MuseVideo2Variant,
  MuseVideo2Resolution,
  MuseVideo2AspectRatio,
  MuseVideo2Duration,
  NanoBananaThinkingLevel,
  ApiProviderId,
  Ideogram46Quality,
  Ideogram46EditPrecision,
  Ideogram46Background,
  Ideogram46AnnotationMode,
  Ideogram46ContextWindow,
  Ideogram46ContextWindowBox,
  GptImage25Variant,
  GptImage25Background,
  GptImage25Quality,
  FalVideoDuration,
  GenerationFalOptions,
  GenerationInputs,
  GenerationJimengOptions,
  GenerationVolcengineOptions,
  Flux3AspectRatio,
  Flux3Duration,
  Flux3ImageAspectRatio,
  Flux3ImageResolution,
  Flux3KeyframeTiming,
  Flux3Resolution,
  Flux3Variant,
} from '../types';
import {
  CRYSTAL_UPSCALER_MODEL_ID,
  DEFAULT_FAL_IMAGE_MODEL_ID,
  DEFAULT_FAL_VIDEO_MODEL_ID,
  GPT_IMAGE_25_DEFAULTS,
  isGptImage25Model,
  isGptImage25Variant,
  isGptImage25Background,
  isGptImage25Quality,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  KLING_V3_CONTROL_VIDEO_MODEL_ID,
  KLING_O3_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SEEDANCE_15_VIDEO_MODEL_ID,
  VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
  SEEDVR_UPSCALER_MODEL_ID,
  getFalNumImageMaxForModel,
  isFlux3ImageAspectRatio,
  isFlux3ImageResolution,
  isGrokImagineVideoAspectRatioSelectionValue,
  isGrokImagineVideoDurationSelectionValue,
  isGrokImagineVideoResolutionSelectionValue,
  isNanoBananaEditModelId,
  isKlingO3DurationSelectionValue,
  isKlingO3VideoModelId,
  isKlingV3CfgScaleSelectionValue,
  isKlingV3DurationSelectionValue,
  isKlingV3ShotDurationSelectionValue,
  isFalImageModelId,
  isFalVideoModelId,
  isRetiredVideoModelId,
  normalizeFalModelId,
  isVeo31AspectRatioSelectionValue,
  isVeo31DurationSelectionValue,
  isVeo31ResolutionSelectionValue,
  isVeo31Variant,
  normalizeVeo31Variant,
  isSeedance2AspectRatioSelectionValue,
  isSeedance2OutputFormatSelectionValue,
  isSeedance2VolcengineDurationSelectionValue,
  isJimengSeedance2ModelVersion,
  isSeedance2VolcengineModel,
  isSeedance2ResolutionSelectionValue,
  isSeedance2Variant,
  getVolcengineSafeSeedance2Settings,
  isSeedance2VideoModel as isSeedance2VideoModelId,
  isFalSeedance25VideoModel,
  isSeedance25AspectRatioSelectionValue,
  isSeedance25DurationSelectionValue,
  isSeedance25ResolutionSelectionValue,
  isSeedance25Variant,
  isJimengSeedance2VideoModel,
  isVolcengineSeedance2VideoModel,
  isRecraftV4ProImageSizeSelectionValue,
  isRecraftV4ProModel,
  isWan27VideoAspectRatioSelectionValue,
  isWan27VideoDurationSelectionValue,
  isWan27VideoResolutionSelectionValue,
  isWan27VideoVariant,
  isMiniMaxH3AspectRatioSelectionValue,
  isMiniMaxH3DurationSelectionValue,
  isMiniMaxH3Variant,
  isFlux3AspectRatio,
  isFlux3Duration,
  isFlux3Resolution,
  isFlux3Variant,
  isUnavailableLegacyTransferModelId,
  normalizeMiniMaxH3AspectRatioForVariant,
  RECRAFT_V4_PRO_DEFAULT_BACKGROUND_COLOR,
  RECRAFT_V4_PRO_DEFAULT_IMAGE_SIZE,
  RECRAFT_V4_PRO_MAX_COLORS,
  recraftHexToRgb,
} from '../services/modelConfig';
import {
  applyGenerationTransferOptions,
  resolveGenerationTransferModelId,
  resolveGenerationTransferOptions,
  type GenerationTransferOptionSetters,
  type GenerationTransferOptions,
} from '../utils/generationTransferSettings';
import { getFlux3ModePolicy } from '../utils/flux3';
import type {
  FalAspectRatioSelectionValue,
  FalImageModelId,
  FalImageSizeSelectionValue,
  FalModelId,
  FalModelMode,
  FalResolutionSelectionValue,
  FalVideoModelId,
  KlingO3DurationSelectionValue,
  KlingO3Variant,
  KlingV3ControlOrientation,
  KlingV3CfgScaleSelectionValue,
  KlingV3DurationSelectionValue,
  KlingV3ShotDurationSelectionValue,
  KlingVariant,
  GrokImagineVideoAspectRatioSelectionValue,
  GrokImagineVideoDurationSelectionValue,
  GrokImagineVideoResolutionSelectionValue,
  Veo31AspectRatioSelectionValue,
  Veo31DurationSelectionValue,
  Veo31ResolutionSelectionValue,
  Veo31Variant,
  LipsyncSyncMode,
  Seedance15AspectRatioSelectionValue,
  Seedance15ResolutionSelectionValue,
  Seedance15DurationSelectionValue,
  Seedance2AspectRatioSelectionValue,
  Seedance2OutputFormatSelectionValue,
  Seedance2ResolutionSelectionValue,
  Seedance2Variant,
  Seedance2VolcengineDurationSelectionValue,
  JimengMultiframeDurationSelectionValue,
  JimengMultiframeResolutionSelectionValue,
  RecraftRgbColor,
  RecraftV4ProImageSizeSelectionValue,
  Wan27VideoAudioSettingSelectionValue,
  Wan27VideoAspectRatioSelectionValue,
  Wan27VideoDurationSelectionValue,
  Wan27VideoResolutionSelectionValue,
  Wan27VideoVariant,
  MiniMaxH3AspectRatioSelectionValue,
  MiniMaxH3DurationSelectionValue,
  MiniMaxH3Variant,
  WanAnimateQualitySelectionValue,
  WanAnimateResolutionSelectionValue,
  WanAnimateShiftSelectionValue,
  WanAnimateStepsSelectionValue,
  WanAnimateVariant,
  WanCreativity,
  WanTargetResolution,
  JimengSeedance2ModelVersionSelectionValue,
  Seedance2VolcengineModelSelectionValue,
  Seedance25AspectRatioSelectionValue,
  Seedance25DurationSelectionValue,
  Seedance25ResolutionSelectionValue,
  Seedance25Variant,
} from '../services/modelConfig';

type OptionKeyWithoutSetter =
  | 'canvasModel'
  | 'flux2MaxImageSize'
  | 'fluxImageBoundingBoxes'
  | 'heygenEndTime'
  | 'heygenStartTime'
  | 'heygenTimingResolved'
  | 'ideogram45EditPrecision'
  | 'ideogram45Quality'
  | 'klingO1KeepAudio'
  | 'klingO1Variant'
  | 'negativePrompt';

export type GenerationSetterKey = Exclude<keyof GenerationTransferOptions, OptionKeyWithoutSetter>;

type UseFalSettingsArgs = {
  apiProvider: ApiProviderId;
};

type FalDerivedState = {
  falModelId: FalModelId;
  isVideoMode: boolean;
  isKlingV4VideoModel: boolean;
  isKlingV45VideoModel: boolean;
  isMuseVideo2Model: boolean;
  isKlingVideoModel: boolean;
  isKlingV3VideoModel: boolean;
  isKlingO3VideoModel: boolean;
  isKlingV3ControlVideoModel: boolean;
  isWanAnimateVideoModel: boolean;
  isLipsyncVideoModel: boolean;
  isHeygenV3LipsyncVideoModel: boolean;
  isGrokImagineVideoModel: boolean;
  isWan27VideoModel: boolean;
  isMiniMaxH3VideoModel: boolean;
  isFlux3VideoModel: boolean;
  isSeedance15VideoModel: boolean;
  isSeedance2VideoModel: boolean;
  isFalSeedance2VideoModel: boolean;
  isSeedance25VideoModel: boolean;
  isVolcengineSeedance2VideoModel: boolean;
  isJimengSeedance2VideoModel: boolean;
  isVeo31VideoModel: boolean;
  isFlux3ImageModel: boolean;
  isUpscaleModel: boolean;
  isKlingProVideoSelection: boolean;
  isKlingO3EditMode: boolean;
};

type FalHandlers = {
  handleModelModeChange: (mode: FalModelMode) => void;
  handleFalModelChange: (modelId: string) => void;
  handleFalVideoDurationChange: (value: string) => void;
  handleKlingV4VariantChange: (value: string) => void;
  handleKlingV4ResolutionChange: (value: string) => void;
  handleKlingV4AspectRatioChange: (value: string) => void;
  handleKlingV4DurationChange: (value: string) => void;
  handleKlingV45ResolutionChange: (value: string) => void;
  handleKlingV45AspectRatioChange: (value: string) => void;
  handleKlingV45DurationChange: (value: string) => void;
  handleMuseVideo2VariantChange: (value: string) => void;
  handleMuseVideo2ResolutionChange: (value: string) => void;
  handleMuseVideo2AspectRatioChange: (value: string) => void;
  handleMuseVideo2DurationChange: (value: string) => void;
  handleKlingVariantChange: (value: string) => void;
  handleKlingV3DurationChange: (value: string) => void;
  handleKlingV3GenerateAudioChange: (value: boolean) => void;
  handleKlingV3CfgScaleChange: (value: string) => void;
  handleKlingV3MultiPromptEnabledChange: (value: boolean) => void;
  handleKlingV3MultiPromptChange: (value: string) => void;
  handleKlingV3Shot1DurationChange: (value: string) => void;
  handleKlingV3Shot2DurationChange: (value: string) => void;
  handleKlingO3VariantChange: (value: string) => void;
  handleKlingO3DurationChange: (value: string) => void;
  handleKlingO3GenerateAudioChange: (value: boolean) => void;
  handleKlingO3KeepAudioChange: (value: boolean) => void;
  handleKlingV3ControlKeepSoundChange: (value: boolean) => void;
  handleKlingV3ControlOrientationChange: (value: string) => void;
  handleWanTargetResolutionChange: (value: string) => void;
  handleWanCreativityChange: (value: string) => void;
  handleWanAnimateVariantChange: (value: string) => void;
  handleWanAnimateStepsChange: (value: string) => void;
  handleWanAnimateResolutionChange: (value: string) => void;
  handleWanAnimateShiftChange: (value: string) => void;
  handleWanAnimateQualityChange: (value: string) => void;
  handleWanAnimateTurboChange: (value: boolean) => void;
  handleLipsyncSyncModeChange: (value: string) => void;
  handleHeygenEnableCaptionChange: (value: boolean) => void;
  handleHeygenEnableDynamicDurationChange: (value: boolean) => void;
  handleHeygenDisableMusicTrackChange: (value: boolean) => void;
  handleHeygenEnableSpeechEnhancementChange: (value: boolean) => void;
  handleGrokImagineVideoDurationChange: (value: string) => void;
  handleGrokImagineVideoResolutionChange: (value: string) => void;
  handleGrokImagineVideoAspectRatioChange: (value: string) => void;
  handleVeo31VariantChange: (value: string) => void;
  handleVeo31DurationChange: (value: string) => void;
  handleVeo31ResolutionChange: (value: string) => void;
  handleVeo31AspectRatioChange: (value: string) => void;
  handleVeo31GenerateAudioChange: (value: boolean) => void;
  handleWan27VideoResolutionChange: (value: string) => void;
  handleWan27VideoDurationChange: (value: string) => void;
  handleWan27VideoAspectRatioChange: (value: string) => void;
  handleWan27VideoPromptExpansionChange: (value: boolean) => void;
  handleWan27VideoVariantChange: (value: string) => void;
  handleWan27VideoAudioSettingChange: (value: string) => void;
  handleMiniMaxH3VariantChange: (value: string) => void;
  handleMiniMaxH3AspectRatioChange: (value: string) => void;
  handleMiniMaxH3DurationChange: (value: string) => void;
  handleFlux3VariantChange: (value: string) => void;
  handleFlux3AspectRatioChange: (value: string) => void;
  handleFlux3ResolutionChange: (value: string) => void;
  handleFlux3DurationChange: (value: string) => void;
  handleFlux3GenerateAudioChange: (value: boolean) => void;
  handleSeedance15AspectRatioChange: (value: string) => void;
  handleSeedance15ResolutionChange: (value: string) => void;
  handleSeedance15DurationChange: (value: string) => void;
  handleSeedance15CameraFixedChange: (value: boolean) => void;
  handleSeedance15AudioChange: (value: boolean) => void;
  handleSeedance2VariantChange: (value: string) => void;
  handleSeedance2JimengModelVersionChange: (value: string) => void;
  handleSeedance2VolcengineModelChange: (value: string) => void;
  handleSeedance2AspectRatioChange: (value: string) => void;
  handleSeedance2ResolutionChange: (value: string) => void;
  handleSeedance2DurationChange: (value: string) => void;
  handleSeedance2GenerateAudioChange: (value: boolean) => void;
  handleSeedance2CameraFixedChange: (value: boolean) => void;
  handleSeedance2OutputFormatChange: (value: string) => void;
  handleSeedance25VariantChange: (value: string) => void;
  handleSeedance25AspectRatioChange: (value: string) => void;
  handleSeedance25ResolutionChange: (value: string) => void;
  handleSeedance25DurationChange: (value: string) => void;
  handleSeedance25GenerateAudioChange: (value: boolean) => void;
  handleSeedance25DraftChange: (value: boolean) => void;
  handleFlux3ImageAspectRatioChange: (value: string) => void;
  handleFlux3ImageResolutionChange: (value: string) => void;
  handleRecraftImageSizeChange: (value: string) => void;
  handleRecraftBackgroundColorChange: (value: string) => void;
  handleRecraftColorChange: (index: number, value: string) => void;
  handleRecraftAddColor: () => void;
  handleRecraftRemoveColor: () => void;
  handleRecraftColorsChange: (values: string[]) => void;
  handleNanoBananaWebSearchChange: (value: string) => void;
  handleNanoBananaThinkingLevelChange: (value: string) => void;
  handleNanoBanana3Change: (next: NanoBanana3Settings) => void;
  handleSeedream55BackgroundChange: (value: string) => void;
  handleSeedream55OutputFormatChange: (value: string) => void;
  handleGptImage26QualityChange: (value: string) => void;
  handleGptImage26BackgroundChange: (value: string) => void;
  handleGptImage26ReasoningEffortChange: (value: string) => void;
  handleGptImage26FrameCountChange: (value: string) => void;
  handleGptImage26FrameDurationMsChange: (value: string) => void;
  handleGptImage26OutputFormatChange: (value: string) => void;
  handleGptImage25QualityChange: (value: string) => void;
  handleIdeogram46QualityChange: (value: string, preserveSourceSize?: boolean) => void;
  handleIdeogram46EditPrecisionChange: (value: string) => void;
  handleIdeogram46BackgroundChange: (value: string) => void;
  handleIdeogram46PromptExpansionChange: (value: string) => void;
  handleIdeogram46AnnotationModeChange: (value: string) => void;
  handleIdeogram46ContextWindowChange: (value: string) => void;
  handleIdeogram46ContextWindowBoxChange: (box: Ideogram46ContextWindowBox | undefined) => void;
  handleGptImage25BackgroundChange: (value: string) => void;
  handleGptImage25VariantChange: (value: string) => void;
  handleTokenHubGptImage25QualityChange: (value: string) => void;
  handleTokenHubGptImage25BackgroundChange: (value: string) => void;
  handleTokenHubGptImage25VariantChange: (value: string) => void;
  handleTokenHubNanoBananaWebSearchChange: (value: string) => void;
  handleTokenHubNanoBananaThinkingLevelChange: (value: string) => void;
  handleKrea3VariantChange: (value: string) => void;
  handleKrea3ReasoningLevelChange: (value: string) => void;
  handleGrokImageAspectRatioChange: (value: string) => void;
  handleGrokImageResolutionChange: (value: string) => void;
  handleGrokImageQualityChange: (value: string) => void;
  handleGrokImageOutputFormatChange: (value: string) => void;
  handleGrokImagePassthroughChange: (value: boolean) => void;
  handleGrokImageEnableSafetyCheckerChange: (value: boolean) => void;
  handleFalImageSizeChange: (value: string) => void;
  handleFalAspectRatioChange: (value: string) => void;
  handleFalResolutionChange: (value: string) => void;
  handleFalNumImagesChange: (value: number) => void;
  handleFalScaleFactorChange: (value: string) => void;
  handleFalNoiseScaleChange: (value: string) => void;
  handleFalCreativityChange: (value: string) => void;
};

export type UseFalSettingsResult = FalDerivedState & FalHandlers & {
  falModelMode: FalModelMode;
  falImageModelId: FalImageModelId;
  falVideoModelId: FalVideoModelId;
  falVideoDuration: FalVideoDuration;
  happyWan: HappyWanSettings;
  setHappyWan: Dispatch<SetStateAction<HappyWanSettings>>;
  updateHappyWan: (patch: Partial<HappyWanSettings>) => void;
  klingV4Variant: KlingV4Variant;
  klingV4Resolution: KlingV4Resolution;
  klingV4AspectRatio: KlingV4AspectRatio;
  klingV4Duration: KlingV4Duration;
  setKlingV4Variant: Dispatch<SetStateAction<KlingV4Variant>>;
  setKlingV4Resolution: Dispatch<SetStateAction<KlingV4Resolution>>;
  setKlingV4AspectRatio: Dispatch<SetStateAction<KlingV4AspectRatio>>;
  setKlingV4Duration: Dispatch<SetStateAction<KlingV4Duration>>;
  klingV45Resolution: KlingV45Resolution;
  klingV45AspectRatio: KlingV45AspectRatio;
  klingV45Duration: KlingV45Duration;
  setKlingV45Resolution: Dispatch<SetStateAction<KlingV45Resolution>>;
  setKlingV45AspectRatio: Dispatch<SetStateAction<KlingV45AspectRatio>>;
  setKlingV45Duration: Dispatch<SetStateAction<KlingV45Duration>>;
  museVideo2Variant: MuseVideo2Variant;
  museVideo2Resolution: MuseVideo2Resolution;
  museVideo2AspectRatio: MuseVideo2AspectRatio;
  museVideo2Duration: MuseVideo2Duration;
  setMuseVideo2Variant: Dispatch<SetStateAction<MuseVideo2Variant>>;
  setMuseVideo2Resolution: Dispatch<SetStateAction<MuseVideo2Resolution>>;
  setMuseVideo2AspectRatio: Dispatch<SetStateAction<MuseVideo2AspectRatio>>;
  setMuseVideo2Duration: Dispatch<SetStateAction<MuseVideo2Duration>>;
  klingVariant: KlingVariant;
  klingV3Duration: KlingV3DurationSelectionValue;
  klingV3GenerateAudio: boolean;
  klingV3CfgScale: KlingV3CfgScaleSelectionValue;
  klingV3MultiPromptEnabled: boolean;
  klingV3MultiPrompt: string;
  klingV3Shot1Duration: KlingV3ShotDurationSelectionValue;
  klingV3Shot2Duration: KlingV3ShotDurationSelectionValue;
  klingO3Variant: KlingO3Variant;
  klingO3Duration: KlingO3DurationSelectionValue;
  klingO3GenerateAudio: boolean;
  klingO3KeepAudio: boolean;
  klingV3ControlKeepSound: boolean;
  klingV3ControlOrientation: KlingV3ControlOrientation;
  wanTargetResolution: WanTargetResolution;
  wanCreativity: WanCreativity;
  wanAnimateVariant: WanAnimateVariant;
  wanAnimateSteps: WanAnimateStepsSelectionValue;
  wanAnimateResolution: WanAnimateResolutionSelectionValue;
  wanAnimateShift: WanAnimateShiftSelectionValue;
  wanAnimateQuality: WanAnimateQualitySelectionValue;
  wanAnimateUseTurbo: boolean;
  lipsyncSyncMode: LipsyncSyncMode;
  heygenEnableCaption: boolean;
  heygenEnableDynamicDuration: boolean;
  heygenDisableMusicTrack: boolean;
  heygenEnableSpeechEnhancement: boolean;
  grokImagineVideoDuration: GrokImagineVideoDurationSelectionValue;
  grokImagineVideoResolution: GrokImagineVideoResolutionSelectionValue;
  grokImagineVideoAspectRatio: GrokImagineVideoAspectRatioSelectionValue;
  veo31Variant: Veo31Variant;
  veo31Duration: Veo31DurationSelectionValue;
  veo31Resolution: Veo31ResolutionSelectionValue;
  veo31AspectRatio: Veo31AspectRatioSelectionValue;
  veo31GenerateAudio: boolean;
  wan27VideoResolution: Wan27VideoResolutionSelectionValue;
  wan27VideoDuration: Wan27VideoDurationSelectionValue;
  wan27VideoAspectRatio: Wan27VideoAspectRatioSelectionValue;
  wan27VideoPromptExpansion: boolean;
  wan27VideoVariant: Wan27VideoVariant;
  wan27VideoAudioSetting: Wan27VideoAudioSettingSelectionValue;
  miniMaxH3Variant: MiniMaxH3Variant;
  miniMaxH3AspectRatio: MiniMaxH3AspectRatioSelectionValue;
  miniMaxH3Duration: MiniMaxH3DurationSelectionValue;
  flux3Variant: Flux3Variant;
  flux3AspectRatio: Flux3AspectRatio;
  flux3Resolution: Flux3Resolution;
  flux3Duration: Flux3Duration;
  flux3GenerateAudio: boolean;
  flux3KeyframeTimings: Flux3KeyframeTiming[];
  seedance15AspectRatio: Seedance15AspectRatioSelectionValue;
  seedance15Resolution: Seedance15ResolutionSelectionValue;
  seedance15Duration: Seedance15DurationSelectionValue;
  seedance15CameraFixed: boolean;
  seedance15Audio: boolean;
  seedance2Variant: Seedance2Variant;
  seedance2JimengModelVersion: JimengSeedance2ModelVersionSelectionValue;
  seedance2VolcengineModel: Seedance2VolcengineModelSelectionValue;
  seedance2AspectRatio: Seedance2AspectRatioSelectionValue;
  seedance2Resolution: Seedance2ResolutionSelectionValue;
  seedance2Duration: Seedance2VolcengineDurationSelectionValue;
  seedance2GenerateAudio: boolean;
  seedance2CameraFixed: boolean;
  seedance2OutputFormat: Seedance2OutputFormatSelectionValue;
  seedanceArkSettings: VolcengineSettings;
  seedance25Variant: Seedance25Variant;
  seedance25AspectRatio: Seedance25AspectRatioSelectionValue;
  seedance25Resolution: Seedance25ResolutionSelectionValue;
  seedance25Duration: Seedance25DurationSelectionValue;
  seedance25GenerateAudio: boolean;
  seedance25Draft: boolean;
  jimengMultiframeDuration: JimengMultiframeDurationSelectionValue;
  jimengMultiframeResolution: JimengMultiframeResolutionSelectionValue;
  jimengSessionId: number;
  flux3ImageAspectRatio: Flux3ImageAspectRatio;
  flux3ImageResolution: Flux3ImageResolution;
  recraftImageSize: RecraftV4ProImageSizeSelectionValue;
  recraftBackgroundColor: RecraftRgbColor;
  recraftColors: RecraftRgbColor[];
  nanoBananaWebSearch: boolean;
  nanoBananaThinkingLevel: NanoBananaThinkingLevel;
  nanoBanana3: NanoBanana3Settings;
  seedream55Background: Seedream55Background;
  seedream55OutputFormat: Seedream55OutputFormat;
  gptImage26Quality: GptImage26Quality;
  gptImage26Background: GptImage26Background;
  gptImage26ReasoningEffort: GptImage26ReasoningEffort;
  gptImage26FrameCount: number;
  gptImage26FrameDurationMs: number;
  gptImage26OutputFormat: GptImage26OutputFormat;
  gptImage25Quality: GptImage25Quality;
  ideogram46Quality: Ideogram46Quality;
  ideogram46EditPrecision: Ideogram46EditPrecision;
  ideogram46Background: Ideogram46Background;
  ideogram46PromptExpansion: boolean;
  ideogram46AnnotationMode: Ideogram46AnnotationMode;
  ideogram46ContextWindow: Ideogram46ContextWindow;
  ideogram46ContextWindowBox: Ideogram46ContextWindowBox | undefined;
  gptImage25Background: GptImage25Background;
  gptImage25Variant: GptImage25Variant;
  tokenHubGptImage25Quality: TokenHubGptImage25Quality;
  tokenHubGptImage25Background: TokenHubGptImage25Background;
  tokenHubGptImage25Variant: TokenHubGptImage25Variant;
  tokenHubNanoBananaWebSearch: boolean;
  tokenHubNanoBananaThinkingLevel: NanoBananaThinkingLevel;
  krea3Variant: Krea3Variant;
  krea3ReasoningLevel: Krea3ReasoningLevel;
  grokImageAspectRatio: GrokImageAspectRatio;
  grokImageResolution: GrokImageResolution;
  grokImageQuality: GrokImageQuality;
  grokImageOutputFormat: GrokImageOutputFormat;
  grokImagePassthrough: boolean;
  grokImageEnableSafetyChecker: boolean;
  falImageSizeSelection: FalImageSizeSelectionValue;
  falAspectRatioSelection: FalAspectRatioSelectionValue;
  falResolutionSelection: FalResolutionSelectionValue;
  falNumImages: number;
  falScaleFactor: number;
  falNoiseScale: number;
  falCreativity: number;
  setFalModelMode: Dispatch<SetStateAction<FalModelMode>>;
  setFalImageModelId: Dispatch<SetStateAction<FalImageModelId>>;
  setFalVideoModelId: Dispatch<SetStateAction<FalVideoModelId>>;
  setFalVideoDuration: Dispatch<SetStateAction<FalVideoDuration>>;
  setKlingVariant: Dispatch<SetStateAction<KlingVariant>>;
  setKlingV3Duration: Dispatch<SetStateAction<KlingV3DurationSelectionValue>>;
  setKlingV3GenerateAudio: Dispatch<SetStateAction<boolean>>;
  setKlingV3CfgScale: Dispatch<SetStateAction<KlingV3CfgScaleSelectionValue>>;
  setKlingV3MultiPromptEnabled: Dispatch<SetStateAction<boolean>>;
  setKlingV3MultiPrompt: Dispatch<SetStateAction<string>>;
  setKlingV3Shot1Duration: Dispatch<SetStateAction<KlingV3ShotDurationSelectionValue>>;
  setKlingV3Shot2Duration: Dispatch<SetStateAction<KlingV3ShotDurationSelectionValue>>;
  setKlingO3Variant: Dispatch<SetStateAction<KlingO3Variant>>;
  setKlingO3Duration: Dispatch<SetStateAction<KlingO3DurationSelectionValue>>;
  setKlingO3GenerateAudio: Dispatch<SetStateAction<boolean>>;
  setKlingO3KeepAudio: Dispatch<SetStateAction<boolean>>;
  setKlingV3ControlKeepSound: Dispatch<SetStateAction<boolean>>;
  setKlingV3ControlOrientation: Dispatch<SetStateAction<KlingV3ControlOrientation>>;
  setWanTargetResolution: Dispatch<SetStateAction<WanTargetResolution>>;
  setWanCreativity: Dispatch<SetStateAction<WanCreativity>>;
  setWanAnimateVariant: Dispatch<SetStateAction<WanAnimateVariant>>;
  setWanAnimateSteps: Dispatch<SetStateAction<WanAnimateStepsSelectionValue>>;
  setWanAnimateResolution: Dispatch<SetStateAction<WanAnimateResolutionSelectionValue>>;
  setWanAnimateShift: Dispatch<SetStateAction<WanAnimateShiftSelectionValue>>;
  setWanAnimateQuality: Dispatch<SetStateAction<WanAnimateQualitySelectionValue>>;
  setWanAnimateUseTurbo: Dispatch<SetStateAction<boolean>>;
  setLipsyncSyncMode: Dispatch<SetStateAction<LipsyncSyncMode>>;
  setHeygenEnableCaption: Dispatch<SetStateAction<boolean>>;
  setHeygenEnableDynamicDuration: Dispatch<SetStateAction<boolean>>;
  setHeygenDisableMusicTrack: Dispatch<SetStateAction<boolean>>;
  setHeygenEnableSpeechEnhancement: Dispatch<SetStateAction<boolean>>;
  setGrokImagineVideoDuration: Dispatch<SetStateAction<GrokImagineVideoDurationSelectionValue>>;
  setGrokImagineVideoResolution: Dispatch<SetStateAction<GrokImagineVideoResolutionSelectionValue>>;
  setGrokImagineVideoAspectRatio: Dispatch<SetStateAction<GrokImagineVideoAspectRatioSelectionValue>>;
  setVeo31Variant: Dispatch<SetStateAction<Veo31Variant>>;
  setVeo31Duration: Dispatch<SetStateAction<Veo31DurationSelectionValue>>;
  setVeo31Resolution: Dispatch<SetStateAction<Veo31ResolutionSelectionValue>>;
  setVeo31AspectRatio: Dispatch<SetStateAction<Veo31AspectRatioSelectionValue>>;
  setVeo31GenerateAudio: Dispatch<SetStateAction<boolean>>;
  setWan27VideoResolution: Dispatch<SetStateAction<Wan27VideoResolutionSelectionValue>>;
  setWan27VideoDuration: Dispatch<SetStateAction<Wan27VideoDurationSelectionValue>>;
  setWan27VideoAspectRatio: Dispatch<SetStateAction<Wan27VideoAspectRatioSelectionValue>>;
  setWan27VideoPromptExpansion: Dispatch<SetStateAction<boolean>>;
  setWan27VideoVariant: Dispatch<SetStateAction<Wan27VideoVariant>>;
  setWan27VideoAudioSetting: Dispatch<SetStateAction<Wan27VideoAudioSettingSelectionValue>>;
  setMiniMaxH3Variant: Dispatch<SetStateAction<MiniMaxH3Variant>>;
  setMiniMaxH3AspectRatio: Dispatch<SetStateAction<MiniMaxH3AspectRatioSelectionValue>>;
  setMiniMaxH3Duration: Dispatch<SetStateAction<MiniMaxH3DurationSelectionValue>>;
  setFlux3Variant: Dispatch<SetStateAction<Flux3Variant>>;
  setFlux3AspectRatio: Dispatch<SetStateAction<Flux3AspectRatio>>;
  setFlux3Resolution: Dispatch<SetStateAction<Flux3Resolution>>;
  setFlux3Duration: Dispatch<SetStateAction<Flux3Duration>>;
  setFlux3GenerateAudio: Dispatch<SetStateAction<boolean>>;
  setFlux3KeyframeTimings: Dispatch<SetStateAction<Flux3KeyframeTiming[]>>;
  setSeedance15AspectRatio: Dispatch<SetStateAction<Seedance15AspectRatioSelectionValue>>;
  setSeedance15Resolution: Dispatch<SetStateAction<Seedance15ResolutionSelectionValue>>;
  setSeedance15Duration: Dispatch<SetStateAction<Seedance15DurationSelectionValue>>;
  setSeedance15CameraFixed: Dispatch<SetStateAction<boolean>>;
  setSeedance15Audio: Dispatch<SetStateAction<boolean>>;
  setSeedance2Variant: Dispatch<SetStateAction<Seedance2Variant>>;
  setSeedance2VolcengineModel: Dispatch<SetStateAction<Seedance2VolcengineModelSelectionValue>>;
  setSeedance2AspectRatio: Dispatch<SetStateAction<Seedance2AspectRatioSelectionValue>>;
  setSeedance2Resolution: Dispatch<SetStateAction<Seedance2ResolutionSelectionValue>>;
  setSeedance2Duration: Dispatch<SetStateAction<Seedance2VolcengineDurationSelectionValue>>;
  setSeedance2GenerateAudio: Dispatch<SetStateAction<boolean>>;
  setSeedance2CameraFixed: Dispatch<SetStateAction<boolean>>;
  setSeedance2OutputFormat: Dispatch<SetStateAction<Seedance2OutputFormatSelectionValue>>;
  setSeedanceArkSettings: Dispatch<SetStateAction<VolcengineSettings>>;
  setSeedance25Variant: Dispatch<SetStateAction<Seedance25Variant>>;
  setSeedance25AspectRatio: Dispatch<SetStateAction<Seedance25AspectRatioSelectionValue>>;
  setSeedance25Resolution: Dispatch<SetStateAction<Seedance25ResolutionSelectionValue>>;
  setSeedance25Duration: Dispatch<SetStateAction<Seedance25DurationSelectionValue>>;
  setSeedance25GenerateAudio: Dispatch<SetStateAction<boolean>>;
  setSeedance25Draft: Dispatch<SetStateAction<boolean>>;
  setJimengMultiframeDuration: Dispatch<SetStateAction<JimengMultiframeDurationSelectionValue>>;
  setJimengMultiframeResolution: Dispatch<SetStateAction<JimengMultiframeResolutionSelectionValue>>;
  setJimengSessionId: Dispatch<SetStateAction<number>>;
  setFlux3ImageAspectRatio: Dispatch<SetStateAction<Flux3ImageAspectRatio>>;
  setFlux3ImageResolution: Dispatch<SetStateAction<Flux3ImageResolution>>;
  setRecraftImageSize: Dispatch<SetStateAction<RecraftV4ProImageSizeSelectionValue>>;
  setRecraftBackgroundColor: Dispatch<SetStateAction<RecraftRgbColor>>;
  setRecraftColors: Dispatch<SetStateAction<RecraftRgbColor[]>>;
  setGptImage26Quality: Dispatch<SetStateAction<GptImage26Quality>>;
  setGptImage26Background: Dispatch<SetStateAction<GptImage26Background>>;
  setGptImage26ReasoningEffort: Dispatch<SetStateAction<GptImage26ReasoningEffort>>;
  setGptImage26FrameCount: Dispatch<SetStateAction<number>>;
  setGptImage26FrameDurationMs: Dispatch<SetStateAction<number>>;
  setGptImage26OutputFormat: Dispatch<SetStateAction<GptImage26OutputFormat>>;
  setGptImage25Quality: Dispatch<SetStateAction<GptImage25Quality>>;
  setGptImage25Background: Dispatch<SetStateAction<GptImage25Background>>;
  setGptImage25Variant: Dispatch<SetStateAction<GptImage25Variant>>;
  setTokenHubGptImage25Quality: Dispatch<SetStateAction<TokenHubGptImage25Quality>>;
  setTokenHubGptImage25Background: Dispatch<SetStateAction<TokenHubGptImage25Background>>;
  setTokenHubGptImage25Variant: Dispatch<SetStateAction<TokenHubGptImage25Variant>>;
  setTokenHubNanoBananaWebSearch: Dispatch<SetStateAction<boolean>>;
  setTokenHubNanoBananaThinkingLevel: Dispatch<SetStateAction<NanoBananaThinkingLevel>>;
  setFalImageSizeSelection: Dispatch<SetStateAction<FalImageSizeSelectionValue>>;
  setFalAspectRatioSelection: Dispatch<SetStateAction<FalAspectRatioSelectionValue>>;
  setFalResolutionSelection: Dispatch<SetStateAction<FalResolutionSelectionValue>>;
  setFalNumImages: Dispatch<SetStateAction<number>>;
  setFalScaleFactor: Dispatch<SetStateAction<number>>;
  setFalNoiseScale: Dispatch<SetStateAction<number>>;
  setFalCreativity: Dispatch<SetStateAction<number>>;
  applyGenerationSettings: (generation: GenerationInputs) => boolean;
};

export function useFalSettings({ apiProvider }: UseFalSettingsArgs): UseFalSettingsResult {
  // Centralized store for FAL model selection plus model-specific knobs used across the UI.
  const [falModelMode, setFalModelMode] = useState<FalModelMode>('image');
  const [falImageModelId, setFalImageModelId] = useState<FalImageModelId>(() => {
    const configured = normalizeFalModelId(getRuntimeConfig().falModelId);
    return isFalImageModelId(configured) ? configured : DEFAULT_FAL_IMAGE_MODEL_ID;
  });
  const [falVideoModelId, setFalVideoModelId] = useState<FalVideoModelId>(DEFAULT_FAL_VIDEO_MODEL_ID);
  const [falVideoDuration, setFalVideoDuration] = useState<FalVideoDuration>('6');
  const [klingVariant, setKlingVariant] = useState<KlingVariant>('standard');
  const [happyWan, setHappyWan] = useState(() => resolveHappyWanSettings(undefined));
  const updateHappyWan = useCallback((patch: Partial<HappyWanSettings>) => {
    setHappyWan(current => ({ ...current, ...patch }));
  }, []);
  const [klingV4Variant, setKlingV4Variant] = useState<KlingV4Variant>(KLING_V4_DEFAULTS.klingV4Variant);
  const [klingV4Resolution, setKlingV4Resolution] = useState<KlingV4Resolution>(KLING_V4_DEFAULTS.klingV4Resolution);
  const [klingV4AspectRatio, setKlingV4AspectRatio] = useState<KlingV4AspectRatio>(KLING_V4_DEFAULTS.klingV4AspectRatio);
  const [klingV4Duration, setKlingV4Duration] = useState<KlingV4Duration>(KLING_V4_DEFAULTS.klingV4Duration);
  const [klingV45Resolution, setKlingV45Resolution] = useState<KlingV45Resolution>(KLING_V45_DEFAULTS.klingV45Resolution);
  const [klingV45AspectRatio, setKlingV45AspectRatio] = useState<KlingV45AspectRatio>(KLING_V45_DEFAULTS.klingV45AspectRatio);
  const [klingV45Duration, setKlingV45Duration] = useState<KlingV45Duration>(KLING_V45_DEFAULTS.klingV45Duration);
  const [museVideo2Variant, setMuseVideo2Variant] = useState<MuseVideo2Variant>(MUSE_VIDEO_2_DEFAULTS.museVideo2Variant);
  const [museVideo2Resolution, setMuseVideo2Resolution] = useState<MuseVideo2Resolution>(MUSE_VIDEO_2_DEFAULTS.museVideo2Resolution);
  const [museVideo2AspectRatio, setMuseVideo2AspectRatio] = useState<MuseVideo2AspectRatio>(MUSE_VIDEO_2_DEFAULTS.museVideo2AspectRatio);
  const [museVideo2Duration, setMuseVideo2Duration] = useState<MuseVideo2Duration>(MUSE_VIDEO_2_DEFAULTS.museVideo2Duration);
  const [klingV3Duration, setKlingV3Duration] = useState<KlingV3DurationSelectionValue>('5');
  const [klingV3GenerateAudio, setKlingV3GenerateAudio] = useState<boolean>(true);
  const [klingV3CfgScale, setKlingV3CfgScale] = useState<KlingV3CfgScaleSelectionValue>('0.5');
  const [klingV3MultiPromptEnabled, setKlingV3MultiPromptEnabled] = useState<boolean>(false);
  const [klingV3MultiPrompt, setKlingV3MultiPrompt] = useState<string>('');
  const [klingV3Shot1Duration, setKlingV3Shot1Duration] = useState<KlingV3ShotDurationSelectionValue>('5');
  const [klingV3Shot2Duration, setKlingV3Shot2Duration] = useState<KlingV3ShotDurationSelectionValue>('5');
  const [klingO3Variant, setKlingO3Variant] = useState<KlingO3Variant>('reference');
  const [klingO3Duration, setKlingO3Duration] = useState<KlingO3DurationSelectionValue>('5');
  const [klingO3GenerateAudio, setKlingO3GenerateAudio] = useState<boolean>(false);
  const [klingO3KeepAudio, setKlingO3KeepAudio] = useState<boolean>(true);
  const [klingV3ControlKeepSound, setKlingV3ControlKeepSound] = useState<boolean>(true);
  const [klingV3ControlOrientation, setKlingV3ControlOrientation] = useState<KlingV3ControlOrientation>('video');
  const [wanTargetResolution, setWanTargetResolution] = useState<WanTargetResolution>('720p');
  const [wanCreativity, setWanCreativity] = useState<WanCreativity>(1);
  const [wanAnimateVariant, setWanAnimateVariant] = useState<WanAnimateVariant>('replace');
  const [wanAnimateSteps, setWanAnimateSteps] = useState<WanAnimateStepsSelectionValue>('20');
  const [wanAnimateResolution, setWanAnimateResolution] = useState<WanAnimateResolutionSelectionValue>('480p');
  const [wanAnimateShift, setWanAnimateShift] = useState<WanAnimateShiftSelectionValue>('5.0');
  const [wanAnimateQuality, setWanAnimateQuality] = useState<WanAnimateQualitySelectionValue>('high');
  const [wanAnimateUseTurbo, setWanAnimateUseTurbo] = useState<boolean>(false);
  const [lipsyncSyncMode, setLipsyncSyncMode] = useState<LipsyncSyncMode>('cut_off'); // Sync v3 default.
  const [heygenEnableCaption, setHeygenEnableCaption] = useState<boolean>(false); // HeyGen captions default off.
  const [heygenEnableDynamicDuration, setHeygenEnableDynamicDuration] = useState<boolean>(true); // HeyGen duration matching default.
  const [heygenDisableMusicTrack, setHeygenDisableMusicTrack] = useState<boolean>(false); // HeyGen keeps music by default.
  const [heygenEnableSpeechEnhancement, setHeygenEnableSpeechEnhancement] = useState<boolean>(false); // HeyGen speech enhancement default off.
  const [grokImagineVideoDuration, setGrokImagineVideoDuration] = useState<GrokImagineVideoDurationSelectionValue>('6');
  const [grokImagineVideoResolution, setGrokImagineVideoResolution] = useState<GrokImagineVideoResolutionSelectionValue>('720p');
  const [grokImagineVideoAspectRatio, setGrokImagineVideoAspectRatio] = useState<GrokImagineVideoAspectRatioSelectionValue>('auto');
  const [veo31Variant, setVeo31Variant] = useState<Veo31Variant>('i2v-fflf');
  const [veo31Duration, setVeo31Duration] = useState<Veo31DurationSelectionValue>('8s');
  const [veo31Resolution, setVeo31Resolution] = useState<Veo31ResolutionSelectionValue>('720p');
  const [veo31AspectRatio, setVeo31AspectRatio] = useState<Veo31AspectRatioSelectionValue>('auto');
  const [veo31GenerateAudio, setVeo31GenerateAudio] = useState<boolean>(true);
  const [wan27VideoResolution, setWan27VideoResolution] = useState<Wan27VideoResolutionSelectionValue>('1080p');
  const [wan27VideoDuration, setWan27VideoDuration] = useState<Wan27VideoDurationSelectionValue>('5');
  const [wan27VideoAspectRatio, setWan27VideoAspectRatio] = useState<Wan27VideoAspectRatioSelectionValue>('16:9');
  const [wan27VideoPromptExpansion, setWan27VideoPromptExpansion] = useState<boolean>(true);
  const [wan27VideoVariant, setWan27VideoVariant] = useState<Wan27VideoVariant>('smart');
  const [wan27VideoAudioSetting, setWan27VideoAudioSetting] = useState<Wan27VideoAudioSettingSelectionValue>('auto');
  const [miniMaxH3Variant, setMiniMaxH3Variant] = useState<MiniMaxH3Variant>('reference');
  const [miniMaxH3AspectRatio, setMiniMaxH3AspectRatio] = useState<MiniMaxH3AspectRatioSelectionValue>('adaptive');
  const [miniMaxH3Duration, setMiniMaxH3Duration] = useState<MiniMaxH3DurationSelectionValue>('5');
  const [flux3Variant, setFlux3Variant] = useState<Flux3Variant>('smart');
  const [flux3AspectRatio, setFlux3AspectRatio] = useState<Flux3AspectRatio>('auto');
  const [flux3Resolution, setFlux3Resolution] = useState<Flux3Resolution>('720p');
  const [flux3Duration, setFlux3Duration] = useState<Flux3Duration>('auto');
  const [flux3GenerateAudio, setFlux3GenerateAudio] = useState(true);
  const [flux3KeyframeTimings, setFlux3KeyframeTimings] = useState<Flux3KeyframeTiming[]>([]);
  const [seedance15AspectRatio, setSeedance15AspectRatio] = useState<Seedance15AspectRatioSelectionValue>('16:9');
  const [seedance15Resolution, setSeedance15Resolution] = useState<Seedance15ResolutionSelectionValue>('720p');
  const [seedance15Duration, setSeedance15Duration] = useState<Seedance15DurationSelectionValue>('5');
  const [seedance15CameraFixed, setSeedance15CameraFixed] = useState<boolean>(false);
  const [seedance15Audio, setSeedance15Audio] = useState<boolean>(false);
  const [seedance2Variant, setSeedance2Variant] = useState<Seedance2Variant>('reference');
  const [seedance2JimengModelVersion, setSeedance2JimengModelVersion] = useState<JimengSeedance2ModelVersionSelectionValue>('seedance2.0fast');
  const [seedance2VolcengineModel, setSeedance2VolcengineModel] = useState<Seedance2VolcengineModelSelectionValue>('standard');
  const [seedance2AspectRatio, setSeedance2AspectRatio] = useState<Seedance2AspectRatioSelectionValue>('16:9');
  const [seedance2Resolution, setSeedance2Resolution] = useState<Seedance2ResolutionSelectionValue>('720p');
  const [seedance2Duration, setSeedance2Duration] = useState<Seedance2VolcengineDurationSelectionValue>('5');
  const [seedance2GenerateAudio, setSeedance2GenerateAudio] = useState<boolean>(false);
  const [seedance2CameraFixed, setSeedance2CameraFixed] = useState<boolean>(false);
  const [seedance2OutputFormat, setSeedance2OutputFormat] = useState<Seedance2OutputFormatSelectionValue>('mp4');
  const [seedanceArkSettings, setSeedanceArkSettings] = useState<VolcengineSettings>({});
  const [seedance25Variant, setSeedance25Variant] = useState<Seedance25Variant>('reference');
  const [seedance25AspectRatio, setSeedance25AspectRatio] = useState<Seedance25AspectRatioSelectionValue>('adaptive');
  const [seedance25Resolution, setSeedance25Resolution] = useState<Seedance25ResolutionSelectionValue>('720p');
  const [seedance25Duration, setSeedance25Duration] = useState<Seedance25DurationSelectionValue>('auto');
  const [seedance25GenerateAudio, setSeedance25GenerateAudio] = useState<boolean>(true);
  const [seedance25Draft, setSeedance25Draft] = useState<boolean>(false);
  const [jimengMultiframeDuration, setJimengMultiframeDuration] = useState<JimengMultiframeDurationSelectionValue>('3');
  const [jimengMultiframeResolution, setJimengMultiframeResolution] = useState<JimengMultiframeResolutionSelectionValue>('720p');
  const [jimengSessionId, setJimengSessionId] = useState<number>(0);
  const [flux3ImageAspectRatio, setFlux3ImageAspectRatio] = useState<Flux3ImageAspectRatio>('auto');
  const [flux3ImageResolution, setFlux3ImageResolution] = useState<Flux3ImageResolution>('1k');
  const [recraftImageSize, setRecraftImageSize] = useState<RecraftV4ProImageSizeSelectionValue>(RECRAFT_V4_PRO_DEFAULT_IMAGE_SIZE);
  const [recraftBackgroundColor, setRecraftBackgroundColor] = useState<RecraftRgbColor>(RECRAFT_V4_PRO_DEFAULT_BACKGROUND_COLOR);
  const [recraftColors, setRecraftColors] = useState<RecraftRgbColor[]>([]);
  const [nanoBananaWebSearch, setNanoBananaWebSearch] = useState<boolean>(NANO_BANANA_DEFAULTS.nanoBananaWebSearch);
  const [nanoBananaThinkingLevel, setNanoBananaThinkingLevel] = useState<NanoBananaThinkingLevel>(NANO_BANANA_DEFAULTS.nanoBananaThinkingLevel);
  const [nanoBanana3, setNanoBanana3] = useState<NanoBanana3Settings>(() => resolveNanoBanana3Settings(NANO_BANANA_3_DEFAULTS));
  const [seedream55Background, setSeedream55Background] = useState<Seedream55Background>(SEEDREAM_55_DEFAULTS.seedream55Background);
  const [seedream55OutputFormat, setSeedream55OutputFormat] = useState<Seedream55OutputFormat>(SEEDREAM_55_DEFAULTS.seedream55OutputFormat);
  const [gptImage26Quality, setGptImage26Quality] = useState<GptImage26Quality>(GPT_IMAGE_26_DEFAULTS.gptImage26Quality);
  const [gptImage26Background, setGptImage26Background] = useState<GptImage26Background>(GPT_IMAGE_26_DEFAULTS.gptImage26Background);
  const [gptImage26ReasoningEffort, setGptImage26ReasoningEffort] = useState<GptImage26ReasoningEffort>(GPT_IMAGE_26_DEFAULTS.gptImage26ReasoningEffort);
  const [gptImage26FrameCount, setGptImage26FrameCount] = useState<number>(GPT_IMAGE_26_DEFAULTS.gptImage26FrameCount);
  const [gptImage26FrameDurationMs, setGptImage26FrameDurationMs] = useState<number>(GPT_IMAGE_26_DEFAULTS.gptImage26FrameDurationMs);
  const [gptImage26OutputFormat, setGptImage26OutputFormat] = useState<GptImage26OutputFormat>(GPT_IMAGE_26_DEFAULTS.gptImage26OutputFormat);
  const [gptImage25Quality, setGptImage25Quality] = useState<GptImage25Quality>(GPT_IMAGE_25_DEFAULTS.gptImage25Quality);
  const [ideogram46Quality, setIdeogram46Quality] = useState<Ideogram46Quality>(IDEOGRAM_46_DEFAULTS.ideogram46Quality);
  const [ideogram46EditPrecision, setIdeogram46EditPrecision] = useState<Ideogram46EditPrecision>(IDEOGRAM_46_DEFAULTS.ideogram46EditPrecision);
  const [ideogram46Background, setIdeogram46Background] = useState<Ideogram46Background>(IDEOGRAM_46_DEFAULTS.ideogram46Background);
  const [ideogram46PromptExpansion, setIdeogram46PromptExpansion] = useState<boolean>(IDEOGRAM_46_DEFAULTS.ideogram46PromptExpansion);
  const [ideogram46AnnotationMode, setIdeogram46AnnotationMode] = useState<Ideogram46AnnotationMode>(IDEOGRAM_46_DEFAULTS.ideogram46AnnotationMode);
  const [ideogram46ContextWindow, setIdeogram46ContextWindow] = useState<Ideogram46ContextWindow>(IDEOGRAM_46_DEFAULTS.ideogram46ContextWindow);
  const [ideogram46ContextWindowBox, setIdeogram46ContextWindowBox] = useState<Ideogram46ContextWindowBox | undefined>(undefined);
  const [gptImage25Background, setGptImage25Background] = useState<GptImage25Background>(GPT_IMAGE_25_DEFAULTS.gptImage25Background);
  const [gptImage25Variant, setGptImage25Variant] = useState<GptImage25Variant>(GPT_IMAGE_25_DEFAULTS.gptImage25Variant);
  const [tokenHubGptImage25Quality, setTokenHubGptImage25Quality] = useState<TokenHubGptImage25Quality>(TOKENHUB_GPT_IMAGE_25_DEFAULTS.tokenHubGptImage25Quality);
  const [tokenHubGptImage25Background, setTokenHubGptImage25Background] = useState<TokenHubGptImage25Background>(TOKENHUB_GPT_IMAGE_25_DEFAULTS.tokenHubGptImage25Background);
  const [tokenHubGptImage25Variant, setTokenHubGptImage25Variant] = useState<TokenHubGptImage25Variant>(TOKENHUB_GPT_IMAGE_25_DEFAULTS.tokenHubGptImage25Variant);
  const [tokenHubNanoBananaWebSearch, setTokenHubNanoBananaWebSearch] = useState<boolean>(TOKENHUB_NANO_BANANA_DEFAULTS.tokenHubNanoBananaWebSearch);
  const [tokenHubNanoBananaThinkingLevel, setTokenHubNanoBananaThinkingLevel] = useState<NanoBananaThinkingLevel>(TOKENHUB_NANO_BANANA_DEFAULTS.tokenHubNanoBananaThinkingLevel);
  const [krea3Variant, setKrea3Variant] = useState<Krea3Variant>(KREA_3_DEFAULTS.krea3Variant);
  const [krea3ReasoningLevel, setKrea3ReasoningLevel] = useState<Krea3ReasoningLevel>(KREA_3_DEFAULTS.krea3ReasoningLevel);
  const [grokImageAspectRatio, setGrokImageAspectRatio] = useState<GrokImageAspectRatio>(GROK_IMAGE_DEFAULTS.aspectRatio);
  const [grokImageResolution, setGrokImageResolution] = useState<GrokImageResolution>(GROK_IMAGE_DEFAULTS.resolution);
  const [grokImageQuality, setGrokImageQuality] = useState<GrokImageQuality>(GROK_IMAGE_DEFAULTS.quality);
  const [grokImageOutputFormat, setGrokImageOutputFormat] = useState<GrokImageOutputFormat>(GROK_IMAGE_DEFAULTS.outputFormat);
  const [grokImagePassthrough, setGrokImagePassthrough] = useState<boolean>(GROK_IMAGE_DEFAULTS.imagePassthrough);
  const [grokImageEnableSafetyChecker, setGrokImageEnableSafetyChecker] = useState<boolean>(GROK_IMAGE_DEFAULTS.enableSafetyChecker);
  const [falImageSizeSelection, setFalImageSizeSelection] = useState<FalImageSizeSelectionValue>('placeholder');
  const [falAspectRatioSelection, setFalAspectRatioSelection] = useState<FalAspectRatioSelectionValue>('placeholder');
  const [falResolutionSelection, setFalResolutionSelection] = useState<FalResolutionSelectionValue>(NANO_BANANA_DEFAULTS.resolutionSelection);
  const [falNumImages, setFalNumImages] = useState(1);
  const [falScaleFactor, setFalScaleFactor] = useState(2);
  const [falNoiseScale, setFalNoiseScale] = useState(0.1);
  const [falCreativity, setFalCreativity] = useState(0);
  const pendingFalVideoDurationTransferRef = useRef<{ modelId: FalVideoModelId; duration: FalVideoDuration } | null>(null); // A saved duration must survive the target model's defaulting effect.

  const falModelId: FalModelId = useMemo(
    () => (falModelMode === 'video' ? falVideoModelId : falImageModelId),
    [falModelMode, falImageModelId, falVideoModelId],
  );
  const isVideoMode = falModelMode === 'video';
  const isKlingV4VideoModel = isVideoMode && isKlingV4VideoModelId(falVideoModelId);
  const isKlingV45VideoModel = isVideoMode && isKlingV45VideoModelId(falVideoModelId);
  const isMuseVideo2Model = isVideoMode && isMuseVideo2ModelId(falVideoModelId);
  const isKlingVideoModel = isVideoMode && falVideoModelId === KLING_VIDEO_MODEL_ID;
  const isKlingV3VideoModel = isVideoMode && falVideoModelId === KLING_V3_VIDEO_MODEL_ID;
  const isKlingO3VideoModel = isVideoMode && isKlingO3VideoModelId(falVideoModelId);
  const isKlingV3ControlVideoModel = isVideoMode && falVideoModelId === KLING_V3_CONTROL_VIDEO_MODEL_ID;
  const isWanAnimateVideoModel = isVideoMode && falVideoModelId === WAN_ANIMATE_MODEL_ID;
  const isLipsyncVideoModel = isVideoMode && falVideoModelId === SYNC_LIPSYNC_MODEL_ID;
  const isHeygenV3LipsyncVideoModel = isVideoMode && falVideoModelId === HEYGEN_V3_LIPSYNC_MODEL_ID;
  const isGrokImagineVideoModel = isVideoMode && falVideoModelId === GROK_IMAGINE_VIDEO_MODEL_ID;
  const isWan27VideoModel = isVideoMode && falVideoModelId === WAN_27_VIDEO_MODEL_ID;
  const isMiniMaxH3VideoModel = isVideoMode && falVideoModelId === MINIMAX_H3_VIDEO_MODEL_ID;
  const isFlux3VideoModel = isVideoMode && falVideoModelId === FLUX_3_VIDEO_MODEL_ID;
  const isSeedance15VideoModel = isVideoMode && falVideoModelId === SEEDANCE_15_VIDEO_MODEL_ID;
  const isSeedance2VideoModel = isVideoMode && isSeedance2VideoModelId(falVideoModelId);
  const isFalSeedance2VideoModel = isVideoMode && falVideoModelId === FAL_SEEDANCE_2_VIDEO_MODEL_ID;
  const isSeedance25VideoModel = isVideoMode && (isFalSeedance25VideoModel(falVideoModelId) || falVideoModelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID);
  const isVolcengineSeedance2VideoModelSelection = isVideoMode && isVolcengineSeedance2VideoModel(falVideoModelId);
  const isJimengSeedance2VideoModelSelection = isVideoMode && (
    isJimengSeedance2VideoModel(falVideoModelId)
    || falVideoModelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID
    || falVideoModelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID
  );
  const isVeo31VideoModel = isVideoMode && falVideoModelId === VEO_31_IMAGE_TO_VIDEO_MODEL_ID;
  const isFlux3ImageModel = !isVideoMode && falImageModelId === FLUX_3_TEXT_TO_IMAGE_MODEL_ID;
  const isUpscaleModel = !isVideoMode && (falModelId === CRYSTAL_UPSCALER_MODEL_ID || falModelId === SEEDVR_UPSCALER_MODEL_ID);
  const isKlingProVideoSelection = apiProvider === 'fal' && isKlingVideoModel && klingVariant === 'pro';
  const isKlingO3EditMode = isKlingO3VideoModel && klingO3Variant === 'edit';

  // Non-FAL providers cannot use video mode; reset when switching providers.
  useEffect(() => {
    if (apiProvider !== 'fal' && falModelMode !== 'image') {
      setFalModelMode('image');
    }
  }, [apiProvider, falModelMode]);

  useEffect(() => {
    const pendingTransfer = pendingFalVideoDurationTransferRef.current;
    if (pendingTransfer) {
      pendingFalVideoDurationTransferRef.current = null; // One model transition consumes the pending restore.
      if (pendingTransfer.modelId === falVideoModelId) {
        setFalVideoDuration(pendingTransfer.duration); // Metadata wins over ordinary model-selection defaults.
        return;
      }
    }
    if (
      falVideoModelId === KLING_VIDEO_MODEL_ID
      || isKlingO3VideoModelId(falVideoModelId)
    ) {
      setFalVideoDuration('5');
    }
  }, [falVideoModelId]);

  useEffect(() => {
    const current = {
      seedance2Variant, seedance2JimengModelVersion, seedance2VolcengineModel, seedance2AspectRatio, seedance2Resolution,
      seedance2Duration, seedance2CameraFixed, seedance25AspectRatio, seedance25Duration,
    };
    const safe = normalizeSeedanceSelections(falVideoModelId, current);
    if (safe.seedance2Variant !== seedance2Variant) setSeedance2Variant(safe.seedance2Variant);
    if (safe.seedance2AspectRatio !== seedance2AspectRatio) setSeedance2AspectRatio(safe.seedance2AspectRatio);
    if (safe.seedance2Resolution !== seedance2Resolution) setSeedance2Resolution(safe.seedance2Resolution);
    if (safe.seedance2Duration !== seedance2Duration) setSeedance2Duration(safe.seedance2Duration);
    if (safe.seedance2CameraFixed !== seedance2CameraFixed) setSeedance2CameraFixed(safe.seedance2CameraFixed);
    if (safe.seedance25AspectRatio !== seedance25AspectRatio) setSeedance25AspectRatio(safe.seedance25AspectRatio);
    if (safe.seedance25Duration !== seedance25Duration) setSeedance25Duration(safe.seedance25Duration);
  }, [falVideoModelId, seedance2AspectRatio, seedance2CameraFixed, seedance2JimengModelVersion, seedance2VolcengineModel, seedance2Resolution, seedance2Variant, seedance2Duration, seedance25AspectRatio, seedance25Duration]);

  useEffect(() => {
    if (!isWan27VideoModel) {
      return;
    }
    if (wan27VideoVariant === 'edit') {
      if (wan27VideoDuration === '11' || wan27VideoDuration === '12' || wan27VideoDuration === '13' || wan27VideoDuration === '14' || wan27VideoDuration === '15') {
        setWan27VideoDuration('10');
      }
      return;
    }
    if (wan27VideoVariant === 'reference' && (wan27VideoDuration === '0' || wan27VideoDuration === '11' || wan27VideoDuration === '12' || wan27VideoDuration === '13' || wan27VideoDuration === '14' || wan27VideoDuration === '15')) {
      setWan27VideoDuration('10');
    }
  }, [isWan27VideoModel, wan27VideoDuration, wan27VideoVariant]);

  useEffect(() => {
    if (!isWan27VideoModel || wan27VideoVariant === 'edit') {
      return;
    }
    if (wan27VideoDuration === '0') {
      setWan27VideoDuration('5');
    }
    if (wan27VideoAspectRatio === 'source') {
      setWan27VideoAspectRatio('16:9');
    }
  }, [isWan27VideoModel, wan27VideoAspectRatio, wan27VideoDuration, wan27VideoVariant]);

  useEffect(() => {
    if (!isVeo31VideoModel) {
      return;
    }
    const normalizedVariant = normalizeVeo31Variant(veo31Variant);
    if (!normalizedVariant) {
      setVeo31Variant('i2v-fflf');
      return;
    }
    if (normalizedVariant !== veo31Variant) {
      setVeo31Variant(normalizedVariant);
      return;
    }
    if (normalizedVariant === 'extend') {
      if (veo31Duration !== '7s') {
        setVeo31Duration('7s');
      }
      if (veo31Resolution !== '720p') {
        setVeo31Resolution('720p');
      }
      return;
    }
    if (!isVeo31DurationSelectionValue(veo31Duration) || veo31Duration === '7s') {
      setVeo31Duration('8s');
    }
    if (!isVeo31ResolutionSelectionValue(veo31Resolution)) {
      setVeo31Resolution('720p');
    }
  }, [isVeo31VideoModel, veo31Duration, veo31Resolution, veo31Variant]);

  useEffect(() => {
    if (!isVeo31VideoModel) {
      return;
    }
    if (!isVeo31AspectRatioSelectionValue(veo31AspectRatio)) {
      setVeo31AspectRatio('auto');
    }
  }, [isVeo31VideoModel, veo31AspectRatio]);

  useEffect(() => {
    setFalScaleFactor(prev => {
      const normalizedPrev = Number.isFinite(prev) ? Math.round(prev) : 2;
      const clamped = Math.min(10, Math.max(1, normalizedPrev));
      return clamped === prev ? prev : clamped;
    });
  }, [falModelId]);

  useEffect(() => {
    const maxFalNumImages = getFalNumImageMaxForModel(falModelId); // Clamp to each model's output cap.
    setFalNumImages(prev => {
      const normalizedPrev = Number.isFinite(prev) ? Math.floor(prev) : 1;
      const clamped = Math.min(maxFalNumImages, Math.max(1, normalizedPrev));
      return clamped === prev ? prev : clamped;
    });
  }, [falModelId]);

  // Noise/creativity sliders are model-specific; normalize values whenever the model changes.
  useEffect(() => {
    setFalNoiseScale(prev => {
      const normalizedPrev = Number.isFinite(prev) ? prev : 0.1;
      const rounded = Math.round(normalizedPrev * 10) / 10;
      const clamped = Math.min(1, Math.max(0.1, rounded));
      return clamped === prev ? prev : clamped;
    });
  }, [falModelId]);

  useEffect(() => {
    if (apiProvider !== 'google' && falModelMode === 'video') {
      return;
    }
    const aspectRatioOptions = getNanoBananaAspectRatioOptionsForProvider(falModelId, apiProvider);
    if (!aspectRatioOptions.some(option => option.value === falAspectRatioSelection)) {
      setFalAspectRatioSelection('default');
    }
  }, [apiProvider, falModelId, falModelMode, falAspectRatioSelection]);

  useEffect(() => {
    if (falModelMode === 'video') {
      return;
    }
    if (getSeedream55ModelProvider(falModelId)) {
      if (!getSeedream55ImageSizeOptions(falModelId).some(option => option.value === falImageSizeSelection)) {
        setFalImageSizeSelection(SEEDREAM_55_DEFAULTS.imageSizeSelection);
      }
      return;
    }
    if (isKrea3Model(falModelId) || isGptImage25Model(falModelId) || isGptImage26Model(falModelId) || isTokenHubGptImage25Model(falModelId)) {
      const validImageSizeOptions = isKrea3Model(falModelId) ? KREA_3_IMAGE_SIZE_OPTIONS
        : isGptImage26Model(falModelId) ? GPT_IMAGE_26_IMAGE_SIZE_OPTIONS
        : isTokenHubGptImage25Model(falModelId) ? TOKENHUB_GPT_IMAGE_25_IMAGE_SIZE_OPTIONS
        : GPT_IMAGE_25_IMAGE_SIZE_OPTIONS;
      if (!validImageSizeOptions.some(option => option.value === falImageSizeSelection)) {
        setFalImageSizeSelection('auto');
      }
      return;
    }
    if (isIdeogram46Model(falModelId)) {
      if (!IDEOGRAM_46_IMAGE_SIZE_OPTIONS.some(option => option.value === falImageSizeSelection)) {
        setFalImageSizeSelection('auto');
      }
    }
  }, [falModelId, falModelMode, falImageSizeSelection]);

  const handleModelModeChange = useCallback((mode: FalModelMode) => {
    setFalModelMode(mode);
  }, []);

  const handleFalModelChange = useCallback((modelId: string) => {
    const normalizedModelId = normalizeFalModelId(modelId);
    if (!normalizedModelId) {
      return;
    }
    if (isFalVideoModelId(normalizedModelId)) {
      setFalModelMode('video');
      setFalVideoModelId(normalizedModelId);
    } else if (isFalImageModelId(normalizedModelId)) {
      setFalModelMode('image');
      setFalImageModelId(normalizedModelId);
    }
  }, []);

  const handleFalVideoDurationChange = useCallback((value: string) => {
    if (value === '10') {
      setFalVideoDuration('10');
      return;
    }
    if (value === '5') {
      setFalVideoDuration('5');
      return;
    }
    setFalVideoDuration('6');
  }, []);

  const handleKlingVariantChange = useCallback((value: string) => {
    const variant = value === 'pro' ? 'pro' : 'standard';
    setKlingVariant(variant);
  }, []);

  const handleKlingV4VariantChange = useCallback((value: string) => {
    if (!isKlingV4Variant(value)) return;
    setKlingV4Variant(value);
    setKlingV4Duration(current => value === 'edit' ? 'source' : current === 'source' ? KLING_V4_DEFAULTS.klingV4Duration : current);
  }, []);

  const handleKlingV4ResolutionChange = useCallback((value: string) => {
    if (isKlingV4Resolution(value)) setKlingV4Resolution(value);
  }, []);

  const handleKlingV4AspectRatioChange = useCallback((value: string) => {
    if (isKlingV4AspectRatio(value)) setKlingV4AspectRatio(value);
  }, []);

  const handleKlingV4DurationChange = useCallback((value: string) => {
    if (isKlingV4Duration(value) && (value !== 'source' || klingV4Variant === 'edit')) setKlingV4Duration(value);
  }, [klingV4Variant]);

  const handleKlingV45ResolutionChange = useCallback((value: string) => {
    if (isKlingV45Resolution(value)) setKlingV45Resolution(value);
  }, []);

  const handleKlingV45AspectRatioChange = useCallback((value: string) => {
    if (isKlingV45AspectRatio(value)) setKlingV45AspectRatio(value);
  }, []);

  const handleKlingV45DurationChange = useCallback((value: string) => {
    if (isKlingV45Duration(value)) setKlingV45Duration(value);
  }, []);

  const handleMuseVideo2VariantChange = useCallback((value: string) => {
    if (isMuseVideo2Variant(value)) setMuseVideo2Variant(value);
  }, []);

  const handleMuseVideo2ResolutionChange = useCallback((value: string) => {
    if (isMuseVideo2Resolution(value)) setMuseVideo2Resolution(value);
  }, []);

  const handleMuseVideo2AspectRatioChange = useCallback((value: string) => {
    if (isMuseVideo2AspectRatio(value)) setMuseVideo2AspectRatio(value);
  }, []);

  const handleMuseVideo2DurationChange = useCallback((value: string) => {
    if (isMuseVideo2Duration(value)) setMuseVideo2Duration(value);
  }, []);

  const handleKlingV3DurationChange = useCallback((value: string) => {
    if (isKlingV3DurationSelectionValue(value)) {
      setKlingV3Duration(value);
    }
  }, []);

  const handleKlingV3GenerateAudioChange = useCallback((value: boolean) => {
    setKlingV3GenerateAudio(Boolean(value));
  }, []);

  const handleKlingV3CfgScaleChange = useCallback((value: string) => {
    if (isKlingV3CfgScaleSelectionValue(value)) {
      setKlingV3CfgScale(value);
    }
  }, []);

  const handleKlingV3MultiPromptEnabledChange = useCallback((value: boolean) => {
    setKlingV3MultiPromptEnabled(Boolean(value));
  }, []);

  const handleKlingV3MultiPromptChange = useCallback((value: string) => {
    setKlingV3MultiPrompt(value);
  }, []);

  const handleKlingV3Shot1DurationChange = useCallback((value: string) => {
    if (isKlingV3ShotDurationSelectionValue(value)) {
      setKlingV3Shot1Duration(value);
    }
  }, []);

  const handleKlingV3Shot2DurationChange = useCallback((value: string) => {
    if (isKlingV3ShotDurationSelectionValue(value)) {
      setKlingV3Shot2Duration(value);
    }
  }, []);

  const handleKlingO3VariantChange = useCallback((value: string) => {
    const variant: KlingO3Variant = value === 'edit' ? 'edit' : 'reference';
    setKlingO3Variant(variant);
  }, []);

  const handleKlingO3DurationChange = useCallback((value: string) => {
    if (isKlingO3DurationSelectionValue(value)) {
      setKlingO3Duration(value);
    }
  }, []);

  const handleKlingO3GenerateAudioChange = useCallback((value: boolean) => {
    setKlingO3GenerateAudio(Boolean(value));
  }, []);

  const handleKlingO3KeepAudioChange = useCallback((value: boolean) => {
    setKlingO3KeepAudio(Boolean(value));
  }, []);

  const handleKlingV3ControlKeepSoundChange = useCallback((value: boolean) => {
    setKlingV3ControlKeepSound(Boolean(value));
  }, []);

  const handleKlingV3ControlOrientationChange = useCallback((value: string) => {
    setKlingV3ControlOrientation(value === 'image' ? 'image' : 'video');
  }, []);

  const handleWanTargetResolutionChange = useCallback((value: string) => {
    setWanTargetResolution(value === '1080p' ? '1080p' : '720p');
  }, []);

  const handleWanCreativityChange = useCallback((value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setWanCreativity(1);
      return;
    }
    const clamped = Math.min(4, Math.max(0, Math.round(parsed)));
    setWanCreativity(clamped as WanCreativity);
  }, []);

  const handleWanAnimateVariantChange = useCallback((value: string) => {
    setWanAnimateVariant(value === 'move' ? 'move' : 'replace');
  }, []);

  const handleWanAnimateStepsChange = useCallback((value: string) => {
    if (value === '10' || value === '20' || value === '30' || value === '40') {
      setWanAnimateSteps(value);
    }
  }, []);

  const handleWanAnimateResolutionChange = useCallback((value: string) => {
    if (value === '480p' || value === '580p' || value === '720p') {
      setWanAnimateResolution(value);
    }
  }, []);

  const handleWanAnimateShiftChange = useCallback((value: string) => {
    if (value === '5.0' || value === '6.0' || value === '7.0' || value === '8.0' || value === '9.0' || value === '10.0') {
      setWanAnimateShift(value);
    }
  }, []);

  const handleWanAnimateQualityChange = useCallback((value: string) => {
    setWanAnimateQuality(value === 'maximum' ? 'maximum' : 'high');
  }, []);

  const handleWanAnimateTurboChange = useCallback((value: boolean) => {
    setWanAnimateUseTurbo(Boolean(value));
  }, []);

  const handleLipsyncSyncModeChange = useCallback((value: string) => {
    const valid = ['cut_off', 'loop', 'bounce', 'silence', 'remap'] as const; // Allowed Sync v3 modes.
    if (valid.includes(value as LipsyncSyncMode)) {
      setLipsyncSyncMode(value as LipsyncSyncMode);
    }
  }, []);

  const handleHeygenEnableCaptionChange = useCallback((value: boolean) => {
    setHeygenEnableCaption(Boolean(value));
  }, []);

  const handleHeygenEnableDynamicDurationChange = useCallback((value: boolean) => {
    setHeygenEnableDynamicDuration(Boolean(value));
  }, []);

  const handleHeygenDisableMusicTrackChange = useCallback((value: boolean) => {
    setHeygenDisableMusicTrack(Boolean(value));
  }, []);

  const handleHeygenEnableSpeechEnhancementChange = useCallback((value: boolean) => {
    setHeygenEnableSpeechEnhancement(Boolean(value));
  }, []);

  const handleGrokImagineVideoDurationChange = useCallback((value: string) => {
    if (isGrokImagineVideoDurationSelectionValue(value)) {
      setGrokImagineVideoDuration(value);
    }
  }, []);

  const handleGrokImagineVideoResolutionChange = useCallback((value: string) => {
    if (isGrokImagineVideoResolutionSelectionValue(value)) {
      setGrokImagineVideoResolution(value);
    }
  }, []);

  const handleGrokImagineVideoAspectRatioChange = useCallback((value: string) => {
    if (isGrokImagineVideoAspectRatioSelectionValue(value)) {
      setGrokImagineVideoAspectRatio(value);
    }
  }, []);

  const handleVeo31VariantChange = useCallback((value: string) => {
    const normalized = normalizeVeo31Variant(value);
    setVeo31Variant(normalized ?? 'i2v-fflf');
  }, []);

  const handleVeo31DurationChange = useCallback((value: string) => {
    if (isVeo31DurationSelectionValue(value)) {
      setVeo31Duration(value);
    }
  }, []);

  const handleVeo31ResolutionChange = useCallback((value: string) => {
    if (isVeo31ResolutionSelectionValue(value)) {
      setVeo31Resolution(value);
    }
  }, []);

  const handleVeo31AspectRatioChange = useCallback((value: string) => {
    if (isVeo31AspectRatioSelectionValue(value)) {
      setVeo31AspectRatio(value);
    }
  }, []);

  const handleVeo31GenerateAudioChange = useCallback((value: boolean) => {
    setVeo31GenerateAudio(Boolean(value));
  }, []);

  const handleWan27VideoResolutionChange = useCallback((value: string) => {
    if (isWan27VideoResolutionSelectionValue(value)) {
      setWan27VideoResolution(value);
    }
  }, []);

  const handleWan27VideoDurationChange = useCallback((value: string) => {
    if (isWan27VideoDurationSelectionValue(value)) {
      setWan27VideoDuration(value);
    }
  }, []);

  const handleWan27VideoAspectRatioChange = useCallback((value: string) => {
    if (isWan27VideoAspectRatioSelectionValue(value)) {
      setWan27VideoAspectRatio(value);
    }
  }, []);

  const handleWan27VideoPromptExpansionChange = useCallback((value: boolean) => {
    setWan27VideoPromptExpansion(value);
  }, []);

  const handleWan27VideoVariantChange = useCallback((value: string) => {
    const nextVariant = isWan27VideoVariant(value) ? value : 'smart';
    setWan27VideoVariant(nextVariant);
    if (nextVariant === 'edit') {
      setWan27VideoDuration('0');
      setWan27VideoAspectRatio('source');
      setWan27VideoAudioSetting('auto');
      return;
    }
    setWan27VideoDuration(prev => (prev === '0' ? '5' : prev));
    setWan27VideoAspectRatio(prev => (prev === 'source' ? '16:9' : prev));
  }, []);

  const handleWan27VideoAudioSettingChange = useCallback((value: string) => {
    setWan27VideoAudioSetting(value === 'origin' ? 'origin' : 'auto');
  }, []);

  const handleMiniMaxH3VariantChange = useCallback((value: string) => {
    if (!isMiniMaxH3Variant(value)) {
      return;
    }
    setMiniMaxH3Variant(value);
    setMiniMaxH3AspectRatio(current => normalizeMiniMaxH3AspectRatioForVariant(value, current));
  }, []);

  const handleMiniMaxH3AspectRatioChange = useCallback((value: string) => {
    if (isMiniMaxH3AspectRatioSelectionValue(value)) {
      setMiniMaxH3AspectRatio(value);
    }
  }, []);

  const handleMiniMaxH3DurationChange = useCallback((value: string) => {
    if (isMiniMaxH3DurationSelectionValue(value)) {
      setMiniMaxH3Duration(value);
    }
  }, []);

  const handleFlux3VariantChange = useCallback((value: string) => {
    if (!isFlux3Variant(value)) return;
    setFlux3Variant(value);
    if (getFlux3ModePolicy(value).requiresExplicitDuration) {
      setFlux3Duration(current => current === 'auto' ? '5' : current);
    }
  }, []);

  const handleFlux3AspectRatioChange = useCallback((value: string) => {
    if (isFlux3AspectRatio(value)) setFlux3AspectRatio(value);
  }, []);

  const handleFlux3ResolutionChange = useCallback((value: string) => {
    if (isFlux3Resolution(value)) setFlux3Resolution(value);
  }, []);

  const handleFlux3DurationChange = useCallback((value: string) => {
    if (isFlux3Duration(value)) setFlux3Duration(value);
  }, []);

  const handleFlux3GenerateAudioChange = useCallback((value: boolean) => setFlux3GenerateAudio(Boolean(value)), []);

  const handleSeedance15AspectRatioChange = useCallback((value: string) => {
    const valid = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] as const;
    if (valid.includes(value as Seedance15AspectRatioSelectionValue)) {
      setSeedance15AspectRatio(value as Seedance15AspectRatioSelectionValue);
    }
  }, []);

  const handleSeedance15ResolutionChange = useCallback((value: string) => {
    if (value === '480p' || value === '720p' || value === '1080p') {
      setSeedance15Resolution(value);
    }
  }, []);

  const handleSeedance15DurationChange = useCallback((value: string) => {
    const valid = ['4', '5', '6', '7', '8', '9', '10', '11', '12'] as const;
    if (valid.includes(value as Seedance15DurationSelectionValue)) {
      setSeedance15Duration(value as Seedance15DurationSelectionValue);
    }
  }, []);

  const handleSeedance15CameraFixedChange = useCallback((value: boolean) => {
    setSeedance15CameraFixed(value);
  }, []);

  const handleSeedance15AudioChange = useCallback((value: boolean) => {
    setSeedance15Audio(value);
  }, []);

  const handleSeedance2VariantChange = useCallback((value: string) => {
    if (isSeedance2Variant(value)) {
      setSeedance2Variant(value);
    }
  }, []);

  const handleSeedance2JimengModelVersionChange = useCallback((value: string) => {
    if (isJimengSeedance2ModelVersion(value)) {
      setSeedance2JimengModelVersion(value);
      if (value !== 'seedance2.0_vip') {
        setSeedance2Resolution(current => (current === '1080p' || current === '4k' ? '720p' : current));
      }
    }
  }, []);

  const handleSeedance2VolcengineModelChange = useCallback((value: string) => {
    if (isSeedance2VolcengineModel(value)) {
      setSeedance2VolcengineModel(value);
      const safe = getVolcengineSafeSeedance2Settings(value, {
        seedance2Variant,
        seedance2AspectRatio,
        seedance2Resolution,
        seedance2Duration,
        seedance2CameraFixed,
      });
      setSeedance2AspectRatio(safe.seedance2AspectRatio);
      setSeedance2Resolution(safe.seedance2Resolution);
      setSeedance2Duration(safe.seedance2Duration);
      setSeedance2CameraFixed(safe.seedance2CameraFixed);
    }
  }, [seedance2AspectRatio, seedance2CameraFixed, seedance2Duration, seedance2Resolution, seedance2Variant]);

  const handleSeedance2AspectRatioChange = useCallback((value: string) => {
    if (isSeedance2AspectRatioSelectionValue(value)) {
      setSeedance2AspectRatio(value);
    }
  }, []);

  const handleSeedance2ResolutionChange = useCallback((value: string) => {
    if (isSeedance2ResolutionSelectionValue(value)) {
      setSeedance2Resolution(value);
    }
  }, []);

  const handleSeedance2DurationChange = useCallback((value: string) => {
    if (isSeedance2VolcengineDurationSelectionValue(value)) {
      setSeedance2Duration(value);
    }
  }, []);

  const handleSeedance2GenerateAudioChange = useCallback((value: boolean) => {
    setSeedance2GenerateAudio(Boolean(value));
  }, []);

  const handleSeedance2CameraFixedChange = useCallback((value: boolean) => {
    setSeedance2CameraFixed(Boolean(value));
  }, []);

  const handleSeedance2OutputFormatChange = useCallback((value: string) => {
    if (isSeedance2OutputFormatSelectionValue(value)) {
      setSeedance2OutputFormat(value);
    }
  }, []);

  const handleSeedance25VariantChange = useCallback((value: string) => {
    if (isSeedance25Variant(value)) {
      setSeedance25Variant(value);
    }
  }, []);

  const handleSeedance25AspectRatioChange = useCallback((value: string) => {
    if (isSeedance25AspectRatioSelectionValue(value)) {
      setSeedance25AspectRatio(value);
    }
  }, []);

  const handleSeedance25ResolutionChange = useCallback((value: string) => {
    if (isSeedance25ResolutionSelectionValue(value)) {
      setSeedance25Resolution(value);
    }
  }, []);

  const handleSeedance25DurationChange = useCallback((value: string) => {
    if (isSeedance25DurationSelectionValue(value)) {
      setSeedance25Duration(value);
    }
  }, []);

  const handleSeedance25GenerateAudioChange = useCallback((value: boolean) => {
    setSeedance25GenerateAudio(Boolean(value));
  }, []);

  const handleSeedance25DraftChange = useCallback((value: boolean) => {
    setSeedance25Draft(value === true);
  }, []);

  const handleFlux3ImageAspectRatioChange = useCallback((value: string) => {
    if (isFlux3ImageAspectRatio(value)) {
      setFlux3ImageAspectRatio(value);
    }
  }, []);

  const handleFlux3ImageResolutionChange = useCallback((value: string) => {
    if (isFlux3ImageResolution(value)) {
      setFlux3ImageResolution(value);
    }
  }, []);

  const handleRecraftImageSizeChange = useCallback((value: string) => {
    if (isRecraftV4ProImageSizeSelectionValue(value)) {
      setRecraftImageSize(value);
    }
  }, []);

  const handleRecraftBackgroundColorChange = useCallback((value: string) => {
    const nextColor = recraftHexToRgb(value);
    if (nextColor) {
      setRecraftBackgroundColor(nextColor);
    }
  }, []);

  const handleRecraftColorChange = useCallback((index: number, value: string) => {
    const nextColor = recraftHexToRgb(value);
    if (!nextColor) {
      return;
    }
    setRecraftColors(prev => prev.map((color, colorIndex) => (colorIndex === index ? nextColor : color)).slice(0, RECRAFT_V4_PRO_MAX_COLORS));
  }, []);

  const handleRecraftAddColor = useCallback(() => {
    setRecraftColors(prev => (prev.length >= RECRAFT_V4_PRO_MAX_COLORS ? prev : [...prev, { r: 0, g: 0, b: 0 }]));
  }, []);

  const handleRecraftRemoveColor = useCallback(() => {
    setRecraftColors(prev => prev.slice(0, Math.max(0, prev.length - 1)));
  }, []);

  const handleRecraftColorsChange = useCallback((values: string[]) => {
    setRecraftColors(values.flatMap(value => recraftHexToRgb(value) ?? []).slice(0, RECRAFT_V4_PRO_MAX_COLORS));
  }, []);

  const handleSeedream55BackgroundChange = useCallback((value: string) => {
    if (isSeedream55Background(value)) setSeedream55Background(value);
  }, []);

  const handleSeedream55OutputFormatChange = useCallback((value: string) => {
    if (isSeedream55OutputFormat(value)) setSeedream55OutputFormat(value);
  }, []);

  const handleGptImage26QualityChange = useCallback((value: string) => {
    if (isGptImage26Quality(value)) setGptImage26Quality(value);
  }, []);

  const handleGptImage26BackgroundChange = useCallback((value: string) => {
    if (isGptImage26Background(value)) setGptImage26Background(value);
  }, []);

  const handleGptImage26ReasoningEffortChange = useCallback((value: string) => {
    if (isGptImage26ReasoningEffort(value)) setGptImage26ReasoningEffort(value);
  }, []);

  const handleGptImage26FrameCountChange = useCallback((value: string) => { setGptImage26FrameCount(Number(value)); }, []);
  const handleGptImage26FrameDurationMsChange = useCallback((value: string) => { setGptImage26FrameDurationMs(Number(value)); }, []);
  const handleGptImage26OutputFormatChange = useCallback((value: string) => {
    if (isGptImage26OutputFormat(value)) setGptImage26OutputFormat(value);
  }, []);

  const handleGptImage25VariantChange = useCallback((value: string) => {
    if (isGptImage25Variant(value)) setGptImage25Variant(value);
  }, []);

  const handleKrea3VariantChange = useCallback((value: string) => {
    if (isKrea3Variant(value)) setKrea3Variant(value);
  }, []);

  const handleKrea3ReasoningLevelChange = useCallback((value: string) => {
    if (isKrea3ReasoningLevel(value)) setKrea3ReasoningLevel(value);
  }, []);

  const handleGptImage25BackgroundChange = useCallback((value: string) => {
    if (isGptImage25Background(value)) setGptImage25Background(value);
  }, []);

  const handleGptImage25QualityChange = useCallback((value: string) => {
    if (isGptImage25Quality(value)) setGptImage25Quality(value);
  }, []);
  const handleTokenHubGptImage25VariantChange = useCallback((value: string) => {
    if (isTokenHubGptImage25Variant(value)) setTokenHubGptImage25Variant(value);
  }, []);
  const handleTokenHubGptImage25BackgroundChange = useCallback((value: string) => {
    if (isTokenHubGptImage25Background(value)) setTokenHubGptImage25Background(value);
  }, []);
  const handleTokenHubGptImage25QualityChange = useCallback((value: string) => {
    if (isTokenHubGptImage25Quality(value)) setTokenHubGptImage25Quality(value);
  }, []);
  const handleTokenHubNanoBananaWebSearchChange = useCallback((value: string) => {
    if (value === 'true' || value === 'false') setTokenHubNanoBananaWebSearch(value === 'true');
  }, []);
  const handleTokenHubNanoBananaThinkingLevelChange = useCallback((value: string) => {
    if (isTokenHubNanoBananaThinkingLevel(value)) setTokenHubNanoBananaThinkingLevel(value);
  }, []);
  const handleGrokImageAspectRatioChange = useCallback((value: string) => {
    if (isGrokImageAspectRatio(value)) setGrokImageAspectRatio(value);
  }, []);
  const handleGrokImageResolutionChange = useCallback((value: string) => {
    if (isGrokImageResolution(value)) setGrokImageResolution(value);
  }, []);
  const handleGrokImageQualityChange = useCallback((value: string) => {
    if (isGrokImageQuality(value)) setGrokImageQuality(value);
  }, []);
  const handleGrokImageOutputFormatChange = useCallback((value: string) => {
    if (isGrokImageOutputFormat(value)) setGrokImageOutputFormat(value);
  }, []);
  const handleIdeogram46QualityChange = useCallback((value: string, preserveSourceSize = false) => {
    if (isIdeogram46Quality(value)) {
      const isOver2k = isIdeogram46Model(falModelId) && !preserveSourceSize && isIdeogram46Over2kSize(falImageSizeSelection);
      setIdeogram46Quality(normalizeIdeogram46Quality(value, isOver2k));
    }
  }, [falModelId, falImageSizeSelection]);
  const handleIdeogram46EditPrecisionChange = useCallback((value: string) => {
    if (isIdeogram46EditPrecision(value)) setIdeogram46EditPrecision(value);
  }, []);
  const handleIdeogram46BackgroundChange = useCallback((value: string) => {
    if (isIdeogram46Background(value)) setIdeogram46Background(value);
  }, []);
  const handleIdeogram46PromptExpansionChange = useCallback((value: string) => {
    if (value === 'true' || value === 'false') setIdeogram46PromptExpansion(value === 'true');
  }, []);
  const handleIdeogram46AnnotationModeChange = useCallback((value: string) => {
    if (isIdeogram46AnnotationMode(value)) setIdeogram46AnnotationMode(value);
  }, []);
  const handleIdeogram46ContextWindowChange = useCallback((value: string) => {
    if (isIdeogram46ContextWindow(value)) setIdeogram46ContextWindow(value);
  }, []);
  const handleIdeogram46ContextWindowBoxChange = useCallback((box: Ideogram46ContextWindowBox | undefined) => {
    setIdeogram46ContextWindowBox(box ? normalizeIdeogram46ContextWindowBox(box) : undefined);
  }, []);

  const handleNanoBananaWebSearchChange = useCallback((value: string) => {
    if (value === 'true' || value === 'false') setNanoBananaWebSearch(value === 'true');
  }, []);
  const handleNanoBananaThinkingLevelChange = useCallback((value: string) => {
    if (isNanoBananaThinkingLevel(value)) setNanoBananaThinkingLevel(value);
  }, []);
  const handleNanoBanana3Change = useCallback((next: NanoBanana3Settings) => {
    setNanoBanana3(resolveNanoBanana3Settings(next));
  }, []);

  const handleFalImageSizeChange = useCallback((value: string) => {
    setFalImageSizeSelection(value as FalImageSizeSelectionValue);
    if (isIdeogram46Model(falModelId) && isIdeogram46Over2kSize(value)) {
      setIdeogram46Quality(prev => normalizeIdeogram46Quality(prev, true));
    }
  }, [falModelId]);

  const handleFalAspectRatioChange = useCallback((value: string) => {
    setFalAspectRatioSelection(value as FalAspectRatioSelectionValue);
  }, []);

  const handleFalResolutionChange = useCallback((value: string) => {
    setFalResolutionSelection(value as FalResolutionSelectionValue);
  }, []);

  const handleFalNumImagesChange = useCallback((value: number) => {
    if (!Number.isFinite(value)) {
      setFalNumImages(1);
      return;
    }
    const maxFalNumImages = getFalNumImageMaxForModel(falModelId); // Clamp using the active model cap.
    const clamped = Math.min(maxFalNumImages, Math.max(1, Math.floor(value)));
    setFalNumImages(clamped);
  }, [falModelId]);

  const handleFalScaleFactorChange = useCallback((value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setFalScaleFactor(2);
      return;
    }
    const clamped = Math.min(10, Math.max(1, Math.round(parsed)));
    setFalScaleFactor(clamped);
  }, []);

  const handleFalNoiseScaleChange = useCallback((value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setFalNoiseScale(0.1);
      return;
    }
    const rounded = Math.round(parsed * 10) / 10;
    const clamped = Math.min(1, Math.max(0.1, rounded));
    setFalNoiseScale(clamped);
  }, []);

  const handleFalCreativityChange = useCallback((value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setFalCreativity(0);
      return;
    }
    const rounded = Math.round(parsed * 2) / 2;
    const clamped = Math.min(10, Math.max(0, rounded));
    setFalCreativity(clamped);
  }, []);

  const applyGenerationSettings = useCallback((generation: GenerationInputs): boolean => {
    if (generation.provider === 'google') {
      return true; // Google has no Fal controls to restore.
    }
    if (isUnavailableLegacyTransferModelId(generation.modelId) || isRetiredVideoModelId(generation.modelId)) {
      return false; // Retired models require an explicit new model choice.
    }

    const normalizedModelId = normalizeFalModelId(resolveGenerationTransferModelId(generation));
    if (!normalizedModelId) {
      return false; // Retired or unknown models cannot be represented in the prompt bar.
    }

    const options = resolveGenerationTransferOptions(generation, normalizedModelId);

    if (isFalVideoModelId(normalizedModelId)) {
      if (normalizedModelId !== falVideoModelId && options.videoDuration !== undefined) {
        pendingFalVideoDurationTransferRef.current = { modelId: normalizedModelId, duration: options.videoDuration }; // Skip the default only for this transfer.
      }
      setFalModelMode('video');
      setFalVideoModelId(normalizedModelId);
    } else if (isFalImageModelId(normalizedModelId)) {
      setFalModelMode('image');
      setFalImageModelId(normalizedModelId);
    } else {
      return false; // Keep current settings intact when the model type is invalid.
    }

    if (isGptImage26Model(normalizedModelId) && options.gptImage26OutputFormat !== 'gif') {
      setGptImage26FrameCount(GPT_IMAGE_26_DEFAULTS.gptImage26FrameCount);
      setGptImage26FrameDurationMs(GPT_IMAGE_26_DEFAULTS.gptImage26FrameDurationMs);
    }
    if (isIdeogram46Model(normalizedModelId) && !options.ideogram46ContextWindowBox) {
      setIdeogram46ContextWindowBox(undefined);
    }
    applyGenerationTransferOptions(options, {
      imageSizeSelection: setFalImageSizeSelection,
      aspectRatioSelection: setFalAspectRatioSelection,
      resolutionSelection: setFalResolutionSelection,
      flux3ImageAspectRatio: setFlux3ImageAspectRatio,
      flux3ImageResolution: setFlux3ImageResolution,
      nanoBananaWebSearch: setNanoBananaWebSearch,
      nanoBananaThinkingLevel: setNanoBananaThinkingLevel,
      nanoBanana3: value => setNanoBanana3(resolveNanoBanana3Settings(value)),
      seedream55Background: setSeedream55Background,
      seedream55OutputFormat: setSeedream55OutputFormat,
      gptImage26Quality: setGptImage26Quality,
      gptImage26Background: setGptImage26Background,
      gptImage26ReasoningEffort: setGptImage26ReasoningEffort,
      gptImage26FrameCount: setGptImage26FrameCount,
      gptImage26FrameDurationMs: setGptImage26FrameDurationMs,
      gptImage26OutputFormat: setGptImage26OutputFormat,
      gptImage25Quality: setGptImage25Quality,
      ideogram46Quality: setIdeogram46Quality,
      ideogram46EditPrecision: setIdeogram46EditPrecision,
      ideogram46Background: setIdeogram46Background,
      ideogram46PromptExpansion: setIdeogram46PromptExpansion,
      ideogram46AnnotationMode: setIdeogram46AnnotationMode,
      ideogram46ContextWindow: setIdeogram46ContextWindow,
      ideogram46ContextWindowBox: value => setIdeogram46ContextWindowBox(normalizeIdeogram46ContextWindowBox(value)),
      gptImage25Background: setGptImage25Background,
      gptImage25Variant: setGptImage25Variant,
      tokenHubGptImage25Quality: setTokenHubGptImage25Quality,
      tokenHubGptImage25Background: setTokenHubGptImage25Background,
      tokenHubGptImage25Variant: setTokenHubGptImage25Variant,
      tokenHubNanoBananaWebSearch: setTokenHubNanoBananaWebSearch,
      tokenHubNanoBananaThinkingLevel: setTokenHubNanoBananaThinkingLevel,
      krea3Variant: setKrea3Variant,
      krea3ReasoningLevel: setKrea3ReasoningLevel,
      grokImageAspectRatio: setGrokImageAspectRatio,
      grokImageResolution: setGrokImageResolution,
      grokImageQuality: setGrokImageQuality,
      grokImageOutputFormat: setGrokImageOutputFormat,
      grokImagePassthrough: setGrokImagePassthrough,
      grokImageEnableSafetyChecker: setGrokImageEnableSafetyChecker,
      numImages: value => setFalNumImages(
        Math.min(getFalNumImageMaxForModel(normalizedModelId), Math.max(1, Math.floor(value))),
      ), // Respect the restored model's output cap.
      scaleFactor: value => setFalScaleFactor(Math.min(10, Math.max(1, Math.round(value)))),
      noiseScale: value => setFalNoiseScale(Math.min(1, Math.max(0.1, value))),
      creativity: value => setFalCreativity(Math.min(10, Math.max(0, value))),
      videoDuration: setFalVideoDuration,
      klingVariant: setKlingVariant,
      happyWan: setHappyWan,
      klingV4Variant: setKlingV4Variant,
      klingV4Resolution: setKlingV4Resolution,
      klingV4AspectRatio: setKlingV4AspectRatio,
      klingV4Duration: setKlingV4Duration,
      klingV45Resolution: setKlingV45Resolution,
      klingV45AspectRatio: setKlingV45AspectRatio,
      klingV45Duration: setKlingV45Duration,
      museVideo2Variant: setMuseVideo2Variant,
      museVideo2Resolution: setMuseVideo2Resolution,
      museVideo2AspectRatio: setMuseVideo2AspectRatio,
      museVideo2Duration: setMuseVideo2Duration,
      klingV3Duration: setKlingV3Duration,
      klingV3GenerateAudio: setKlingV3GenerateAudio,
      klingV3CfgScale: setKlingV3CfgScale,
      klingV3MultiPromptEnabled: setKlingV3MultiPromptEnabled,
      klingV3MultiPrompt: setKlingV3MultiPrompt,
      klingV3Shot1Duration: setKlingV3Shot1Duration,
      klingV3Shot2Duration: setKlingV3Shot2Duration,
      klingO3Variant: setKlingO3Variant,
      klingO3Duration: setKlingO3Duration,
      klingO3GenerateAudio: setKlingO3GenerateAudio,
      klingO3KeepAudio: setKlingO3KeepAudio,
      klingV3ControlKeepSound: setKlingV3ControlKeepSound,
      klingV3ControlOrientation: setKlingV3ControlOrientation,
      wanTargetResolution: setWanTargetResolution,
      wanCreativity: setWanCreativity,
      wanAnimateVariant: setWanAnimateVariant,
      wanAnimateSteps: setWanAnimateSteps,
      wanAnimateResolution: setWanAnimateResolution,
      wanAnimateShift: setWanAnimateShift,
      wanAnimateQuality: setWanAnimateQuality,
      wanAnimateUseTurbo: setWanAnimateUseTurbo,
      lipsyncSyncMode: setLipsyncSyncMode,
      heygenEnableCaption: setHeygenEnableCaption,
      heygenEnableDynamicDuration: setHeygenEnableDynamicDuration,
      heygenDisableMusicTrack: setHeygenDisableMusicTrack,
      heygenEnableSpeechEnhancement: setHeygenEnableSpeechEnhancement,
      grokImagineVideoDuration: setGrokImagineVideoDuration,
      grokImagineVideoResolution: setGrokImagineVideoResolution,
      grokImagineVideoAspectRatio: setGrokImagineVideoAspectRatio,
      veo31Variant: setVeo31Variant,
      veo31Duration: setVeo31Duration,
      veo31Resolution: setVeo31Resolution,
      veo31AspectRatio: setVeo31AspectRatio,
      veo31GenerateAudio: setVeo31GenerateAudio,
      wan27VideoResolution: setWan27VideoResolution,
      wan27VideoDuration: setWan27VideoDuration,
      wan27VideoAspectRatio: setWan27VideoAspectRatio,
      wan27VideoPromptExpansion: setWan27VideoPromptExpansion,
      wan27VideoVariant: setWan27VideoVariant,
      wan27VideoAudioSetting: setWan27VideoAudioSetting,
      miniMaxH3Variant: setMiniMaxH3Variant,
      miniMaxH3AspectRatio: setMiniMaxH3AspectRatio,
      miniMaxH3Duration: setMiniMaxH3Duration,
      flux3Variant: setFlux3Variant,
      flux3AspectRatio: setFlux3AspectRatio,
      flux3Resolution: setFlux3Resolution,
      flux3Duration: setFlux3Duration,
      flux3GenerateAudio: setFlux3GenerateAudio,
      flux3KeyframeTimings: value => setFlux3KeyframeTimings(value.map(timing => ({ ...timing }))),
      seedance15AspectRatio: setSeedance15AspectRatio,
      seedance15Resolution: setSeedance15Resolution,
      seedance15Duration: setSeedance15Duration,
      seedance15CameraFixed: setSeedance15CameraFixed,
      seedance15Audio: setSeedance15Audio,
      seedance2Variant: setSeedance2Variant,
      seedance2JimengModelVersion: setSeedance2JimengModelVersion,
      seedance2VolcengineModel: setSeedance2VolcengineModel,
      seedance2AspectRatio: setSeedance2AspectRatio,
      seedance2Resolution: setSeedance2Resolution,
      seedance2Duration: setSeedance2Duration,
      seedance2GenerateAudio: setSeedance2GenerateAudio,
      seedance2CameraFixed: setSeedance2CameraFixed,
      seedance2OutputFormat: setSeedance2OutputFormat,
      seedanceArkSettings: setSeedanceArkSettings,
      seedance25Variant: setSeedance25Variant,
      seedance25AspectRatio: setSeedance25AspectRatio,
      seedance25Resolution: setSeedance25Resolution,
      seedance25Duration: setSeedance25Duration,
      seedance25GenerateAudio: setSeedance25GenerateAudio,
      seedance25Draft: setSeedance25Draft,
      multiframeDuration: setJimengMultiframeDuration,
      multiframeResolution: setJimengMultiframeResolution,
      sessionId: setJimengSessionId,
      recraftImageSize: setRecraftImageSize,
      recraftBackgroundColor: value => setRecraftBackgroundColor({ ...value }),
      recraftColors: value => setRecraftColors(value.map(color => ({ ...color }))),
    } satisfies Required<Pick<GenerationTransferOptionSetters, GenerationSetterKey>>);

    return true; // The supported model and every saved visible control are now restored.
  }, [falVideoModelId]);

  return {
    falModelMode,
    falModelId,
    falImageModelId,
    falVideoModelId,
    falVideoDuration,
    happyWan,
    setHappyWan,
    updateHappyWan,
    klingV4Variant,
    klingV4Resolution,
    klingV4AspectRatio,
    klingV4Duration,
    setKlingV4Variant,
    setKlingV4Resolution,
    setKlingV4AspectRatio,
    setKlingV4Duration,
    handleKlingV4VariantChange,
    handleKlingV4ResolutionChange,
    handleKlingV4AspectRatioChange,
    handleKlingV4DurationChange,
    isKlingV4VideoModel,
    klingV45Resolution,
    klingV45AspectRatio,
    klingV45Duration,
    setKlingV45Resolution,
    setKlingV45AspectRatio,
    setKlingV45Duration,
    handleKlingV45ResolutionChange,
    handleKlingV45AspectRatioChange,
    handleKlingV45DurationChange,
    isKlingV45VideoModel,
    museVideo2Variant,
    museVideo2Resolution,
    museVideo2AspectRatio,
    museVideo2Duration,
    setMuseVideo2Variant,
    setMuseVideo2Resolution,
    setMuseVideo2AspectRatio,
    setMuseVideo2Duration,
    handleMuseVideo2VariantChange,
    handleMuseVideo2ResolutionChange,
    handleMuseVideo2AspectRatioChange,
    handleMuseVideo2DurationChange,
    isMuseVideo2Model,
    klingVariant,
    klingV3Duration,
    klingV3GenerateAudio,
    klingV3CfgScale,
    klingV3MultiPromptEnabled,
    klingV3MultiPrompt,
    klingV3Shot1Duration,
    klingV3Shot2Duration,
    klingO3Variant,
    klingO3Duration,
    klingO3GenerateAudio,
    klingO3KeepAudio,
    klingV3ControlKeepSound,
    klingV3ControlOrientation,
    wanTargetResolution,
    wanCreativity,
    wanAnimateVariant,
    wanAnimateSteps,
    wanAnimateResolution,
    wanAnimateShift,
    wanAnimateQuality,
    wanAnimateUseTurbo,
    lipsyncSyncMode,
    heygenEnableCaption,
    heygenEnableDynamicDuration,
    heygenDisableMusicTrack,
    heygenEnableSpeechEnhancement,
    grokImagineVideoDuration,
    grokImagineVideoResolution,
    grokImagineVideoAspectRatio,
    veo31Variant,
    veo31Duration,
    veo31Resolution,
    veo31AspectRatio,
    veo31GenerateAudio,
    wan27VideoResolution,
    wan27VideoDuration,
    wan27VideoAspectRatio,
    wan27VideoPromptExpansion,
    wan27VideoVariant,
    wan27VideoAudioSetting,
    miniMaxH3Variant,
    miniMaxH3AspectRatio,
    miniMaxH3Duration,
    flux3Variant,
    flux3AspectRatio,
    flux3Resolution,
    flux3Duration,
    flux3GenerateAudio,
    flux3KeyframeTimings,
    seedance15AspectRatio,
    seedance15Resolution,
    seedance15Duration,
    seedance15CameraFixed,
    seedance15Audio,
    seedance2Variant,
    seedance2JimengModelVersion,
    seedance2VolcengineModel,
    seedance2AspectRatio,
    seedance2Resolution,
    seedance2Duration,
    seedance2GenerateAudio,
    seedance2CameraFixed,
    seedance2OutputFormat,
    seedanceArkSettings,
    seedance25Variant,
    seedance25AspectRatio,
    seedance25Resolution,
    seedance25Duration,
    seedance25GenerateAudio,
    seedance25Draft,
    jimengMultiframeDuration,
    jimengMultiframeResolution,
    jimengSessionId,
    flux3ImageAspectRatio,
    flux3ImageResolution,
    recraftImageSize,
    recraftBackgroundColor,
    recraftColors,
    nanoBananaWebSearch,
    nanoBananaThinkingLevel,
    nanoBanana3,
    seedream55Background,
    seedream55OutputFormat,
    gptImage26Quality,
    gptImage26Background,
    gptImage26ReasoningEffort,
    gptImage26FrameCount,
    gptImage26FrameDurationMs,
    gptImage26OutputFormat,
    gptImage25Quality,
    ideogram46Quality,
    ideogram46EditPrecision,
    ideogram46Background,
    ideogram46PromptExpansion,
    ideogram46AnnotationMode,
    ideogram46ContextWindow,
    ideogram46ContextWindowBox,
    gptImage25Background,
    gptImage25Variant,
    tokenHubGptImage25Quality,
    tokenHubGptImage25Background,
    tokenHubGptImage25Variant,
    tokenHubNanoBananaWebSearch,
    tokenHubNanoBananaThinkingLevel,
    krea3Variant,
    krea3ReasoningLevel,
    grokImageAspectRatio,
    grokImageResolution,
    grokImageQuality,
    grokImageOutputFormat,
    grokImagePassthrough,
    grokImageEnableSafetyChecker,
    isFlux3ImageModel,
    falImageSizeSelection,
    falAspectRatioSelection,
    falResolutionSelection,
    falNumImages,
    falScaleFactor,
    falNoiseScale,
    falCreativity,
    isVideoMode,
    isKlingVideoModel,
    isKlingV3VideoModel,
    isKlingO3VideoModel,
    isKlingV3ControlVideoModel,
    isWanAnimateVideoModel,
    isLipsyncVideoModel,
    isHeygenV3LipsyncVideoModel,
    isGrokImagineVideoModel,
    isVeo31VideoModel,
    isWan27VideoModel,
    isMiniMaxH3VideoModel,
    isFlux3VideoModel,
    isSeedance15VideoModel,
    isSeedance2VideoModel,
    isFalSeedance2VideoModel,
    isSeedance25VideoModel,
    isVolcengineSeedance2VideoModel: isVolcengineSeedance2VideoModelSelection,
    isJimengSeedance2VideoModel: isJimengSeedance2VideoModelSelection,
    isUpscaleModel,
    isKlingProVideoSelection,
    isKlingO3EditMode,
    handleModelModeChange,
    handleFalModelChange,
    handleFalVideoDurationChange,
    handleKlingVariantChange,
    handleKlingV3DurationChange,
    handleKlingV3GenerateAudioChange,
    handleKlingV3CfgScaleChange,
    handleKlingV3MultiPromptEnabledChange,
    handleKlingV3MultiPromptChange,
    handleKlingV3Shot1DurationChange,
    handleKlingV3Shot2DurationChange,
    handleKlingO3VariantChange,
    handleKlingO3DurationChange,
    handleKlingO3GenerateAudioChange,
    handleKlingO3KeepAudioChange,
    handleKlingV3ControlKeepSoundChange,
    handleKlingV3ControlOrientationChange,
    handleWanTargetResolutionChange,
    handleWanCreativityChange,
    handleWanAnimateVariantChange,
    handleWanAnimateStepsChange,
    handleWanAnimateResolutionChange,
    handleWanAnimateShiftChange,
    handleWanAnimateQualityChange,
    handleWanAnimateTurboChange,
    handleLipsyncSyncModeChange,
    handleHeygenEnableCaptionChange,
    handleHeygenEnableDynamicDurationChange,
    handleHeygenDisableMusicTrackChange,
    handleHeygenEnableSpeechEnhancementChange,
    handleGrokImagineVideoDurationChange,
    handleGrokImagineVideoResolutionChange,
    handleGrokImagineVideoAspectRatioChange,
    handleVeo31VariantChange,
    handleVeo31DurationChange,
    handleVeo31ResolutionChange,
    handleVeo31AspectRatioChange,
    handleVeo31GenerateAudioChange,
    handleWan27VideoResolutionChange,
    handleWan27VideoDurationChange,
    handleWan27VideoAspectRatioChange,
    handleWan27VideoPromptExpansionChange,
    handleWan27VideoVariantChange,
    handleWan27VideoAudioSettingChange,
    handleMiniMaxH3VariantChange,
    handleMiniMaxH3AspectRatioChange,
    handleMiniMaxH3DurationChange,
    handleFlux3VariantChange,
    handleFlux3AspectRatioChange,
    handleFlux3ResolutionChange,
    handleFlux3DurationChange,
    handleFlux3GenerateAudioChange,
    handleSeedance15AspectRatioChange,
    handleSeedance15ResolutionChange,
    handleSeedance15DurationChange,
    handleSeedance15CameraFixedChange,
    handleSeedance15AudioChange,
    handleSeedance2VariantChange,
    handleSeedance2JimengModelVersionChange,
    handleSeedance2VolcengineModelChange,
    handleSeedance2AspectRatioChange,
    handleSeedance2ResolutionChange,
    handleSeedance2DurationChange,
    handleSeedance2GenerateAudioChange,
    handleSeedance2CameraFixedChange,
    handleSeedance2OutputFormatChange,
    handleSeedance25VariantChange,
    handleSeedance25AspectRatioChange,
    handleSeedance25ResolutionChange,
    handleSeedance25DurationChange,
    handleSeedance25GenerateAudioChange,
    handleSeedance25DraftChange,
    handleFlux3ImageAspectRatioChange,
    handleFlux3ImageResolutionChange,
    handleRecraftImageSizeChange,
    handleRecraftBackgroundColorChange,
    handleRecraftColorChange,
    handleRecraftAddColor,
    handleRecraftRemoveColor,
    handleRecraftColorsChange,
    handleNanoBananaWebSearchChange,
    handleNanoBananaThinkingLevelChange,
    handleNanoBanana3Change,
    handleSeedream55BackgroundChange,
    handleSeedream55OutputFormatChange,
    handleGptImage26QualityChange,
    handleGptImage26BackgroundChange,
    handleGptImage26ReasoningEffortChange,
    handleGptImage26FrameCountChange,
    handleGptImage26FrameDurationMsChange,
    handleGptImage26OutputFormatChange,
    handleGptImage25QualityChange,
    handleIdeogram46QualityChange,
    handleIdeogram46EditPrecisionChange,
    handleIdeogram46BackgroundChange,
    handleIdeogram46PromptExpansionChange,
    handleIdeogram46AnnotationModeChange,
    handleIdeogram46ContextWindowChange,
    handleIdeogram46ContextWindowBoxChange,
    handleGptImage25BackgroundChange,
    handleGptImage25VariantChange,
    handleTokenHubGptImage25QualityChange,
    handleTokenHubGptImage25BackgroundChange,
    handleTokenHubGptImage25VariantChange,
    handleTokenHubNanoBananaWebSearchChange,
    handleTokenHubNanoBananaThinkingLevelChange,
    handleKrea3VariantChange,
    handleKrea3ReasoningLevelChange,
    handleGrokImageAspectRatioChange,
    handleGrokImageResolutionChange,
    handleGrokImageQualityChange,
    handleGrokImageOutputFormatChange,
    handleGrokImagePassthroughChange: setGrokImagePassthrough,
    handleGrokImageEnableSafetyCheckerChange: setGrokImageEnableSafetyChecker,
    handleFalImageSizeChange,
    handleFalAspectRatioChange,
    handleFalResolutionChange,
    handleFalNumImagesChange,
    handleFalScaleFactorChange,
    handleFalNoiseScaleChange,
    handleFalCreativityChange,
    setFalModelMode,
    setFalImageModelId,
    setFalVideoModelId,
    setFalVideoDuration,
    setKlingVariant,
    setKlingV3Duration,
    setKlingV3GenerateAudio,
    setKlingV3CfgScale,
    setKlingV3MultiPromptEnabled,
    setKlingV3MultiPrompt,
    setKlingV3Shot1Duration,
    setKlingV3Shot2Duration,
    setKlingO3Variant,
    setKlingO3Duration,
    setKlingO3GenerateAudio,
    setKlingO3KeepAudio,
    setKlingV3ControlKeepSound,
    setKlingV3ControlOrientation,
    setWanTargetResolution,
    setWanCreativity,
    setWanAnimateVariant,
    setWanAnimateSteps,
    setWanAnimateResolution,
    setWanAnimateShift,
    setWanAnimateQuality,
    setWanAnimateUseTurbo,
    setLipsyncSyncMode,
    setHeygenEnableCaption,
    setHeygenEnableDynamicDuration,
    setHeygenDisableMusicTrack,
    setHeygenEnableSpeechEnhancement,
    setGrokImagineVideoDuration,
    setGrokImagineVideoResolution,
    setGrokImagineVideoAspectRatio,
    setVeo31Variant,
    setVeo31Duration,
    setVeo31Resolution,
    setVeo31AspectRatio,
    setVeo31GenerateAudio,
    setWan27VideoResolution,
    setWan27VideoDuration,
    setWan27VideoAspectRatio,
    setWan27VideoPromptExpansion,
    setWan27VideoVariant,
    setWan27VideoAudioSetting,
    setMiniMaxH3Variant,
    setMiniMaxH3AspectRatio,
    setMiniMaxH3Duration,
    setFlux3Variant,
    setFlux3AspectRatio,
    setFlux3Resolution,
    setFlux3Duration,
    setFlux3GenerateAudio,
    setFlux3KeyframeTimings,
    setSeedance15AspectRatio,
    setSeedance15Resolution,
    setSeedance15Duration,
    setSeedance15CameraFixed,
    setSeedance15Audio,
    setSeedance2Variant,
    setSeedance2VolcengineModel,
    setSeedance2AspectRatio,
    setSeedance2Resolution,
    setSeedance2Duration,
    setSeedance2GenerateAudio,
    setSeedance2CameraFixed,
    setSeedance2OutputFormat,
    setSeedanceArkSettings,
    setSeedance25Variant,
    setSeedance25AspectRatio,
    setSeedance25Resolution,
    setSeedance25Duration,
    setSeedance25GenerateAudio,
    setSeedance25Draft,
    setJimengMultiframeDuration,
    setJimengMultiframeResolution,
    setJimengSessionId,
    setFlux3ImageAspectRatio,
    setFlux3ImageResolution,
    setRecraftImageSize,
    setRecraftBackgroundColor,
    setRecraftColors,
    setGptImage26Quality,
    setGptImage26Background,
    setGptImage26ReasoningEffort,
    setGptImage26FrameCount,
    setGptImage26FrameDurationMs,
    setGptImage26OutputFormat,
    setGptImage25Quality,
    setGptImage25Background,
    setGptImage25Variant,
    setTokenHubGptImage25Quality,
    setTokenHubGptImage25Background,
    setTokenHubGptImage25Variant,
    setTokenHubNanoBananaWebSearch,
    setTokenHubNanoBananaThinkingLevel,
    setFalImageSizeSelection,
    setFalAspectRatioSelection,
    setFalResolutionSelection,
    setFalNumImages,
    setFalScaleFactor,
    setFalNoiseScale,
    setFalCreativity,
    applyGenerationSettings,
  };
}
