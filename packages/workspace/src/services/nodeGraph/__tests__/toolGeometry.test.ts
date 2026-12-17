import { describe, expect, it } from 'vitest';
import { CROP_ASPECTS, createToolSettings } from '../mediaTools';
import {
  fitCropRect, getToolOutputSize, isTooLarge, MAX_PIXEL_SIZE, resolveCropPixels, resolveResizePixels, resolveRotatedSize, resolveTrimRange, type PixelSize,
} from '../toolGeometry';
import type { CropAspect, CropRect } from '../types';

const SQUARE: PixelSize = { width: 1000, height: 1000 };
const WIDE: PixelSize = { width: 1920, height: 1080 };
const TALL: PixelSize = { width: 900, height: 1600 };
const WHOLE: CropRect = { x: 0, y: 0, width: 1, height: 1 };
const OFF_CENTRE: CropRect = { x: 0.5, y: 0.1, width: 0.4, height: 0.2 };

const ratioOf = (aspect: CropAspect, input: PixelSize): number => {
  if (aspect === 'original') return input.width / input.height;
  const [width, height] = aspect.split(':').map(Number);
  return width / height;
};

describe('crop', () => {
  it('uses the box as it is without a ratio', () => {
    expect(resolveCropPixels({ rect: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 }, aspect: 'free' }, WIDE)).toEqual({ x: 480, y: 540, width: 960, height: 270 });
    expect(resolveCropPixels({ rect: WHOLE, aspect: 'free' }, TALL)).toEqual({ x: 0, y: 0, ...TALL });
  });

  describe.each([['square', SQUARE], ['wide', WIDE], ['tall', TALL]] as const)('on a %s image', (_name, input) => {
    it.each(CROP_ASPECTS.filter(aspect => aspect !== 'free').flatMap(aspect => [[aspect, WHOLE], [aspect, OFF_CENTRE]] as const))('%s keeps its ratio and centre and stays inside, from %j', (aspect, rect) => {
      const fitted = fitCropRect(rect, aspect, input);
      expect((fitted.width * input.width) / (fitted.height * input.height)).toBeCloseTo(ratioOf(aspect, input), 6);
      expect(fitted.x + fitted.width / 2).toBeCloseTo(rect.x + rect.width / 2, 9);
      expect(fitted.y + fitted.height / 2).toBeCloseTo(rect.y + rect.height / 2, 9);
      expect(fitted.width).toBeLessThanOrEqual(rect.width + 1e-9);
      const pixels = resolveCropPixels({ rect, aspect }, input);
      expect(Object.values(pixels).every(value => Number.isInteger(value) && value >= 0)).toBe(true);
      expect(pixels.x + pixels.width).toBeLessThanOrEqual(input.width);
      expect(pixels.y + pixels.height).toBeLessThanOrEqual(input.height);
      expect(Math.abs(pixels.width - ratioOf(aspect, input) * pixels.height)).toBeLessThanOrEqual(2);
    });
  });

  it('cuts 16:9 out of a square at full width', () => {
    expect(resolveCropPixels({ rect: WHOLE, aspect: '16:9' }, { width: 1600, height: 1600 })).toEqual({ x: 0, y: 350, width: 1600, height: 900 });
  });

  it('never gives less than one pixel or leaves the image', () => {
    expect(resolveCropPixels({ rect: { x: 0.999, y: 0.999, width: 0.001, height: 0.001 }, aspect: 'free' }, { width: 20, height: 20 })).toEqual({ x: 19, y: 19, width: 1, height: 1 });
    expect(resolveCropPixels({ rect: WHOLE, aspect: '16:9' }, { width: 1, height: 1 })).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

describe('resize', () => {
  const resize = createToolSettings('resize');

  it.each([
    ['percent', { mode: 'percent', percent: 50 }, { width: 960, height: 540 }],
    ['percent up', { mode: 'percent', percent: 150 }, { width: 2880, height: 1620 }],
    ['the longest side', { mode: 'longestSide', longestSide: 1000 }, { width: 1000, height: 563 }],
    ['a width with the ratio kept', { mode: 'exact', width: 640, height: 5, keepRatio: true }, { width: 640, height: 360 }],
    ['both sides', { mode: 'exact', width: 640, height: 5, keepRatio: false }, { width: 640, height: 5 }],
  ] as const)('by %s', (_name, change, expected) => {
    expect(resolveResizePixels({ ...resize, ...change }, WIDE)).toEqual(expected);
  });

  it('uses the height as the longest side of a tall image, and keeps at least one pixel', () => {
    expect(resolveResizePixels({ ...resize, mode: 'longestSide', longestSide: 800 }, TALL)).toEqual({ width: 450, height: 800 });
    expect(resolveResizePixels({ ...resize, percent: 1 }, { width: 3000, height: 10 })).toEqual({ width: 30, height: 1 });
  });
});

describe('rotate', () => {
  const turn = (degrees: number, input: PixelSize = WIDE) => resolveRotatedSize({ degrees, flipHorizontal: false, flipVertical: false }, input);

  it('is exact for quarter turns', () => {
    [90, -90].forEach(degrees => expect(turn(degrees)).toEqual({ width: 1080, height: 1920 }));
    [0, 180, -180].forEach(degrees => expect(turn(degrees)).toEqual(WIDE));
  });

  it('holds the whole image at any other angle, with or without a flip', () => {
    expect(turn(45, SQUARE)).toEqual({ width: 1415, height: 1415 });
    expect(turn(30, { width: 200, height: 100 })).toEqual({ width: 224, height: 187 });
    expect(resolveRotatedSize({ degrees: 30, flipHorizontal: true, flipVertical: true }, { width: 200, height: 100 })).toEqual({ width: 224, height: 187 });
  });
});

describe('trim', () => {
  it('keeps the range inside the clip', () => {
    expect(resolveTrimRange({ start: 1, end: 4 }, 10)).toEqual({ start: 1, end: 4 });
    expect(resolveTrimRange({ start: 1, end: 40 }, 10)).toEqual({ start: 1, end: 10 });
    expect(resolveTrimRange({ start: 1, end: null }, 10)).toEqual({ start: 1, end: undefined });
  });

  it('refuses a start at or after the end of the clip, and waits when the length is unknown', () => {
    expect(resolveTrimRange({ start: 10, end: null }, 10)).toEqual({ problem: 'starts_after_end' });
    expect(resolveTrimRange({ start: 12, end: 14 }, 10)).toEqual({ problem: 'starts_after_end' });
    expect(resolveTrimRange({ start: 12, end: 14 }, undefined)).toEqual({ start: 12, end: 14 });
  });
});

describe('the size of a result', () => {
  it('is known for images and never for video or audio', () => {
    expect(getToolOutputSize(createToolSettings('crop'), WIDE)).toEqual(WIDE);
    expect(getToolOutputSize(createToolSettings('resize'), WIDE)).toEqual({ width: 960, height: 540 });
    expect(getToolOutputSize(createToolSettings('rotate'), WIDE)).toEqual({ width: 1080, height: 1920 });
    expect(getToolOutputSize(createToolSettings('captureFrame'), WIDE)).toEqual(WIDE);
    expect(getToolOutputSize(createToolSettings('trim'), WIDE)).toBeUndefined();
    expect(getToolOutputSize(createToolSettings('extractAudio'), WIDE)).toBeUndefined();
    expect(getToolOutputSize(createToolSettings('crop'), { width: 0, height: 0 })).toBeUndefined();
  });

  it('has a limit on each side', () => {
    expect(isTooLarge({ width: MAX_PIXEL_SIZE, height: MAX_PIXEL_SIZE })).toBe(false);
    expect(isTooLarge({ width: 1, height: MAX_PIXEL_SIZE + 1 })).toBe(true);
  });
});
