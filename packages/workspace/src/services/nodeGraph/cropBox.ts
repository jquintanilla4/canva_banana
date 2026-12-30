import type { Point } from '../../types';
import { clamp, getAspectRatio, MIN_CROP_FRACTION, type PixelSize } from './toolGeometry';
import type { CropAspect, CropRect } from './types';

export type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const CROP_HANDLES: readonly CropHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

type CropShape = { aspect: CropAspect; input: PixelSize };
type Span = { start: number; size: number };

const getHeightPerWidth = ({ aspect, input }: CropShape): number | undefined => {
  const ratio = getAspectRatio(aspect, input);
  return ratio === undefined || !Number.isFinite(ratio) || ratio <= 0 ? undefined : input.width / (ratio * input.height);
};

const getSmallestSide = (pixels: number): number => Math.max(MIN_CROP_FRACTION, 1 / pixels);

const getDirection = (handle: CropHandle): Point => ({
  x: handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
  y: handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0,
});

const getRoom = ({ start, size }: Span, direction: number): number => (direction > 0 ? 1 - start : start + size);

const pullSpan = ({ start, size }: Span, direction: number, nextSize: number): number => {
  if (direction > 0) return start;
  if (direction < 0) return start + size - nextSize;
  return clamp(start + (size - nextSize) / 2, 0, 1 - nextSize);
};

const resizeFreely = (span: Span, direction: number, shift: number, smallest: number): number => (
  direction === 0 ? span.size : clamp(span.size + direction * shift, smallest, getRoom(span, direction))
);

const resizeInRatio = (rect: CropRect, direction: Point, shift: Point, heightPerWidth: number, input: PixelSize): number => {
  const across = getRoom({ start: rect.x, size: rect.width }, direction.x);
  const down = getRoom({ start: rect.y, size: rect.height }, direction.y);
  const widest = Math.min(direction.x === 0 ? 1 : across, (direction.y === 0 ? 1 : down) / heightPerWidth);
  const narrowest = Math.min(widest, Math.max(getSmallestSide(input.width), getSmallestSide(input.height) / heightPerWidth));
  const slope = heightPerWidth * input.height / input.width;
  const alongX = direction.x * shift.x;
  const alongY = direction.y * shift.y * input.height / input.width;
  const growth = direction.x === 0 ? alongY / slope : direction.y === 0 ? alongX : (alongX + slope * alongY) / (1 + slope * slope);
  return clamp(rect.width + growth, narrowest, widest);
};

export const moveCropRect = (rect: CropRect, shift: Point): CropRect => ({
  ...rect, x: clamp(rect.x + shift.x, 0, 1 - rect.width), y: clamp(rect.y + shift.y, 0, 1 - rect.height),
});

export const resizeCropRect = (rect: CropRect, handle: CropHandle, shift: Point, shape: CropShape): CropRect => {
  const direction = getDirection(handle);
  const heightPerWidth = getHeightPerWidth(shape);
  const { input } = shape;
  const across = { start: rect.x, size: rect.width };
  const down = { start: rect.y, size: rect.height };
  const width = heightPerWidth === undefined
    ? resizeFreely(across, direction.x, shift.x, getSmallestSide(input.width))
    : resizeInRatio(rect, direction, shift, heightPerWidth, input);
  const height = heightPerWidth === undefined ? resizeFreely(down, direction.y, shift.y, getSmallestSide(input.height)) : width * heightPerWidth;
  return { x: pullSpan(across, direction.x, width), y: pullSpan(down, direction.y, height), width, height };
};

const toRatioSize = (wanted: number, heightPerWidth: number, input: PixelSize): Pick<CropRect, 'width' | 'height'> => {
  const widest = Math.min(1, 1 / heightPerWidth);
  const width = clamp(wanted, Math.min(widest, getSmallestSide(input.width)), widest);
  return { width, height: width * heightPerWidth };
};

export const setCropSide = (rect: CropRect, side: 'width' | 'height', value: number, shape: CropShape): CropRect => {
  const heightPerWidth = getHeightPerWidth(shape);
  const smallest = getSmallestSide(shape.input[side]);
  const sized = heightPerWidth === undefined
    ? { width: rect.width, height: rect.height, [side]: clamp(value, smallest, 1) }
    : toRatioSize(side === 'width' ? value : value / heightPerWidth, heightPerWidth, shape.input);
  return { ...sized, x: Math.min(rect.x, 1 - sized.width), y: Math.min(rect.y, 1 - sized.height) };
};
