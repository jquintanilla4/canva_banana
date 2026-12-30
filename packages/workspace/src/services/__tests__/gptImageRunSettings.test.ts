import { describe, expect, expectTypeOf, it } from 'vitest';
import { resolveGptImage25RunSettings, serializeGptImage25GenerationOptions } from '../gptImage25RunSettings';
import { GPT_IMAGE_25_IMAGE_SIZE_OPTIONS, GPT_IMAGE_25_QUALITY_OPTIONS, getGptImage25Endpoint } from '../gptImage25Config';
import { serializeGptImage25Input } from '../fal/gptImage';

describe('GPT image run settings', () => {
  it('keeps text and edit settings distinct in the types', () => {
    const text = resolveGptImage25RunSettings({ kind: 'text_to_image' });
    expectTypeOf(text.kind).toEqualTypeOf<'text_to_image'>();
    expectTypeOf(resolveGptImage25RunSettings({ kind: 'image_edit' }).kind).toEqualTypeOf<'image_edit'>();
  });

  it.each(GPT_IMAGE_25_QUALITY_OPTIONS)('preserves GPT Image 2.5 $value quality for all variants, backgrounds, and modes', ({ value }) => {
    for (const kind of ['text_to_image', 'image_edit'] as const) {
      for (const variant of ['flare', 'sunburst'] as const) {
        for (const background of ['auto', 'transparent', 'opaque'] as const) {
          const settings = resolveGptImage25RunSettings({ kind, quality: value, variant, background, numImages: 3 });
          expect(settings.endpoint).toBe(getGptImage25Endpoint(variant, kind === 'text_to_image' ? 'text-to-image' : 'edit'));
          expect(serializeGptImage25Input(settings)).toEqual({ image_size: 'auto', quality: value, background, num_images: 3, sync_mode: false, output_format: 'png' });
          expect(serializeGptImage25GenerationOptions(settings)).toEqual({
            gptImage25Quality: value, gptImage25Variant: variant, gptImage25Background: background, imageSizeSelection: 'auto', numImages: 3,
          });
        }
      }
    }
  });

  it.each(GPT_IMAGE_25_IMAGE_SIZE_OPTIONS)('serializes GPT Image 2.5 size $value without changing metadata', ({ value: size }) => {
    const dimensions = size.match(/^(\d+)x(\d+)$/);
    const wireSize = dimensions ? { width: Number(dimensions[1]), height: Number(dimensions[2]) } : size;
    for (const kind of ['text_to_image', 'image_edit'] as const) {
      const settings = resolveGptImage25RunSettings({ kind, imageSizeSelection: size });
      expect(serializeGptImage25Input(settings).image_size).toEqual(wireSize);
      expect(serializeGptImage25GenerationOptions(settings).imageSizeSelection).toBe(size);
    }
  });

  it('preserves defaults and omitted direct-call counts, but repairs malformed restored options', () => {
    const input = { kind: 'text_to_image' as const, quality: 'bad', variant: 'bad', background: 'bad', imageSizeSelection: 'bad', numImages: NaN };
    expect(() => resolveGptImage25RunSettings(input)).toThrow('supported GPT Image 2.5 image size');
    expect(resolveGptImage25RunSettings(input, 'restore')).toMatchObject({ quality: 'high', background: 'auto', variant: 'sunburst', imageSizeSelection: 'auto', numImages: 1 });
    expect(resolveGptImage25RunSettings({ kind: 'text_to_image', imageSizeSelection: 'default' }).imageSizeSelection).toBe('auto');
    expect(resolveGptImage25RunSettings({ kind: 'text_to_image' })).not.toHaveProperty('numImages');
    expect(resolveGptImage25RunSettings({ kind: 'image_edit', numImages: 0 }).numImages).toBe(1);
    expect(resolveGptImage25RunSettings({ kind: 'image_edit', numImages: 3.9 }).numImages).toBe(3);
  });

  it.each(['flare', 'sunburst'] as const)('infers %s from saved endpoints but allows explicit saved controls to override it', variant => {
    const modelId = getGptImage25Endpoint(variant, 'edit');
    const inferred = resolveGptImage25RunSettings({ kind: 'text_to_image', modelId }, 'restore');
    expect(inferred.variant).toBe(variant);
    expect(inferred.endpoint).toBe(getGptImage25Endpoint(variant, 'text-to-image'));
    expect(resolveGptImage25RunSettings({ kind: 'image_edit', modelId, variant: 'sunburst' }).variant).toBe('sunburst');
  });
});
