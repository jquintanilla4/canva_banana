import { SEEDREAM_55_DEFAULTS, SEEDREAM_55_VOLCENGINE_MODEL_ID, SEEDREAM_55_JIMENG_CANVAS_MODEL_ID, getSeedream55ModelProvider, isSeedream55LayerizeGeneration } from '../services/seedream55Config';
import { resolveSeedream55RunSettings, serializeSeedream55GenerationOptions } from '../services/seedream55RunSettings';
import { GPT_IMAGE_26_DEFAULTS, isGptImage26Model } from '../services/gptImage26Config';
import { resolveGptImage26RunSettings, serializeGptImage26GenerationOptions } from '../services/gptImage26RunSettings';
import { KREA_3_DEFAULTS, isKrea3Model } from '../services/krea3Config';
import { resolveKrea3RunSettings, serializeKrea3GenerationOptions } from '../services/krea3RunSettings';
import type {
  GenerationFalOptions,
  GenerationInputs,
  GenerationJimengOptions,
  GenerationVolcengineOptions,
} from '../types';
import {
  CRYSTAL_UPSCALER_MODEL_ID,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  GROK_IMAGINE_IMAGE_MODEL_ID,
  GROK_IMAGINE_VIDEO_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  KLING_O3_VIDEO_MODEL_ID,
  KLING_O3_VIDEO_EDIT_MODEL_ID,
  KLING_V3_CONTROL_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  SEEDANCE_15_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SEEDVR_UPSCALER_MODEL_ID,
  SYNC_LIPSYNC_MODEL_ID,
  VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
  WAN_27_EDIT_VIDEO_MODEL_ID,
  WAN_27_REFERENCE_TO_VIDEO_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  isFalImageModelId,
  isGptImage25Model,
  isNanoBananaEditModelId,
  isRecraftV4ProModel,
  isSeedance2VideoModel as isSeedance2VideoModelId,
  type FalModelId,
} from '../services/modelConfig';
import { resolveFlux3Settings } from './flux3';
import { resolveFlux3ImageRunSettings, serializeFlux3ImageGenerationOptions } from '../services/flux3ImageRunSettings';
import { IDEOGRAM_46_DEFAULTS, IDEOGRAM_46_LEGACY_MODEL_IDS, isIdeogram46Model } from '../services/ideogram46Config';
import { resolveIdeogram46RunSettings, serializeIdeogram46GenerationOptions } from '../services/ideogram46RunSettings';
import { NANO_BANANA_DEFAULTS } from '../services/nanoBananaConfig';
import { resolveNanoBananaRunSettings, serializeNanoBananaGenerationOptions } from '../services/nanoBananaRunSettings';
import { isNanoBanana3Model, parseNanoBanana3List, resolveNanoBanana3Settings } from '../services/nanoBanana3Config';
import { resolveNanoBanana3RunSettings, serializeNanoBanana3GenerationOptions } from '../services/nanoBanana3RunSettings';
import { GPT_IMAGE_25_DEFAULTS } from '../services/gptImage25Config';
import { getHappyWanAction, isHappyWanVideoModel, migrateSavedHappyWanModelId, resolveHappyWanSettings } from '../services/happyWanConfig';
import { KLING_V4_DEFAULTS, KLING_V4_EDIT_VIDEO_MODEL_ID, isKlingV4VideoModel, isKlingV4Duration, isKlingV4Variant } from '../services/klingV4Config';
import { resolveKlingV4RunSettings, serializeKlingV4GenerationOptions } from '../services/klingV4RunSettings';
import { KLING_V45_DEFAULTS, isKlingV45VideoModel } from '../services/klingV45Config';
import { resolveKlingV45RunSettings, serializeKlingV45GenerationOptions } from '../services/klingV45RunSettings';
import {
  MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_DEFAULTS,
  isMuseVideo2Model,
  isMuseVideo2Variant,
} from '../services/museVideo2Config';
import { resolveMuseVideo2RunSettings, serializeMuseVideo2GenerationOptions } from '../services/museVideo2RunSettings';
import { resolveGptImage25RunSettings, serializeGptImage25GenerationOptions } from '../services/gptImage25RunSettings';
import { TOKENHUB_GPT_IMAGE_25_DEFAULTS, isTokenHubGptImage25Model } from '../services/tokenHubGptImage25Config';
import { resolveTokenHubGptImage25RunSettingsFromOptions, serializeTokenHubGptImage25GenerationOptions } from '../services/tokenHubGptImage25RunSettings';
import { TOKENHUB_NANO_BANANA_DEFAULTS, isTokenHubNanoBananaModel } from '../services/tokenHubNanoBananaConfig';
import { resolveTokenHubNanoBananaRunSettingsFromOptions, serializeTokenHubNanoBananaGenerationOptions } from '../services/tokenHubNanoBananaRunSettings';
import { resolveRecraftRunSettings, serializeRecraftGenerationOptions } from '../services/recraftRunSettings';
import { resolveGrokImageRunSettings, serializeGrokImageGenerationOptions } from '../services/grokImageRunSettings';

export type GenerationTransferOptions = GenerationFalOptions & GenerationVolcengineOptions & GenerationJimengOptions; // Shared shape covers every provider-backed prompt control.

/** Setter per restorable option; a missing key means the prompt bar never restores that control. */
export type GenerationTransferOptionSetters = {
  [Key in keyof GenerationTransferOptions]?: (value: NonNullable<GenerationTransferOptions[Key]>) => void;
};

type TransferDefaultsRule = {
  matches: readonly string[] | ((modelId: FalModelId) => boolean);
  defaults: GenerationTransferOptions | ((restoredOptions: GenerationTransferOptions, modelId: FalModelId) => GenerationTransferOptions);
};

// One rule per model (family); the first match wins. Video rules return complete
// option sets; image rules are layered on top of the shared { numImages: 1 } base.
const VIDEO_TRANSFER_DEFAULT_RULES: readonly TransferDefaultsRule[] = [
  {
    matches: isKlingV45VideoModel,
    defaults: KLING_V45_DEFAULTS,
  },
  {
    matches: isMuseVideo2Model,
    defaults: MUSE_VIDEO_2_DEFAULTS,
  },
  {
    matches: isKlingV4VideoModel,
    defaults: restoredOptions => ({ ...KLING_V4_DEFAULTS, klingV4Duration: restoredOptions.klingV4Variant === 'edit' ? 'source' : KLING_V4_DEFAULTS.klingV4Duration }),
  },
  { matches: [KLING_VIDEO_MODEL_ID], defaults: { videoDuration: '5', klingVariant: 'standard' } }, // Kling 2.5 defaults.
  {
    matches: [KLING_V3_VIDEO_MODEL_ID],
    defaults: {
      klingV3Duration: '5',
      klingV3GenerateAudio: true,
      klingV3CfgScale: '0.5',
      klingV3MultiPromptEnabled: false,
      klingV3MultiPrompt: '',
      klingV3Shot1Duration: '5',
      klingV3Shot2Duration: '5',
    }, // Kling 3 defaults prevent partial metadata from keeping a live second shot.
  },
  {
    matches: [KLING_O3_VIDEO_MODEL_ID],
    defaults: (restoredOptions) => ({ klingO3Variant: restoredOptions.klingO3Variant ?? 'reference', klingO3Duration: '5', klingO3GenerateAudio: false, klingO3KeepAudio: true, aspectRatioSelection: '16:9' }), // Reference mode is the family default.
  },
  { matches: [KLING_V3_CONTROL_VIDEO_MODEL_ID], defaults: { klingV3ControlKeepSound: true, klingV3ControlOrientation: 'video' } }, // Kling Control defaults.
  { matches: [WAN_VISION_ENHANCER_MODEL_ID], defaults: { wanTargetResolution: '720p', wanCreativity: 1 } }, // Vision Enhancer defaults.
  {
    matches: [WAN_ANIMATE_MODEL_ID],
    defaults: {
      wanAnimateVariant: 'replace',
      wanAnimateSteps: '20',
      wanAnimateResolution: '480p',
      wanAnimateShift: '5.0',
      wanAnimateQuality: 'high',
      wanAnimateUseTurbo: false,
    }, // Wan Animate defaults.
  },
  { matches: [SYNC_LIPSYNC_MODEL_ID], defaults: { lipsyncSyncMode: 'cut_off' } }, // Sync default.
  {
    matches: [HEYGEN_V3_LIPSYNC_MODEL_ID],
    defaults: {
      heygenEnableCaption: false,
      heygenEnableDynamicDuration: true,
      heygenDisableMusicTrack: false,
      heygenEnableSpeechEnhancement: false,
    }, // HeyGen defaults.
  },
  { matches: [GROK_IMAGINE_VIDEO_MODEL_ID], defaults: { grokImagineVideoDuration: '6', grokImagineVideoResolution: '720p', grokImagineVideoAspectRatio: 'auto' } }, // Grok video defaults.
  { matches: [VEO_31_IMAGE_TO_VIDEO_MODEL_ID], defaults: { veo31Variant: 'i2v-fflf', veo31Duration: '8s', veo31Resolution: '720p', veo31AspectRatio: 'auto', veo31GenerateAudio: true } }, // Veo defaults.
  {
    matches: [WAN_27_VIDEO_MODEL_ID],
    defaults: (restoredOptions) => {
      const variant = restoredOptions.wan27VideoVariant ?? 'smart'; // Resolve the mode before choosing its dependent defaults.
      return {
        wan27VideoVariant: variant,
        wan27VideoResolution: '1080p',
        wan27VideoDuration: variant === 'edit' ? '0' : '5',
        wan27VideoAspectRatio: variant === 'edit' ? 'source' : '16:9',
        wan27VideoPromptExpansion: true,
        wan27VideoAudioSetting: 'auto',
      }; // Edit mode owns source-based defaults while other modes use generated-video defaults.
    },
  },
  {
    matches: [MINIMAX_H3_VIDEO_MODEL_ID],
    defaults: (restoredOptions) => {
      const variant = restoredOptions.miniMaxH3Variant ?? 'reference'; // Standard mode cannot represent the Reference-only Adaptive ratio.
      return { miniMaxH3Variant: variant, miniMaxH3AspectRatio: variant === 'standard' ? '16:9' : 'adaptive', miniMaxH3Duration: '5' }; // H3 defaults follow the restored variant.
    },
  },
  { matches: [FLUX_3_VIDEO_MODEL_ID], defaults: (restoredOptions) => resolveFlux3Settings(restoredOptions) },
  { matches: [SEEDANCE_15_VIDEO_MODEL_ID], defaults: { seedance15AspectRatio: '16:9', seedance15Resolution: '720p', seedance15Duration: '5', seedance15CameraFixed: false, seedance15Audio: false } }, // Seedance 1.5 defaults.
  {
    matches: [FAL_SEEDANCE_25_VIDEO_MODEL_ID, JIMENG_SEEDANCE_25_VIDEO_MODEL_ID],
    defaults: (_restoredOptions, modelId) => {
      const isJimeng = modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID;
      return {
        seedance25Variant: 'reference',
        seedance25AspectRatio: isJimeng ? '16:9' : 'adaptive',
        seedance25Resolution: '720p',
        seedance25Duration: isJimeng ? '5' : 'auto',
        seedance25GenerateAudio: !isJimeng,
        ...(isJimeng ? { sessionId: 0 } : { seedance25Draft: false }),
      }; // Seedance 2.5 defaults follow the selected provider's supported controls.
    },
  },
  { matches: [JIMENG_MULTIFRAME_VIDEO_MODEL_ID], defaults: { multiframeDuration: '3', multiframeResolution: '720p', sessionId: 0 } }, // Legacy Jimeng metadata used the default session.
  {
    matches: (modelId) => isSeedance2VideoModelId(modelId),
    defaults: (_restoredOptions, modelId) => {
      const isVolcengine = modelId === SEEDANCE_2_VIDEO_MODEL_ID;
      return {
        seedance2Variant: 'reference',
        seedance2JimengModelVersion: 'seedance2.0fast',
        seedance2AspectRatio: '16:9',
        seedance2Resolution: '720p',
        seedance2Duration: '5',
        seedance2GenerateAudio: false,
        seedance2CameraFixed: false,
        ...(isVolcengine ? { seedance2VolcengineModel: 'standard', seedance2OutputFormat: 'mp4', seedanceArkSettings: {} } : {}),
        ...(modelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID ? { sessionId: 0 } : {}),
      }; // Provider-owned defaults must not overwrite hidden settings for another provider.
    },
  },
];

const IMAGE_TRANSFER_DEFAULT_RULES: readonly TransferDefaultsRule[] = [
  { matches: [CRYSTAL_UPSCALER_MODEL_ID], defaults: { scaleFactor: 2, creativity: 0 } }, // Crystal defaults.
  { matches: [SEEDVR_UPSCALER_MODEL_ID], defaults: { scaleFactor: 2, noiseScale: 0.1 } }, // SeedVR defaults.
  { matches: [FLUX_3_TEXT_TO_IMAGE_MODEL_ID], defaults: restoredOptions => serializeFlux3ImageGenerationOptions(resolveFlux3ImageRunSettings({ kind: 'text_to_image', ...restoredOptions })) },
  { matches: modelId => Boolean(getSeedream55ModelProvider(modelId)), defaults: SEEDREAM_55_DEFAULTS },
  { matches: (modelId) => isGptImage26Model(modelId), defaults: GPT_IMAGE_26_DEFAULTS },
  { matches: isTokenHubNanoBananaModel, defaults: TOKENHUB_NANO_BANANA_DEFAULTS },
  { matches: (modelId) => isTokenHubGptImage25Model(modelId), defaults: TOKENHUB_GPT_IMAGE_25_DEFAULTS },
  { matches: (modelId) => isGptImage25Model(modelId), defaults: GPT_IMAGE_25_DEFAULTS },
  { matches: (modelId) => isKrea3Model(modelId), defaults: KREA_3_DEFAULTS },
  { matches: (modelId) => isIdeogram46Model(modelId), defaults: IDEOGRAM_46_DEFAULTS },
  {
    matches: (modelId) => isRecraftV4ProModel(modelId),
    defaults: () => serializeRecraftGenerationOptions(resolveRecraftRunSettings({}, 'restore')),
  },
  { matches: (modelId) => isNanoBananaEditModelId(modelId), defaults: NANO_BANANA_DEFAULTS },
  { matches: [GROK_IMAGINE_IMAGE_MODEL_ID], defaults: () => serializeGrokImageGenerationOptions(resolveGrokImageRunSettings({ kind: 'text_to_image' }, 'restore')) },
];

const ruleMatches = (rule: TransferDefaultsRule, modelId: FalModelId): boolean => (
  typeof rule.matches === 'function' ? rule.matches(modelId) : rule.matches.includes(modelId)
);

const resolveRuleDefaults = (
  rule: TransferDefaultsRule,
  restoredOptions: GenerationTransferOptions,
  modelId: FalModelId,
): GenerationTransferOptions => (
  typeof rule.defaults === 'function' ? rule.defaults(restoredOptions, modelId) : rule.defaults
);

export const getGenerationTransferOptionDefaults = (
  modelId: FalModelId,
  restoredOptions: GenerationTransferOptions = {},
): GenerationTransferOptions => {
  const videoRule = VIDEO_TRANSFER_DEFAULT_RULES.find(rule => ruleMatches(rule, modelId));
  if (videoRule) {
    return resolveRuleDefaults(videoRule, restoredOptions, modelId);
  }
  const imageDefaults: GenerationTransferOptions = isFalImageModelId(modelId) ? { numImages: 1 } : {}; // Image runs default to one output.
  const imageRule = IMAGE_TRANSFER_DEFAULT_RULES.find(rule => ruleMatches(rule, modelId));
  return imageRule
    ? { ...imageDefaults, ...resolveRuleDefaults(imageRule, restoredOptions, modelId) }
    : imageDefaults; // Models without visible controls only reset their output count.
};

export const restoreNanoBanana3Prompt = (generation: GenerationInputs): GenerationInputs => {
  if (!isNanoBanana3Model(generation.modelId) || !generation.falOptions?.nanoBanana3) return generation;
  const settings = resolveNanoBanana3Settings(generation.falOptions.nanoBanana3, generation.modelId);
  const { mode, segmentObjects, layerDescriptions, perceptionTarget, perceptionTask } = settings;
  if (!segmentObjects && !layerDescriptions && !perceptionTarget) return generation;
  const items = parseNanoBanana3List(mode === 'segment' ? segmentObjects : mode === 'layers' ? layerDescriptions : '');
  const target = mode === 'perception' && perceptionTask === 'instance_segmentation' ? perceptionTarget.trim() : '';
  const lines = [...items];
  if (target) lines.push(target);
  if (items.length && generation.prompt.trim()) lines.push('---');
  if (generation.prompt) lines.push(generation.prompt);
  return {
    ...generation,
    prompt: lines.join('\n'),
    falOptions: {
      ...generation.falOptions,
      nanoBanana3: { ...settings, segmentObjects: '', layerDescriptions: '', perceptionTarget: '' },
    },
  };
};

/** Saved options for the restored model, with defaults filling in anything legacy metadata omits. */
export const resolveGenerationTransferOptions = (
  generation: GenerationInputs,
  normalizedModelId: FalModelId,
): GenerationTransferOptions => {
  const savedOptions: GenerationTransferOptions = (generation.provider === 'jimeng' && normalizedModelId !== SEEDREAM_55_JIMENG_CANVAS_MODEL_ID
    ? generation.jimengOptions
    : generation.provider === 'volcengine' && normalizedModelId !== SEEDREAM_55_VOLCENGINE_MODEL_ID
      ? generation.volcengineOptions
      : generation.falOptions) ?? {}; // Legacy generations may only contain provider and model metadata.
  const inferredVariantOptions: GenerationTransferOptions = isMuseVideo2Model(normalizedModelId)
    ? { museVideo2Variant: generation.modelId === MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID ? 'continue' : 'generate' }
    : isKlingV4VideoModel(normalizedModelId)
    ? { klingV4Variant: generation.modelId === KLING_V4_EDIT_VIDEO_MODEL_ID ? 'edit' : 'generate' }
    : normalizedModelId === KLING_O3_VIDEO_MODEL_ID
    ? { klingO3Variant: generation.modelId === KLING_O3_VIDEO_EDIT_MODEL_ID ? 'edit' : 'reference' }
    : normalizedModelId === WAN_27_VIDEO_MODEL_ID
      ? {
          wan27VideoVariant: generation.modelId === WAN_27_EDIT_VIDEO_MODEL_ID
            ? 'edit'
            : generation.modelId === WAN_27_REFERENCE_TO_VIDEO_MODEL_ID ? 'reference' : 'smart',
        }
      : {}; // Current endpoint ids encode the variant when older metadata omits it.
  const restoredOptions = {
    ...inferredVariantOptions,
    ...savedOptions,
  }; // Explicit saved controls take precedence over endpoint inference.
  const resolvedOptions = {
    ...getGenerationTransferOptionDefaults(normalizedModelId, restoredOptions),
    ...restoredOptions,
  };
  if (normalizedModelId === FLUX_3_TEXT_TO_IMAGE_MODEL_ID) {
    return { ...resolvedOptions, ...serializeFlux3ImageGenerationOptions(resolveFlux3ImageRunSettings({ kind: generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image', ...restoredOptions })) };
  }
  if (isRecraftV4ProModel(normalizedModelId)) {
    return { ...resolvedOptions, ...serializeRecraftGenerationOptions(resolveRecraftRunSettings({
      imageSize: resolvedOptions.recraftImageSize, backgroundColor: resolvedOptions.recraftBackgroundColor, colors: resolvedOptions.recraftColors,
    }, 'restore')) };
  }
  if (normalizedModelId === GROK_IMAGINE_IMAGE_MODEL_ID) {
    return { ...resolvedOptions, ...serializeGrokImageGenerationOptions(resolveGrokImageRunSettings({
      kind: generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image',
      aspectRatio: savedOptions.grokImageAspectRatio ?? savedOptions.aspectRatioSelection,
      numImages: resolvedOptions.numImages,
      resolution: resolvedOptions.grokImageResolution, quality: resolvedOptions.grokImageQuality,
      outputFormat: resolvedOptions.grokImageOutputFormat, imagePassthrough: resolvedOptions.grokImagePassthrough,
      enableSafetyChecker: resolvedOptions.grokImageEnableSafetyChecker,
    }, 'restore')) };
  }
  if (isHappyWanVideoModel(normalizedModelId)) {
    return { ...resolvedOptions, happyWan: resolveHappyWanSettings(resolvedOptions.happyWan, generation.modelId, getHappyWanAction(generation.prompt, Boolean(generation.sourceVideoId))) };
  }
  if (isKlingV45VideoModel(normalizedModelId)) {
    const settings = resolveKlingV45RunSettings({
      resolution: resolvedOptions.klingV45Resolution,
      aspectRatio: resolvedOptions.klingV45AspectRatio,
      duration: resolvedOptions.klingV45Duration,
    });
    return {
      ...resolvedOptions,
      ...serializeKlingV45GenerationOptions(settings),
    };
  }
  if (isMuseVideo2Model(normalizedModelId)) {
    const settings = resolveMuseVideo2RunSettings({
      modelId: isMuseVideo2Variant(resolvedOptions.museVideo2Variant) ? undefined : generation.modelId,
      variant: resolvedOptions.museVideo2Variant,
      resolution: resolvedOptions.museVideo2Resolution,
      aspectRatio: resolvedOptions.museVideo2AspectRatio,
      duration: resolvedOptions.museVideo2Duration,
    });
    return {
      ...resolvedOptions,
      ...serializeMuseVideo2GenerationOptions(settings),
    };
  }
  if (isKlingV4VideoModel(normalizedModelId)) {
    const settings = resolveKlingV4RunSettings({
      modelId: isKlingV4Variant(resolvedOptions.klingV4Variant) ? undefined : generation.modelId,
      variant: resolvedOptions.klingV4Variant,
      resolution: resolvedOptions.klingV4Resolution,
      aspectRatio: resolvedOptions.klingV4AspectRatio,
      duration: isKlingV4Duration(resolvedOptions.klingV4Duration) ? resolvedOptions.klingV4Duration
        : generation.modelId === KLING_V4_EDIT_VIDEO_MODEL_ID || resolvedOptions.klingV4Variant === 'edit' ? 'source' : KLING_V4_DEFAULTS.klingV4Duration,
    });
    return {
      ...resolvedOptions,
      ...serializeKlingV4GenerationOptions(settings),
    }; // Replays cannot inherit live controls or restore Source duration into Generate.
  }
  if (isTokenHubNanoBananaModel(normalizedModelId)) {
    const settings = resolveTokenHubNanoBananaRunSettingsFromOptions(
      generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image', resolvedOptions, 'restore',
    );
    return { ...resolvedOptions, ...serializeTokenHubNanoBananaGenerationOptions(settings) };
  }
  if (isNanoBanana3Model(normalizedModelId)) {
    const resolvedSettings = resolveNanoBanana3Settings(savedOptions.nanoBanana3, generation.modelId);
    const runSettings = resolveNanoBanana3RunSettings({
      settings: resolvedSettings,
      endpointModelId: generation.modelId,
      prompt: generation.prompt,
      hasSourceImage: Boolean(generation.primaryImageId),
      hasSourceVideo: Boolean(generation.sourceVideoId),
      numImages: resolvedOptions.numImages,
    }, 'restore');
    return { ...resolvedOptions, ...serializeNanoBanana3GenerationOptions(runSettings) };
  }
  if (isNanoBananaEditModelId(normalizedModelId)) {
    const settings = resolveNanoBananaRunSettings({
      kind: generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image', modelId: normalizedModelId,
      aspectRatioSelection: resolvedOptions.aspectRatioSelection, resolution: resolvedOptions.resolutionSelection,
      webSearch: resolvedOptions.nanoBananaWebSearch, thinkingLevel: resolvedOptions.nanoBananaThinkingLevel,
      numImages: resolvedOptions.numImages,
    }, 'restore');
    return { ...resolvedOptions, ...serializeNanoBananaGenerationOptions(settings) };
  }
  if (isKrea3Model(normalizedModelId)) {
    const settings = resolveKrea3RunSettings({
      kind: generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image',
      variant: resolvedOptions.krea3Variant, reasoningLevel: resolvedOptions.krea3ReasoningLevel,
      imageSizeSelection: resolvedOptions.imageSizeSelection,
    }, 'restore');
    return { ...resolvedOptions, ...serializeKrea3GenerationOptions(settings) };
  }
  if (getSeedream55ModelProvider(normalizedModelId)) {
    if (isSeedream55LayerizeGeneration(generation)) return resolvedOptions;
    const kind = generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image';
    return { ...resolvedOptions, ...serializeSeedream55GenerationOptions(resolveSeedream55RunSettings(kind, resolvedOptions, 'restore', normalizedModelId)) };
  }
  if (isGptImage26Model(normalizedModelId)) {
    const settings = resolveGptImage26RunSettings({
      kind: generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image',
      quality: resolvedOptions.gptImage26Quality, background: resolvedOptions.gptImage26Background,
      reasoningEffort: resolvedOptions.gptImage26ReasoningEffort, outputFormat: resolvedOptions.gptImage26OutputFormat,
      frameCount: resolvedOptions.gptImage26FrameCount, frameDurationMs: resolvedOptions.gptImage26FrameDurationMs,
      imageSizeSelection: resolvedOptions.imageSizeSelection, numImages: resolvedOptions.numImages,
    }, 'restore');
    const options = { ...resolvedOptions, ...serializeGptImage26GenerationOptions(settings) };
    if (settings.outputFormat !== 'gif') {
      delete options.gptImage26FrameCount;
      delete options.gptImage26FrameDurationMs;
    }
    return options;
  }
  if (isTokenHubGptImage25Model(normalizedModelId)) {
    const settings = resolveTokenHubGptImage25RunSettingsFromOptions(
      generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image', resolvedOptions, 'restore',
    );
    return { ...resolvedOptions, ...serializeTokenHubGptImage25GenerationOptions(settings) };
  }
  if (isGptImage25Model(normalizedModelId)) {
    const settings = resolveGptImage25RunSettings({
      kind: generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image',
      modelId: generation.modelId,
      variant: generation.falOptions?.gptImage25Variant,
      quality: resolvedOptions.gptImage25Quality,
      background: resolvedOptions.gptImage25Background,
      imageSizeSelection: resolvedOptions.imageSizeSelection,
      numImages: resolvedOptions.numImages,
    }, 'restore');
    return {
      ...resolvedOptions,
      ...serializeGptImage25GenerationOptions(settings),
    }; // Restoring settings and retrying share the same defaults for missing or malformed controls.
  }
  if (isIdeogram46Model(normalizedModelId)) {
    const rawOptions = generation.falOptions;
    const isLegacyIdeogram45 = typeof generation.modelId === 'string'
      && (IDEOGRAM_46_LEGACY_MODEL_IDS as readonly string[]).includes(generation.modelId);
    const settings = resolveIdeogram46RunSettings({
      kind: generation.kind === 'image_edit' ? 'image_edit' : 'text_to_image',
      quality: rawOptions?.ideogram46Quality ?? rawOptions?.ideogram45Quality ?? resolvedOptions.ideogram46Quality,
      editPrecision: rawOptions?.ideogram46EditPrecision ?? rawOptions?.ideogram45EditPrecision ?? resolvedOptions.ideogram46EditPrecision,
      background: resolvedOptions.ideogram46Background,
      enablePromptExpansion: resolvedOptions.ideogram46PromptExpansion,
      annotationMode: rawOptions?.ideogram46AnnotationMode ?? (isLegacyIdeogram45 ? 'reference' : resolvedOptions.ideogram46AnnotationMode),
      contextWindow: resolvedOptions.ideogram46ContextWindow,
      contextWindowBox: resolvedOptions.ideogram46ContextWindowBox,
      imageSizeSelection: resolvedOptions.imageSizeSelection,
      numImages: resolvedOptions.numImages,
    }, 'restore');
    return {
      ...resolvedOptions,
      ...serializeIdeogram46GenerationOptions(settings),
    };
  }
  return normalizedModelId === FLUX_3_VIDEO_MODEL_ID
    ? { ...resolvedOptions, ...resolveFlux3Settings(resolvedOptions) }
    : resolvedOptions; // Missing legacy fields use the selected model's defaults instead of unrelated live values.
};

/** Selector model id for providers whose metadata still records their own endpoint. */
export const resolveGenerationTransferModelId = (generation: GenerationInputs): string | undefined =>
  generation.provider === 'jimeng'
    ? generation.modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID || generation.modelId === JIMENG_MULTIFRAME_VIDEO_MODEL_ID || generation.modelId === SEEDREAM_55_JIMENG_CANVAS_MODEL_ID
      ? generation.modelId
      : JIMENG_SEEDANCE_2_VIDEO_MODEL_ID
    : generation.provider === 'volcengine' && generation.modelId !== SEEDREAM_55_VOLCENGINE_MODEL_ID
      ? SEEDANCE_2_VIDEO_MODEL_ID
      : migrateSavedHappyWanModelId(generation.modelId, generation.falOptions?.happyWan, generation.provider);

export const applyGenerationTransferOptions = (
  options: GenerationTransferOptions,
  setters: GenerationTransferOptionSetters,
): void => {
  (Object.keys(setters) as (keyof GenerationTransferOptions)[]).forEach(key => {
    const value = options[key];
    if (value === undefined) {
      return; // Options the saved generation never carried keep their model default.
    }
    (setters[key] as (restored: unknown) => void)(value);
  });
};
