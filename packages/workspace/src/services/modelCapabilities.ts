import { getVideoModelProvider } from './videoModelInputProfiles';
import { getSeedance2VolcengineModelCapabilities } from './volcengineModels';
import type { MessageKey, MessageValues, Translate } from '../../../localization/index.mjs';
import { englishMessage } from '../localization/uiMessage';
import { isGptImage26Model } from './gptImage26Config';
import { getSeedream55ModelProvider } from './seedream55Config';
import { isTokenHubGptImage25Model } from './tokenHubGptImage25Config';
import { isTokenHubNanoBananaModel } from './tokenHubNanoBananaConfig';
import {
  isFalVideoModelId as isVideoModelId,
  isKrea3Model,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  FLUX_3_VIDEO_MODEL_ID,
  CRYSTAL_UPSCALER_MODEL_ID,
  SEEDVR_UPSCALER_MODEL_ID,
  GROK_IMAGINE_IMAGE_MODEL_ID,
  JIMENG_MULTIFRAME_MAX_IMAGES,
  JIMENG_MULTIFRAME_MIN_IMAGES,
  JIMENG_MULTIFRAME_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  SEEDANCE_15_VIDEO_MODEL_ID,
  KLING_VIDEO_MODEL_ID,
  KLING_V3_VIDEO_MODEL_ID,
  KLING_V3_CONTROL_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  SCAIL_VIDEO_MODEL_ID,
  VEO_31_IMAGE_TO_VIDEO_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
  WAN_ANIMATE_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
  getMaxReferenceImages,
  isGptImage25Model,
  isIdeogram46Model,
  isNanoBanana3Model,
  isKlingO3VideoModelId,
  isNanoBananaEditModelId,
  type FalModelId,
  type KlingO3Variant,
  type KlingVariant,
  type Veo31Variant,
} from './modelConfig';
import type {
  Flux3Variant,
  GenerationProviderId,
  MiniMaxH3Variant,
  MuseVideo2Variant,
  Seedance25Variant,
  Seedance2Variant,
  Seedance2VolcengineModel,
  Wan27VideoVariant,
} from '../types';
import { getFlux3ModePolicy } from '../utils/flux3';
import { getHappyWanReferenceLimits, HAPPY_WAN_PLACEHOLDERS, isHappyWanVideoModel, type HappyWanSettings } from './happyWanConfig';
import type { NanoBanana3Mode } from './nanoBanana3Config';
import { isKlingV4VideoModel } from './klingV4Config';
import { isKlingV45VideoModel } from './klingV45Config';
import { isMuseVideo2Model } from './museVideo2Config';
import { Tool } from '../types';
import { getModelReferenceCapabilities } from './modelReferenceCapabilities';
import {
  SEEDANCE_REFERENCE_AUDIO_LIMIT,
  SEEDANCE_REFERENCE_IMAGE_LIMIT,
  SEEDANCE_REFERENCE_VIDEO_LIMIT,
  getSeedance2VolcengineReferenceLimits,
} from '../utils/seedanceReferences';
import {
  SEEDANCE25_REFERENCE_AUDIO_LIMIT,
  SEEDANCE25_REFERENCE_IMAGE_LIMIT,
  SEEDANCE25_REFERENCE_VIDEO_LIMIT,
} from '../utils/seedance25References';

// -----------------------------------------------------------------------------------
// Per-model UI capability registry.
//
// One rule per model (or model family) declares every model-conditional UI behavior
// that used to be special-cased across App.tsx: tail-frame support, reference-limit
// toast copy, prompt placeholder, annotate/camera gates, negative-prompt visibility,
// and the canvas selection affordance flags. Adding a model means adding ONE rule
// here instead of editing scattered if-chains.
// -----------------------------------------------------------------------------------

export type ModelUiCapabilityContext = {
  klingVariant?: KlingVariant;
  klingO3Variant?: KlingO3Variant;
  happyWanAction?: HappyWanSettings['action'];
  klingV4Variant?: 'generate' | 'edit';
  museVideo2Variant?: MuseVideo2Variant;
  veo31Variant?: Veo31Variant;
  wan27VideoVariant?: Wan27VideoVariant;
  miniMaxH3Variant?: MiniMaxH3Variant;
  flux3Variant?: Flux3Variant;
  seedance2Variant?: Seedance2Variant;
  seedance25Variant?: Seedance25Variant;
  seedance2VolcengineModel?: Seedance2VolcengineModel;
  nanoBanana3Mode?: NanoBanana3Mode;
  hasActivePrimaryImage?: boolean;
  hasPrimarySelection?: boolean; // A primary selection exists (any media type), even if it is not a usable start image.
};

// Canvas selection affordances plus the multimodal-reference derivation flags.
export type ModelUiSelectionFlags = {
  klingO3VideoInputMode: boolean; // Kling O3 Edit takes a source video.
  klingO3ReferenceMode: boolean;
  happyWanAction?: HappyWanSettings['action'];
  klingV4GenerateMode: boolean;
  klingV4EditMode: boolean;
  klingV45Mode: boolean;
  museVideo2GenerateMode: boolean;
  museVideo2ContinueMode: boolean;
  seedance15FflfMode: boolean;
  klingV3ControlVideoInputMode: boolean;
  veo31ExtendMode: boolean;
  veo31TailCapable: boolean;
  wanAnimateVideoInputMode: boolean;
  wan27VideoMode: boolean;
  wan27ReferenceMode: boolean;
  wan27EditMode: boolean;
  seedance2ReferenceMode: boolean;
  seedance25ReferenceMode: boolean;
  miniMaxH3ReferenceMode: boolean;
  miniMaxH3StandardMode: boolean;
  flux3KeyframesMode: boolean;
  flux3FflfMode: boolean;
  multimodalReferenceMode: boolean; // Derived: any mode that merges selected + tagged refs under @-labels.
};

export type ModelReferenceLimitToast = { message: string; durationMs: number };

export type ModelUiCapabilities = {
  id: string;
  provider: GenerationProviderId; // Which backend serves this model ('fal' for everything Fal-hosted).
  supportsTailFrame: boolean;
  maxReferenceImages: number;
  // null → caller shows the generic reference-limit copy.
  referenceLimitToast: ((maxReferenceImages: number) => ModelReferenceLimitToast | null) | null;
  // null → caller falls back to the guards' placeholder text.
  promptPlaceholder: string | null;
  supportsAnnotate: boolean;
  supportsCameraSettings: boolean;
  klingSuggestionsEnabled: boolean;
  showNegativePrompt: boolean;
  selection: ModelUiSelectionFlags;
};

const DEFAULT_SELECTION: ModelUiSelectionFlags = {
  klingO3VideoInputMode: false,
  klingO3ReferenceMode: false,
  klingV4GenerateMode: false,
  klingV4EditMode: false,
  klingV45Mode: false,
  museVideo2GenerateMode: false,
  museVideo2ContinueMode: false,
  seedance15FflfMode: false,
  klingV3ControlVideoInputMode: false,
  veo31ExtendMode: false,
  veo31TailCapable: false,
  wanAnimateVideoInputMode: false,
  wan27VideoMode: false,
  wan27ReferenceMode: false,
  wan27EditMode: false,
  seedance2ReferenceMode: false,
  seedance25ReferenceMode: false,
  miniMaxH3ReferenceMode: false,
  miniMaxH3StandardMode: false,
  flux3KeyframesMode: false,
  flux3FflfMode: false,
  multimodalReferenceMode: false,
};

type CapabilityPatch = Partial<Omit<ModelUiCapabilities, 'selection' | 'promptPlaceholder'>> & {
  selection?: Partial<ModelUiSelectionFlags>;
  promptPlaceholder?: { key: MessageKey; values?: MessageValues } | null;
};

type ModelUiCapabilityRule = {
  // Which model ids this rule covers: an explicit list or an existing modelConfig predicate.
  matches: readonly string[] | ((modelId: string) => boolean);
  base?: CapabilityPatch;
  resolve?: (ctx: ModelUiCapabilityContext, modelId: string, t: Translate) => CapabilityPatch;
};

// Seedance reference-mode placeholder shared by every model that labels merged refs.
const referencePlaceholder = (model: string, images: number, videos: number, audios: number): CapabilityPatch['promptPlaceholder'] => (
  { key: 'prompt.modelReference', values: { model, images, videos, audios } }
);

const annotationReferenceToast = (
  modelId: string,
  modelLabel: string,
  sourceIsSeparate = false,
): NonNullable<ModelUiCapabilities['referenceLimitToast']> => {
  const { referenceCapacity, availableReferenceSlots } = getModelReferenceCapabilities(modelId, Tool.ANNOTATE);
  return (max) => ({
    message: max <= availableReferenceSlots
      ? `${modelLabel} annotate supports up to ${availableReferenceSlots} references because the ${sourceIsSeparate ? 'annotation image counts as a reference' : 'annotation canvas counts as an input'}.`
      : sourceIsSeparate
        ? `${modelLabel} supports one source image plus up to ${referenceCapacity} references.`
        : `${modelLabel} supports up to ${referenceCapacity + 1} images total (1 primary + ${referenceCapacity} references).`,
    durationMs: 4000,
  });
};

const MODEL_UI_CAPABILITY_RULES: readonly ModelUiCapabilityRule[] = [
  {
    matches: (modelId) => isKrea3Model(modelId),
    resolve: (_ctx, modelId) => ({
      maxReferenceImages: getModelReferenceCapabilities(modelId).referenceCapacity,
      referenceLimitToast: annotationReferenceToast(modelId, 'Krea 3'),
    }),
  },
  {
    matches: (modelId) => isIdeogram46Model(modelId),
    resolve: (_ctx, modelId) => ({
      maxReferenceImages: getModelReferenceCapabilities(modelId).referenceCapacity,
      referenceLimitToast: annotationReferenceToast(modelId, 'Ideogram 4.6', true),
    }),
  },
  // ---- Image models -------------------------------------------------------------
  {
    matches: (modelId) => isNanoBananaEditModelId(modelId),
    base: { supportsCameraSettings: true },
  },
  {
    matches: (modelId) => isNanoBanana3Model(modelId),
    resolve: (ctx, modelId) => {
      const mode = ctx.nanoBanana3Mode ?? 'create';
      return {
        supportsCameraSettings: mode === 'create',
        supportsAnnotate: mode === 'create' || mode === 'segment',
        maxReferenceImages: getModelReferenceCapabilities(modelId).referenceCapacity,
        referenceLimitToast: annotationReferenceToast(modelId, 'NanoBanana 3'),
      };
    },
  },
  {
    matches: [GROK_IMAGINE_IMAGE_MODEL_ID],
    base: {
      referenceLimitToast: annotationReferenceToast(GROK_IMAGINE_IMAGE_MODEL_ID, 'Grok Imagine 2.0'),
    },
  },
  {
    matches: (modelId) => isGptImage26Model(modelId),
    resolve: (_ctx, modelId) => ({
      maxReferenceImages: getModelReferenceCapabilities(modelId).referenceCapacity,
      referenceLimitToast: () => ({ message: 'GPT Image 2.6 supports up to 15 reference images. Annotations use a separate markup image.', durationMs: 4000 }),
    }),
  },
  {
    matches: (modelId) => isTokenHubNanoBananaModel(modelId),
    base: { provider: 'tokenhub', supportsCameraSettings: true },
    resolve: (_ctx, modelId) => ({
      maxReferenceImages: getModelReferenceCapabilities(modelId).referenceCapacity,
      referenceLimitToast: annotationReferenceToast(modelId, 'NanoBanana 2.1 (TokenHub)'),
    }),
  },
  {
    matches: (modelId) => isTokenHubGptImage25Model(modelId),
    base: { provider: 'tokenhub' },
    resolve: (_ctx, modelId) => ({
      maxReferenceImages: getModelReferenceCapabilities(modelId).referenceCapacity,
      referenceLimitToast: () => ({ message: 'GPT Image 2.5 (TokenHub) supports up to 15 reference images. Annotations use a separate markup image.', durationMs: 4000 }),
    }),
  },
  {
    matches: (modelId) => isGptImage25Model(modelId),
    resolve: (_ctx, modelId) => ({
      maxReferenceImages: getModelReferenceCapabilities(modelId).referenceCapacity,
      referenceLimitToast: annotationReferenceToast(modelId, 'GPT Image 2.5'),
    }),
  },
  {
    matches: [FLUX_3_TEXT_TO_IMAGE_MODEL_ID],
    base: {
      supportsAnnotate: false,
      klingSuggestionsEnabled: true,
      promptPlaceholder: { key: 'prompt.generationElements' },
    },
  },
  {
    matches: [CRYSTAL_UPSCALER_MODEL_ID, SEEDVR_UPSCALER_MODEL_ID],
    base: { supportsAnnotate: false },
  },
  // ---- Video models -------------------------------------------------------------
  {
    matches: [KLING_VIDEO_MODEL_ID],
    base: { showNegativePrompt: true },
    resolve: (ctx) => ({ supportsTailFrame: ctx.klingVariant === 'pro' }),
  },
  {
    matches: [KLING_V3_VIDEO_MODEL_ID],
    base: { supportsTailFrame: true, showNegativePrompt: true },
  },
  {
    matches: isHappyWanVideoModel,
    base: { klingSuggestionsEnabled: true },
    resolve: (ctx) => {
      const action = ctx.happyWanAction ?? 'generate';
      return {
        supportsTailFrame: action === 'generate',
        maxReferenceImages: getHappyWanReferenceLimits(action).images,
        promptPlaceholder: { key: HAPPY_WAN_PLACEHOLDERS[action] },
        selection: { happyWanAction: action },
      };
    },
  },
  {
    matches: isKlingV45VideoModel,
    base: {
      supportsTailFrame: true,
      klingSuggestionsEnabled: true,
      selection: { klingV45Mode: true },
    },
  },
  {
    matches: isKlingV4VideoModel,
    base: { klingSuggestionsEnabled: true },
    resolve: (ctx) => ({
      supportsTailFrame: ctx.klingV4Variant !== 'edit',
      promptPlaceholder: ctx.klingV4Variant === 'edit'
        ? { key: 'prompt.klingV4Edit' }
        : { key: 'prompt.klingV4Generate' },
      referenceLimitToast: () => ({ message: 'Kling v4 supports up to 10 image references and 5 video references. Audio references are not supported.', durationMs: 4000 }),
      selection: {
        klingV4GenerateMode: ctx.klingV4Variant !== 'edit',
        klingV4EditMode: ctx.klingV4Variant === 'edit',
      },
    }),
  },
  {
    matches: isMuseVideo2Model,
    base: { klingSuggestionsEnabled: true },
    resolve: (ctx, _modelId, t) => {
      const isContinueMode = ctx.museVideo2Variant === 'continue';
      return {
        supportsTailFrame: false,
        promptPlaceholder: isContinueMode
          ? { key: 'prompt.museVideo2Continue' }
          : { key: 'prompt.museVideo2Generate' },
        referenceLimitToast: () => ({
          message: t('model.museVideo2.referenceLimitToast'),
          durationMs: 4000,
        }),
        selection: {
          museVideo2GenerateMode: !isContinueMode,
          museVideo2ContinueMode: isContinueMode,
        },
      };
    },
  },
  {
    matches: (modelId) => isKlingO3VideoModelId(modelId),
    base: { klingSuggestionsEnabled: true },
    resolve: (ctx) => {
      const isReferenceMode = ctx.klingO3Variant === 'reference';
      const variantLabel = ctx.klingO3Variant === 'edit' ? 'Kling O3 Edit' : 'Kling O3 Reference';
      return {
        supportsTailFrame: isReferenceMode,
        promptPlaceholder: isReferenceMode
          ? { key: 'prompt.klingO3Reference' }
          : { key: 'prompt.klingO3Edit' },
        referenceLimitToast: (max) => ({
          message: `${variantLabel} supports up to 5 images total (source + references + elements). Slots remaining: ${Math.max(0, max)} for references/elements.`,
          durationMs: 2000,
        }),
        selection: {
          klingO3VideoInputMode: ctx.klingO3Variant === 'edit',
          klingO3ReferenceMode: isReferenceMode,
        },
      };
    },
  },
  {
    matches: [KLING_V3_CONTROL_VIDEO_MODEL_ID],
    base: { selection: { klingV3ControlVideoInputMode: true } },
  },
  {
    matches: [VEO_31_IMAGE_TO_VIDEO_MODEL_ID],
    base: { showNegativePrompt: true },
    resolve: (ctx) => ({
      supportsTailFrame: ctx.veo31Variant === 'i2v-fflf',
      selection: {
        veo31TailCapable: ctx.veo31Variant === 'i2v-fflf',
        veo31ExtendMode: ctx.veo31Variant === 'extend',
      },
    }),
  },
  {
    matches: [WAN_27_VIDEO_MODEL_ID],
    base: { showNegativePrompt: true, selection: { wan27VideoMode: true } },
    resolve: (ctx) => ({
      // Wan Reference labels tagged refs and Wan Edit takes a source video; neither takes an end frame.
      supportsTailFrame: ctx.wan27VideoVariant !== 'reference' && ctx.wan27VideoVariant !== 'edit',
      selection: {
        wan27ReferenceMode: ctx.wan27VideoVariant === 'reference',
        wan27EditMode: ctx.wan27VideoVariant === 'edit',
      },
    }),
  },
  {
    matches: [WAN_VISION_ENHANCER_MODEL_ID],
    base: { showNegativePrompt: true },
  },
  {
    matches: [WAN_ANIMATE_MODEL_ID, SCAIL_VIDEO_MODEL_ID],
    base: { selection: { wanAnimateVideoInputMode: true } },
  },
  {
    matches: [SEEDANCE_15_VIDEO_MODEL_ID],
    base: { supportsTailFrame: true, selection: { seedance15FflfMode: true } },
  },
  {
    matches: [MINIMAX_H3_VIDEO_MODEL_ID],
    resolve: (ctx) => {
      const isReferenceMode = ctx.miniMaxH3Variant === 'reference';
      return {
        supportsTailFrame: ctx.miniMaxH3Variant === 'standard',
        promptPlaceholder: isReferenceMode
          ? referencePlaceholder('MiniMax H3', SEEDANCE_REFERENCE_IMAGE_LIMIT, SEEDANCE_REFERENCE_VIDEO_LIMIT, SEEDANCE_REFERENCE_AUDIO_LIMIT)
          : ctx.hasPrimarySelection && !ctx.hasActivePrimaryImage
            ? null
            : ctx.hasActivePrimaryImage
              ? { key: 'prompt.h3StandardMotion' }
              : { key: 'prompt.h3StandardVideo' },
        referenceLimitToast: () => (isReferenceMode
          ? { message: `MiniMax H3 Reference supports up to ${SEEDANCE_REFERENCE_IMAGE_LIMIT} image references.`, durationMs: 4000 }
          : { message: 'MiniMax H3 Standard does not use references. Tagged references were cleared.', durationMs: 4000 }), // Standard runs drop them at submit, so say so up front.
        selection: {
          miniMaxH3ReferenceMode: isReferenceMode,
          miniMaxH3StandardMode: ctx.miniMaxH3Variant === 'standard',
        },
      };
    },
  },
  {
    matches: [FLUX_3_VIDEO_MODEL_ID],
    base: { klingSuggestionsEnabled: true },
    resolve: (ctx) => {
      const policy = getFlux3ModePolicy(ctx.flux3Variant ?? 'smart');
      const placeholder: CapabilityPatch['promptPlaceholder'] = policy.inputKind === 'optional-start-image' && ctx.hasPrimarySelection && !ctx.hasActivePrimaryImage
        ? null // A selected-but-unusable primary falls back to the guards' explanation text.
        : policy.inputKind === 'source-video'
          ? { key: 'prompt.fluxExtend' }
          : policy.inputKind === 'keyframe-images'
            ? { key: 'prompt.fluxKeyframes', values: { count: policy.maxImages } }
            : policy.inputKind === 'first-last-images'
              ? { key: 'prompt.fluxFirstLast' }
              : ctx.hasActivePrimaryImage
                ? { key: 'prompt.fluxSmartMotion' }
                : { key: 'prompt.fluxSmartVideo' };
      return {
        supportsTailFrame: ctx.flux3Variant === 'first-last-frame',
        promptPlaceholder: placeholder,
        selection: {
          flux3KeyframesMode: ctx.flux3Variant === 'keyframes',
          flux3FflfMode: ctx.flux3Variant === 'first-last-frame',
        },
      };
    },
  },
  {
    matches: [JIMENG_MULTIFRAME_VIDEO_MODEL_ID],
    base: {
      supportsAnnotate: false, // Saved Multi-frame bars remain video workflows even while hidden from pickers.
      promptPlaceholder: { key: 'prompt.jimengFrames', values: { min: JIMENG_MULTIFRAME_MIN_IMAGES, max: JIMENG_MULTIFRAME_MAX_IMAGES, separator: '||' } },
    },
  },
  {
    matches: [FAL_SEEDANCE_25_VIDEO_MODEL_ID, JIMENG_SEEDANCE_25_VIDEO_MODEL_ID],
    resolve: (ctx) => {
      const isReferenceMode = ctx.seedance25Variant === 'reference';
      return {
        supportsTailFrame: ctx.seedance25Variant === 'smart',
        promptPlaceholder: isReferenceMode
          ? referencePlaceholder('Seedance 2.5', SEEDANCE25_REFERENCE_IMAGE_LIMIT, SEEDANCE25_REFERENCE_VIDEO_LIMIT, SEEDANCE25_REFERENCE_AUDIO_LIMIT)
          : ctx.hasPrimarySelection && !ctx.hasActivePrimaryImage
            ? null
            : { key: 'prompt.seedance25Smart' },
        referenceLimitToast: () => (isReferenceMode
          ? { message: `Seedance 2.5 Reference supports up to ${SEEDANCE25_REFERENCE_IMAGE_LIMIT} image references.`, durationMs: 4000 }
          : { message: 'Seedance 2.5 Smart doesn\'t use references — tagged references were removed. Switch to Reference mode to use them.', durationMs: 4000 }), // Smart runs drop them at submit, so say so up front.
        selection: { seedance25ReferenceMode: isReferenceMode },
      };
    },
  },
  {
    matches: [JIMENG_SEEDANCE_2_VIDEO_MODEL_ID],
    resolve: (ctx) => ({
      supportsTailFrame: ctx.seedance2Variant === 'smart',
      promptPlaceholder: ctx.seedance2Variant === 'reference'
        ? referencePlaceholder('Seedance 2 (JM CLI)', SEEDANCE_REFERENCE_IMAGE_LIMIT, SEEDANCE_REFERENCE_VIDEO_LIMIT, SEEDANCE_REFERENCE_AUDIO_LIMIT)
        : ctx.hasPrimarySelection && !ctx.hasActivePrimaryImage
          ? null
          : { key: 'prompt.seedanceJimengSmart' },
      selection: { seedance2ReferenceMode: ctx.seedance2Variant === 'reference' },
    }),
  },
  {
    matches: [SEEDANCE_2_VIDEO_MODEL_ID, FAL_SEEDANCE_2_VIDEO_MODEL_ID],
    resolve: (ctx, modelId) => {
      const isVolcengineSelector = modelId === SEEDANCE_2_VIDEO_MODEL_ID;
      // Only the Volcengine selector can opt into the larger Seedance 2.5 reference envelope.
      const limits = getSeedance2VolcengineReferenceLimits(isVolcengineSelector ? (ctx.seedance2VolcengineModel ?? 'standard') : undefined);
      const volcengineModel = getSeedance2VolcengineModelCapabilities(ctx.seedance2VolcengineModel);
      const modelLabel = isVolcengineSelector && volcengineModel.family === '2.5' ? volcengineModel.label : 'Seedance 2';
      return {
        ...(isVolcengineSelector ? { provider: volcengineModel.provider } : {}),
        supportsTailFrame: ctx.seedance2Variant === 'smart',
        promptPlaceholder: ctx.seedance2Variant === 'edit'
          ? { key: 'prompt.seedanceEdit' }
          : ctx.seedance2Variant === 'extend'
            ? {
                key: isVolcengineSelector && volcengineModel.family === '2.5' ? 'prompt.seedanceExtendImages' : 'prompt.seedanceExtend',
                values: { model: modelLabel, videos: limits.videos },
              }
            : ctx.seedance2Variant === 'reference'
              ? referencePlaceholder(modelLabel, limits.images, limits.videos, limits.audios)
              : ctx.hasPrimarySelection && !ctx.hasActivePrimaryImage
                ? null
                : { key: 'prompt.seedanceSmart' },
        referenceLimitToast: modelId === FAL_SEEDANCE_2_VIDEO_MODEL_ID && ctx.seedance2Variant === 'smart'
          ? () => ({ message: 'Seedance 2 Smart doesn\'t use references — tagged references were removed. Switch to Reference mode to use them.', durationMs: 4000 }) // FAL Smart runs drop them at submit, so say so up front.
          : null,
        selection: {
          // Seedance multimodal modes label the merged selected and tagged refs; Edit/Extend stay Volcengine-only.
          seedance2ReferenceMode: ctx.seedance2Variant === 'reference'
            || (isVolcengineSelector && (ctx.seedance2Variant === 'edit' || ctx.seedance2Variant === 'extend')),
        },
      };
    },
  },
];

const ruleMatches = (rule: ModelUiCapabilityRule, modelId: string): boolean => (
  typeof rule.matches === 'function' ? rule.matches(modelId) : rule.matches.includes(modelId)
);

export const getModelUiCapabilities = (
  modelId: string,
  ctx: ModelUiCapabilityContext = {},
  t: Translate = englishMessage,
): ModelUiCapabilities => {
  const rule = MODEL_UI_CAPABILITY_RULES.find(candidate => ruleMatches(candidate, modelId));
  const base = rule?.base ?? {};
  const resolved = rule?.resolve?.(ctx, modelId, t) ?? {};
  const selection: ModelUiSelectionFlags = {
    ...DEFAULT_SELECTION,
    ...base.selection,
    ...resolved.selection,
  };
  selection.multimodalReferenceMode = selection.seedance2ReferenceMode
    || selection.seedance25ReferenceMode
    || selection.miniMaxH3ReferenceMode
    || selection.happyWanAction !== undefined
    || selection.klingV4GenerateMode
    || selection.museVideo2GenerateMode
    || selection.flux3KeyframesMode;
  const merged = {
    id: modelId,
    provider: getSeedream55ModelProvider(modelId) ?? getVideoModelProvider(modelId),
    supportsTailFrame: false,
    maxReferenceImages: getMaxReferenceImages(modelId as FalModelId),
    referenceLimitToast: null,
    promptPlaceholder: null,
    supportsAnnotate: !isVideoModelId(modelId), // Annotate is an image-editing workflow.
    supportsCameraSettings: false,
    klingSuggestionsEnabled: false,
    showNegativePrompt: false,
    ...base,
    ...resolved,
    selection,
  };
  return {
    ...merged,
    promptPlaceholder: merged.promptPlaceholder ? t(merged.promptPlaceholder.key, {
      ...merged.promptPlaceholder.values,
      shortcut: t('prompt.generateShortcut'),
    }) : null,
    // Models whose active mode merges refs under @-labels get mention suggestions too.
    klingSuggestionsEnabled: merged.klingSuggestionsEnabled || selection.multimodalReferenceMode,
  };
};
