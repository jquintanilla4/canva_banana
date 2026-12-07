import { describe, expect, expectTypeOf, it } from 'vitest';
import type { FluxImageBoundingBox } from '../../types';
import { FLUX_3_EDIT_IMAGE_MODEL_ID, FLUX_3_TEXT_TO_IMAGE_MODEL_ID, getActivePromptMention, getFlux3ImageLayoutWidthLimit, getFlux3ImageSelectorModelId, isFluxImageBoxLabel, normalizeFluxImageBoundingBoxes, replaceFluxImageBoxMentions } from '../flux3ImageConfig';
import { normalizeFalModelId, FAL_IMAGE_MODEL_OPTIONS, FLUX_3_IMAGE_TO_VIDEO_MODEL_ID } from '../modelConfig';
import { resolveFlux3ImageRunSettings, serializeFlux3ImageGenerationOptions } from '../flux3ImageRunSettings';
import { resolveFlux3ImageSettingsForRequest, serializeFlux3ImageInput } from '../fal/flux3Image';
import { normalizeSnapshotImageMetadata, restoreSnapshotFromFile } from '../snapshotService';
import { resolveGenerationTransferOptions } from '../../utils/generationTransferSettings';

const region: FluxImageBoundingBox = { label: 'Fox', description: 'a red fox', box: { xMin: 0.1, yMin: 0.2, xMax: 0.5, yMax: 0.9 } };

describe('FLUX 3.1 image settings', () => {
  it('uses a single image picker entry and migrates image endpoint IDs without affecting video', () => {
    expect(FAL_IMAGE_MODEL_OPTIONS.filter(option => getFlux3ImageSelectorModelId(option.value))).toEqual([{ value: FLUX_3_TEXT_TO_IMAGE_MODEL_ID, label: 'FLUX 3.1' }]);
    for (const modelId of ['blackforestlabs/flux-3/text-to-image', 'blackforestlabs/flux-3/edit-image', FLUX_3_TEXT_TO_IMAGE_MODEL_ID, FLUX_3_EDIT_IMAGE_MODEL_ID, 'fal-ai/flux-2-max', 'fal-ai/flux-2-max/edit']) {
      expect(normalizeFalModelId(modelId)).toBe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID);
    }
    expect(getFlux3ImageSelectorModelId(FLUX_3_IMAGE_TO_VIDEO_MODEL_ID)).toBeUndefined();
    expect(FLUX_3_IMAGE_TO_VIDEO_MODEL_ID).toBe('blackforestlabs/flux-3/image-to-video');
    expectTypeOf(resolveFlux3ImageRunSettings({ kind: 'text_to_image' }).endpoint).toEqualTypeOf<typeof FLUX_3_TEXT_TO_IMAGE_MODEL_ID>();
    expectTypeOf(resolveFlux3ImageRunSettings({ kind: 'image_edit' }).endpoint).toEqualTypeOf<typeof FLUX_3_EDIT_IMAGE_MODEL_ID>();
  });

  it.each([['768sq', '1k'], ['1.5k', '2k'], ['1k', '1k'], ['2k', '2k'], ['4k', '4k'], ['invalid', '1k']])('restores %s resolution as %s', (resolution, expected) => {
    expect(resolveFlux3ImageRunSettings({ kind: 'text_to_image', flux3ImageResolution: resolution }).resolution).toBe(expected);
  });

  it.each([
    ['1k', 1, 1024], ['1k', 16 / 9, 1024], ['2k', 9 / 16, 2048], ['4k', 21 / 9, 4096],
  ] as const)('caps a %s layout at its pixel area for aspect ratio %s', (resolution, ratio, squareSide) => {
    const width = getFlux3ImageLayoutWidthLimit(resolution, ratio);
    expect(width * (width / ratio)).toBeCloseTo(squareSide ** 2);
  });

  it.each(['fox', 'FOX_2', 'a_b'])('accepts the object label %s', label => expect(isFluxImageBoxLabel(label)).toBe(true));
  it.each(['', '9', 'a-b', 'image1', 'IMAGE01', 'with spaces', '-fox', '_fox', '日本語', 'a'.repeat(65)])('rejects the ambiguous object label %s', label => expect(isFluxImageBoxLabel(label)).toBe(false));

  it('replaces exact box mentions case-insensitively without changing emails, other labels or literal replacement text', () => {
    expect(replaceFluxImageBoxMentions('(@FOX), @fox @fox-tail @fox2 a@fox.com @Image1 x.y@fox @fox_2', 'fox', '$&')).toBe('($&), $& @fox-tail @fox2 a@fox.com @Image1 x.y@fox @fox_2');
  });

  it('recognizes CJK-adjacent mentions for completion, rewrites and serialization', () => {
    const prompt = '左に@foxを配置';
    expect(getActivePromptMention(prompt, '左に@fo'.length)).toEqual({ startIndex: 2, query: 'fo' });
    expect(replaceFluxImageBoxMentions(prompt, 'fox', '@wolf')).toBe('左に@wolfを配置');
    expect(serializeFlux3ImageInput(prompt, resolveFlux3ImageRunSettings({ kind: 'text_to_image', fluxImageBoundingBoxes: [region] })).prompt).toBe('左に<Fox>を配置');
    for (const prefix of ['a', 'é', '1', '.', '+', '@', '-', '_']) {
      expect(getActivePromptMention(`${prefix}@fox`, `${prefix}@fox`.length)).toBeNull();
    }
    expect(getActivePromptMention('(@fo', 4)).toEqual({ startIndex: 1, query: 'fo' });
    expect(replaceFluxImageBoxMentions('山田@fox.co.jp 左に@fox. を配置', 'fox', '@wolf')).toBe('山田@fox.co.jp 左に@wolf. を配置');
    expect(getActivePromptMention('山田@fox.co.jp', '山田@fo'.length)).toBeNull();
    expect(replaceFluxImageBoxMentions('用户@fox.公司', 'fox', '@wolf')).toBe('用户@fox.公司');
    expect(getActivePromptMention('用户@fox.公司', '用户@fo'.length)).toBeNull();
  });

  it('drops malformed regions and duplicate labels without mutating input', () => {
    const normalized = normalizeFluxImageBoundingBoxes([region, { ...region, label: 'fox' }, { ...region, label: 'Image1' }, { ...region, label: 'empty', description: ' ' }, { ...region, label: 'outside', box: { ...region.box, xMax: 1.1 } }, { ...region, label: 'inverted', box: { ...region.box, xMin: 0.8 } }, { ...region, label: 'infinite', box: { ...region.box, yMax: Infinity } }, null]);
    expect(normalized).toEqual([region]);
    expect(normalized[0]).not.toBe(region);
    expect(normalized[0].box).not.toBe(region.box);
  });

  it.each(['text_to_image', 'image_edit'] as const)('serializes %s regions only at the request boundary', kind => {
    const settings = resolveFlux3ImageRunSettings({ kind, flux3ImageResolution: '4k', fluxImageBoundingBoxes: [region] });
    expect(serializeFlux3ImageInput('@Fox next to @Image1 and @other', settings)).toEqual({
      prompt: '<Fox> next to @Image1 and @other', aspect_ratio: kind === 'text_to_image' ? '1:1' : 'auto', resolution: '4k', safety_tolerance: 4, output_format: 'png', sync_mode: false,
      bounding_boxes: [{ label: 'Fox', description: 'a red fox', box: { x_min: 0.1, y_min: 0.2, x_max: 0.5, y_max: 0.9 } }],
    });
    const saved = serializeFlux3ImageGenerationOptions(settings);
    expect(saved.fluxImageBoundingBoxes).toEqual([region]);
    expect(resolveFlux3ImageSettingsForRequest(kind, saved)).toEqual(settings);
  });

  it('enforces documented region count and Unicode description limits', () => {
    const boxes = Array.from({ length: 33 }, (_, index) => ({ ...region, label: `box_${index}` }));
    expect(normalizeFluxImageBoundingBoxes(boxes)).toHaveLength(32);
    expect(normalizeFluxImageBoundingBoxes([{ ...region, description: '🦊'.repeat(500) }])).toHaveLength(1);
    expect(normalizeFluxImageBoundingBoxes([{ ...region, description: '🦊'.repeat(501) }])).toHaveLength(0);
  });

  it('keeps Auto without boxes and gives the resolved run precedence over raw controls', () => {
    const settings = resolveFlux3ImageRunSettings({ kind: 'text_to_image', flux3ImageAspectRatio: '7:5', flux3ImageResolution: '4k' });
    expect(resolveFlux3ImageSettingsForRequest('text_to_image', { flux3ImageRunSettings: settings, flux3ImageAspectRatio: '1:1' })).toBe(settings);
    expect(serializeFlux3ImageInput('landscape', resolveFlux3ImageRunSettings({ kind: 'text_to_image' }))).toMatchObject({ aspect_ratio: 'auto' });
  });

  it('preserves boxes and prompt mentions through normalized metadata and prompt transfer', () => {
    const generation = { kind: 'text_to_image', provider: 'fal', modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID, prompt: '@Fox', falOptions: { fluxImageBoundingBoxes: [region], flux3ImageAspectRatio: '4:5', flux3ImageResolution: '4k' } } as const;
    const metadata = normalizeSnapshotImageMetadata({ source: 'generated', generation });
    expect(metadata?.generation?.prompt).toBe('@Fox');
    expect(metadata?.generation?.falOptions?.fluxImageBoundingBoxes).toEqual([region]);
    expect(resolveGenerationTransferOptions(generation, FLUX_3_TEXT_TO_IMAGE_MODEL_ID)).toMatchObject({ fluxImageBoundingBoxes: [region], flux3ImageAspectRatio: '4:5', flux3ImageResolution: '4k', numImages: 1 });
  });
  it('restores draft layout state with legacy resolution migration and normalized regions', async () => {
    const json = JSON.stringify({ version: 1, createdAt: new Date(0).toISOString(), state: {
      images: [], notes: [], paths: [], meta: { flux3ImageAspectRatio: '3:4', flux3ImageResolution: '1.5k', fluxImageBoundingBoxes: [region, { ...region, label: 'Image1' }] },
    } });
    const file = new File([json], 'flux.flx', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => json });
    const restored = await restoreSnapshotFromFile(file, { brushSize: 10, eraserSize: 10, brushColor: '#000000' });
    expect(restored.meta).toMatchObject({ flux3ImageAspectRatio: '3:4', flux3ImageResolution: '2k', fluxImageBoundingBoxes: [region] });
  });
});
