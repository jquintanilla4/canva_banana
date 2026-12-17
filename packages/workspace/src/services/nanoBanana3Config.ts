import type { MessageKey } from '../../../localization/index.mjs';
import type { UiMessage } from '../localization/uiMessage';
import type {
  CanvasImage,
  NanoBanana3AnnotationMode,
  NanoBanana3AspectRatio,
  NanoBanana3Background,
  NanoBanana3LayerCount,
  NanoBanana3Mode,
  NanoBanana3OutputFormat,
  NanoBanana3PerceptionTask,
  NanoBanana3Resolution,
  NanoBanana3SegmentPlacement,
  NanoBanana3Settings,
  NanoBanana3UpsampleResolution,
  NanoBananaThinkingLevel,
} from '../types';

export type {
  NanoBanana3AnnotationMode,
  NanoBanana3AspectRatio,
  NanoBanana3Background,
  NanoBanana3LayerCount,
  NanoBanana3Mode,
  NanoBanana3OutputFormat,
  NanoBanana3PerceptionTask,
  NanoBanana3Resolution,
  NanoBanana3SegmentPlacement,
  NanoBanana3Settings,
  NanoBanana3UpsampleResolution,
} from '../types';

export const NANO_BANANA_3_MODEL_ID = 'google/nano-banana-3' as const;

export const NANO_BANANA_3_ENDPOINTS = {
  text: 'google/nano-banana-3',
  edit: 'google/nano-banana-3/edit',
  videoToImage: 'google/nano-banana-3/video-to-image',
  upsample: 'google/nano-banana-3/upsample',
  svgLayering: 'google/nano-banana-3/svg-layering',
  segment: 'google/nano-banana-3/segment',
  layerDecomposition: 'google/nano-banana-3/layer-decomposition',
  densePerception: 'google/nano-banana-3/dense-perception',
} as const;

export type NanoBanana3Endpoint = (typeof NANO_BANANA_3_ENDPOINTS)[keyof typeof NANO_BANANA_3_ENDPOINTS];

export const NANO_BANANA_3_ENDPOINT_LIST: readonly NanoBanana3Endpoint[] = Object.values(NANO_BANANA_3_ENDPOINTS);

export const NANO_BANANA_3_MAX_OUTPUT_IMAGES = 4;
export const NANO_BANANA_3_MAX_INPUT_IMAGES = 14;
export const NANO_BANANA_3_MAX_VIDEO_BYTES = 15 * 1024 * 1024;
export const NANO_BANANA_3_MAX_SEGMENT_OBJECTS = 10;
export const NANO_BANANA_3_MIN_LAYERS = 3;
export const NANO_BANANA_3_MAX_LAYERS = 6;

export const NANO_BANANA_3_DEFAULTS: NanoBanana3Settings = {
  mode: 'create',
  aspectRatio: 'auto',
  resolution: '1K',
  thinkingLevel: 'medium',
  background: 'auto',
  outputFormat: 'png',
  webSearch: false,
  imageSearch: false,
  annotationMode: 'mask',
  systemPrompt: '',
  videoUrl: '',
  segmentPlacement: 'original',
  segmentObjects: '',
  numLayers: 4,
  layerDescriptions: '',
  perceptionTask: 'instance_segmentation',
  perceptionTarget: '',
};

export const NANO_BANANA_3_MODE_OPTIONS: ReadonlyArray<{
  value: NanoBanana3Mode;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'create', label: 'Create / Edit', labelKey: 'model.option.nb3ModeCreate' },
  { value: 'layers', label: 'Layerize', labelKey: 'model.option.nb3ModeLayers' },
  { value: 'perception', label: 'Perception', labelKey: 'model.option.nb3ModePerception' },
  { value: 'segment', label: 'Segment', labelKey: 'model.option.nb3ModeSegment' },
  { value: 'upsample', label: 'Upscale', labelKey: 'model.option.nb3ModeUpsample' },
];

export const NANO_BANANA_3_ASPECT_RATIO_OPTIONS: ReadonlyArray<{
  value: NanoBanana3AspectRatio;
  label: string;
  labelKey?: MessageKey;
}> = [
  { value: 'auto', label: 'Auto (default)', labelKey: 'picker.autoDefault' },
  ...([
    '21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16', '4:1', '1:4', '8:1', '1:8',
  ] as const).map(value => ({ value, label: value })),
];

export const NANO_BANANA_3_RESOLUTION_OPTIONS: ReadonlyArray<{
  value: NanoBanana3Resolution;
  label: string;
  labelKey?: MessageKey;
}> = [
  { value: '1K', label: '1K (default)', labelKey: 'model.option.nb3Resolution1kDefault' },
  { value: '2K', label: '2K' },
  { value: '4K', label: '4K' },
  { value: '8K', label: '8K' },
];

export const NANO_BANANA_3_UPSAMPLE_RESOLUTION_OPTIONS: ReadonlyArray<{
  value: NanoBanana3UpsampleResolution;
  label: string;
  labelKey?: MessageKey;
}> = [
  { value: '2K', label: '2K (default)', labelKey: 'model.option.nb3Resolution2kDefault' },
  { value: '4K', label: '4K' },
  { value: '8K', label: '8K' },
];

export const NANO_BANANA_3_THINKING_LEVEL_OPTIONS: ReadonlyArray<{
  value: NanoBananaThinkingLevel;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'minimal', label: 'Minimal', labelKey: 'model.option.minimal' },
  { value: 'medium', label: 'Medium', labelKey: 'model.option.medium' },
  { value: 'high', label: 'High', labelKey: 'model.option.high' },
];

export const NANO_BANANA_3_BACKGROUND_OPTIONS: ReadonlyArray<{
  value: NanoBanana3Background;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'auto', label: 'Auto', labelKey: 'picker.auto' },
  { value: 'transparent', label: 'Transparent', labelKey: 'model.option.transparent' },
  { value: 'opaque', label: 'Opaque', labelKey: 'model.option.opaque' },
];

export const NANO_BANANA_3_OUTPUT_FORMAT_OPTIONS: ReadonlyArray<{
  value: NanoBanana3OutputFormat;
  label: string;
}> = [
  { value: 'png', label: 'PNG' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'webp', label: 'WebP' },
];

export const NANO_BANANA_3_ANNOTATION_MODE_OPTIONS: ReadonlyArray<{
  value: NanoBanana3AnnotationMode;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'mask', label: 'Mask (edit painted area)', labelKey: 'model.option.ideogramMask' },
  { value: 'reference', label: 'Visual reference', labelKey: 'model.option.ideogramVisualReference' },
];

export const NANO_BANANA_3_SEGMENT_PLACEMENT_OPTIONS: ReadonlyArray<{
  value: NanoBanana3SegmentPlacement;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'original', label: 'Original', labelKey: 'model.option.nb3PlacementOriginal' },
  { value: 'centered', label: 'Centered', labelKey: 'model.option.nb3PlacementCentered' },
];

export const NANO_BANANA_3_NUM_LAYERS_OPTIONS: ReadonlyArray<{
  value: `${NanoBanana3LayerCount}`;
  label: string;
}> = [
  { value: '3', label: '3' },
  { value: '4', label: '4' },
  { value: '5', label: '5' },
  { value: '6', label: '6' },
];

export const NANO_BANANA_3_PERCEPTION_TASK_OPTIONS: ReadonlyArray<{
  value: NanoBanana3PerceptionTask;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'instance_segmentation', label: 'Instance Segmentation', labelKey: 'model.option.nb3TaskInstanceSegmentation' },
  { value: 'metric_depth', label: 'Metric Depth', labelKey: 'model.option.nb3TaskMetricDepth' },
  { value: 'surface_normals', label: 'Surface Normals', labelKey: 'model.option.nb3TaskSurfaceNormals' },
];

export const getNanoBanana3SelectorModelId = (
  modelId: string | undefined,
): typeof NANO_BANANA_3_MODEL_ID | undefined => (
  NANO_BANANA_3_ENDPOINT_LIST.some(endpoint => endpoint === modelId)
    ? NANO_BANANA_3_MODEL_ID
    : undefined
);

export const isNanoBanana3Model = (modelId: string | undefined): boolean =>
  getNanoBanana3SelectorModelId(modelId) !== undefined;

export const getNanoBanana3ModeFromEndpoint = (
  modelId: string | undefined,
): NanoBanana3Mode | undefined => {
  switch (modelId) {
    case NANO_BANANA_3_ENDPOINTS.upsample: return 'upsample';
    case NANO_BANANA_3_ENDPOINTS.svgLayering: return 'svg';
    case NANO_BANANA_3_ENDPOINTS.segment: return 'segment';
    case NANO_BANANA_3_ENDPOINTS.layerDecomposition: return 'layers';
    case NANO_BANANA_3_ENDPOINTS.densePerception: return 'perception';
    case NANO_BANANA_3_ENDPOINTS.text:
    case NANO_BANANA_3_ENDPOINTS.edit:
    case NANO_BANANA_3_ENDPOINTS.videoToImage: return 'create';
    default: return undefined;
  }
};

export const isNanoBanana3Mode = (value: unknown): value is NanoBanana3Mode =>
  value === 'svg' || NANO_BANANA_3_MODE_OPTIONS.some(option => option.value === value);

export const isNanoBanana3AspectRatio = (value: unknown): value is NanoBanana3AspectRatio =>
  NANO_BANANA_3_ASPECT_RATIO_OPTIONS.some(option => option.value === value);

export const isNanoBanana3Resolution = (value: unknown): value is NanoBanana3Resolution =>
  value === '1K' || value === '2K' || value === '4K' || value === '8K';

export const isNanoBanana3UpsampleResolution = (value: unknown): value is NanoBanana3UpsampleResolution =>
  value === '2K' || value === '4K' || value === '8K';

export const isNanoBanana3ThinkingLevel = (value: unknown): value is NanoBananaThinkingLevel =>
  value === 'minimal' || value === 'medium' || value === 'high';

export const isNanoBanana3Background = (value: unknown): value is NanoBanana3Background =>
  value === 'auto' || value === 'transparent' || value === 'opaque';

export const isNanoBanana3OutputFormat = (value: unknown): value is NanoBanana3OutputFormat =>
  value === 'png' || value === 'jpeg' || value === 'webp';

export const isNanoBanana3AnnotationMode = (value: unknown): value is NanoBanana3AnnotationMode =>
  value === 'mask' || value === 'reference';

export const isNanoBanana3SegmentPlacement = (value: unknown): value is NanoBanana3SegmentPlacement =>
  value === 'original' || value === 'centered';

export const isNanoBanana3PerceptionTask = (value: unknown): value is NanoBanana3PerceptionTask =>
  value === 'instance_segmentation' || value === 'metric_depth' || value === 'surface_normals';

export const isNanoBanana3LayerCount = (value: unknown): value is NanoBanana3LayerCount =>
  value === 3 || value === 4 || value === 5 || value === 6;

export const parseNanoBanana3List = (value: string): string[] => {
  const trimmed = value.trim();
  if (!trimmed) return [];
  const separator = /\r?\n/.test(trimmed) ? /\r?\n+/ : /[,;]+/;
  return trimmed.split(separator).map(item => item.trim()).filter(Boolean);
};

export const parseNanoBanana3ListPrompt = (prompt: string, savedList = '', inline = true) => {
  if (!inline || savedList.trim()) return { items: parseNanoBanana3List(savedList), instructions: prompt.trim() };
  const lines = prompt.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const divider = lines.indexOf('---');
  if (divider > 0) return { items: lines.slice(0, divider), instructions: lines.slice(divider + 1).join('\n') };
  return lines.length > 1 ? { items: lines, instructions: '' } : { items: [], instructions: prompt.trim() };
};

export const validateNanoBanana3SegmentObjects = (
  items: string[],
): { valid: true; items: string[] } | { valid: false; reasonKey: MessageKey } => {
  if (items.length > NANO_BANANA_3_MAX_SEGMENT_OBJECTS) {
    return { valid: false, reasonKey: 'model.status.nb3SegmentObjectsLimit' };
  }
  return { valid: true, items };
};

export const validateNanoBanana3LayerDescriptions = (
  items: string[],
): { valid: true; items: string[] } | { valid: false; reasonKey: MessageKey } => {
  if (items.length > 0 && (items.length < NANO_BANANA_3_MIN_LAYERS || items.length > NANO_BANANA_3_MAX_LAYERS)) {
    return { valid: false, reasonKey: 'model.status.nb3LayerDescriptionsCount' };
  }
  return { valid: true, items };
};

export const validateNanoBanana3VideoUrl = (
  value: string,
): { valid: true; url: string } | { valid: false; reasonKey: MessageKey } => {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true, url: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return { valid: true, url: trimmed };
    }
  } catch {
    return { valid: false, reasonKey: 'model.status.nb3InvalidVideoUrl' };
  }
  return { valid: false, reasonKey: 'model.status.nb3InvalidVideoUrl' };
};

export const normalizeNanoBanana3ResolutionForMode = (
  mode: NanoBanana3Mode,
  resolution: NanoBanana3Resolution,
): NanoBanana3Resolution => (
  mode === 'upsample' && resolution === '1K' ? '2K' : resolution
);

export const resolveNanoBanana3Settings = (
  raw: unknown,
  endpointModelId?: string,
): NanoBanana3Settings => {
  const record = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const inferredMode = getNanoBanana3ModeFromEndpoint(endpointModelId) ?? NANO_BANANA_3_DEFAULTS.mode;
  const mode = isNanoBanana3Mode(record.mode) ? record.mode : inferredMode;
  const rawAspectRatio = record.aspectRatio === 'default' ? 'auto' : record.aspectRatio;
  const aspectRatio = isNanoBanana3AspectRatio(rawAspectRatio) ? rawAspectRatio : NANO_BANANA_3_DEFAULTS.aspectRatio;
  const rawResolution = isNanoBanana3Resolution(record.resolution)
    ? record.resolution
    : mode === 'create' || mode === 'svg'
      ? NANO_BANANA_3_DEFAULTS.resolution
      : '2K';
  const resolution = normalizeNanoBanana3ResolutionForMode(mode, rawResolution);
  const defaultThinking: NanoBananaThinkingLevel = mode === 'layers' || mode === 'perception' ? 'high' : NANO_BANANA_3_DEFAULTS.thinkingLevel;
  const thinkingLevel = isNanoBanana3ThinkingLevel(record.thinkingLevel) ? record.thinkingLevel : defaultThinking;
  const background = isNanoBanana3Background(record.background) ? record.background : NANO_BANANA_3_DEFAULTS.background;
  const outputFormat: NanoBanana3OutputFormat = isNanoBanana3OutputFormat(record.outputFormat) ? record.outputFormat : NANO_BANANA_3_DEFAULTS.outputFormat;
  const parsedNumLayers = typeof record.numLayers === 'string' ? Number(record.numLayers) : record.numLayers;
  return {
    mode,
    ...(record.promptLayout === 'inline' ? { promptLayout: 'inline' } : {}),
    aspectRatio,
    resolution,
    thinkingLevel,
    background,
    outputFormat,
    webSearch: typeof record.webSearch === 'boolean' ? record.webSearch : NANO_BANANA_3_DEFAULTS.webSearch,
    imageSearch: typeof record.imageSearch === 'boolean' ? record.imageSearch : NANO_BANANA_3_DEFAULTS.imageSearch,
    annotationMode: isNanoBanana3AnnotationMode(record.annotationMode) ? record.annotationMode : NANO_BANANA_3_DEFAULTS.annotationMode,
    systemPrompt: typeof record.systemPrompt === 'string' ? record.systemPrompt : NANO_BANANA_3_DEFAULTS.systemPrompt,
    videoUrl: typeof record.videoUrl === 'string' ? record.videoUrl : NANO_BANANA_3_DEFAULTS.videoUrl,
    segmentPlacement: isNanoBanana3SegmentPlacement(record.segmentPlacement) ? record.segmentPlacement : NANO_BANANA_3_DEFAULTS.segmentPlacement,
    segmentObjects: typeof record.segmentObjects === 'string' ? record.segmentObjects : NANO_BANANA_3_DEFAULTS.segmentObjects,
    numLayers: isNanoBanana3LayerCount(parsedNumLayers) ? parsedNumLayers : NANO_BANANA_3_DEFAULTS.numLayers,
    layerDescriptions: typeof record.layerDescriptions === 'string' ? record.layerDescriptions : NANO_BANANA_3_DEFAULTS.layerDescriptions,
    perceptionTask: isNanoBanana3PerceptionTask(record.perceptionTask) ? record.perceptionTask : NANO_BANANA_3_DEFAULTS.perceptionTask,
    perceptionTarget: typeof record.perceptionTarget === 'string' ? record.perceptionTarget : NANO_BANANA_3_DEFAULTS.perceptionTarget,
  };
};

export const transitionNanoBanana3Mode = (
  current: NanoBanana3Settings,
  nextMode: NanoBanana3Mode,
): NanoBanana3Settings => {
  if (current.mode === nextMode) return current;
  let resolution = current.resolution;
  if (nextMode === 'upsample' && resolution === '1K') {
    resolution = '2K';
  } else if ((nextMode === 'segment' || nextMode === 'layers' || nextMode === 'perception') && resolution === '1K' && current.mode === 'create') {
    resolution = '2K';
  }
  let thinkingLevel = current.thinkingLevel;
  if ((nextMode === 'layers' || nextMode === 'perception') && current.thinkingLevel === 'medium') {
    thinkingLevel = 'high';
  }
  return {
    ...current,
    mode: nextMode,
    resolution,
    thinkingLevel,
  };
};

export const isNanoBanana3VideoRoute = (
  settings: NanoBanana3Settings,
  hasCanvasVideo: boolean,
): boolean => {
  if (settings.mode !== 'create') return false;
  if (hasCanvasVideo) return true;
  const check = validateNanoBanana3VideoUrl(settings.videoUrl);
  return check.valid && check.url.length > 0;
};

export const getNanoBanana3EffectiveOutputFormat = (
  settings: NanoBanana3Settings,
  isVideoRoute: boolean,
): NanoBanana3OutputFormat => (
  settings.mode === 'create' && !isVideoRoute && settings.background === 'transparent'
    ? 'png'
    : settings.outputFormat
);

export const getNanoBanana3StillInputs = (
  ids: readonly (string | null | undefined)[],
  images: readonly CanvasImage[],
): CanvasImage[] => {
  const inputs: CanvasImage[] = [];
  for (const id of new Set(ids)) {
    if (!id) continue;
    const image = images.find(item => item.id === id);
    if (image?.mediaType === 'image') inputs.push(image);
  }
  return inputs;
};

export type NanoBanana3SourceSize = Pick<CanvasImage, 'naturalWidth' | 'naturalHeight' | 'width' | 'height'>;

type NanoBanana3ValidationError = Exclude<UiMessage, string> | null;

const MAX_SUB_2K_PIXELS = 2048 * 1024;
const MIN_8K_INPUT_LONG_SIDE = 4096;

export const validateNanoBanana3Upsample = (
  resolution: NanoBanana3Resolution,
  inputs: readonly NanoBanana3SourceSize[],
): NanoBanana3ValidationError => {
  if (inputs.length < 1 || inputs.length > NANO_BANANA_3_MAX_INPUT_IMAGES) {
    return { key: 'model.status.nb3UpsampleImageLimit', values: { max: NANO_BANANA_3_MAX_INPUT_IMAGES } };
  }
  if (resolution === '8K' && inputs.some(image => {
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    return width * height <= MAX_SUB_2K_PIXELS && Math.max(width, height) < MIN_8K_INPUT_LONG_SIDE;
  })) return { key: 'model.status.nb3Upsample8kSource' };
  return null;
};

const svgSystemPromptTooLong = (value: string) => Array.from(value.trim()).length > 50000;

export const validateNanoBanana3Svg = (
  prompt: string,
  systemPrompt: string,
  imageCount: number,
): NanoBanana3ValidationError => {
  if (imageCount > NANO_BANANA_3_MAX_INPUT_IMAGES) {
    return { key: 'model.status.nb3ImageInputLimit', values: { max: NANO_BANANA_3_MAX_INPUT_IMAGES } };
  }
  const length = Array.from(prompt.trim()).length;
  if (length < 3 || length > 50000 || svgSystemPromptTooLong(systemPrompt)) {
    return { key: 'model.status.nb3SvgPromptLength' };
  }
  return null;
};

export interface NanoBanana3GuardInput {
  settings: NanoBanana3Settings;
  appMode: 'CANVAS' | 'ANNOTATE';
  prompt: string;
  stillInputs: readonly NanoBanana3SourceSize[];
  selectedStillImageCount: number;
  hasPrimaryImage: boolean;
  hasSourceVideo: boolean;
  hasStrokes: boolean;
  selectedMediaCount: number;
  referenceImageCount: number;
  uniqueStillImageCount: number;
  shortcut: string;
}

export interface NanoBanana3GuardEvaluation {
  error: NanoBanana3ValidationError;
  placeholder: UiMessage;
  placeholderExplainsError?: boolean;
  promptOptional: boolean;
  disablePromptInput: boolean;
  isVideoRoute: boolean;
}

export const evaluateNanoBanana3Guards = (input: NanoBanana3GuardInput): NanoBanana3GuardEvaluation => {
  const settings = resolveNanoBanana3Settings(input.settings);
  const videoUrlCheck = settings.mode === 'create' && !input.hasSourceVideo
    ? validateNanoBanana3VideoUrl(settings.videoUrl)
    : { valid: true as const, url: '' };
  const isVideoRoute = isNanoBanana3VideoRoute(settings, input.hasSourceVideo);

  if (settings.mode === 'upsample') {
    const effectiveResolution = normalizeNanoBanana3ResolutionForMode('upsample', settings.resolution);
    const error = validateNanoBanana3Upsample(effectiveResolution, input.stillInputs);
    const hint = error?.key === 'model.status.nb3Upsample8kSource' ? 'prompt.nb3UpsampleSmaller' : 'prompt.nb3UpsampleSelect';
    return {
      error,
      placeholderExplainsError: input.stillInputs.length === 0,
      placeholder: error
        ? { key: hint }
        : { key: 'prompt.nb3UpsampleReady', values: { count: input.stillInputs.length, resolution: effectiveResolution } },
      promptOptional: true,
      disablePromptInput: true,
      isVideoRoute: false,
    };
  }

  if (settings.mode === 'svg') {
    const error: NanoBanana3ValidationError = input.selectedMediaCount > input.selectedStillImageCount
      ? { key: 'model.status.nb3SvgStillsOnly' }
      : validateNanoBanana3Svg(input.prompt, settings.systemPrompt, input.uniqueStillImageCount);
    return {
      error,
      placeholderExplainsError: error?.key === 'model.status.nb3SvgPromptLength'
        && !svgSystemPromptTooLong(settings.systemPrompt),
      placeholder: { key: 'prompt.nb3Svg', values: { shortcut: input.shortcut } },
      promptOptional: false,
      disablePromptInput: false,
      isVideoRoute: false,
    };
  }

  if (settings.mode === 'segment') {
    const objectsCheck = validateNanoBanana3SegmentObjects(parseNanoBanana3ListPrompt(input.prompt).items);
    const hasObjects = objectsCheck.valid && objectsCheck.items.length > 0;
    let error: NanoBanana3ValidationError = null;
    if (objectsCheck.valid === false) {
      error = { key: objectsCheck.reasonKey, values: { max: NANO_BANANA_3_MAX_SEGMENT_OBJECTS } };
    } else if (!input.hasPrimaryImage) {
      error = { key: 'model.status.nb3SingleImageRequired' };
    } else if (input.selectedMediaCount > 1 || input.referenceImageCount > 0) {
      error = { key: 'model.status.nb3SingleImageOnly' };
    } else if (!hasObjects && !input.hasStrokes && !input.prompt.trim()) {
      error = { key: 'model.status.nb3SegmentTargetRequired' };
    }
    return {
      error,
      placeholderExplainsError: error?.key === 'model.status.nb3SingleImageRequired' || error?.key === 'model.status.nb3SegmentTargetRequired',
      placeholder: !input.hasPrimaryImage
        ? { key: 'prompt.nb3SegmentSelect' }
        : input.hasStrokes
          ? { key: 'prompt.nb3SegmentMarked', values: { shortcut: input.shortcut } }
          : { key: 'prompt.nb3SegmentDescribe', values: { shortcut: input.shortcut } },
      promptOptional: hasObjects || input.hasStrokes,
      disablePromptInput: false,
      isVideoRoute: false,
    };
  }

  if (settings.mode === 'layers') {
    const layersCheck = validateNanoBanana3LayerDescriptions(parseNanoBanana3ListPrompt(input.prompt).items);
    let error: NanoBanana3ValidationError = null;
    if (layersCheck.valid === false) {
      error = { key: layersCheck.reasonKey };
    } else if (!input.hasPrimaryImage) {
      error = { key: 'model.status.nb3SingleImageRequired' };
    } else if (input.selectedMediaCount > 1 || input.referenceImageCount > 0) {
      error = { key: 'model.status.nb3SingleImageOnly' };
    }
    return {
      error,
      placeholderExplainsError: error?.key === 'model.status.nb3SingleImageRequired',
      placeholder: input.hasPrimaryImage
        ? { key: 'prompt.nb3LayersReady', values: { shortcut: input.shortcut } }
        : { key: 'prompt.nb3LayersSelect' },
      promptOptional: true,
      disablePromptInput: false,
      isVideoRoute: false,
    };
  }

  if (settings.mode === 'perception') {
    let error: NanoBanana3ValidationError = null;
    if (!input.hasPrimaryImage) {
      error = { key: 'model.status.nb3SingleImageRequired' };
    } else if (input.selectedMediaCount > 1 || input.referenceImageCount > 0) {
      error = { key: 'model.status.nb3SingleImageOnly' };
    }
    return {
      error,
      placeholderExplainsError: error?.key === 'model.status.nb3SingleImageRequired',
      placeholder: !input.hasPrimaryImage
        ? { key: 'prompt.nb3PerceptionSelect' }
        : settings.perceptionTask === 'instance_segmentation'
          ? { key: 'prompt.nb3PerceptionInstance', values: { shortcut: input.shortcut } }
          : { key: 'prompt.nb3PerceptionMap', values: { shortcut: input.shortcut } },
      promptOptional: true,
      disablePromptInput: false,
      isVideoRoute: false,
    };
  }

  const usesAnnotationRefSlot = !isVideoRoute && input.hasPrimaryImage && input.hasStrokes && settings.annotationMode === 'reference';
  const totalCreateImageInputs = input.uniqueStillImageCount + (usesAnnotationRefSlot ? 1 : 0);
  let error: NanoBanana3ValidationError = null;
  if (videoUrlCheck.valid === false) {
    error = { key: videoUrlCheck.reasonKey };
  } else if (totalCreateImageInputs > NANO_BANANA_3_MAX_INPUT_IMAGES) {
    error = { key: 'model.status.nb3ImageInputLimit', values: { max: NANO_BANANA_3_MAX_INPUT_IMAGES } };
  }

  const placeholder: UiMessage = isVideoRoute
    ? { key: 'prompt.nb3VideoToImage', values: { shortcut: input.shortcut } }
    : input.hasPrimaryImage
      ? input.appMode === 'ANNOTATE'
        ? settings.annotationMode === 'mask'
          ? { key: 'prompt.nb3EditMask', values: { shortcut: input.shortcut } }
          : { key: 'prompt.nb3EditReference', values: { shortcut: input.shortcut } }
        : { key: 'prompt.nb3Edit', values: { shortcut: input.shortcut } }
      : { key: 'prompt.nb3Create', values: { shortcut: input.shortcut } };

  return {
    error,
    placeholder,
    promptOptional: false,
    disablePromptInput: false,
    isVideoRoute,
  };
};
