import type { VolcengineAssetMention, VolcengineSettings } from './volcengineSettings';
import { getSeedance2VolcengineModelCapabilities } from './volcengineModels';
import { TOKENHUB_SEEDANCE_PICKER_OPTION } from './seedanceVideoPicker';
import { buildSeedream55Controls } from './promptBar/seedream55Controls';
import { getSeedream55ModelProvider, SEEDREAM_55_JIMENG_CANVAS_ASPECT_RATIOS, type Seedream55Background, type Seedream55OutputFormat } from './seedream55Config';
import { buildGptImage26Controls } from './promptBar/gptImage26Controls';
import { isGptImage26Model, type GptImage26Quality, type GptImage26Background, type GptImage26ReasoningEffort, type GptImage26OutputFormat } from './gptImage26Config';
import { getNanoBananaAspectRatioOptionsForProvider } from './nanoBananaAspectRatioPolicy';
import { buildKrea3Controls } from './promptBar/krea3Controls';
import { isKrea3Model, type Krea3Variant, type Krea3ReasoningLevel } from './krea3Config';
import { buildRecraftControls } from './promptBar/recraftControls';
import { buildGrokImageControls } from './promptBar/grokImageControls';
import type { GrokImageAspectRatio, GrokImageResolution, GrokImageQuality, GrokImageOutputFormat } from './grokImageConfig';
import type {
  FalAspectRatioSelectionValue,
  FalImageSizeSelectionValue,
  FalModelMode,
  FalResolutionSelectionValue,
  FalVideoModelId,
  GrokImagineVideoAspectRatioSelectionValue,
  GrokImagineVideoDurationSelectionValue,
  GrokImagineVideoResolutionSelectionValue,
  Veo31AspectRatioSelectionValue,
  Veo31DurationSelectionValue,
  Veo31ResolutionSelectionValue,
  Veo31Variant,
  KlingO3DurationSelectionValue,
  KlingO3Variant,
  KlingV3ControlOrientation,
  KlingV3CfgScaleSelectionValue,
  KlingV3DurationSelectionValue,
  KlingV3ShotDurationSelectionValue,
  KlingVariant,
  LipsyncSyncMode,
  RecraftRgbColor,
  RecraftV4ProImageSizeSelectionValue,
  Seedance15AspectRatioSelectionValue,
  Seedance15ResolutionSelectionValue,
  Seedance15DurationSelectionValue,
  Seedance2AspectRatioSelectionValue,
  Seedance2BooleanSelectionValue,
  JimengSeedance2ModelVersionSelectionValue,
  Seedance2VolcengineModelSelectionValue,
  JimengMultiframeDurationSelectionValue,
  JimengMultiframeResolutionSelectionValue,
  Seedance2ResolutionSelectionValue,
  Seedance2VolcengineDurationSelectionValue,
  Seedance2OutputFormatSelectionValue,
  Seedance2Variant,
  Seedance25AspectRatioSelectionValue,
  Seedance25DurationSelectionValue,
  Seedance25ResolutionSelectionValue,
  Seedance25Variant,
  MiniMaxH3AspectRatioSelectionValue,
  MiniMaxH3DurationSelectionValue,
  MiniMaxH3Variant,
  Wan27VideoAudioSettingSelectionValue,
  Wan27VideoAspectRatioSelectionValue,
  Wan27VideoDurationSelectionValue,
  Wan27VideoResolutionSelectionValue,
  Wan27VideoVariant,
  WanAnimateQualitySelectionValue,
  WanAnimateResolutionSelectionValue,
  WanAnimateShiftSelectionValue,
  WanAnimateStepsSelectionValue,
  WanAnimateVariant,
  WanCreativity,
  WanTargetResolution,
} from './modelConfig';
import type { NanoBananaThinkingLevel, GptImage25Variant, GptImage25Background, GptImage25Quality, Ideogram46Quality, Ideogram46EditPrecision, Ideogram46Background, Ideogram46AnnotationMode, Ideogram46ContextWindow, Ideogram46ContextWindowBox, ImageDimensions, Flux3AspectRatio, Flux3Duration, Flux3ImageAspectRatio, Flux3ImageResolution, Flux3KeyframeTiming, Flux3Resolution, Flux3Variant, KlingV4Variant, KlingV4Resolution, KlingV4AspectRatio, KlingV4Duration, KlingV45Resolution, KlingV45AspectRatio, KlingV45Duration, MuseVideo2Variant, MuseVideo2Resolution, MuseVideo2AspectRatio, MuseVideo2Duration } from '../types';
import { isIdeogram46Model } from './ideogram46Config';
import { buildIdeogram46Controls } from './promptBar/ideogram46Controls';
import { buildNanoBananaControls } from './promptBar/nanoBananaControls';
import { buildNanoBanana3Controls } from './promptBar/nanoBanana3Controls';
import { isNanoBanana3Model, NANO_BANANA_3_DEFAULTS, type NanoBanana3Settings } from './nanoBanana3Config';
import { buildGptImage25Controls } from './promptBar/gptImage25Controls';
import { isGptImage25Model } from './gptImage25Config';
import { buildTokenHubGptImage25Controls } from './promptBar/tokenHubGptImage25Controls';
import { isTokenHubGptImage25Model, type TokenHubGptImage25Variant, type TokenHubGptImage25Background, type TokenHubGptImage25Quality } from './tokenHubGptImage25Config';
import { buildTokenHubNanoBananaControls } from './promptBar/tokenHubNanoBananaControls';
import { isTokenHubNanoBananaModel } from './tokenHubNanoBananaConfig';
import { buildHappyWanControls } from './promptBar/happyWanControls';
import { getHappyWanProvider, isHappyWanVideoModel, resolveHappyWanSettings, type HappyWanSettings } from './happyWanConfig';
import { buildKlingV4Controls } from './promptBar/klingV4Controls';
import { isKlingV4VideoModel } from './klingV4Config';
import { buildKlingV45Controls } from './promptBar/klingV45Controls';
import { isKlingV45VideoModel } from './klingV45Config';
import { buildMuseVideo2Controls } from './promptBar/museVideo2Controls';
import { isMuseVideo2Model } from './museVideo2Config';
import type {
  PromptBarControl as PromptBarModelControl,
  PromptBarControlOption,
  PromptBarSelectControl,
} from '../components/promptBarControls';
export type { PromptBarKeyframesControl } from '../components/promptBarControls';
import { getFlux3ModePolicy } from '../utils/flux3';
import {
  FAL_CRYSTAL_CREATIVITY_OPTIONS,
  FAL_CRYSTAL_SCALE_FACTOR_OPTIONS,
  FAL_IMAGE_MODEL_OPTIONS,
  FAL_SEEDVR_NOISE_SCALE_OPTIONS,
  FAL_VIDEO_MODEL_OPTIONS,
  FLUX3_IMAGE_ASPECT_RATIO_OPTIONS,
  FLUX3_IMAGE_RESOLUTION_OPTIONS,
  isFlux3ImageAspectRatio,
  isFlux3ImageResolution,
  FLUX3_ASPECT_RATIO_OPTIONS,
  FLUX3_DURATION_OPTIONS,
  FLUX3_RESOLUTION_OPTIONS,
  FLUX3_VARIANT_OPTIONS,
  GROK_IMAGINE_IMAGE_MODEL_ID, // Grok model id.
  GROK_IMAGINE_VIDEO_ASPECT_RATIO_OPTIONS,
  GROK_IMAGINE_VIDEO_DURATION_OPTIONS,
  GROK_IMAGINE_VIDEO_RESOLUTION_OPTIONS,
  HEYGEN_CAPTION_OPTIONS,
  HEYGEN_DYNAMIC_DURATION_OPTIONS,
  HEYGEN_MUSIC_TRACK_OPTIONS,
  HEYGEN_SPEECH_ENHANCEMENT_OPTIONS,
  getFalNumImageMaxForModel,
  getFalNumImageOptionsForModel,
  KLING_O3_ASPECT_RATIO_OPTIONS,
  KLING_O3_VARIANT_OPTIONS,
  KLING_V3_CONTROL_ORIENTATION_OPTIONS,
  KLING_V3_CONTROL_SOUND_OPTIONS,
  KLING_V3_AUDIO_OPTIONS,
  KLING_V3_CFG_SCALE_OPTIONS,
  KLING_V3_DURATION_OPTIONS,
  KLING_V3_MULTI_PROMPT_OPTIONS,
  KLING_V3_SHOT_DURATION_OPTIONS,
  KLING_V3_VIDEO_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  LIPSYNC_SYNC_MODE_OPTIONS,
  VEO31_ASPECT_RATIO_OPTIONS,
  VEO31_AUDIO_OPTIONS,
  VEO31_DURATION_OPTIONS,
  VEO31_EXTEND_DURATION_OPTIONS,
  VEO31_RESOLUTION_OPTIONS,
  VEO31_EXTEND_RESOLUTION_OPTIONS,
  VEO31_VARIANT_OPTIONS,
  isRecraftV4ProModel,
  SYNC_LIPSYNC_MODEL_ID,
  SEEDANCE_15_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SEEDANCE15_ASPECT_RATIO_OPTIONS,
  SEEDANCE15_RESOLUTION_OPTIONS,
  SEEDANCE15_DURATION_OPTIONS,
  SEEDANCE15_CAMERA_FIXED_OPTIONS,
  SEEDANCE15_AUDIO_OPTIONS,
  SEEDANCE2_VARIANT_OPTIONS,
  SEEDANCE2_VOLCENGINE_VARIANT_OPTIONS,
  SEEDANCE2_ASPECT_RATIO_OPTIONS,
  SEEDANCE2_RESOLUTION_OPTIONS,
  SEEDANCE2_DURATION_OPTIONS,
  SEEDANCE2_OUTPUT_FORMAT_OPTIONS,
  SEEDANCE2_VOLCENGINE_20_DURATION_OPTIONS,
  SEEDANCE2_VOLCENGINE_25_DURATION_OPTIONS,
  JIMENG_MULTIFRAME_DURATION_OPTIONS,
  SEEDANCE2_AUDIO_OPTIONS,
  SEEDANCE25_VARIANT_OPTIONS,
  SEEDANCE25_ASPECT_RATIO_OPTIONS,
  SEEDANCE25_RESOLUTION_OPTIONS,
  normalizeJimengSeedance25Resolution,
  SEEDANCE25_DURATION_OPTIONS,
  JIMENG_SEEDANCE2_MODEL_VERSION_OPTIONS,
  SEEDANCE2_VOLCENGINE_MODEL_OPTIONS,
  MINIMAX_H3_ASPECT_RATIO_OPTIONS,
  MINIMAX_H3_DURATION_OPTIONS,
  MINIMAX_H3_VARIANT_OPTIONS,
  normalizeJimengSeedance25AspectRatio,
  WAN_ANIMATE_MODEL_ID,
  WAN_ANIMATE_QUALITY_OPTIONS,
  WAN_ANIMATE_RESOLUTION_OPTIONS,
  WAN_ANIMATE_SHIFT_OPTIONS,
  WAN_ANIMATE_STEPS_OPTIONS,
  WAN_ANIMATE_VARIANT_OPTIONS,
  WAN_CREATIVITY_OPTIONS,
  WAN_TARGET_RESOLUTION_OPTIONS,
  WAN_VISION_ENHANCER_MODEL_ID,
  WAN_27_VIDEO_AUDIO_SETTING_OPTIONS,
  WAN_27_VIDEO_ASPECT_RATIO_OPTIONS,
  WAN_27_VIDEO_DURATION_OPTIONS,
  WAN_27_VIDEO_EDIT_ASPECT_RATIO_OPTIONS,
  WAN_27_VIDEO_EDIT_DURATION_OPTIONS,
  WAN_27_VIDEO_PROMPT_EXPANSION_OPTIONS,
  WAN_27_VIDEO_REFERENCE_DURATION_OPTIONS,
  WAN_27_VIDEO_RESOLUTION_OPTIONS,
  WAN_27_VIDEO_VARIANT_OPTIONS,
} from './modelConfig';

type Flux3PromptBarControlsInput = {
  variant: Flux3Variant;
  aspectRatio: Flux3AspectRatio;
  resolution: Flux3Resolution;
  duration: Flux3Duration;
  generateAudio: boolean;
  keyframeTimings: ReadonlyArray<Flux3KeyframeTiming>;
  keyframeError?: string;
  isLoading: boolean;
  onVariantChange: (value: Flux3Variant) => void;
  onAspectRatioChange: (value: Flux3AspectRatio) => void;
  onResolutionChange: (value: Flux3Resolution) => void;
  onDurationChange: (value: Flux3Duration) => void;
  onGenerateAudioChange: (value: boolean) => void;
  onKeyframeTimingChange: (imageId: string, timestampSeconds: number) => void;
};

export const buildFlux3PromptBarControls = ({
  variant, aspectRatio, resolution, duration, generateAudio, keyframeTimings, keyframeError,
  isLoading, onVariantChange, onAspectRatioChange, onResolutionChange, onDurationChange,
  onGenerateAudioChange, onKeyframeTimingChange,
}: Flux3PromptBarControlsInput): ReadonlyArray<PromptBarModelControl> => {
  const id = (name: string) => `flux3-${name}`;
  const policy = getFlux3ModePolicy(variant);
  const durationOptions = FLUX3_DURATION_OPTIONS.filter(option => !policy.requiresExplicitDuration || option.value !== 'auto');
  const controls: PromptBarModelControl[] = [buildSeedancePickerControl({
    id: id('variant-select'), ariaLabel: 'Select Flux 3 variant', options: FLUX3_VARIANT_OPTIONS,
    value: variant, onChange: value => onVariantChange(value as Flux3Variant), isLoading,
  }), buildSeedancePickerControl({
    id: id('aspect-ratio-select'), prefixLabel: 'AR', ariaLabel: 'Select Flux 3 aspect ratio', options: FLUX3_ASPECT_RATIO_OPTIONS,
    value: aspectRatio, onChange: value => onAspectRatioChange(value as Flux3AspectRatio), isLoading,
  }), buildSeedancePickerControl({
    id: id('duration-select'), ariaLabel: 'Select Flux 3 duration', options: durationOptions,
    value: duration === 'auto' && policy.requiresExplicitDuration ? '5' : duration,
    onChange: value => onDurationChange(value as Flux3Duration), isLoading,
  }), buildSeedancePickerControl({
    id: id('resolution-select'), prefixLabel: 'Resolution', ariaLabel: 'Select Flux 3 resolution', options: FLUX3_RESOLUTION_OPTIONS,
    value: resolution, onChange: value => onResolutionChange(value as Flux3Resolution), isLoading,
  }), buildSeedancePickerControl({
    id: id('audio-select'), prefixLabel: 'Audio', ariaLabel: 'Toggle Flux 3 audio generation',
    options: [{ value: 'true', label: 'ON' }, { value: 'false', label: 'OFF' }], value: generateAudio ? 'true' : 'false',
    onChange: value => onGenerateAudioChange(value === 'true'), isLoading,
  })];
  if (policy.inputKind === 'keyframe-images') {
    controls.push({
      kind: 'keyframes', id: id('keyframes-button'), label: `Keyframes ${keyframeTimings.length}`,
      ariaLabel: 'Edit Flux 3 keyframe timing', entries: keyframeTimings, durationSeconds: Number(duration === 'auto' ? 5 : duration),
      onTimingChange: onKeyframeTimingChange, disabled: isLoading, ...(keyframeError ? { errorMessage: keyframeError } : {}),
    });
  }
  return controls;
};

type SeedancePickerControlInput = {
  id: string;
  prefixLabel?: string;
  ariaLabel: string;
  options: PromptBarSelectControl['options'];
  value: string;
  onChange: (value: string) => void;
  isLoading: boolean;
  disabled?: boolean;
  tooltip?: string;
};

const buildSeedancePickerControl = ({
  id,
  prefixLabel,
  ariaLabel,
  options,
  value,
  onChange,
  isLoading,
  disabled = false,
  tooltip,
}: SeedancePickerControlInput): PromptBarSelectControl => ({
  id,
  ...(prefixLabel ? { prefixLabel } : {}),
  ariaLabel,
  options,
  value,
  onChange,
  disabled: isLoading || disabled,
  ...(tooltip ? { tooltip } : {}),
}); // Seedance generations share one picker shape and styling contract.

type Seedance2PromptBarControlsInput = {
  seedance2Variant: Seedance2Variant;
  seedance2JimengModelVersion?: JimengSeedance2ModelVersionSelectionValue;
  seedance2AspectRatio: Seedance2AspectRatioSelectionValue;
  seedance2Resolution: Seedance2ResolutionSelectionValue;
  seedance2Duration: Seedance2VolcengineDurationSelectionValue;
  seedance2GenerateAudio: boolean;
  seedance2CameraFixed: boolean;
  seedance2OutputFormat?: Seedance2OutputFormatSelectionValue; // Seedance 2.5 container picker value.
  seedance2VolcengineModel?: Seedance2VolcengineModelSelectionValue;
  seedance2HasFirstFrame?: boolean;
  seedanceArkSettings?: VolcengineSettings;
  arkAssetMentions?: readonly VolcengineAssetMention[];
  onSeedanceArkSettingsChange?: (settings: VolcengineSettings) => void;
  showJimengModelVersion?: boolean;
  showVolcengineModelPicker?: boolean;
  tokenHubSeedanceEnabled?: boolean;
  showAudio?: boolean;
  allowFullResolution?: boolean;
  isLoading: boolean;
  onSeedance2VariantChange: (value: Seedance2Variant) => void;
  onSeedance2JimengModelVersionChange?: (value: JimengSeedance2ModelVersionSelectionValue) => void;
  onSeedance2VolcengineModelChange?: (value: Seedance2VolcengineModelSelectionValue) => void;
  onSeedance2AspectRatioChange: (value: Seedance2AspectRatioSelectionValue) => void;
  onSeedance2ResolutionChange: (value: Seedance2ResolutionSelectionValue) => void;
  onSeedance2DurationChange: (value: Seedance2VolcengineDurationSelectionValue) => void;
  onSeedance2GenerateAudioChange: (value: boolean) => void;
  onSeedance2CameraFixedChange: (value: boolean) => void;
  onSeedance2OutputFormatChange?: (value: Seedance2OutputFormatSelectionValue) => void;
};

const buildSeedance2ControlId = (controlName: string): string => `seedance2-${controlName}-select`;

const getSeedance2BooleanSelectionValue = (value: boolean): Seedance2BooleanSelectionValue => (
  value ? 'true' : 'false'
);

export const buildSeedance2PromptBarControls = ({
  seedance2Variant,
  seedance2JimengModelVersion = 'seedance2.0fast',
  seedance2VolcengineModel = 'standard',
  seedance2AspectRatio,
  seedance2Resolution,
  seedance2Duration,
  seedance2GenerateAudio,
  seedance2OutputFormat = 'mp4',
  showJimengModelVersion = false,
  showVolcengineModelPicker = false,
  tokenHubSeedanceEnabled = false,
  showAudio = true,
  allowFullResolution = false,
  seedance2HasFirstFrame = false,
  seedanceArkSettings,
  arkAssetMentions,
  onSeedanceArkSettingsChange,
  isLoading,
  onSeedance2VariantChange,
  onSeedance2JimengModelVersionChange,
  onSeedance2VolcengineModelChange,
  onSeedance2AspectRatioChange,
  onSeedance2ResolutionChange,
  onSeedance2DurationChange,
  onSeedance2GenerateAudioChange,
  onSeedance2OutputFormatChange,
}: Seedance2PromptBarControlsInput): ReadonlyArray<PromptBarModelControl> => {
  const selectedVolcengineModel = getSeedance2VolcengineModelCapabilities(seedance2VolcengineModel);
  const isSeedance25VolcengineSelection = showVolcengineModelPicker && selectedVolcengineModel.family === '2.5';
  const isSeedance25AdaptiveLocked = isSeedance25VolcengineSelection && (
    seedance2Variant === 'edit'
    || seedance2Variant === 'extend'
    || (seedance2Variant === 'smart' && seedance2HasFirstFrame)
  );
  const editDurationLocked = showVolcengineModelPicker && selectedVolcengineModel.editUsesSourceDuration && seedance2Variant === 'edit';
  const showAutoDuration = showVolcengineModelPicker && (selectedVolcengineModel.supportsAutoDuration || editDurationLocked);
  const selectedJimengModelVersion = JIMENG_SEEDANCE2_MODEL_VERSION_OPTIONS.find(option => option.value === seedance2JimengModelVersion);
  const supportsJimeng1080p = Boolean(showJimengModelVersion && selectedJimengModelVersion?.supports1080p);
  const supportsJimeng4k = Boolean(showJimengModelVersion && selectedJimengModelVersion?.supports4k);
  const isDraft = showVolcengineModelPicker && selectedVolcengineModel.supportsDraft && seedanceArkSettings?.draft === true;
  const seedance2ResolutionValue = isDraft ? '480p' : showJimengModelVersion
    ? seedance2Resolution === '480p'
      || (seedance2Resolution === '1080p' && !supportsJimeng1080p)
      || (seedance2Resolution === '4k' && !supportsJimeng4k)
      ? '720p'
      : seedance2Resolution
    : showVolcengineModelPicker
      ? !selectedVolcengineModel.resolutions.includes(seedance2Resolution)
        ? '720p'
        : seedance2Resolution
      : seedance2Resolution === '4k'
        ? '1080p'
        : seedance2Resolution; // FAL tops out at 1080p, so fall back from 4K.
  const resolutionOptions = SEEDANCE2_RESOLUTION_OPTIONS.map(option => ({
    value: option.value,
    label: option.label,
    disabled: showJimengModelVersion
      ? option.value === '480p' || (option.value === '1080p' && !supportsJimeng1080p) || (option.value === '4k' && !supportsJimeng4k)
      : showVolcengineModelPicker
        ? !selectedVolcengineModel.resolutions.includes(option.value)
        : option.value === '4k' || (option.value === '1080p' ? !allowFullResolution : option.disabled),
  })); // Keep provider-specific resolution matrices explicit.
  const aspectRatioOptions = SEEDANCE2_ASPECT_RATIO_OPTIONS
    .filter(option => !showJimengModelVersion || option.value !== 'adaptive')
    .map(option => ({ value: option.value, label: option.label })); // Jimeng rejects adaptive, so do not offer it.
  const seedance2AspectRatioValue = showJimengModelVersion && seedance2AspectRatio === 'adaptive'
    ? '16:9'
    : seedance2AspectRatio; // Keep hidden Jimeng-invalid state from reaching the select.
  const seedance2VariantValue = !showVolcengineModelPicker && (seedance2Variant === 'edit' || seedance2Variant === 'extend')
    ? 'reference'
    : seedance2Variant; // FAL/Jimeng cannot display Volcengine-only Edit/Extend state.
  const controls: PromptBarModelControl[] = [buildSeedancePickerControl({
    id: buildSeedance2ControlId('variant'),
    ariaLabel: 'Select Seedance 2 variant',
    options: (showVolcengineModelPicker ? SEEDANCE2_VOLCENGINE_VARIANT_OPTIONS : SEEDANCE2_VARIANT_OPTIONS)
      .map(option => ({ value: option.value, label: option.label, tooltip: option.tooltip })), // Edit/Extend stay Volcengine-only; FAL and Jimeng keep Smart/Reference.
    value: seedance2VariantValue,
    onChange: (value: string) => onSeedance2VariantChange(value as Seedance2Variant),
    isLoading,
  })];

  if (showJimengModelVersion) {
    controls.push({
      id: buildSeedance2ControlId('jimeng-channel'),
      prefixLabel: 'Channel',
      ariaLabel: 'Select Jimeng Seedance 2 channel',
      options: JIMENG_SEEDANCE2_MODEL_VERSION_OPTIONS.map(option => ({
        value: option.value,
        label: option.label,
        tooltip: option.tooltip,
      })),
      value: seedance2JimengModelVersion,
      onChange: (value: string) => onSeedance2JimengModelVersionChange?.(value as JimengSeedance2ModelVersionSelectionValue),
      disabled: isLoading,
      tooltip: selectedJimengModelVersion?.tooltip,
    });
  }

  if (showVolcengineModelPicker) {
    const modelOptions = SEEDANCE2_VOLCENGINE_MODEL_OPTIONS.filter(option => option.provider === selectedVolcengineModel.provider);
    controls.push({
      id: buildSeedance2ControlId('volcengine-model'),
      prefixLabel: 'Model',
      ariaLabel: selectedVolcengineModel.provider === 'tokenhub' ? 'Select Seedance 2 TokenHub model' : 'Select Seedance 2 Volcengine model',
      options: modelOptions.map(option => ({
        value: option.value,
        label: option.label,
        tooltip: option.tooltip,
      })),
      value: seedance2VolcengineModel,
      onChange: (value: string) => onSeedance2VolcengineModelChange?.(value as Seedance2VolcengineModelSelectionValue),
      disabled: isLoading || (selectedVolcengineModel.provider === 'tokenhub' && !tokenHubSeedanceEnabled),
      tooltip: modelOptions.find(option => option.value === seedance2VolcengineModel)?.tooltip,
    });
  }

  controls.push(buildSeedancePickerControl({
    id: buildSeedance2ControlId('aspect-ratio'),
    prefixLabel: 'AR',
    ariaLabel: 'Select Seedance 2 aspect ratio',
    options: aspectRatioOptions,
    value: isSeedance25AdaptiveLocked ? 'adaptive' : seedance2AspectRatioValue,
    onChange: (value: string) => onSeedance2AspectRatioChange(value as Seedance2AspectRatioSelectionValue),
    isLoading,
    disabled: isSeedance25AdaptiveLocked,
    tooltip: isSeedance25AdaptiveLocked ? 'Seedance 2.5 first-frame, Edit, and Extend tasks require the Adaptive aspect ratio.' : undefined,
  }),
  buildSeedancePickerControl({
    id: buildSeedance2ControlId('duration'),
    ariaLabel: 'Select Seedance 2 duration',
    options: (isSeedance25VolcengineSelection
      ? SEEDANCE2_VOLCENGINE_25_DURATION_OPTIONS
      : showVolcengineModelPicker
        ? SEEDANCE2_VOLCENGINE_20_DURATION_OPTIONS
        : SEEDANCE2_DURATION_OPTIONS
    ).filter(option => option.value !== 'auto' || showAutoDuration).map(option => ({ value: option.value, label: option.label })),
    value: editDurationLocked ? 'auto' : showVolcengineModelPicker && !showAutoDuration && seedance2Duration === 'auto' ? '5' : seedance2Duration,
    onChange: (value: string) => onSeedance2DurationChange(value as Seedance2VolcengineDurationSelectionValue),
    isLoading,
    disabled: editDurationLocked,
    tooltip: editDurationLocked ? 'Edit follows the source video duration.' : undefined,
  }),
  buildSeedancePickerControl({
    id: buildSeedance2ControlId('resolution'),
    prefixLabel: 'Resolution',
    ariaLabel: 'Select Seedance 2 resolution',
    options: resolutionOptions,
    value: seedance2ResolutionValue,
    onChange: (value: string) => onSeedance2ResolutionChange(value as Seedance2ResolutionSelectionValue),
    isLoading,
    disabled: isDraft,
  }));

  if (showVolcengineModelPicker && selectedVolcengineModel.supportsOutputFormat) {
    controls.push(buildSeedancePickerControl({
      id: buildSeedance2ControlId('output-format'),
      prefixLabel: 'Format',
      ariaLabel: 'Select Seedance 2.5 output format',
      options: SEEDANCE2_OUTPUT_FORMAT_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: seedance2OutputFormat,
      onChange: (value: string) => onSeedance2OutputFormatChange?.(value as Seedance2OutputFormatSelectionValue),
      isLoading,
    }));
  }

  if (showAudio) {
    controls.push(buildSeedancePickerControl({
      id: buildSeedance2ControlId('audio'),
      prefixLabel: 'Audio',
      ariaLabel: 'Toggle Seedance 2 audio generation',
      options: SEEDANCE2_AUDIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: getSeedance2BooleanSelectionValue(seedance2GenerateAudio),
      onChange: (value: string) => onSeedance2GenerateAudioChange(value === 'true'),
      isLoading,
    }));
  }

  if (showVolcengineModelPicker && selectedVolcengineModel.provider === 'volcengine' && onSeedanceArkSettingsChange) {
    controls.push({
      kind: 'volcengine-settings',
      id: buildSeedance2ControlId('ark-settings'),
      settings: seedanceArkSettings ?? {},
      supportsDraft: selectedVolcengineModel.supportsDraft,
      assetMentions: arkAssetMentions,
      onSettingsChange: onSeedanceArkSettingsChange,
      disabled: isLoading,
    });
  }

  return controls;
};

const SEEDANCE25_DRAFT_TOOLTIP = 'Preview at 480p, then render the preview at 1080p or 4K.';
const SEEDANCE25_DRAFT_RESOLUTION_TOOLTIP = 'Draft mode previews at 480p. Render the draft at 1080p or 4K from the canvas.';

type Seedance25PromptBarControlsInput = {
  variant: Seedance25Variant;
  aspectRatio: Seedance25AspectRatioSelectionValue;
  resolution: Seedance25ResolutionSelectionValue;
  duration: Seedance25DurationSelectionValue;
  generateAudio: boolean;
  draft?: boolean;
  showAudio?: boolean;
  showDraft?: boolean;
  showAdaptiveAspectRatio?: boolean;
  showAutoDuration?: boolean;
  showHighResolutions?: boolean;
  usesSourceAspectRatio?: boolean;
  isLoading: boolean;
  onDraftChange?: (value: boolean) => void;
  onVariantChange: (value: Seedance25Variant) => void;
  onAspectRatioChange: (value: Seedance25AspectRatioSelectionValue) => void;
  onResolutionChange: (value: Seedance25ResolutionSelectionValue) => void;
  onDurationChange: (value: Seedance25DurationSelectionValue) => void;
  onGenerateAudioChange: (value: boolean) => void;
};

export const buildSeedance25PromptBarControls = ({
  variant,
  aspectRatio,
  resolution,
  duration,
  generateAudio,
  draft = false,
  showAudio = true,
  showDraft = false,
  showAdaptiveAspectRatio = true,
  showAutoDuration = true,
  showHighResolutions = true,
  usesSourceAspectRatio = false,
  isLoading,
  onDraftChange = () => undefined,
  onVariantChange,
  onAspectRatioChange,
  onResolutionChange,
  onDurationChange,
  onGenerateAudioChange,
}: Seedance25PromptBarControlsInput): ReadonlyArray<PromptBarModelControl> => {
  const buildId = (name: string) => `seedance25-${name}-select`;
  const isDraft = showDraft && draft;
  const controls: PromptBarModelControl[] = [buildSeedancePickerControl({
    id: buildId('variant'),
    ariaLabel: 'Select Seedance 2.5 variant',
    options: SEEDANCE25_VARIANT_OPTIONS.map(option => ({ ...option })),
    value: variant,
    onChange: value => onVariantChange(value as Seedance25Variant),
    isLoading,
  }), buildSeedancePickerControl({
    id: buildId('aspect-ratio'),
    prefixLabel: 'AR',
    ariaLabel: 'Select Seedance 2.5 aspect ratio',
    options: usesSourceAspectRatio
      ? [{ value: 'source', label: 'Source' }]
      : SEEDANCE25_ASPECT_RATIO_OPTIONS.filter(option => showAdaptiveAspectRatio || option.value !== 'adaptive').map(option => ({ ...option })),
    value: usesSourceAspectRatio
      ? 'source'
      : showAdaptiveAspectRatio
        ? aspectRatio
        : normalizeJimengSeedance25AspectRatio(aspectRatio),
    onChange: value => {
      if (!usesSourceAspectRatio) {
        onAspectRatioChange(value as Seedance25AspectRatioSelectionValue);
      }
    },
    isLoading,
    disabled: usesSourceAspectRatio,
  }), buildSeedancePickerControl({
    id: buildId('duration'),
    ariaLabel: 'Select Seedance 2.5 duration',
    options: SEEDANCE25_DURATION_OPTIONS.filter(option => showAutoDuration || option.value !== 'auto').map(option => ({ ...option })),
    value: !showAutoDuration && duration === 'auto' ? '5' : duration,
    onChange: value => onDurationChange(value as Seedance25DurationSelectionValue),
    isLoading,
  }), buildSeedancePickerControl({
    id: buildId('resolution'),
    prefixLabel: 'Resolution',
    ariaLabel: 'Select Seedance 2.5 resolution',
    options: SEEDANCE25_RESOLUTION_OPTIONS
      .filter(option => showHighResolutions || option.value === normalizeJimengSeedance25Resolution(option.value))
      .map(option => ({ ...option })),
    value: isDraft ? '480p' : showHighResolutions ? resolution : normalizeJimengSeedance25Resolution(resolution),
    onChange: value => onResolutionChange(value as Seedance25ResolutionSelectionValue),
    isLoading,
    disabled: isDraft,
    tooltip: isDraft ? SEEDANCE25_DRAFT_RESOLUTION_TOOLTIP : undefined,
  })];
  if (showDraft) {
    controls.push({
      ...buildSeedancePickerControl({
        id: buildId('draft'),
        prefixLabel: 'Draft',
        ariaLabel: 'Toggle Seedance 2.5 draft mode',
        options: SEEDANCE2_AUDIO_OPTIONS.map(option => ({ value: option.value, label: option.label, tooltip: SEEDANCE25_DRAFT_TOOLTIP })),
        value: getSeedance2BooleanSelectionValue(isDraft),
        onChange: value => onDraftChange(value === 'true'),
        isLoading,
      }),
      draftModeActive: isDraft,
    });
  }
  if (showAudio) {
    controls.push(buildSeedancePickerControl({
      id: buildId('audio'),
      prefixLabel: 'Audio',
      ariaLabel: 'Toggle Seedance 2.5 audio generation',
      options: SEEDANCE2_AUDIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: getSeedance2BooleanSelectionValue(generateAudio),
      onChange: value => onGenerateAudioChange(value === 'true'),
      isLoading,
    }));
  }
  return controls;
};

type MiniMaxH3PromptBarControlsInput = {
  variant: MiniMaxH3Variant;
  aspectRatio: MiniMaxH3AspectRatioSelectionValue;
  duration: MiniMaxH3DurationSelectionValue;
  usesSourceAspectRatio: boolean;
  isLoading: boolean;
  onVariantChange: (value: MiniMaxH3Variant) => void;
  onAspectRatioChange: (value: MiniMaxH3AspectRatioSelectionValue) => void;
  onDurationChange: (value: MiniMaxH3DurationSelectionValue) => void;
};

export const buildMiniMaxH3PromptBarControls = ({
  variant,
  aspectRatio,
  duration,
  usesSourceAspectRatio,
  isLoading,
  onVariantChange,
  onAspectRatioChange,
  onDurationChange,
}: MiniMaxH3PromptBarControlsInput): ReadonlyArray<PromptBarModelControl> => {
  const controlId = (name: string): string => `minimax-h3-${name}-select`;
  const aspectRatioOptions = variant === 'reference'
    ? MINIMAX_H3_ASPECT_RATIO_OPTIONS
    : MINIMAX_H3_ASPECT_RATIO_OPTIONS.filter(option => option.value !== 'adaptive');
  return [{
    id: controlId('variant'),
    ariaLabel: 'Select MiniMax H3 variant',
    options: MINIMAX_H3_VARIANT_OPTIONS.map(option => ({ value: option.value, label: option.label })),
    value: variant,
    onChange: value => onVariantChange(value as MiniMaxH3Variant),
    disabled: isLoading,
  }, {
    id: controlId('aspect-ratio'),
    prefixLabel: 'AR',
    ariaLabel: 'Select MiniMax H3 aspect ratio',
    options: usesSourceAspectRatio
      ? [{ value: 'source', label: 'Source' }]
      : aspectRatioOptions.map(option => ({ value: option.value, label: option.label })),
    value: usesSourceAspectRatio ? 'source' : aspectRatio,
    onChange: value => {
      if (!usesSourceAspectRatio) {
        onAspectRatioChange(value as MiniMaxH3AspectRatioSelectionValue);
      }
    },
    disabled: isLoading || usesSourceAspectRatio,
  }, {
    id: controlId('duration'),
    ariaLabel: 'Select MiniMax H3 duration',
    options: MINIMAX_H3_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
    value: duration,
    onChange: value => onDurationChange(value as MiniMaxH3DurationSelectionValue),
    disabled: isLoading,
  }];
};

type KlingV3PromptBarControlsInput = {
  klingV3Duration: KlingV3DurationSelectionValue;
  klingV3GenerateAudio: boolean;
  klingV3CfgScale: KlingV3CfgScaleSelectionValue;
  klingV3MultiPromptEnabled: boolean;
  klingV3Shot1Duration: KlingV3ShotDurationSelectionValue;
  klingV3Shot2Duration: KlingV3ShotDurationSelectionValue;
  isLoading: boolean;
  onKlingV3DurationChange: (value: KlingV3DurationSelectionValue) => void;
  onKlingV3GenerateAudioChange: (value: boolean) => void;
  onKlingV3CfgScaleChange: (value: KlingV3CfgScaleSelectionValue) => void;
  onKlingV3MultiPromptEnabledChange: (value: boolean) => void;
  onKlingV3Shot1DurationChange: (value: KlingV3ShotDurationSelectionValue) => void;
  onKlingV3Shot2DurationChange: (value: KlingV3ShotDurationSelectionValue) => void;
};

const buildKlingV3ControlId = (controlName: string): string => `kling-v3-${controlName}-select`;

const getKlingV3BooleanSelectionValue = (value: boolean): 'true' | 'false' => (
  value ? 'true' : 'false'
);

export const buildKlingV3PromptBarControls = ({
  klingV3Duration,
  klingV3GenerateAudio,
  klingV3CfgScale,
  klingV3MultiPromptEnabled,
  klingV3Shot1Duration,
  klingV3Shot2Duration,
  isLoading,
  onKlingV3DurationChange,
  onKlingV3GenerateAudioChange,
  onKlingV3CfgScaleChange,
  onKlingV3MultiPromptEnabledChange,
  onKlingV3Shot1DurationChange,
  onKlingV3Shot2DurationChange,
}: KlingV3PromptBarControlsInput): ReadonlyArray<PromptBarModelControl> => {
  const controls: PromptBarModelControl[] = [{
    id: buildKlingV3ControlId('multi'),
    prefixLabel: 'Multi',
    ariaLabel: 'Toggle Kling 3.0 Pro multi prompt',
    options: KLING_V3_MULTI_PROMPT_OPTIONS.map(option => ({ value: option.value, label: option.label })),
    value: getKlingV3BooleanSelectionValue(klingV3MultiPromptEnabled),
    onChange: (value: string) => onKlingV3MultiPromptEnabledChange(value === 'true'),
    disabled: isLoading,
  }];

  if (klingV3MultiPromptEnabled) {
    controls.push({
      id: buildKlingV3ControlId('shot-1-duration'),
      prefixLabel: 'Shot 1',
      ariaLabel: 'Select Kling 3.0 Pro first shot duration',
      options: KLING_V3_SHOT_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: klingV3Shot1Duration,
      onChange: (value: string) => onKlingV3Shot1DurationChange(value as KlingV3ShotDurationSelectionValue),
      disabled: isLoading,
    });
    controls.push({
      id: buildKlingV3ControlId('shot-2-duration'),
      prefixLabel: 'Shot 2',
      ariaLabel: 'Select Kling 3.0 Pro second shot duration',
      options: KLING_V3_SHOT_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: klingV3Shot2Duration,
      onChange: (value: string) => onKlingV3Shot2DurationChange(value as KlingV3ShotDurationSelectionValue),
      disabled: isLoading,
    });
  } else {
    controls.push({
      id: buildKlingV3ControlId('duration'),
      ariaLabel: 'Select Kling 3.0 Pro duration',
      options: KLING_V3_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: klingV3Duration,
      onChange: (value: string) => onKlingV3DurationChange(value as KlingV3DurationSelectionValue),
      disabled: isLoading,
    });
  }

  controls.push({
    id: buildKlingV3ControlId('audio'),
    prefixLabel: 'Audio',
    ariaLabel: 'Toggle Kling 3.0 Pro audio generation',
    options: KLING_V3_AUDIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
    value: getKlingV3BooleanSelectionValue(klingV3GenerateAudio),
    onChange: (value: string) => onKlingV3GenerateAudioChange(value === 'true'),
    disabled: isLoading,
  });
  controls.push({
    id: buildKlingV3ControlId('cfg'),
    prefixLabel: 'CFG',
    ariaLabel: 'Select Kling 3.0 Pro CFG scale',
    options: KLING_V3_CFG_SCALE_OPTIONS.map(option => ({ value: option.value, label: option.label })),
    value: klingV3CfgScale,
    onChange: (value: string) => onKlingV3CfgScaleChange(value as KlingV3CfgScaleSelectionValue),
    disabled: isLoading,
  });

  return controls;
};

export type PromptBarControlsInput = {
  tokenHubSeedanceEnabled?: boolean;
  apiProvider: 'google' | 'fal';
  falModelId: string;
  falModelMode: FalModelMode;
  isVideoMode: boolean;
  usingFal: boolean;
  isNanoBananaModel: boolean;
  isFlux3ImageModel: boolean;
  isUpscaleModel: boolean;
  isKlingVideoModel: boolean;
  isKlingV4VideoModel?: boolean;
  isKlingV45VideoModel?: boolean;
  isMuseVideo2Model?: boolean;
  isKlingV3VideoModel: boolean;
  isKlingO3VideoModel: boolean;
  isKlingV3ControlVideoModel: boolean;
  isWanAnimateVideoModel: boolean;
  isLipsyncVideoModel: boolean;
  isHeygenV3LipsyncVideoModel: boolean;
  isGrokImagineVideoModel: boolean;
  isVeo31VideoModel: boolean;
  isWan27VideoModel: boolean;
  isMiniMaxH3VideoModel: boolean;
  isFlux3VideoModel: boolean;
  isSeedance15VideoModel: boolean;
  isSeedance2VideoModel: boolean;
  isFalSeedance2VideoModel: boolean;
  isSeedance25VideoModel?: boolean;
  isJimengSeedance2VideoModel?: boolean;
  isJimengSeedance25VideoModel?: boolean;
  isJimengMultiframeVideoModel?: boolean;
  falVideoDuration: string;
  klingVariant: KlingVariant;
  happyWan?: HappyWanSettings;
  klingV4Variant?: KlingV4Variant;
  klingV4Resolution?: KlingV4Resolution;
  klingV4AspectRatio?: KlingV4AspectRatio;
  klingV4Duration?: KlingV4Duration;
  klingV45Resolution?: KlingV45Resolution;
  klingV45AspectRatio?: KlingV45AspectRatio;
  klingV45Duration?: KlingV45Duration;
  klingV45UsesSourceAspectRatio?: boolean;
  museVideo2Variant?: MuseVideo2Variant;
  museVideo2Resolution?: MuseVideo2Resolution;
  museVideo2AspectRatio?: MuseVideo2AspectRatio;
  museVideo2Duration?: MuseVideo2Duration;
  klingV3Duration: KlingV3DurationSelectionValue;
  klingV3GenerateAudio: boolean;
  klingV3CfgScale: KlingV3CfgScaleSelectionValue;
  klingV3MultiPromptEnabled: boolean;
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
  miniMaxH3UsesSourceAspectRatio: boolean;
  flux3Variant: Flux3Variant;
  flux3AspectRatio: Flux3AspectRatio;
  flux3Resolution: Flux3Resolution;
  flux3Duration: Flux3Duration;
  flux3GenerateAudio: boolean;
  flux3KeyframeTimings: ReadonlyArray<Flux3KeyframeTiming>;
  flux3KeyframeError?: string;
  seedance15AspectRatio: Seedance15AspectRatioSelectionValue;
  seedance15Resolution: Seedance15ResolutionSelectionValue;
  seedance15Duration: Seedance15DurationSelectionValue;
  seedance15CameraFixed: boolean;
  seedance15Audio: boolean;
  seedance2Variant: Seedance2Variant;
  seedance2JimengModelVersion?: JimengSeedance2ModelVersionSelectionValue;
  seedance2VolcengineModel?: Seedance2VolcengineModelSelectionValue;
  seedance2AspectRatio: Seedance2AspectRatioSelectionValue;
  seedance2Resolution: Seedance2ResolutionSelectionValue;
  seedance2Duration: Seedance2VolcengineDurationSelectionValue;
  jimengMultiframeDuration?: JimengMultiframeDurationSelectionValue;
  jimengMultiframeResolution?: JimengMultiframeResolutionSelectionValue;
  seedance2GenerateAudio: boolean;
  seedance2CameraFixed: boolean;
  seedance2OutputFormat?: Seedance2OutputFormatSelectionValue;
  seedance2HasFirstFrame?: boolean;
  seedanceArkSettings?: VolcengineSettings;
  onSeedanceArkSettingsChange?: (settings: VolcengineSettings) => void;
  seedance25Variant?: Seedance25Variant;
  seedance25AspectRatio?: Seedance25AspectRatioSelectionValue;
  seedance25Resolution?: Seedance25ResolutionSelectionValue;
  seedance25Duration?: Seedance25DurationSelectionValue;
  seedance25GenerateAudio?: boolean;
  seedance25Draft?: boolean;
  seedance25UsesSourceAspectRatio?: boolean;
  flux3ImageAspectRatio: Flux3ImageAspectRatio;
  flux3ImageResolution: Flux3ImageResolution;
  recraftImageSize: RecraftV4ProImageSizeSelectionValue;
  recraftBackgroundColor: RecraftRgbColor;
  recraftColors: RecraftRgbColor[];
  nanoBananaWebSearch?: boolean;
  nanoBananaThinkingLevel?: NanoBananaThinkingLevel;
  nanoBanana3?: NanoBanana3Settings;
  nanoBanana3Prompt?: string;
  nanoBanana3IsEditing?: boolean;
  nanoBanana3HasCanvasVideo?: boolean;
  seedream55Background?: Seedream55Background;
  seedream55OutputFormat?: Seedream55OutputFormat;
  gptImage26Quality?: GptImage26Quality;
  gptImage26Background?: GptImage26Background;
  gptImage26ReasoningEffort?: GptImage26ReasoningEffort;
  gptImage26FrameCount?: number;
  gptImage26FrameDurationMs?: number;
  gptImage26OutputFormat?: GptImage26OutputFormat;
  gptImage25Quality?: GptImage25Quality;
  ideogram46Quality?: Ideogram46Quality;
  ideogram46EditPrecision?: Ideogram46EditPrecision;
  ideogram46Background?: Ideogram46Background;
  ideogram46PromptExpansion?: boolean;
  ideogram46AnnotationMode?: Ideogram46AnnotationMode;
  ideogram46ContextWindow?: Ideogram46ContextWindow;
  ideogram46ContextWindowBox?: Ideogram46ContextWindowBox;
  ideogram46HasMask?: boolean;
  ideogram46SourceDimensions?: ImageDimensions;
  gptImage26IsEditing?: boolean;
  ideogram46IsEditing?: boolean;
  gptImage25Background?: GptImage25Background;
  gptImage25Variant?: GptImage25Variant;
  tokenHubGptImage25Quality?: TokenHubGptImage25Quality;
  tokenHubGptImage25Background?: TokenHubGptImage25Background;
  tokenHubGptImage25Variant?: TokenHubGptImage25Variant;
  tokenHubNanoBananaThinkingLevel?: NanoBananaThinkingLevel;
  krea3Variant?: Krea3Variant;
  krea3ReasoningLevel?: Krea3ReasoningLevel;
  krea3IsEditing?: boolean;
  grokImageAspectRatio?: GrokImageAspectRatio;
  grokImageResolution?: GrokImageResolution;
  grokImageQuality?: GrokImageQuality;
  grokImageOutputFormat?: GrokImageOutputFormat;
  grokImagePassthrough?: boolean;
  grokImageEnableSafetyChecker?: boolean;
  falScaleFactor: number;
  falCreativity: number;
  falNoiseScale: number;
  falImageSizeSelection: FalImageSizeSelectionValue;
  falAspectRatioSelection: FalAspectRatioSelectionValue;
  falResolutionSelection: FalResolutionSelectionValue;
  falNumImages: number;
  isLoading: boolean;
  onFalVideoDurationChange: (value: string) => void;
  onKlingVariantChange: (value: string) => void;
  onHappyWanChange?: (patch: Partial<HappyWanSettings>) => void;
  onKlingV4VariantChange: (value: string) => void;
  onKlingV4ResolutionChange: (value: string) => void;
  onKlingV4AspectRatioChange: (value: string) => void;
  onKlingV4DurationChange: (value: string) => void;
  onKlingV45ResolutionChange?: (value: string) => void;
  onKlingV45AspectRatioChange?: (value: string) => void;
  onKlingV45DurationChange?: (value: string) => void;
  onMuseVideo2VariantChange?: (value: string) => void;
  onMuseVideo2ResolutionChange?: (value: string) => void;
  onMuseVideo2AspectRatioChange?: (value: string) => void;
  onMuseVideo2DurationChange?: (value: string) => void;
  onKlingV3DurationChange: (value: string) => void;
  onKlingV3GenerateAudioChange: (value: boolean) => void;
  onKlingV3CfgScaleChange: (value: string) => void;
  onKlingV3MultiPromptEnabledChange: (value: boolean) => void;
  onKlingV3Shot1DurationChange: (value: string) => void;
  onKlingV3Shot2DurationChange: (value: string) => void;
  onKlingO3VariantChange: (value: string) => void;
  onKlingO3DurationChange: (value: string) => void;
  onKlingO3GenerateAudioChange: (value: boolean) => void;
  onKlingO3KeepAudioChange: (value: boolean) => void;
  onKlingV3ControlKeepSoundChange: (value: boolean) => void;
  onKlingV3ControlOrientationChange: (value: string) => void;
  onWanTargetResolutionChange: (value: string) => void;
  onWanCreativityChange: (value: string) => void;
  onWanAnimateVariantChange: (value: string) => void;
  onWanAnimateStepsChange: (value: string) => void;
  onWanAnimateResolutionChange: (value: string) => void;
  onWanAnimateShiftChange: (value: string) => void;
  onWanAnimateQualityChange: (value: string) => void;
  onWanAnimateTurboChange: (value: boolean) => void;
  onLipsyncSyncModeChange: (value: string) => void;
  onHeygenEnableCaptionChange: (value: boolean) => void;
  onHeygenEnableDynamicDurationChange: (value: boolean) => void;
  onHeygenDisableMusicTrackChange: (value: boolean) => void;
  onHeygenEnableSpeechEnhancementChange: (value: boolean) => void;
  onGrokImagineVideoDurationChange: (value: string) => void;
  onGrokImagineVideoResolutionChange: (value: string) => void;
  onGrokImagineVideoAspectRatioChange: (value: string) => void;
  onVeo31VariantChange: (value: string) => void;
  onVeo31DurationChange: (value: string) => void;
  onVeo31ResolutionChange: (value: string) => void;
  onVeo31AspectRatioChange: (value: string) => void;
  onVeo31GenerateAudioChange: (value: boolean) => void;
  onWan27VideoResolutionChange: (value: string) => void;
  onWan27VideoDurationChange: (value: string) => void;
  onWan27VideoAspectRatioChange: (value: string) => void;
  onWan27VideoPromptExpansionChange: (value: boolean) => void;
  onWan27VideoVariantChange: (value: string) => void;
  onWan27VideoAudioSettingChange: (value: string) => void;
  onMiniMaxH3VariantChange: (value: string) => void;
  onMiniMaxH3AspectRatioChange: (value: string) => void;
  onMiniMaxH3DurationChange: (value: string) => void;
  onFlux3VariantChange: (value: string) => void;
  onFlux3AspectRatioChange: (value: string) => void;
  onFlux3ResolutionChange: (value: string) => void;
  onFlux3DurationChange: (value: string) => void;
  onFlux3GenerateAudioChange: (value: boolean) => void;
  onFlux3KeyframeTimingChange: (imageId: string, timestampSeconds: number) => void;
  onSeedance15AspectRatioChange: (value: string) => void;
  onSeedance15ResolutionChange: (value: string) => void;
  onSeedance15DurationChange: (value: string) => void;
  onSeedance15CameraFixedChange: (value: boolean) => void;
  onSeedance15AudioChange: (value: boolean) => void;
  onSeedance2VariantChange: (value: string) => void;
  onSeedance2JimengModelVersionChange: (value: string) => void;
  onSeedance2VolcengineModelChange?: (value: string) => void;
  onSeedance2AspectRatioChange: (value: string) => void;
  onSeedance2ResolutionChange: (value: string) => void;
  onSeedance2DurationChange: (value: string) => void;
  onJimengMultiframeDurationChange?: (value: JimengMultiframeDurationSelectionValue) => void;
  onJimengMultiframeResolutionChange?: (value: JimengMultiframeResolutionSelectionValue) => void;
  onSeedance2GenerateAudioChange: (value: boolean) => void;
  onSeedance2CameraFixedChange: (value: boolean) => void;
  onSeedance2OutputFormatChange?: (value: string) => void;
  onSeedance25VariantChange?: (value: string) => void;
  onSeedance25AspectRatioChange?: (value: string) => void;
  onSeedance25ResolutionChange?: (value: string) => void;
  onSeedance25DurationChange?: (value: string) => void;
  onSeedance25GenerateAudioChange?: (value: boolean) => void;
  onSeedance25DraftChange?: (value: boolean) => void;
  onFlux3ImageAspectRatioChange: (value: string) => void;
  onFlux3ImageResolutionChange: (value: string) => void;
  onRecraftImageSizeChange: (value: string) => void;
  onRecraftBackgroundColorChange: (value: string) => void;
  onRecraftColorChange: (index: number, value: string) => void;
  onRecraftAddColor: () => void;
  onRecraftRemoveColor: () => void;
  onRecraftColorsChange: (values: string[]) => void;
  onNanoBananaWebSearchChange?: (value: string) => void;
  onNanoBananaThinkingLevelChange?: (value: string) => void;
  onNanoBanana3Change?: (next: NanoBanana3Settings) => void;
  onSeedream55BackgroundChange?: (value: string) => void;
  onSeedream55OutputFormatChange?: (value: string) => void;
  onGptImage26QualityChange?: (value: string) => void;
  onGptImage26BackgroundChange?: (value: string) => void;
  onGptImage26ReasoningEffortChange?: (value: string) => void;
  onGptImage26FrameCountChange?: (value: string) => void;
  onGptImage26FrameDurationMsChange?: (value: string) => void;
  onGptImage26OutputFormatChange?: (value: string) => void;
  onGptImage25QualityChange?: (value: string) => void;
  onIdeogram46QualityChange?: (value: string, preserveSourceSize?: boolean) => void;
  onIdeogram46EditPrecisionChange?: (value: string) => void;
  onIdeogram46BackgroundChange?: (value: string) => void;
  onIdeogram46PromptExpansionChange?: (value: string) => void;
  onIdeogram46AnnotationModeChange?: (value: string) => void;
  onIdeogram46ContextWindowChange?: (value: string) => void;
  onIdeogram46ContextWindowBoxChange?: (box: Ideogram46ContextWindowBox) => void;
  onIdeogram46ContextWindowBoxReset?: () => void;
  onGptImage25BackgroundChange?: (value: string) => void;
  onGptImage25VariantChange?: (value: string) => void;
  onTokenHubGptImage25QualityChange?: (value: string) => void;
  onTokenHubGptImage25BackgroundChange?: (value: string) => void;
  onTokenHubGptImage25VariantChange?: (value: string) => void;
  onTokenHubNanoBananaThinkingLevelChange?: (value: string) => void;
  onKrea3VariantChange?: (value: string) => void;
  onKrea3ReasoningLevelChange?: (value: string) => void;
  onGrokImageAspectRatioChange?: (value: string) => void;
  onGrokImageResolutionChange?: (value: string) => void;
  onGrokImageQualityChange?: (value: string) => void;
  onGrokImageOutputFormatChange?: (value: string) => void;
  onGrokImagePassthroughChange?: (value: boolean) => void;
  onGrokImageEnableSafetyCheckerChange?: (value: boolean) => void;
  onFalScaleFactorChange: (value: string) => void;
  onFalCreativityChange: (value: string) => void;
  onFalNoiseScaleChange: (value: string) => void;
  onFalImageSizeChange: (value: string) => void;
  onFalAspectRatioChange: (value: string) => void;
  onFalResolutionChange: (value: string) => void;
  onFalNumImagesChange: (value: number) => void;
  shouldValidateFalOptions: boolean;
  isNumImagesInvalid: boolean;
};

// Map model/provider state into select configs consumed by PromptBar.
export const buildPromptBarModelControls = (
  input: PromptBarControlsInput,
  arkAssetMentions?: readonly VolcengineAssetMention[],
): ReadonlyArray<PromptBarModelControl> | undefined => {
  const {
    apiProvider,
    falModelId,
    falModelMode,
    isVideoMode,
    usingFal,
    isNanoBananaModel,
    isFlux3ImageModel,
    isUpscaleModel,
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
    isSeedance25VideoModel = false,
    isJimengSeedance2VideoModel = false,
    isJimengSeedance25VideoModel = false,
    isJimengMultiframeVideoModel = false,
    falVideoDuration,
    klingVariant,
    klingV3Duration,
    klingV3GenerateAudio,
    klingV3CfgScale,
    klingV3MultiPromptEnabled,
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
    miniMaxH3UsesSourceAspectRatio,
    flux3Variant,
    flux3AspectRatio,
    flux3Resolution,
    flux3Duration,
    flux3GenerateAudio,
    flux3KeyframeTimings,
    flux3KeyframeError,
    seedance15AspectRatio,
    seedance15Resolution,
    seedance15Duration,
    seedance15CameraFixed,
    seedance15Audio,
    seedance2Variant,
    seedance2JimengModelVersion = 'seedance2.0fast',
    seedance2VolcengineModel = 'standard',
    seedance2AspectRatio,
    seedance2Resolution,
    seedance2Duration,
    jimengMultiframeDuration = '3',
    jimengMultiframeResolution = '720p',
    seedance2GenerateAudio,
    seedance2CameraFixed,
    seedance2OutputFormat = 'mp4',
    seedance2HasFirstFrame = false,
    tokenHubSeedanceEnabled = false,
    seedanceArkSettings,
    onSeedanceArkSettingsChange,
    seedance25Variant = 'reference',
    seedance25AspectRatio = 'adaptive',
    seedance25Resolution = '720p',
    seedance25Duration = 'auto',
    seedance25GenerateAudio = true,
    seedance25Draft = false,
    seedance25UsesSourceAspectRatio = false,
    flux3ImageAspectRatio = 'auto',
    flux3ImageResolution = '1k',
    recraftImageSize,
    recraftBackgroundColor,
    recraftColors,
    nanoBananaWebSearch, nanoBananaThinkingLevel, onNanoBananaWebSearchChange, onNanoBananaThinkingLevelChange,
    nanoBanana3, nanoBanana3Prompt, nanoBanana3IsEditing = false, nanoBanana3HasCanvasVideo = false, onNanoBanana3Change,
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
    ideogram46HasMask = false,
    ideogram46SourceDimensions,
    gptImage26IsEditing = false,
    ideogram46IsEditing = false,
    gptImage25Background,
    gptImage25Variant,
    tokenHubGptImage25Quality,
    tokenHubGptImage25Background,
    tokenHubGptImage25Variant,
    tokenHubNanoBananaThinkingLevel,
    krea3Variant, krea3ReasoningLevel, krea3IsEditing = false,
    onKrea3VariantChange = () => undefined, onKrea3ReasoningLevelChange = () => undefined,
    grokImageAspectRatio, grokImageResolution, grokImageQuality, grokImageOutputFormat,
    grokImagePassthrough, grokImageEnableSafetyChecker,
    onGrokImageAspectRatioChange, onGrokImageResolutionChange, onGrokImageQualityChange, onGrokImageOutputFormatChange,
    onGrokImagePassthroughChange, onGrokImageEnableSafetyCheckerChange,
    falScaleFactor,
    falCreativity,
    falNoiseScale,
    falImageSizeSelection,
    falAspectRatioSelection,
    falResolutionSelection,
    falNumImages,
    isLoading,
    onFalVideoDurationChange,
    onKlingVariantChange,
    onKlingV3DurationChange,
    onKlingV3GenerateAudioChange,
    onKlingV3CfgScaleChange,
    onKlingV3MultiPromptEnabledChange,
    onKlingV3Shot1DurationChange,
    onKlingV3Shot2DurationChange,
    onKlingO3VariantChange,
    onKlingO3DurationChange,
    onKlingO3GenerateAudioChange,
    onKlingO3KeepAudioChange,
    onKlingV3ControlKeepSoundChange,
    onKlingV3ControlOrientationChange,
    onWanTargetResolutionChange,
    onWanCreativityChange,
    onWanAnimateVariantChange,
    onWanAnimateStepsChange,
    onWanAnimateResolutionChange,
    onWanAnimateShiftChange,
    onWanAnimateQualityChange,
    onWanAnimateTurboChange,
    onLipsyncSyncModeChange,
    onHeygenEnableCaptionChange,
    onHeygenEnableDynamicDurationChange,
    onHeygenDisableMusicTrackChange,
    onHeygenEnableSpeechEnhancementChange,
    onGrokImagineVideoDurationChange,
    onGrokImagineVideoResolutionChange,
    onGrokImagineVideoAspectRatioChange,
    onVeo31VariantChange,
    onVeo31DurationChange,
    onVeo31ResolutionChange,
    onVeo31AspectRatioChange,
    onVeo31GenerateAudioChange,
    onWan27VideoResolutionChange,
    onWan27VideoDurationChange,
    onWan27VideoAspectRatioChange,
    onWan27VideoPromptExpansionChange,
    onWan27VideoVariantChange,
    onWan27VideoAudioSettingChange,
    onMiniMaxH3VariantChange,
    onMiniMaxH3AspectRatioChange,
    onMiniMaxH3DurationChange,
    onFlux3VariantChange,
    onFlux3AspectRatioChange,
    onFlux3ResolutionChange,
    onFlux3DurationChange,
    onFlux3GenerateAudioChange,
    onFlux3KeyframeTimingChange,
    onSeedance15AspectRatioChange,
    onSeedance15ResolutionChange,
    onSeedance15DurationChange,
    onSeedance15CameraFixedChange,
    onSeedance15AudioChange,
    onSeedance2VariantChange,
    onSeedance2JimengModelVersionChange,
    onSeedance2VolcengineModelChange = () => undefined,
    onSeedance2AspectRatioChange,
    onSeedance2ResolutionChange,
    onSeedance2DurationChange,
    onJimengMultiframeDurationChange,
    onJimengMultiframeResolutionChange,
    onSeedance2GenerateAudioChange,
    onSeedance2CameraFixedChange,
    onSeedance2OutputFormatChange = () => undefined,
    onSeedance25VariantChange = () => undefined,
    onSeedance25AspectRatioChange = () => undefined,
    onSeedance25ResolutionChange = () => undefined,
    onSeedance25DurationChange = () => undefined,
    onSeedance25GenerateAudioChange = () => undefined,
    onSeedance25DraftChange = () => undefined,
    onFlux3ImageAspectRatioChange,
    onFlux3ImageResolutionChange,
    onRecraftImageSizeChange,
    onRecraftBackgroundColorChange,
    onRecraftColorChange,
    onRecraftAddColor,
    onRecraftRemoveColor,
    onRecraftColorsChange,
    onSeedream55BackgroundChange = () => undefined,
    onSeedream55OutputFormatChange = () => undefined,
    onGptImage26QualityChange = () => undefined,
    onGptImage26BackgroundChange = () => undefined,
    onGptImage26ReasoningEffortChange = () => undefined,
    onGptImage26FrameCountChange = () => undefined,
    onGptImage26FrameDurationMsChange = () => undefined,
    onGptImage26OutputFormatChange = () => undefined,
    onGptImage25QualityChange = () => undefined,
    onIdeogram46QualityChange = () => undefined,
    onIdeogram46EditPrecisionChange = () => undefined,
    onIdeogram46BackgroundChange = () => undefined,
    onIdeogram46PromptExpansionChange = () => undefined,
    onIdeogram46AnnotationModeChange = () => undefined,
    onIdeogram46ContextWindowChange = () => undefined,
    onIdeogram46ContextWindowBoxChange = () => undefined,
    onIdeogram46ContextWindowBoxReset,
    onGptImage25BackgroundChange = () => undefined,
    onGptImage25VariantChange = () => undefined,
    onTokenHubGptImage25QualityChange = () => undefined,
    onTokenHubGptImage25BackgroundChange = () => undefined,
    onTokenHubGptImage25VariantChange = () => undefined,
    onTokenHubNanoBananaThinkingLevelChange = () => undefined,
    onFalScaleFactorChange,
    onFalCreativityChange,
    onFalNoiseScaleChange,
    onFalImageSizeChange,
    onFalAspectRatioChange,
    onFalResolutionChange,
    onFalNumImagesChange,
    shouldValidateFalOptions,
    isNumImagesInvalid,
  } = input;

  const controls: PromptBarModelControl[] = [];

  if (usingFal && isVideoMode && isHappyWanVideoModel(input.falModelId) && input.onHappyWanChange) {
    controls.push(...buildHappyWanControls(
      resolveHappyWanSettings(input.happyWan, input.falModelId), input.onHappyWanChange, isLoading,
      getHappyWanProvider(input.falModelId),
    ));
  }

  if (usingFal && isVideoMode && isKlingV45VideoModel(input.falModelId)) {
    controls.push(...buildKlingV45Controls({
      isLoading,
      resolution: input.klingV45Resolution,
      aspectRatio: input.klingV45AspectRatio,
      duration: input.klingV45Duration,
      usesSourceAspectRatio: input.klingV45UsesSourceAspectRatio,
      onResolutionChange: input.onKlingV45ResolutionChange ?? (() => undefined),
      onAspectRatioChange: input.onKlingV45AspectRatioChange ?? (() => undefined),
      onDurationChange: input.onKlingV45DurationChange ?? (() => undefined),
    }));
  }

  if (usingFal && isVideoMode && isMuseVideo2Model(input.falModelId)) {
    controls.push(...buildMuseVideo2Controls({
      isLoading,
      variant: input.museVideo2Variant,
      resolution: input.museVideo2Resolution,
      aspectRatio: input.museVideo2AspectRatio,
      duration: input.museVideo2Duration,
      onVariantChange: input.onMuseVideo2VariantChange ?? (() => undefined),
      onResolutionChange: input.onMuseVideo2ResolutionChange ?? (() => undefined),
      onAspectRatioChange: input.onMuseVideo2AspectRatioChange ?? (() => undefined),
      onDurationChange: input.onMuseVideo2DurationChange ?? (() => undefined),
    }));
  }

  if (usingFal && isVideoMode && isKlingV4VideoModel(input.falModelId)) {
    controls.push(...buildKlingV4Controls({
      isLoading,
      variant: input.klingV4Variant,
      resolution: input.klingV4Resolution,
      aspectRatio: input.klingV4AspectRatio,
      duration: input.klingV4Duration,
      onVariantChange: input.onKlingV4VariantChange,
      onResolutionChange: input.onKlingV4ResolutionChange,
      onAspectRatioChange: input.onKlingV4AspectRatioChange,
      onDurationChange: input.onKlingV4DurationChange,
    }));
  }

  if (isKlingVideoModel) {
    controls.push({
      id: 'kling-variant-select',
      ariaLabel: 'Select Kling 2.5 Turbo variant',
      options: [
        ...[{ value: 'standard', label: 'Standard' }],
        ...[{ value: 'pro', label: 'Pro (FFLF)' }],
      ],
      value: klingVariant,
      onChange: onKlingVariantChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'kling-video-duration-select',
      ariaLabel: 'Select Kling 2.5 Turbo duration',
      options: [
        { value: '5', label: '5s' },
        { value: '10', label: '10s' },
      ],
      value: falVideoDuration === '10' ? '10' : '5',
      onChange: onFalVideoDurationChange,
      disabled: isLoading,
    });
  }

  if (isKlingV3VideoModel) {
    controls.push(...buildKlingV3PromptBarControls({
      klingV3Duration,
      klingV3GenerateAudio,
      klingV3CfgScale,
      klingV3MultiPromptEnabled,
      klingV3Shot1Duration,
      klingV3Shot2Duration,
      isLoading,
      onKlingV3DurationChange: value => onKlingV3DurationChange(value),
      onKlingV3GenerateAudioChange,
      onKlingV3CfgScaleChange: value => onKlingV3CfgScaleChange(value),
      onKlingV3MultiPromptEnabledChange,
      onKlingV3Shot1DurationChange: value => onKlingV3Shot1DurationChange(value),
      onKlingV3Shot2DurationChange: value => onKlingV3Shot2DurationChange(value),
    }));
  }

  if (isKlingO3VideoModel) {
    controls.push({
      id: 'kling-o3-variant-select',
      ariaLabel: 'Select Kling O3 Video variant',
      options: KLING_O3_VARIANT_OPTIONS.map(option => ({
        value: option.value,
        label: option.label,
        disabled: option.disabled,
      })),
      value: klingO3Variant,
      onChange: onKlingO3VariantChange,
      disabled: isLoading,
    });

    if (klingO3Variant === 'reference') {
      controls.push({
        id: 'kling-o3-video-duration-select',
        ariaLabel: 'Select Kling O3 duration',
        options: KLING_V3_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
        value: klingO3Duration,
        onChange: onKlingO3DurationChange,
        disabled: isLoading,
      });

      controls.push({
        id: 'kling-o3-audio-select',
        ariaLabel: 'Toggle Kling O3 audio generation',
        options: KLING_V3_AUDIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
        value: klingO3GenerateAudio ? 'true' : 'false',
        onChange: (value: string) => onKlingO3GenerateAudioChange(value === 'true'),
        disabled: isLoading,
      });

      controls.push({
        id: 'kling-o3-aspect-ratio-select',
        prefixLabel: 'Aspect Ratio',
        ariaLabel: 'Select Kling O3 aspect ratio',
        options: KLING_O3_ASPECT_RATIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
        value: falAspectRatioSelection === '9:16' || falAspectRatioSelection === '1:1' ? falAspectRatioSelection : '16:9',
        onChange: onFalAspectRatioChange,
        disabled: isLoading,
      });
    }

    if (klingO3Variant === 'edit') {
      controls.push({
        id: 'kling-o3-keep-audio',
        ariaLabel: 'Keep original audio',
        options: [
          { value: 'off', label: 'Mute' },
          { value: 'on', label: 'Keep Audio' },
        ],
        value: klingO3KeepAudio ? 'on' : 'off',
        onChange: (value: string) => onKlingO3KeepAudioChange(value === 'on'),
        disabled: isLoading,
      });
    }
  }

  if (isKlingV3ControlVideoModel) {
    controls.push({
      id: 'kling-v3-control-keep-sound',
      prefixLabel: 'Sound',
      ariaLabel: 'Keep original sound',
      options: KLING_V3_CONTROL_SOUND_OPTIONS.map(option => ({
        value: option.value,
        label: option.label,
      })),
      value: klingV3ControlKeepSound ? 'true' : 'false',
      onChange: (value: string) => onKlingV3ControlKeepSoundChange(value === 'true'),
      disabled: isLoading,
    });

    controls.push({
      id: 'kling-v3-control-orientation',
      prefixLabel: 'Orientation',
      ariaLabel: 'Select Kling 3.0 Control orientation',
      options: KLING_V3_CONTROL_ORIENTATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: klingV3ControlOrientation,
      onChange: onKlingV3ControlOrientationChange,
      disabled: isLoading,
    });
  }

  if (isWanAnimateVideoModel) {
    controls.push({
      id: 'wan-animate-variant-select',
      ariaLabel: 'Select Wan Animate variant',
      options: WAN_ANIMATE_VARIANT_OPTIONS.map(option => ({
        value: option.value,
        label: option.label,
        disabled: option.disabled,
      })),
      value: wanAnimateVariant,
      onChange: onWanAnimateVariantChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan-animate-steps-select',
      prefixLabel: 'Steps',
      hideSelectedValue: true,
      ariaLabel: 'Select Wan Animate steps',
      options: WAN_ANIMATE_STEPS_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: wanAnimateSteps,
      onChange: onWanAnimateStepsChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan-animate-resolution-select',
      prefixLabel: 'Resolution',
      hideSelectedValue: true,
      ariaLabel: 'Select Wan Animate resolution',
      options: WAN_ANIMATE_RESOLUTION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: wanAnimateResolution,
      onChange: onWanAnimateResolutionChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan-animate-shift-select',
      prefixLabel: 'Shift',
      hideSelectedValue: true,
      ariaLabel: 'Select Wan Animate shift',
      options: WAN_ANIMATE_SHIFT_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: wanAnimateShift,
      onChange: onWanAnimateShiftChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan-animate-quality-select',
      prefixLabel: 'Quality',
      hideSelectedValue: true,
      ariaLabel: 'Select Wan Animate quality',
      options: WAN_ANIMATE_QUALITY_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: wanAnimateQuality,
      onChange: onWanAnimateQualityChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan-animate-turbo-select',
      prefixLabel: 'Turbo',
      hideSelectedValue: true,
      ariaLabel: 'Toggle Wan Animate turbo',
      options: [
        { value: 'off', label: 'OFF' },
        { value: 'on', label: 'ON' },
      ],
      value: wanAnimateUseTurbo ? 'on' : 'off',
      onChange: (value: string) => onWanAnimateTurboChange(value === 'on'),
      disabled: isLoading,
    });
  }

  if (isLipsyncVideoModel) {
    controls.push({
      id: 'lipsync-sync-mode-select',
      prefixLabel: 'Sync',
      hideSelectedValue: true,
      ariaLabel: 'Select lip sync mode',
      options: LIPSYNC_SYNC_MODE_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: lipsyncSyncMode,
      onChange: onLipsyncSyncModeChange,
      disabled: isLoading,
    });
  }

  if (isHeygenV3LipsyncVideoModel) {
    controls.push({
      id: 'heygen-caption-select',
      prefixLabel: 'Captions',
      ariaLabel: 'Toggle HeyGen captions',
      options: HEYGEN_CAPTION_OPTIONS.map(option => ({ value: option.value, label: option.label, tooltip: option.tooltip })),
      value: heygenEnableCaption ? 'true' : 'false',
      onChange: (value: string) => onHeygenEnableCaptionChange(value === 'true'),
      disabled: isLoading,
      tooltip: heygenEnableCaption ? HEYGEN_CAPTION_OPTIONS[1].tooltip : HEYGEN_CAPTION_OPTIONS[0].tooltip,
    });

    controls.push({
      id: 'heygen-dynamic-duration-select',
      prefixLabel: 'Duration',
      ariaLabel: 'Toggle HeyGen dynamic duration',
      options: HEYGEN_DYNAMIC_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label, tooltip: option.tooltip })),
      value: heygenEnableDynamicDuration ? 'true' : 'false',
      onChange: (value: string) => onHeygenEnableDynamicDurationChange(value === 'true'),
      disabled: isLoading,
      tooltip: heygenEnableDynamicDuration ? HEYGEN_DYNAMIC_DURATION_OPTIONS[0].tooltip : HEYGEN_DYNAMIC_DURATION_OPTIONS[1].tooltip,
    });

    controls.push({
      id: 'heygen-music-track-select',
      prefixLabel: 'Music',
      ariaLabel: 'Toggle HeyGen music removal',
      options: HEYGEN_MUSIC_TRACK_OPTIONS.map(option => ({ value: option.value, label: option.label, tooltip: option.tooltip })),
      value: heygenDisableMusicTrack ? 'true' : 'false',
      onChange: (value: string) => onHeygenDisableMusicTrackChange(value === 'true'),
      disabled: isLoading,
      tooltip: heygenDisableMusicTrack ? HEYGEN_MUSIC_TRACK_OPTIONS[1].tooltip : HEYGEN_MUSIC_TRACK_OPTIONS[0].tooltip,
    });

    controls.push({
      id: 'heygen-speech-enhancement-select',
      prefixLabel: 'Speech',
      ariaLabel: 'Toggle HeyGen speech enhancement',
      options: HEYGEN_SPEECH_ENHANCEMENT_OPTIONS.map(option => ({ value: option.value, label: option.label, tooltip: option.tooltip })),
      value: heygenEnableSpeechEnhancement ? 'true' : 'false',
      onChange: (value: string) => onHeygenEnableSpeechEnhancementChange(value === 'true'),
      disabled: isLoading,
      tooltip: heygenEnableSpeechEnhancement ? HEYGEN_SPEECH_ENHANCEMENT_OPTIONS[1].tooltip : HEYGEN_SPEECH_ENHANCEMENT_OPTIONS[0].tooltip,
    });
  }

  if (isGrokImagineVideoModel) {
    controls.push({
      id: 'grok-imagine-video-duration-select',
      prefixLabel: 'Duration',
      ariaLabel: 'Select Grok Imagine Video duration',
      options: GROK_IMAGINE_VIDEO_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: grokImagineVideoDuration,
      onChange: onGrokImagineVideoDurationChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'grok-imagine-video-resolution-select',
      prefixLabel: 'Resolution',
      ariaLabel: 'Select Grok Imagine Video resolution',
      options: GROK_IMAGINE_VIDEO_RESOLUTION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: grokImagineVideoResolution,
      onChange: onGrokImagineVideoResolutionChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'grok-imagine-video-aspect-ratio-select',
      prefixLabel: 'AR',
      ariaLabel: 'Select Grok Imagine Video aspect ratio',
      options: GROK_IMAGINE_VIDEO_ASPECT_RATIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: grokImagineVideoAspectRatio,
      onChange: onGrokImagineVideoAspectRatioChange,
      disabled: isLoading,
    });
  }

  if (isVeo31VideoModel) {
    const durationOptions = veo31Variant === 'extend' ? VEO31_EXTEND_DURATION_OPTIONS : VEO31_DURATION_OPTIONS;
    const resolutionOptions = veo31Variant === 'extend' ? VEO31_EXTEND_RESOLUTION_OPTIONS : VEO31_RESOLUTION_OPTIONS;

    controls.push({
      id: 'veo31-variant-select',
      ariaLabel: 'Select Veo 3.1 variant',
      options: VEO31_VARIANT_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: veo31Variant,
      onChange: onVeo31VariantChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'veo31-duration-select',
      ariaLabel: 'Select Veo 3.1 duration',
      options: durationOptions.map(option => ({ value: option.value, label: option.label })),
      value: veo31Duration,
      onChange: onVeo31DurationChange,
      disabled: isLoading || (veo31Variant === 'extend' && durationOptions.length === 1),
    });

    controls.push({
      id: 'veo31-resolution-select',
      prefixLabel: 'Resolution',
      ariaLabel: 'Select Veo 3.1 resolution',
      options: resolutionOptions.map(option => ({ value: option.value, label: option.label })),
      value: veo31Resolution,
      onChange: onVeo31ResolutionChange,
      disabled: isLoading || (veo31Variant === 'extend' && resolutionOptions.length === 1),
    });

    controls.push({
      id: 'veo31-audio-select',
      prefixLabel: 'Audio',
      ariaLabel: 'Toggle Veo 3.1 audio generation',
      options: VEO31_AUDIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: veo31GenerateAudio ? 'on' : 'off',
      onChange: (value: string) => onVeo31GenerateAudioChange(value === 'on'),
      disabled: isLoading,
    });

    controls.push({
      id: 'veo31-aspect-ratio-select',
      prefixLabel: 'AR',
      ariaLabel: 'Select Veo 3.1 aspect ratio',
      options: VEO31_ASPECT_RATIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: veo31AspectRatio,
      onChange: onVeo31AspectRatioChange,
      disabled: isLoading,
    });
  }

  if (isWan27VideoModel) {
    const wan27VariantValue = wan27VideoVariant === 'reference'
      ? 'reference'
      : wan27VideoVariant === 'edit'
        ? 'edit'
        : 'smart';
    const isWan27ReferenceMode = wan27VariantValue === 'reference';
    const isWan27EditMode = wan27VariantValue === 'edit';
    const wan27DurationOptions = isWan27ReferenceMode
      ? WAN_27_VIDEO_REFERENCE_DURATION_OPTIONS
      : isWan27EditMode
        ? WAN_27_VIDEO_EDIT_DURATION_OPTIONS
        : WAN_27_VIDEO_DURATION_OPTIONS;
    const wan27AspectRatioOptions = isWan27EditMode
      ? WAN_27_VIDEO_EDIT_ASPECT_RATIO_OPTIONS
      : WAN_27_VIDEO_ASPECT_RATIO_OPTIONS;

    controls.push({
      id: 'wan27-video-variant-select',
      prefixLabel: 'Variant',
      ariaLabel: 'Select Wan 2.7 variant',
      options: WAN_27_VIDEO_VARIANT_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: wan27VariantValue,
      onChange: onWan27VideoVariantChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan27-video-aspect-ratio-select',
      prefixLabel: 'AR',
      ariaLabel: 'Select Wan 2.7 aspect ratio',
      options: wan27AspectRatioOptions.map(option => ({ value: option.value, label: option.label })),
      value: wan27VideoAspectRatio,
      onChange: onWan27VideoAspectRatioChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan27-video-resolution-select',
      ariaLabel: 'Select Wan 2.7 resolution',
      options: WAN_27_VIDEO_RESOLUTION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: wan27VideoResolution,
      onChange: onWan27VideoResolutionChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan27-video-duration-select',
      ariaLabel: 'Select Wan 2.7 duration',
      options: wan27DurationOptions.map(option => ({ value: option.value, label: option.label })),
      value: wan27VideoDuration,
      onChange: onWan27VideoDurationChange,
      disabled: isLoading,
    });

    if (isWan27EditMode) {
      controls.push({
        id: 'wan27-video-audio-setting-select',
        prefixLabel: 'Audio',
        ariaLabel: 'Select Wan 2.7 edit audio handling',
        options: WAN_27_VIDEO_AUDIO_SETTING_OPTIONS.map(option => ({ value: option.value, label: option.label })),
        value: wan27VideoAudioSetting,
        onChange: onWan27VideoAudioSettingChange,
        disabled: isLoading,
      });
    }

    if (!isWan27ReferenceMode && !isWan27EditMode) {
      controls.push({
        id: 'wan27-video-prompt-expansion-select',
        prefixLabel: 'Prompt+',
        ariaLabel: 'Toggle Wan 2.7 prompt expansion',
        options: WAN_27_VIDEO_PROMPT_EXPANSION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
        value: wan27VideoPromptExpansion ? 'true' : 'false',
        onChange: (value: string) => onWan27VideoPromptExpansionChange(value === 'true'),
        disabled: isLoading,
      });
    }
  }

  if (isSeedance15VideoModel) {
    controls.push({
      id: 'seedance15-aspect-ratio-select',
      prefixLabel: 'AR',
      ariaLabel: 'Select Seedance 1.5 aspect ratio',
      options: SEEDANCE15_ASPECT_RATIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: seedance15AspectRatio,
      onChange: onSeedance15AspectRatioChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'seedance15-duration-select',
      ariaLabel: 'Select Seedance 1.5 duration',
      options: SEEDANCE15_DURATION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: seedance15Duration,
      onChange: onSeedance15DurationChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'seedance15-resolution-select',
      prefixLabel: 'Resolution',
      ariaLabel: 'Select Seedance 1.5 resolution',
      options: SEEDANCE15_RESOLUTION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: seedance15Resolution,
      onChange: onSeedance15ResolutionChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'seedance15-camera-fixed-select',
      prefixLabel: 'Camera Fixed',
      ariaLabel: 'Toggle Seedance 1.5 camera fixed',
      options: SEEDANCE15_CAMERA_FIXED_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: seedance15CameraFixed ? 'true' : 'false',
      onChange: (value: string) => onSeedance15CameraFixedChange(value === 'true'),
      disabled: isLoading,
    });

    controls.push({
      id: 'seedance15-audio-select',
      prefixLabel: 'Audio',
      ariaLabel: 'Toggle Seedance 1.5 audio generation',
      options: SEEDANCE15_AUDIO_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: seedance15Audio ? 'true' : 'false',
      onChange: (value: string) => onSeedance15AudioChange(value === 'true'),
      disabled: isLoading,
    });
  }

  if (isMiniMaxH3VideoModel) {
    controls.push(...buildMiniMaxH3PromptBarControls({
      variant: miniMaxH3Variant,
      aspectRatio: miniMaxH3AspectRatio,
      duration: miniMaxH3Duration,
      usesSourceAspectRatio: miniMaxH3UsesSourceAspectRatio,
      isLoading,
      onVariantChange: onMiniMaxH3VariantChange,
      onAspectRatioChange: onMiniMaxH3AspectRatioChange,
      onDurationChange: onMiniMaxH3DurationChange,
    }));
  }

  if (isFlux3VideoModel) {
    controls.push(...buildFlux3PromptBarControls({
      variant: flux3Variant,
      aspectRatio: flux3AspectRatio,
      resolution: flux3Resolution,
      duration: flux3Duration,
      generateAudio: flux3GenerateAudio,
      keyframeTimings: flux3KeyframeTimings,
      keyframeError: flux3KeyframeError,
      isLoading,
      onVariantChange: value => onFlux3VariantChange(value),
      onAspectRatioChange: value => onFlux3AspectRatioChange(value),
      onResolutionChange: value => onFlux3ResolutionChange(value),
      onDurationChange: value => onFlux3DurationChange(value),
      onGenerateAudioChange: onFlux3GenerateAudioChange,
      onKeyframeTimingChange: onFlux3KeyframeTimingChange,
    }));
  }

  if (isSeedance2VideoModel) {
    controls.push(...buildSeedance2PromptBarControls({
      seedance2Variant,
      seedance2JimengModelVersion,
      seedance2VolcengineModel,
      seedance2AspectRatio,
      seedance2Resolution,
      seedance2Duration,
      seedance2GenerateAudio,
      seedance2CameraFixed,
      seedance2OutputFormat,
      seedance2HasFirstFrame,
      seedanceArkSettings,
      arkAssetMentions,
      onSeedanceArkSettingsChange,
      showJimengModelVersion: isJimengSeedance2VideoModel,
      showVolcengineModelPicker: !isFalSeedance2VideoModel && !isJimengSeedance2VideoModel,
      tokenHubSeedanceEnabled,
      showAudio: !isJimengSeedance2VideoModel,
      allowFullResolution: isFalSeedance2VideoModel,
      isLoading,
      onSeedance2VariantChange: value => onSeedance2VariantChange(value),
      onSeedance2JimengModelVersionChange: value => onSeedance2JimengModelVersionChange(value),
      onSeedance2VolcengineModelChange: value => onSeedance2VolcengineModelChange(value),
      onSeedance2AspectRatioChange: value => onSeedance2AspectRatioChange(value),
      onSeedance2ResolutionChange: value => onSeedance2ResolutionChange(value),
      onSeedance2DurationChange: value => onSeedance2DurationChange(value),
      onSeedance2GenerateAudioChange,
      onSeedance2CameraFixedChange,
      onSeedance2OutputFormatChange: value => onSeedance2OutputFormatChange(value),
    }));
  }

  if (isSeedance25VideoModel) {
    controls.push(...buildSeedance25PromptBarControls({
      variant: seedance25Variant,
      aspectRatio: seedance25AspectRatio,
      resolution: seedance25Resolution,
      duration: seedance25Duration,
      generateAudio: seedance25GenerateAudio,
      draft: seedance25Draft,
      showAudio: !isJimengSeedance25VideoModel,
      showDraft: !isJimengSeedance25VideoModel,
      showAdaptiveAspectRatio: !isJimengSeedance25VideoModel,
      showAutoDuration: !isJimengSeedance25VideoModel,
      showHighResolutions: !isJimengSeedance25VideoModel,
      usesSourceAspectRatio: seedance25UsesSourceAspectRatio,
      isLoading,
      onVariantChange: value => onSeedance25VariantChange(value),
      onAspectRatioChange: value => onSeedance25AspectRatioChange(value),
      onResolutionChange: value => onSeedance25ResolutionChange(value),
      onDurationChange: value => onSeedance25DurationChange(value),
      onGenerateAudioChange: onSeedance25GenerateAudioChange,
      onDraftChange: onSeedance25DraftChange,
    }));
  }

  if (isJimengMultiframeVideoModel) {
    controls.push(buildSeedancePickerControl({
      id: 'jimeng-multiframe-duration-select',
      ariaLabel: 'Select Jimeng Multi-frame duration',
      options: JIMENG_MULTIFRAME_DURATION_OPTIONS.map(option => ({ ...option })),
      value: jimengMultiframeDuration,
      onChange: value => onJimengMultiframeDurationChange?.(value as JimengMultiframeDurationSelectionValue),
      isLoading,
    }), buildSeedancePickerControl({
      id: 'jimeng-multiframe-resolution-select',
      prefixLabel: 'Resolution',
      ariaLabel: 'Select Jimeng Multi-frame resolution',
      options: [{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }],
      value: jimengMultiframeResolution,
      onChange: value => onJimengMultiframeResolutionChange?.(value as JimengMultiframeResolutionSelectionValue),
      isLoading,
    }));
  }

  const shouldShowWanControls = isVideoMode && falModelId === WAN_VISION_ENHANCER_MODEL_ID;
  if (shouldShowWanControls) {
    controls.push({
      id: 'wan-target-resolution-select',
      ariaLabel: 'Select Wan Vision Enhancer resolution',
      options: WAN_TARGET_RESOLUTION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: wanTargetResolution,
      onChange: onWanTargetResolutionChange,
      disabled: isLoading,
    });

    controls.push({
      id: 'wan-creativity-select',
      ariaLabel: 'Select Wan Vision Enhancer creativity',
      options: WAN_CREATIVITY_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: `${wanCreativity}`,
      onChange: onWanCreativityChange,
      disabled: isLoading,
    });
  }

  if (!isVideoMode && usingFal && isUpscaleModel) {
    controls.push({
      id: 'fal-scale-factor-select',
      ariaLabel: 'Select scale factor',
      options: FAL_CRYSTAL_SCALE_FACTOR_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: `${falScaleFactor}`,
      onChange: onFalScaleFactorChange,
      disabled: isLoading,
    });

    if (falModelId === 'clarityai/crystal-upscaler') {
      controls.push({
        id: 'fal-creativity-select',
        ariaLabel: 'Select Crystal Upscaler creativity',
        options: FAL_CRYSTAL_CREATIVITY_OPTIONS.map(option => ({ value: option.value, label: option.label })),
        value: falCreativity.toFixed(1),
        onChange: onFalCreativityChange,
        disabled: isLoading,
      });
    }
  }

  if (!isVideoMode && usingFal && falModelId === 'fal-ai/seedvr/upscale/image') {
    controls.push({
      id: 'fal-noise-scale-select',
      ariaLabel: 'Select SeedVR2 noise scale',
      options: FAL_SEEDVR_NOISE_SCALE_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: falNoiseScale.toFixed(1),
      onChange: onFalNoiseScaleChange,
      disabled: isLoading,
    });
  }

  if (!isVideoMode && usingFal && isFlux3ImageModel) {
    controls.push({
      id: 'flux3-image-aspect-ratio-select',
      prefixLabel: { key: 'model.label.aspectShort' },
      ariaLabel: { key: 'model.access.flux31ImageAspectRatio' },
      options: FLUX3_IMAGE_ASPECT_RATIO_OPTIONS.map(option => ({ value: option.value, label: option.label, ...(option.value === 'auto' ? { labelKey: 'picker.auto' as const } : {}) })),
      value: flux3ImageAspectRatio,
      onChange: (value: string) => {
        if (isFlux3ImageAspectRatio(value)) onFlux3ImageAspectRatioChange(value);
      },
      disabled: isLoading,
    });
    controls.push({
      id: 'flux3-image-resolution-select',
      prefixLabel: { key: 'model.label.resolution' },
      ariaLabel: { key: 'model.access.flux31ImageResolution' },
      options: FLUX3_IMAGE_RESOLUTION_OPTIONS.map(option => ({ value: option.value, label: option.label })),
      value: flux3ImageResolution,
      onChange: (value: string) => {
        if (isFlux3ImageResolution(value)) onFlux3ImageResolutionChange(value);
      },
      disabled: isLoading,
    });
  }

  if (!isVideoMode && usingFal && isRecraftV4ProModel(falModelId)) {
    controls.push(...buildRecraftControls({
      isLoading, imageSize: recraftImageSize, backgroundColor: recraftBackgroundColor, colors: recraftColors,
      onImageSizeChange: onRecraftImageSizeChange, onBackgroundColorChange: onRecraftBackgroundColorChange,
      onColorChange: onRecraftColorChange, onAddColor: onRecraftAddColor, onRemoveColor: onRecraftRemoveColor,
      onColorsChange: onRecraftColorsChange,
    }));
  }

  const isGrokImagineModel = !isVideoMode && falModelId === GROK_IMAGINE_IMAGE_MODEL_ID; // Grok text-to-image model.
  if (usingFal && isGrokImagineModel) {
    controls.push(...buildGrokImageControls({
      isLoading, aspectRatio: grokImageAspectRatio, resolution: grokImageResolution, quality: grokImageQuality,
      outputFormat: grokImageOutputFormat, imagePassthrough: grokImagePassthrough,
      enableSafetyChecker: grokImageEnableSafetyChecker, numImages: falNumImages,
      onAspectRatioChange: onGrokImageAspectRatioChange ?? (() => {}),
      onResolutionChange: onGrokImageResolutionChange ?? (() => {}),
      onQualityChange: onGrokImageQualityChange ?? (() => {}),
      onOutputFormatChange: onGrokImageOutputFormatChange ?? (() => {}),
      onImagePassthroughChange: onGrokImagePassthroughChange ?? (() => {}),
      onEnableSafetyCheckerChange: onGrokImageEnableSafetyCheckerChange ?? (() => {}),
      onNumImagesChange: onFalNumImagesChange,
    }));
  }

  const seedream55Provider = !isVideoMode ? getSeedream55ModelProvider(falModelId) : undefined;
  const isFalSeedream55 = seedream55Provider === 'fal';
  const isJimengSeedream55 = seedream55Provider === 'jimeng';
  if (usingFal && seedream55Provider) {
    controls.push(...buildSeedream55Controls({
      modelId: falModelId,
      isLoading,
      seedream55Background,
      seedream55OutputFormat,
      imageSizeSelection: falImageSizeSelection === 'placeholder' ? undefined : falImageSizeSelection,
      onSizeChange: onFalImageSizeChange,
      onBackgroundChange: onSeedream55BackgroundChange,
      onOutputFormatChange: onSeedream55OutputFormatChange,
    }));
    if (isJimengSeedream55) {
      const ratios = ['default', ...SEEDREAM_55_JIMENG_CANVAS_ASPECT_RATIOS];
      controls.push({
        id: 'jimeng-seedream-55-aspect-ratio-select',
        prefixLabel: 'Aspect',
        ariaLabel: 'Select Seedream 5.5 aspect ratio',
        options: ratios.map(value => ({ value, label: value === 'default' ? 'Auto' : value })),
        value: ratios.includes(falAspectRatioSelection) ? falAspectRatioSelection : 'default',
        onChange: onFalAspectRatioChange,
        disabled: isLoading,
      });
    }
  }

  const isGptImage26 = !isVideoMode && isGptImage26Model(falModelId);
  const gptImage26SvgOutput = isGptImage26 && !gptImage26IsEditing && gptImage26OutputFormat === 'svg';
  if (apiProvider === 'fal' && isGptImage26) {
    controls.push(...buildGptImage26Controls({
      isLoading, isEditing: gptImage26IsEditing, quality: gptImage26Quality, background: gptImage26Background,
      frameCount: gptImage26FrameCount, onFrameCountChange: onGptImage26FrameCountChange,
      frameDurationMs: gptImage26FrameDurationMs, onFrameDurationMsChange: onGptImage26FrameDurationMsChange,
      reasoningEffort: gptImage26ReasoningEffort, outputFormat: gptImage26OutputFormat,
      imageSizeSelection: falImageSizeSelection, onSizeChange: onFalImageSizeChange,
      onQualityChange: onGptImage26QualityChange, onBackgroundChange: onGptImage26BackgroundChange,
      onReasoningEffortChange: onGptImage26ReasoningEffortChange, onOutputFormatChange: onGptImage26OutputFormatChange,
    }));
  }
  const isGptImage25 = !isVideoMode && isGptImage25Model(falModelId);
  const isTokenHubGptImage25 = !isVideoMode && isTokenHubGptImage25Model(falModelId);
  const isIdeogram46 = !isVideoMode && isIdeogram46Model(falModelId);
  if (apiProvider === 'fal' && !isVideoMode && isKrea3Model(falModelId)) {
    controls.push(...buildKrea3Controls({
      isLoading, isEditing: krea3IsEditing, variant: krea3Variant, reasoningLevel: krea3ReasoningLevel,
      imageSizeSelection: falImageSizeSelection, onSizeChange: onFalImageSizeChange,
      onVariantChange: onKrea3VariantChange, onReasoningLevelChange: onKrea3ReasoningLevelChange,
    }));
  }
  if (apiProvider === 'fal' && isIdeogram46) {
    controls.push(...buildIdeogram46Controls({
      isEditing: ideogram46IsEditing,
      isLoading,
      hasMask: ideogram46HasMask,
      sourceDimensions: ideogram46SourceDimensions,
      quality: ideogram46Quality,
      editPrecision: ideogram46EditPrecision,
      background: ideogram46Background,
      promptExpansion: ideogram46PromptExpansion,
      annotationMode: ideogram46AnnotationMode,
      contextWindow: ideogram46ContextWindow,
      contextWindowBox: ideogram46ContextWindowBox,
      imageSizeSelection: falImageSizeSelection,
      onSizeChange: onFalImageSizeChange,
      onQualityChange: onIdeogram46QualityChange,
      onEditPrecisionChange: onIdeogram46EditPrecisionChange,
      onBackgroundChange: onIdeogram46BackgroundChange,
      onPromptExpansionChange: onIdeogram46PromptExpansionChange,
      onAnnotationModeChange: onIdeogram46AnnotationModeChange,
      onContextWindowChange: onIdeogram46ContextWindowChange,
      onContextWindowBoxChange: onIdeogram46ContextWindowBoxChange,
      onContextWindowBoxReset: onIdeogram46ContextWindowBoxReset,
    }));
  }
  if (apiProvider === 'fal' && isGptImage25) {
    controls.push(...buildGptImage25Controls({
      isLoading, quality: gptImage25Quality, variant: gptImage25Variant, background: gptImage25Background,
      imageSizeSelection: falImageSizeSelection, onSizeChange: onFalImageSizeChange,
      onQualityChange: onGptImage25QualityChange, onVariantChange: onGptImage25VariantChange,
      onBackgroundChange: onGptImage25BackgroundChange,
    }));
  }
  if (apiProvider === 'fal' && isTokenHubGptImage25) {
    controls.push(...buildTokenHubGptImage25Controls({
      isLoading, quality: tokenHubGptImage25Quality, variant: tokenHubGptImage25Variant, background: tokenHubGptImage25Background,
      imageSizeSelection: falImageSizeSelection, onSizeChange: onFalImageSizeChange,
      onQualityChange: onTokenHubGptImage25QualityChange, onVariantChange: onTokenHubGptImage25VariantChange,
      onBackgroundChange: onTokenHubGptImage25BackgroundChange,
    }));
  }
  const showTokenHubNanoBananaControls = apiProvider === 'fal' && !isVideoMode && isTokenHubNanoBananaModel(falModelId);
  if (showTokenHubNanoBananaControls) {
    controls.push(...buildTokenHubNanoBananaControls({
      isLoading, aspectRatioSelection: falAspectRatioSelection, resolution: falResolutionSelection,
      thinkingLevel: tokenHubNanoBananaThinkingLevel,
      onAspectRatioChange: onFalAspectRatioChange, onResolutionChange: onFalResolutionChange,
      onThinkingLevelChange: onTokenHubNanoBananaThinkingLevelChange,
    }));
  }

  if (apiProvider === 'fal' && isNanoBananaModel) controls.push(...buildNanoBananaControls({
    modelId: falModelId, isLoading, aspectRatioSelection: falAspectRatioSelection, resolution: falResolutionSelection,
    webSearch: nanoBananaWebSearch, thinkingLevel: nanoBananaThinkingLevel,
    onAspectRatioChange: onFalAspectRatioChange, onResolutionChange: onFalResolutionChange,
    onWebSearchChange: onNanoBananaWebSearchChange ?? (() => {}),
    onThinkingLevelChange: onNanoBananaThinkingLevelChange ?? (() => {}),
  }));

  const isNanoBanana3 = !isVideoMode && isNanoBanana3Model(falModelId);
  const nanoBanana3Mode = nanoBanana3?.mode ?? NANO_BANANA_3_DEFAULTS.mode;
  if (apiProvider === 'fal' && isNanoBanana3) {
    controls.push(...buildNanoBanana3Controls({
      settings: nanoBanana3 ?? NANO_BANANA_3_DEFAULTS,
      prompt: nanoBanana3Prompt,
      isEditing: nanoBanana3IsEditing,
      hasCanvasVideo: nanoBanana3HasCanvasVideo,
      isLoading,
      onSettingsChange: onNanoBanana3Change ?? (() => {}),
    }));
  }

  if (isNanoBananaModel && apiProvider !== 'fal' && !isVideoMode) {
    const aspectRatioOptions = getNanoBananaAspectRatioOptionsForProvider(falModelId, apiProvider);
    controls.push({
      id: 'fal-aspect-ratio-select',
      ariaLabel: { key: 'picker.aspectRatio' },
      options: aspectRatioOptions,
      value: falAspectRatioSelection,
      onChange: onFalAspectRatioChange,
      disabled: isLoading,
    });
  }

  const shouldShowNumImagesControl = apiProvider === 'fal'
    && !isVideoMode
    && (isNanoBananaModel || (isNanoBanana3 && nanoBanana3Mode === 'create') || showTokenHubNanoBananaControls || isGptImage25 || isTokenHubGptImage25 || isGptImage26 || isIdeogram46 || isFalSeedream55 || isJimengSeedream55);
  if (shouldShowNumImagesControl) {
    const falNumImageMax = getFalNumImageMaxForModel(falModelId); // Match validation text to model limits.
    const falNumImageOptions = getFalNumImageOptionsForModel(falModelId); // Match picker values to model limits.
    const countIndex = controls.at(-1)?.kind === 'settings-popover' ? controls.length - 1 : controls.length;
    controls.splice(countIndex, 0, {
      id: 'fal-num-images-select',
      prefixLabel: isFalSeedream55 || isJimengSeedream55 ? { key: 'model.label.images' } : undefined,
      ariaLabel: { key: 'picker.imageCount' },
      options: falNumImageOptions.map(option => ({ value: `${option}`, label: `${option}` })),
      value: gptImage26SvgOutput ? '1' : falNumImages.toString(),
      onChange: (value: string) => onFalNumImagesChange(Number(value)),
      disabled: isLoading || gptImage26SvgOutput,
      errorMessage: shouldValidateFalOptions && isNumImagesInvalid ? `Num images must be between 1 and ${falNumImageMax}.` : undefined,
    });
  }

  return controls.length > 0 ? controls : undefined;
};

export const getPromptBarModelOptions = (mode: FalModelMode, tokenHubSeedanceEnabled = false): ReadonlyArray<PromptBarControlOption> => {
  if (mode !== 'video') return FAL_IMAGE_MODEL_OPTIONS;
  if (!tokenHubSeedanceEnabled) return FAL_VIDEO_MODEL_OPTIONS;
  return FAL_VIDEO_MODEL_OPTIONS.flatMap<PromptBarControlOption>(option => option.value === SEEDANCE_2_VIDEO_MODEL_ID
    ? [option, TOKENHUB_SEEDANCE_PICKER_OPTION]
    : [option]);
};

export const shouldShowKlingNegativePrompt = (falModelId: FalVideoModelId | string): boolean =>
  falModelId === KLING_VIDEO_MODEL_ID || falModelId === KLING_V3_VIDEO_MODEL_ID;
