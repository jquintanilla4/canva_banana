import { describe, expect, it } from 'vitest';
import {
  resolveIdeogram46RunSettings,
  serializeIdeogram46GenerationOptions,
} from '../ideogram46RunSettings';
import {
  IDEOGRAM_46_EDIT_MODEL_ID,
  IDEOGRAM_46_IMAGE_SIZE_OPTIONS,
  IDEOGRAM_46_MODEL_ID,
  clampIdeogram46ContextWindowBox,
  formatIdeogram46ContextWindowBox,
  getDefaultIdeogram46ContextWindowBox,
  isIdeogram46Over2kSize,
  parseIdeogram46ContextWindowBox,
  validateIdeogram46ContextWindowBox,
} from '../ideogram46Config';

describe('Ideogram 4.6 run settings', () => {
  it('supports very_low quality across text-to-image and both edit precisions up to 2K', () => {
    for (const kind of ['text_to_image', 'image_edit'] as const) {
      for (const editPrecision of ['regular', 'high'] as const) {
        const settings = resolveIdeogram46RunSettings({
          kind,
          editPrecision,
          quality: 'very_low',
          imageSizeSelection: '2560x1440',
          numImages: 8,
        });
        expect(settings).toMatchObject({
          kind,
          endpoint: kind === 'text_to_image' ? IDEOGRAM_46_MODEL_ID : IDEOGRAM_46_EDIT_MODEL_ID,
          quality: 'very_low',
          editPrecision,
          imageSizeSelection: kind === 'image_edit' && editPrecision === 'high' ? 'auto' : '2560x1440',
          preserveSourceSize: kind === 'image_edit' && editPrecision === 'high',
          numImages: 8,
        });
        expect(settings.qualityOptions.some(option => option.value === 'very_low')).toBe(true);
      }
    }
  });

  it('rejects very_low quality above 2K in strict mode and normalizes in restore mode', () => {
    for (const size of ['4096x4096', '4096x2304', '2304x4096'] as const) {
      expect(isIdeogram46Over2kSize(size)).toBe(true);
      expect(() => resolveIdeogram46RunSettings({
        kind: 'text_to_image',
        quality: 'very_low',
        imageSizeSelection: size,
      })).toThrow('up to 2K');
      const restored = resolveIdeogram46RunSettings({
        kind: 'text_to_image',
        quality: 'very_low',
        imageSizeSelection: size,
      }, 'restore');
      expect(restored.quality).toBe('medium');
      expect(restored.qualityOptions.some(option => option.value === 'very_low')).toBe(false);
    }
  });

  it('preserves source size for high-precision edits and masked regular edits', () => {
    for (const { value } of IDEOGRAM_46_IMAGE_SIZE_OPTIONS) {
      expect(resolveIdeogram46RunSettings({ kind: 'text_to_image', imageSizeSelection: value }).imageSizeSelection).toBe(value);
      expect(resolveIdeogram46RunSettings({ kind: 'image_edit', imageSizeSelection: value }).imageSizeSelection).toBe(value);
      expect(resolveIdeogram46RunSettings({ kind: 'image_edit', editPrecision: 'high', imageSizeSelection: value }).imageSizeSelection).toBe('auto');
      expect(resolveIdeogram46RunSettings({ kind: 'image_edit', hasMask: true, imageSizeSelection: value }).imageSizeSelection).toBe('auto');
    }
  });

  it('handles background transparency for text-to-image and regular edits only', () => {
    expect(resolveIdeogram46RunSettings({ kind: 'text_to_image', background: 'transparent' }).background).toBe('transparent');
    expect(resolveIdeogram46RunSettings({ kind: 'image_edit', editPrecision: 'regular', background: 'opaque' }).background).toBe('opaque');
    expect(resolveIdeogram46RunSettings({ kind: 'image_edit', editPrecision: 'high', background: 'transparent' }).background).toBe('auto');
  });

  it('enforces context window auto and box constraints', () => {
    expect(() => resolveIdeogram46RunSettings({
      kind: 'image_edit',
      editPrecision: 'high',
      contextWindow: 'auto',
      hasMask: false,
    })).toThrow('painted mask');

    expect(resolveIdeogram46RunSettings({
      kind: 'image_edit',
      editPrecision: 'high',
      contextWindow: 'auto',
      hasMask: true,
    })).toMatchObject({ contextWindow: 'auto', hasMask: true });

    expect(() => resolveIdeogram46RunSettings({
      kind: 'image_edit',
      editPrecision: 'high',
      contextWindow: 'box',
      sourceDimensions: { width: 1024, height: 1024 },
    })).toThrow('context window box');

    const validBox = { xMin: 100, yMin: 100, xMax: 612, yMax: 612 };
    const resolved = resolveIdeogram46RunSettings({
      kind: 'image_edit',
      editPrecision: 'high',
      contextWindow: 'box',
      contextWindowBox: validBox,
      sourceDimensions: { width: 1024, height: 1024 },
    });
    expect(resolved.contextWindowBox).toEqual(validBox);
    expect(serializeIdeogram46GenerationOptions(resolved)).toMatchObject({
      ideogram46ContextWindow: 'box',
      ideogram46ContextWindowBox: validBox,
    });
  });

  it('validates, clamps, formats, and parses context window boxes', () => {
    expect(getDefaultIdeogram46ContextWindowBox({ width: 200, height: 200 })).toBeUndefined();
    const defaultBox = getDefaultIdeogram46ContextWindowBox({ width: 1024, height: 1024 });
    expect(defaultBox).toEqual({ xMin: 256, yMin: 256, xMax: 768, yMax: 768 });
    expect(validateIdeogram46ContextWindowBox(defaultBox, { width: 1024, height: 1024 })).toEqual({ valid: true, box: defaultBox });

    const largeDefault = getDefaultIdeogram46ContextWindowBox({ width: 6000, height: 6000 });
    expect(largeDefault).toBeDefined();
    expect((largeDefault!.xMax - largeDefault!.xMin) * (largeDefault!.yMax - largeDefault!.yMin)).toBeLessThanOrEqual(4_194_304);

    expect(validateIdeogram46ContextWindowBox(undefined, { width: 200, height: 200 }))
      .toEqual({ valid: false, reasonKey: 'model.status.ideogramContextBoxSourceTooSmall' });
    expect(validateIdeogram46ContextWindowBox({ xMin: 0, yMin: 0, xMax: 200, yMax: 300 }, { width: 1024, height: 1024 }))
      .toEqual({ valid: false, reasonKey: 'model.status.ideogramContextBoxTooSmall' });
    expect(validateIdeogram46ContextWindowBox({ xMin: 0, yMin: 0, xMax: 3000, yMax: 3000 }, { width: 4000, height: 4000 }))
      .toEqual({ valid: false, reasonKey: 'model.status.ideogramContextBoxTooLarge' });
    expect(validateIdeogram46ContextWindowBox({ xMin: 0, yMin: 0, xMax: 2000, yMax: 256 }, { width: 4000, height: 4000 }))
      .toEqual({ valid: false, reasonKey: 'model.status.ideogramContextBoxRatio' });
    expect(validateIdeogram46ContextWindowBox({ xMin: 500, yMin: 0, xMax: 1200, yMax: 500 }, { width: 1024, height: 1024 }))
      .toEqual({ valid: false, reasonKey: 'model.status.ideogramContextBoxOutOfBounds' });

    const clamped = clampIdeogram46ContextWindowBox({ xMin: 0, yMin: 0, xMax: 3000, yMax: 3000 }, { width: 4000, height: 4000 });
    expect(clamped).toBeDefined();
    expect(validateIdeogram46ContextWindowBox(clamped, { width: 4000, height: 4000 }).valid).toBe(true);

    expect(formatIdeogram46ContextWindowBox({ xMin: 10, yMin: 20, xMax: 310, yMax: 420 })).toBe('10, 20, 310, 420');
    expect(parseIdeogram46ContextWindowBox('10, 20, 310, 420')).toEqual({ xMin: 10, yMin: 20, xMax: 310, yMax: 420 });
    expect(parseIdeogram46ContextWindowBox('bad')).toBeNull();
  });

  it('keeps strict API validation separate from tolerant saved-settings restoration', () => {
    const input = { kind: 'image_edit' as const, quality: 'bad', editPrecision: 'bad', imageSizeSelection: 'auto_2K', numImages: NaN };
    expect(() => resolveIdeogram46RunSettings(input)).toThrow('supported Ideogram 4.6 image size');
    expect(resolveIdeogram46RunSettings(input, 'restore')).toMatchObject({
      quality: 'medium',
      editPrecision: 'regular',
      background: 'auto',
      enablePromptExpansion: true,
      annotationMode: 'mask',
      contextWindow: 'none',
      imageSizeSelection: 'auto',
      preserveSourceSize: false,
    });
    const textWithStaleBox = resolveIdeogram46RunSettings({
      kind: 'text_to_image',
      contextWindow: 'box',
      contextWindowBox: { xMin: 10, yMin: 10, xMax: 400, yMax: 400 },
    }, 'restore');
    expect(textWithStaleBox.contextWindow).toBe('none');
    expect(textWithStaleBox.contextWindowBox).toBeUndefined();
  });
});
