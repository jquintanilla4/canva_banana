import { englishMessage, renderUiMessage } from '../localization/uiMessage';
import type { GenerationFalOptions, NanoBananaThinkingLevel } from '../types';
import { resolveImageRunOutputCount, type ImageRunSettingsValidation } from './imageRunSettings';
import {
  getNanoBanana3EffectiveOutputFormat,
  isNanoBanana3VideoRoute,
  NANO_BANANA_3_ENDPOINTS,
  NANO_BANANA_3_MAX_INPUT_IMAGES,
  NANO_BANANA_3_MAX_OUTPUT_IMAGES,
  NANO_BANANA_3_MAX_SEGMENT_OBJECTS,
  NANO_BANANA_3_MODEL_ID,
  normalizeNanoBanana3ResolutionForMode,
  parseNanoBanana3ListPrompt,
  resolveNanoBanana3Settings,
  validateNanoBanana3LayerDescriptions,
  validateNanoBanana3SegmentObjects,
  validateNanoBanana3VideoUrl,
  validateNanoBanana3Svg,
  type NanoBanana3AnnotationMode,
  type NanoBanana3AspectRatio,
  type NanoBanana3Background,
  type NanoBanana3LayerCount,
  type NanoBanana3Mode,
  type NanoBanana3OutputFormat,
  type NanoBanana3PerceptionTask,
  type NanoBanana3Resolution,
  type NanoBanana3SegmentPlacement,
  type NanoBanana3Settings,
  type NanoBanana3UpsampleResolution,
} from './nanoBanana3Config';

export type NanoBanana3Route =
  | 'text'
  | 'edit'
  | 'videoToImage'
  | 'svgLayering'
  | 'upsample'
  | 'segment'
  | 'layerDecomposition'
  | 'densePerception';

interface NanoBanana3RunSettingsBase {
  readonly modelId: typeof NANO_BANANA_3_MODEL_ID;
  readonly mode: NanoBanana3Mode;
  readonly settings: NanoBanana3Settings;
  readonly seed?: number;
}

export interface NanoBanana3TextRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'text';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.text;
  readonly aspectRatio: NanoBanana3AspectRatio;
  readonly resolution: NanoBanana3Resolution;
  readonly thinkingLevel: NanoBananaThinkingLevel;
  readonly background: NanoBanana3Background;
  readonly outputFormat: NanoBanana3OutputFormat;
  readonly webSearch: boolean;
  readonly imageSearch: boolean;
  readonly systemPrompt: string;
  readonly numImages?: number;
}

export interface NanoBanana3EditRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'edit';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.edit;
  readonly aspectRatio: NanoBanana3AspectRatio;
  readonly resolution: NanoBanana3Resolution;
  readonly thinkingLevel: NanoBananaThinkingLevel;
  readonly background: NanoBanana3Background;
  readonly outputFormat: NanoBanana3OutputFormat;
  readonly webSearch: boolean;
  readonly imageSearch: boolean;
  readonly annotationMode: NanoBanana3AnnotationMode;
  readonly hasMask: boolean;
  readonly systemPrompt: string;
  readonly numImages?: number;
}

export interface NanoBanana3VideoToImageRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'videoToImage';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.videoToImage;
  readonly aspectRatio: NanoBanana3AspectRatio;
  readonly resolution: NanoBanana3Resolution;
  readonly thinkingLevel: NanoBananaThinkingLevel;
  readonly outputFormat: NanoBanana3OutputFormat;
  readonly webSearch: boolean;
  readonly systemPrompt: string;
  readonly videoUrl: string;
  readonly numImages?: number;
}

export interface NanoBanana3SvgRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'svgLayering';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.svgLayering;
  readonly aspectRatio: NanoBanana3AspectRatio;
  readonly resolution: NanoBanana3Resolution;
  readonly thinkingLevel: NanoBananaThinkingLevel;
  readonly systemPrompt: string;
}

export interface NanoBanana3UpsampleRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'upsample';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.upsample;
  readonly resolution: NanoBanana3UpsampleResolution;
  readonly outputFormat: NanoBanana3OutputFormat;
}

export interface NanoBanana3SegmentRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'segment';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.segment;
  readonly aspectRatio: NanoBanana3AspectRatio;
  readonly resolution: NanoBanana3Resolution;
  readonly thinkingLevel: NanoBananaThinkingLevel;
  readonly placement: NanoBanana3SegmentPlacement;
  readonly instructions: string;
  readonly objects: readonly string[];
  readonly hasMarkedImage: boolean;
}

export interface NanoBanana3LayerDecompositionRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'layerDecomposition';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.layerDecomposition;
  readonly aspectRatio: NanoBanana3AspectRatio;
  readonly resolution: NanoBanana3Resolution;
  readonly thinkingLevel: NanoBananaThinkingLevel;
  readonly numLayers: NanoBanana3LayerCount;
  readonly instructions: string;
  readonly layerDescriptions: readonly string[];
}

export interface NanoBanana3DensePerceptionRunSettings extends NanoBanana3RunSettingsBase {
  readonly route: 'densePerception';
  readonly endpoint: typeof NANO_BANANA_3_ENDPOINTS.densePerception;
  readonly aspectRatio: NanoBanana3AspectRatio;
  readonly resolution: NanoBanana3Resolution;
  readonly thinkingLevel: NanoBananaThinkingLevel;
  readonly task: NanoBanana3PerceptionTask;
  readonly instructions: string;
  readonly target: string;
}

export type NanoBanana3RunSettings =
  | NanoBanana3TextRunSettings
  | NanoBanana3EditRunSettings
  | NanoBanana3VideoToImageRunSettings
  | NanoBanana3SvgRunSettings
  | NanoBanana3UpsampleRunSettings
  | NanoBanana3SegmentRunSettings
  | NanoBanana3LayerDecompositionRunSettings
  | NanoBanana3DensePerceptionRunSettings;

export interface NanoBanana3RunSettingsInput {
  settings?: Partial<NanoBanana3Settings>;
  endpointModelId?: string;
  prompt?: string;
  hasSourceImage?: boolean;
  imageCount?: number;
  hasSourceVideo?: boolean;
  hasMask?: boolean;
  hasMarkedImage?: boolean;
  numImages?: unknown;
  seed?: unknown;
}

export const resolveNanoBanana3RunSettings = (
  input: NanoBanana3RunSettingsInput,
  validation: ImageRunSettingsValidation = 'strict',
): NanoBanana3RunSettings => {
  const settings = resolveNanoBanana3Settings(input.settings, input.endpointModelId);
  const seed = typeof input.seed === 'number' && Number.isInteger(input.seed) ? input.seed : undefined;
  const prompt = (input.prompt ?? '').trim();
  if (validation === 'strict' && ['segment', 'layers', 'perception'].includes(settings.mode)) {
    settings.promptLayout = 'inline';
  }
  const inline = settings.promptLayout === 'inline';
  const base = {
    modelId: NANO_BANANA_3_MODEL_ID,
    mode: settings.mode,
    settings,
    ...(seed !== undefined ? { seed } : {}),
  } as const;

  if (settings.mode === 'svg') {
    const systemPrompt = settings.systemPrompt.trim();
    const error = validateNanoBanana3Svg(prompt, systemPrompt, input.imageCount ?? 0);
    if (validation === 'strict' && error) throw new Error(renderUiMessage(error, englishMessage));
    return {
      ...base,
      settings: { ...settings, systemPrompt },
      route: 'svgLayering',
      endpoint: NANO_BANANA_3_ENDPOINTS.svgLayering,
      aspectRatio: settings.aspectRatio,
      resolution: settings.resolution,
      thinkingLevel: settings.thinkingLevel,
      systemPrompt,
    };
  }

  if (settings.mode === 'upsample') {
    const count = input.imageCount ?? (input.hasSourceImage ? 1 : 0);
    if (validation === 'strict' && (count < 1 || count > NANO_BANANA_3_MAX_INPUT_IMAGES)) {
      throw new Error(englishMessage('model.status.nb3UpsampleImageLimit', { max: NANO_BANANA_3_MAX_INPUT_IMAGES }));
    }
    const resolution = normalizeNanoBanana3ResolutionForMode('upsample', settings.resolution) as NanoBanana3UpsampleResolution;
    return {
      ...base,
      settings: { ...settings, resolution },
      route: 'upsample',
      endpoint: NANO_BANANA_3_ENDPOINTS.upsample,
      resolution,
      outputFormat: settings.outputFormat,
    };
  }

  if (settings.mode === 'segment') {
    const { items, instructions } = parseNanoBanana3ListPrompt(prompt, settings.segmentObjects, inline);
    const objectCheck = validateNanoBanana3SegmentObjects(items);
    if (validation === 'strict' && objectCheck.valid === false) {
      throw new Error(englishMessage(objectCheck.reasonKey, { max: NANO_BANANA_3_MAX_SEGMENT_OBJECTS }));
    }
    const objects = objectCheck.valid ? objectCheck.items : [];
    const hasMarkedImage = Boolean(input.hasMarkedImage);
    if (validation === 'strict' && !input.hasSourceImage) {
      throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
    }
    if (validation === 'strict' && objects.length === 0 && !hasMarkedImage && !prompt) {
      throw new Error(englishMessage('model.status.nb3SegmentTargetRequired'));
    }
    return {
      ...base,
      route: 'segment',
      endpoint: NANO_BANANA_3_ENDPOINTS.segment,
      aspectRatio: settings.aspectRatio,
      resolution: settings.resolution,
      thinkingLevel: settings.thinkingLevel,
      placement: settings.segmentPlacement,
      objects,
      instructions,
      hasMarkedImage,
    };
  }

  if (settings.mode === 'layers') {
    const { items, instructions } = parseNanoBanana3ListPrompt(prompt, settings.layerDescriptions, inline);
    const layersCheck = validateNanoBanana3LayerDescriptions(items);
    if (validation === 'strict' && layersCheck.valid === false) {
      throw new Error(englishMessage(layersCheck.reasonKey));
    }
    if (validation === 'strict' && !input.hasSourceImage) {
      throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
    }
    return {
      ...base,
      route: 'layerDecomposition',
      endpoint: NANO_BANANA_3_ENDPOINTS.layerDecomposition,
      aspectRatio: settings.aspectRatio,
      resolution: settings.resolution,
      thinkingLevel: settings.thinkingLevel,
      numLayers: settings.numLayers,
      instructions,
      layerDescriptions: layersCheck.valid ? layersCheck.items : [],
    };
  }

  if (settings.mode === 'perception') {
    if (validation === 'strict' && !input.hasSourceImage) {
      throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
    }
    const instance = settings.perceptionTask === 'instance_segmentation';
    const savedTarget = instance ? settings.perceptionTarget.trim() : '';
    const readCategory = instance && inline && !savedTarget;
    const [category, ...notes] = prompt.split(/\r?\n/);
    return {
      ...base,
      route: 'densePerception',
      endpoint: NANO_BANANA_3_ENDPOINTS.densePerception,
      aspectRatio: settings.aspectRatio,
      resolution: settings.resolution,
      thinkingLevel: settings.thinkingLevel,
      task: settings.perceptionTask,
      target: readCategory ? category.trim() : savedTarget,
      instructions: readCategory ? notes.join('\n').trim() : prompt,
    };
  }

  const numImages = resolveImageRunOutputCount(input.numImages, NANO_BANANA_3_MAX_OUTPUT_IMAGES, validation);
  const hasSourceVideo = Boolean(input.hasSourceVideo);
  const videoUrlCheck = hasSourceVideo
    ? { valid: true as const, url: '' }
    : validateNanoBanana3VideoUrl(settings.videoUrl);
  if (validation === 'strict' && videoUrlCheck.valid === false) {
    throw new Error(englishMessage(videoUrlCheck.reasonKey));
  }
  const normalizedVideoUrl = videoUrlCheck.valid ? videoUrlCheck.url : '';
  const usesVideo = isNanoBanana3VideoRoute(settings, hasSourceVideo);
  const trimmedSystemPrompt = settings.systemPrompt.trim();

  if (usesVideo) {
    return {
      ...base,
      settings: { ...settings, systemPrompt: trimmedSystemPrompt, videoUrl: normalizedVideoUrl },
      route: 'videoToImage',
      endpoint: NANO_BANANA_3_ENDPOINTS.videoToImage,
      aspectRatio: settings.aspectRatio,
      resolution: settings.resolution,
      thinkingLevel: settings.thinkingLevel,
      outputFormat: settings.outputFormat,
      webSearch: settings.webSearch,
      systemPrompt: trimmedSystemPrompt,
      videoUrl: normalizedVideoUrl,
      ...(numImages !== undefined ? { numImages } : {}),
    };
  }

  const outputFormat = getNanoBanana3EffectiveOutputFormat(settings, false);
  const normalizedSettings: NanoBanana3Settings = {
    ...settings,
    outputFormat,
    systemPrompt: trimmedSystemPrompt,
    videoUrl: normalizedVideoUrl,
  };

  if (input.hasSourceImage) {
    return {
      ...base,
      settings: normalizedSettings,
      route: 'edit',
      endpoint: NANO_BANANA_3_ENDPOINTS.edit,
      aspectRatio: settings.aspectRatio,
      resolution: settings.resolution,
      thinkingLevel: settings.thinkingLevel,
      background: settings.background,
      outputFormat,
      webSearch: settings.webSearch,
      imageSearch: settings.imageSearch,
      annotationMode: settings.annotationMode,
      hasMask: Boolean(input.hasMask),
      systemPrompt: trimmedSystemPrompt,
      ...(numImages !== undefined ? { numImages } : {}),
    };
  }

  return {
    ...base,
    settings: normalizedSettings,
    route: 'text',
    endpoint: NANO_BANANA_3_ENDPOINTS.text,
    aspectRatio: settings.aspectRatio,
    resolution: settings.resolution,
    thinkingLevel: settings.thinkingLevel,
    background: settings.background,
    outputFormat,
    webSearch: settings.webSearch,
    imageSearch: settings.imageSearch,
    systemPrompt: trimmedSystemPrompt,
    ...(numImages !== undefined ? { numImages } : {}),
  };
};

export const serializeNanoBanana3GenerationOptions = (
  settings: NanoBanana3RunSettings,
): GenerationFalOptions => ({
  nanoBanana3: settings.settings,
  ...('numImages' in settings && settings.numImages !== undefined ? { numImages: settings.numImages } : {}),
});
