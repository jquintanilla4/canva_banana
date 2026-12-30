import type { CropAspect, CropRect, MediaToolSettings, MediaToolSettingsOf } from './types';

export type PixelSize = { width: number; height: number };
export type PixelRect = PixelSize & { x: number; y: number };
export type RotateOptions = Omit<MediaToolSettingsOf<'rotate'>, 'tool'>;
export type TurnMatrix = { a: number; b: number; c: number; d: number };
export type TrimRange = { start: number; end: number | undefined };

export const MAX_PIXEL_SIZE = 8192;
export const MIN_CROP_FRACTION = 0.001;

const ROUNDING_NOISE = 1e-6;

export const isTooLarge = ({ width, height }: PixelSize): boolean => width > MAX_PIXEL_SIZE || height > MAX_PIXEL_SIZE;

const toWholePixels = (value: number): number => Math.max(1, Math.round(value));

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export const getAspectRatio = (aspect: CropAspect, input: PixelSize): number | undefined => {
  if (aspect === 'free') return undefined;
  if (aspect === 'original') return input.width / input.height;
  const [width, height] = aspect.split(':').map(Number);
  return width / height;
};

export const fitCropRect = (rect: CropRect, aspect: CropAspect, input: PixelSize): CropRect => {
  const ratio = getAspectRatio(aspect, input);
  if (ratio === undefined || !Number.isFinite(ratio) || ratio <= 0) return rect;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  const heightPerWidth = input.width / (ratio * input.height);
  const widestAtCenter = 2 * Math.min(centerX, 1 - centerX);
  const tallestAtCenter = 2 * Math.min(centerY, 1 - centerY);
  const width = Math.min(rect.width, widestAtCenter, tallestAtCenter / heightPerWidth);
  const height = width * heightPerWidth;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
};

export const resolveCropPixels = ({ rect, aspect }: Pick<MediaToolSettingsOf<'crop'>, 'rect' | 'aspect'>, input: PixelSize): PixelRect => {
  const fitted = fitCropRect(rect, aspect, input);
  const width = Math.min(input.width, toWholePixels(fitted.width * input.width));
  const height = Math.min(input.height, toWholePixels(fitted.height * input.height));
  return {
    x: clamp(Math.round(fitted.x * input.width), 0, input.width - width),
    y: clamp(Math.round(fitted.y * input.height), 0, input.height - height),
    width,
    height,
  };
};

export const resolveResizePixels = (settings: Omit<MediaToolSettingsOf<'resize'>, 'tool'>, input: PixelSize): PixelSize => {
  if (settings.mode === 'exact') {
    return {
      width: toWholePixels(settings.width),
      height: toWholePixels(settings.keepRatio ? settings.width * input.height / input.width : settings.height),
    };
  }
  const scale = settings.mode === 'percent' ? settings.percent / 100 : settings.longestSide / Math.max(input.width, input.height);
  return { width: toWholePixels(input.width * scale), height: toWholePixels(input.height * scale) };
};

const nearWhole = (value: number): number => (Math.abs(value - Math.round(value)) < ROUNDING_NOISE ? Math.round(value) : value);

export const getTurnMatrix = ({ degrees, flipHorizontal, flipVertical }: RotateOptions): TurnMatrix => {
  const radians = degrees * Math.PI / 180;
  const cos = nearWhole(Math.cos(radians));
  const sin = nearWhole(Math.sin(radians));
  const alongX = flipHorizontal ? -1 : 1;
  const alongY = flipVertical ? -1 : 1;
  return { a: cos * alongX, b: sin * alongX, c: -sin * alongY, d: cos * alongY };
};

export const isQuarterTurn = (degrees: number): boolean => degrees % 90 === 0;

export const resolveRotatedSize = (options: RotateOptions, input: PixelSize): PixelSize => {
  const { a, b, c, d } = getTurnMatrix(options);
  const toBounds = (across: number, down: number): number => (
    Math.max(1, Math.ceil(Math.abs(across) * input.width + Math.abs(down) * input.height - ROUNDING_NOISE))
  );
  return { width: toBounds(a, c), height: toBounds(b, d) };
};

export const getToolOutputSize = (settings: MediaToolSettings, input: PixelSize): PixelSize | undefined => {
  if (input.width <= 0 || input.height <= 0) return undefined;
  switch (settings.tool) {
    case 'crop': {
      const { width, height } = resolveCropPixels(settings, input);
      return { width, height };
    }
    case 'resize': return resolveResizePixels(settings, input);
    case 'rotate': return resolveRotatedSize(settings, input);
    case 'captureFrame': return { width: input.width, height: input.height };
    default: return undefined;
  }
};

export const resolveTrimRange = (
  { start, end }: Pick<MediaToolSettingsOf<'trim'>, 'start' | 'end'>, duration: number | undefined,
): TrimRange | { problem: 'starts_after_end' } => {
  if (duration === undefined) return { start, end: end ?? undefined };
  if (start >= duration) return { problem: 'starts_after_end' };
  return { start, end: end === null ? undefined : Math.min(end, duration) };
};
