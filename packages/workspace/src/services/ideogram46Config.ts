import type { MessageKey } from '../../../localization/index.mjs';
import type {
  FalImageSizeOption,
  GenerationFalOptions,
  Ideogram46AnnotationMode,
  Ideogram46Background,
  Ideogram46ContextWindow,
  Ideogram46ContextWindowBox,
  Ideogram46EditPrecision,
  Ideogram46Quality,
  ImageDimensions,
} from '../types';

export const IDEOGRAM_46_MODEL_ID = 'ideogram/v4.6' as const;
export const IDEOGRAM_46_EDIT_MODEL_ID = 'ideogram/v4.6/edit' as const;
export const IDEOGRAM_46_LEGACY_MODEL_IDS = ['ideogram/v4.5', 'ideogram/v4.5/edit'] as const;
export const IDEOGRAM_46_MAX_OUTPUT_IMAGES = 8;
export const IDEOGRAM_46_MAX_2K_AREA = 2048 * 2048;
export const IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE = 256;
export const IDEOGRAM_46_CONTEXT_BOX_MAX_AREA = 2048 * 2048;
export const IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO = 6;

export const getIdeogram46SelectorModelId = (
  modelId: string | undefined,
): typeof IDEOGRAM_46_MODEL_ID | undefined => (
  modelId === IDEOGRAM_46_MODEL_ID
  || modelId === IDEOGRAM_46_EDIT_MODEL_ID
  || modelId === 'ideogram/v4.5'
  || modelId === 'ideogram/v4.5/edit'
    ? IDEOGRAM_46_MODEL_ID
    : undefined
);

export const isIdeogram46Model = (modelId: string | undefined): boolean =>
  getIdeogram46SelectorModelId(modelId) !== undefined;

export const IDEOGRAM_46_DEFAULTS = {
  ideogram46Quality: 'medium',
  ideogram46EditPrecision: 'regular',
  ideogram46Background: 'auto',
  ideogram46PromptExpansion: true,
  ideogram46AnnotationMode: 'mask',
  ideogram46ContextWindow: 'none',
  imageSizeSelection: 'auto',
  numImages: 1,
} as const satisfies GenerationFalOptions;

export const IDEOGRAM_46_QUALITY_OPTIONS: ReadonlyArray<{
  value: Ideogram46Quality;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'very_low', label: 'Very Low', labelKey: 'model.option.veryLow' },
  { value: 'low', label: 'Low', labelKey: 'model.option.low' },
  { value: 'medium', label: 'Medium', labelKey: 'model.option.medium' },
  { value: 'high', label: 'High', labelKey: 'model.option.high' },
];

export const IDEOGRAM_46_EDIT_PRECISION_OPTIONS: ReadonlyArray<{
  value: Ideogram46EditPrecision;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'regular', label: 'Regular', labelKey: 'model.option.regular' },
  { value: 'high', label: 'High (preserve unchanged pixels)', labelKey: 'model.option.highPrecision' },
];

export const IDEOGRAM_46_BACKGROUND_OPTIONS: ReadonlyArray<{
  value: Ideogram46Background;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'auto', label: 'Auto', labelKey: 'picker.auto' },
  { value: 'transparent', label: 'Transparent', labelKey: 'model.option.transparent' },
  { value: 'opaque', label: 'Opaque', labelKey: 'model.option.opaque' },
];

export const IDEOGRAM_46_PROMPT_EXPANSION_OPTIONS: ReadonlyArray<{
  value: 'true' | 'false';
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'true', label: 'ON', labelKey: 'common.on' },
  { value: 'false', label: 'OFF', labelKey: 'common.off' },
];

export const IDEOGRAM_46_ANNOTATION_MODE_OPTIONS: ReadonlyArray<{
  value: Ideogram46AnnotationMode;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'mask', label: 'Mask (edit painted area)', labelKey: 'model.option.ideogramMask' },
  { value: 'reference', label: 'Visual reference', labelKey: 'model.option.ideogramVisualReference' },
];

export const IDEOGRAM_46_CONTEXT_WINDOW_OPTIONS: ReadonlyArray<{
  value: Ideogram46ContextWindow;
  label: string;
  labelKey: MessageKey;
}> = [
  { value: 'none', label: 'Whole image', labelKey: 'model.option.ideogramWholeImage' },
  { value: 'auto', label: 'Auto (around mask)', labelKey: 'model.option.ideogramAutoMask' },
  { value: 'box', label: 'Custom box', labelKey: 'model.option.ideogramCustomBox' },
];

export const IDEOGRAM_46_IMAGE_SIZE_OPTIONS = [
  { value: 'auto', label: 'Auto (2K / match source)', labelKey: 'model.imageSize.ideogramAuto' },
  { value: 'square_hd', label: 'Square HD (1024x1024)', labelKey: 'model.imageSize.squareHd' },
  { value: 'landscape_4_3', label: 'Landscape 4:3 (1024x768)', labelKey: 'model.imageSize.landscape4x3' },
  { value: 'portrait_4_3', label: 'Portrait 3:4 (768x1024)', labelKey: 'model.imageSize.portrait3x4' },
  { value: 'landscape_16_9', label: 'Landscape 16:9 (1024x576)', labelKey: 'model.imageSize.landscape16x9' },
  { value: 'portrait_16_9', label: 'Portrait 9:16 (576x1024)', labelKey: 'model.imageSize.portrait9x16' },
  { value: '2048x2048', label: '2K Square (2048x2048)', labelKey: 'model.imageSize.square2k' },
  { value: '2560x1440', label: '2K Landscape 16:9 (2560x1440)', labelKey: 'model.imageSize.landscape16x9_2k' },
  { value: '1440x2560', label: '2K Portrait (1440x2560)', labelKey: 'model.imageSize.portrait2k' },
  { value: '4096x4096', label: '4K Square (4096x4096)', labelKey: 'model.imageSize.square4k' },
  { value: '4096x2304', label: '4K Landscape 16:9 (4096x2304)', labelKey: 'model.imageSize.landscape16x9_4k' },
  { value: '2304x4096', label: '4K Portrait (2304x4096)', labelKey: 'model.imageSize.portrait4k' },
] as const satisfies ReadonlyArray<{ value: FalImageSizeOption; label: string; labelKey: MessageKey }>;

export type Ideogram46ImageSize = (typeof IDEOGRAM_46_IMAGE_SIZE_OPTIONS)[number]['value'];

export const isIdeogram46Quality = (value: unknown): value is Ideogram46Quality =>
  IDEOGRAM_46_QUALITY_OPTIONS.some(option => option.value === value);

export const isIdeogram46EditPrecision = (value: unknown): value is Ideogram46EditPrecision =>
  value === 'regular' || value === 'high';

export const isIdeogram46Background = (value: unknown): value is Ideogram46Background =>
  value === 'auto' || value === 'transparent' || value === 'opaque';

export const isIdeogram46AnnotationMode = (value: unknown): value is Ideogram46AnnotationMode =>
  value === 'mask' || value === 'reference';

export const isIdeogram46ContextWindow = (value: unknown): value is Ideogram46ContextWindow =>
  value === 'none' || value === 'auto' || value === 'box';

export const isIdeogram46Over2kSize = (imageSize: unknown): boolean => {
  if (typeof imageSize !== 'string') return false;
  const match = imageSize.match(/^(\d+)x(\d+)$/);
  if (!match) return false;
  return Number(match[1]) * Number(match[2]) > IDEOGRAM_46_MAX_2K_AREA;
};

export const getIdeogram46QualityOptions = (isOver2kSize: boolean) =>
  IDEOGRAM_46_QUALITY_OPTIONS.filter(option => option.value !== 'very_low' || !isOver2kSize);

export const normalizeIdeogram46Quality = (
  value: unknown,
  isOver2kSize: boolean,
): Ideogram46Quality => (
  getIdeogram46QualityOptions(isOver2kSize).some(option => option.value === value) && isIdeogram46Quality(value)
    ? value
    : IDEOGRAM_46_DEFAULTS.ideogram46Quality
);

export const normalizeIdeogram46ContextWindowBox = (
  value: unknown,
): Ideogram46ContextWindowBox | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const xMin = record.xMin ?? record.x_min;
  const yMin = record.yMin ?? record.y_min;
  const xMax = record.xMax ?? record.x_max;
  const yMax = record.yMax ?? record.y_max;
  if (
    typeof xMin !== 'number'
    || typeof yMin !== 'number'
    || typeof xMax !== 'number'
    || typeof yMax !== 'number'
    || ![xMin, yMin, xMax, yMax].every(Number.isInteger)
  ) {
    return undefined;
  }
  if (xMin < 0 || yMin < 0 || xMax <= xMin || yMax <= yMin) {
    return undefined;
  }
  return { xMin, yMin, xMax, yMax };
};

export type Ideogram46ContextWindowBoxValidation =
  | { valid: true; box: Ideogram46ContextWindowBox }
  | { valid: false; reasonKey: MessageKey };

export const validateIdeogram46ContextWindowBox = (
  value: unknown,
  sourceDimensions?: ImageDimensions,
): Ideogram46ContextWindowBoxValidation => {
  if (sourceDimensions) {
    const sourceWidth = Math.floor(sourceDimensions.width);
    const sourceHeight = Math.floor(sourceDimensions.height);
    if (sourceWidth < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE || sourceHeight < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE) {
      return { valid: false, reasonKey: 'model.status.ideogramContextBoxSourceTooSmall' };
    }
  }
  const box = normalizeIdeogram46ContextWindowBox(value);
  if (!box) {
    return { valid: false, reasonKey: 'model.status.ideogramContextBoxMissing' };
  }
  if (sourceDimensions) {
    const sourceWidth = Math.floor(sourceDimensions.width);
    const sourceHeight = Math.floor(sourceDimensions.height);
    if (box.xMax > sourceWidth || box.yMax > sourceHeight) {
      return { valid: false, reasonKey: 'model.status.ideogramContextBoxOutOfBounds' };
    }
  }
  const width = box.xMax - box.xMin;
  const height = box.yMax - box.yMin;
  if (width < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE || height < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE) {
    return { valid: false, reasonKey: 'model.status.ideogramContextBoxTooSmall' };
  }
  if (width * height > IDEOGRAM_46_CONTEXT_BOX_MAX_AREA) {
    return { valid: false, reasonKey: 'model.status.ideogramContextBoxTooLarge' };
  }
  if (width > height * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO || height > width * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO) {
    return { valid: false, reasonKey: 'model.status.ideogramContextBoxRatio' };
  }
  return { valid: true, box };
};

const fitContextBoxDimensions = (
  rawWidth: number,
  rawHeight: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } => {
  let width = Math.min(maxWidth, Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.round(rawWidth)));
  let height = Math.min(maxHeight, Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.round(rawHeight)));
  if (width > height * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO) {
    width = Math.min(maxWidth, height * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO);
  }
  if (height > width * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO) {
    height = Math.min(maxHeight, width * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO);
  }
  if (width * height > IDEOGRAM_46_CONTEXT_BOX_MAX_AREA) {
    const scale = Math.sqrt(IDEOGRAM_46_CONTEXT_BOX_MAX_AREA / (width * height));
    width = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(width * scale));
    height = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(height * scale));
    if (width * height > IDEOGRAM_46_CONTEXT_BOX_MAX_AREA) {
      if (width >= height) {
        width = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(IDEOGRAM_46_CONTEXT_BOX_MAX_AREA / height));
      } else {
        height = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(IDEOGRAM_46_CONTEXT_BOX_MAX_AREA / width));
      }
    }
  }
  return { width, height };
};

export const getDefaultIdeogram46ContextWindowBox = (
  sourceDimensions: ImageDimensions,
): Ideogram46ContextWindowBox | undefined => {
  const sourceWidth = Math.floor(sourceDimensions.width);
  const sourceHeight = Math.floor(sourceDimensions.height);
  if (sourceWidth < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE || sourceHeight < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE) {
    return undefined;
  }
  const { width, height } = fitContextBoxDimensions(sourceWidth * 0.5, sourceHeight * 0.5, sourceWidth, sourceHeight);
  const xMin = Math.floor((sourceWidth - width) / 2);
  const yMin = Math.floor((sourceHeight - height) / 2);
  return { xMin, yMin, xMax: xMin + width, yMax: yMin + height };
};

export const clampIdeogram46ContextWindowBox = (
  box: Ideogram46ContextWindowBox,
  sourceDimensions: ImageDimensions,
): Ideogram46ContextWindowBox | undefined => {
  const sourceWidth = Math.floor(sourceDimensions.width);
  const sourceHeight = Math.floor(sourceDimensions.height);
  if (sourceWidth < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE || sourceHeight < IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE) {
    return undefined;
  }
  const rawWidth = Math.max(1, Math.round(box.xMax - box.xMin));
  const rawHeight = Math.max(1, Math.round(box.yMax - box.yMin));
  const { width, height } = fitContextBoxDimensions(rawWidth, rawHeight, sourceWidth, sourceHeight);
  const centerX = (box.xMin + box.xMax) / 2;
  const centerY = (box.yMin + box.yMax) / 2;
  const xMin = Math.max(0, Math.min(sourceWidth - width, Math.round(centerX - width / 2)));
  const yMin = Math.max(0, Math.min(sourceHeight - height, Math.round(centerY - height / 2)));
  return { xMin, yMin, xMax: xMin + width, yMax: yMin + height };
};

export const formatIdeogram46ContextWindowBox = (box: Ideogram46ContextWindowBox): string =>
  `${box.xMin}, ${box.yMin}, ${box.xMax}, ${box.yMax}`;

export const parseIdeogram46ContextWindowBox = (value: string): Ideogram46ContextWindowBox | null => {
  const parts = value.trim().split(/[\s,]+/).filter(Boolean);
  if (parts.length !== 4) return null;
  const numbers = parts.map(part => Number(part));
  if (!numbers.every(Number.isInteger)) return null;
  return normalizeIdeogram46ContextWindowBox({
    xMin: numbers[0],
    yMin: numbers[1],
    xMax: numbers[2],
    yMax: numbers[3],
  }) ?? null;
};
