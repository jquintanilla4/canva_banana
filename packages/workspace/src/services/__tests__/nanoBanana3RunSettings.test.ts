import { describe, expect, it } from 'vitest';
import {
  NANO_BANANA_3_DEFAULTS,
  NANO_BANANA_3_ENDPOINTS,
  NANO_BANANA_3_MODEL_ID,
  getNanoBanana3EffectiveOutputFormat,
  getNanoBanana3SelectorModelId,
  parseNanoBanana3List,
  resolveNanoBanana3Settings,
  transitionNanoBanana3Mode,
} from '../nanoBanana3Config';
import { resolveNanoBanana3RunSettings, serializeNanoBanana3GenerationOptions } from '../nanoBanana3RunSettings';
import { FAL_IMAGE_MODEL_OPTIONS, NANO_BANANA_21_EDIT_MODEL_ID, NANO_BANANA_PRO_EDIT_MODEL_ID, normalizeFalModelId } from '../modelConfig';
import { resolveGenerationTransferOptions } from '../../utils/generationTransferSettings';

describe('NanoBanana 3 config and run settings', () => {
  it('registers NanoBanana 3 alongside existing NanoBanana models without replacing them', () => {
    const nanoModels = FAL_IMAGE_MODEL_OPTIONS.filter(option => option.label.startsWith('NanoBanana'));
    expect(nanoModels.map(option => option.value)).toEqual(expect.arrayContaining([
      NANO_BANANA_21_EDIT_MODEL_ID,
      NANO_BANANA_3_MODEL_ID,
      NANO_BANANA_PRO_EDIT_MODEL_ID,
    ]));
    for (const endpoint of Object.values(NANO_BANANA_3_ENDPOINTS)) {
      expect(getNanoBanana3SelectorModelId(endpoint)).toBe(NANO_BANANA_3_MODEL_ID);
      expect(normalizeFalModelId(endpoint)).toBe(NANO_BANANA_3_MODEL_ID);
    }
  });

  it('routes Create / Edit automatically across text, edit, and video-to-image', () => {
    const textRun = resolveNanoBanana3RunSettings({ prompt: 'A ceramic vase' });
    expect(textRun).toMatchObject({ route: 'text', endpoint: NANO_BANANA_3_ENDPOINTS.text, resolution: '1K', aspectRatio: 'auto' });

    const editRun = resolveNanoBanana3RunSettings({ prompt: 'Make it cobalt blue', hasSourceImage: true, hasMask: true });
    expect(editRun).toMatchObject({ route: 'edit', endpoint: NANO_BANANA_3_ENDPOINTS.edit, hasMask: true });

    const canvasVideoRun = resolveNanoBanana3RunSettings({ prompt: 'Poster from clip', hasSourceVideo: true });
    expect(canvasVideoRun).toMatchObject({ route: 'videoToImage', endpoint: NANO_BANANA_3_ENDPOINTS.videoToImage });

    const urlVideoRun = resolveNanoBanana3RunSettings({
      prompt: 'Poster from YouTube clip',
      settings: { videoUrl: 'https://youtube.com/watch?v=abc123' },
    });
    expect(urlVideoRun).toMatchObject({
      route: 'videoToImage',
      endpoint: NANO_BANANA_3_ENDPOINTS.videoToImage,
      videoUrl: 'https://youtube.com/watch?v=abc123',
    });
  });

  it('enforces transparent PNG coercion and validates video URL, segment objects, and layer descriptions', () => {
    const transparentRun = resolveNanoBanana3RunSettings({
      prompt: 'Sticker icon',
      settings: { background: 'transparent', outputFormat: 'jpeg' },
    });
    expect(transparentRun.route).toBe('text');
    if (transparentRun.route === 'text') {
      expect(transparentRun.outputFormat).toBe('png');
    }

    const videoWithTransparentBackground = resolveNanoBanana3RunSettings({
      prompt: 'Poster from clip',
      hasSourceVideo: true,
      settings: { background: 'transparent', outputFormat: 'jpeg' },
    });
    expect(videoWithTransparentBackground.route).toBe('videoToImage');
    if (videoWithTransparentBackground.route === 'videoToImage') {
      expect(videoWithTransparentBackground.outputFormat).toBe('jpeg');
    }
    expect(getNanoBanana3EffectiveOutputFormat({ ...NANO_BANANA_3_DEFAULTS, background: 'transparent', outputFormat: 'webp' }, false)).toBe('png');
    expect(getNanoBanana3EffectiveOutputFormat({ ...NANO_BANANA_3_DEFAULTS, background: 'transparent', outputFormat: 'webp' }, true)).toBe('webp');

    expect(() => resolveNanoBanana3RunSettings({
      prompt: 'From video',
      settings: { videoUrl: 'ftp://bad-url' },
    })).toThrow(/http:\/\/ or https:\/\//);

    expect(() => resolveNanoBanana3RunSettings({
      settings: { mode: 'upsample' },
      imageCount: 0,
    })).toThrow(/1 to 14/);

    expect(() => resolveNanoBanana3RunSettings({
      settings: { mode: 'segment' },
      hasSourceImage: true,
      prompt: '',
    })).toThrow(/Describe the object/);

    expect(() => resolveNanoBanana3RunSettings({
      settings: { mode: 'segment', segmentObjects: Array.from({ length: 11 }, (_, i) => `item ${i}`).join(', ') },
      hasSourceImage: true,
    })).toThrow(/up to 10/);

    expect(() => resolveNanoBanana3RunSettings({
      settings: { mode: 'layers', layerDescriptions: 'bg, fg' },
      hasSourceImage: true,
    })).toThrow(/3 and 6/);
  });

  it('transitions modes cleanly and parses newline or comma lists', () => {
    expect(parseNanoBanana3List('red mug, wooden spoon')).toEqual(['red mug', 'wooden spoon']);
    expect(parseNanoBanana3List('clean room, soft light\nforeground desk\npotted plant')).toEqual([
      'clean room, soft light',
      'foreground desk',
      'potted plant',
    ]);

    const upsample = transitionNanoBanana3Mode(NANO_BANANA_3_DEFAULTS, 'upsample');
    expect(upsample).toMatchObject({ mode: 'upsample', resolution: '2K' });

    const layers = transitionNanoBanana3Mode(NANO_BANANA_3_DEFAULTS, 'layers');
    expect(layers).toMatchObject({ mode: 'layers', resolution: '2K', thinkingLevel: 'high' });

    const perception = transitionNanoBanana3Mode(NANO_BANANA_3_DEFAULTS, 'perception');
    expect(perception).toMatchObject({ mode: 'perception', resolution: '2K', thinkingLevel: 'high' });
  });

  it.each([
    ['upsample', 'upsample'],
    ['segment', 'segment'],
    ['layerDecomposition', 'layers'],
    ['densePerception', 'perception'],
    ['svgLayering', 'svg'],
  ] as const)('restores %s when the saved record has no settings', (route, mode) => {
    const generation = {
      kind: 'image_edit', provider: 'fal', prompt: 'Poster', primaryImageId: 'source', modelId: NANO_BANANA_3_ENDPOINTS[route],
    } as const;
    expect(resolveGenerationTransferOptions(generation, NANO_BANANA_3_MODEL_ID).nanoBanana3?.mode).toBe(mode);
    expect(resolveGenerationTransferOptions({
      ...generation, falOptions: { nanoBanana3: NANO_BANANA_3_DEFAULTS },
    }, NANO_BANANA_3_MODEL_ID).nanoBanana3?.mode).toBe('create');
  });

  it('validates SVG text lengths and reference counts without inheriting video or image settings', () => {
    const settings = { mode: 'svg', videoUrl: 'invalid' } as const;
    expect(resolveNanoBanana3RunSettings({ settings, prompt: '看板画', imageCount: 14 })).toMatchObject({
      route: 'svgLayering', endpoint: NANO_BANANA_3_ENDPOINTS.svgLayering,
    });
    expect(() => resolveNanoBanana3RunSettings({ settings, prompt: 'ab' })).toThrow(/50,000/);
    expect(() => resolveNanoBanana3RunSettings({ settings, prompt: 'abc', imageCount: 15 })).toThrow(/14/);
    expect(() => resolveNanoBanana3RunSettings({
      settings: { ...settings, systemPrompt: 'a'.repeat(50001) }, prompt: 'abc',
    })).toThrow(/50,000/);
  });

  it('restores saved metadata and infers mode from endpoint ids', () => {
    const resolved = resolveNanoBanana3Settings({}, NANO_BANANA_3_ENDPOINTS.layerDecomposition);
    expect(resolved).toMatchObject({ mode: 'layers', resolution: '2K', thinkingLevel: 'high' });

    const run = resolveNanoBanana3RunSettings({
      settings: { mode: 'perception', perceptionTask: 'metric_depth', resolution: '4K' },
      hasSourceImage: true,
    });
    const serialized = serializeNanoBanana3GenerationOptions(run);
    const restored = resolveGenerationTransferOptions({
      kind: 'image_edit',
      prompt: 'Treat glass as opaque',
      provider: 'fal',
      modelId: NANO_BANANA_3_ENDPOINTS.densePerception,
      primaryImageId: 'img-1',
      falOptions: serialized,
    }, NANO_BANANA_3_MODEL_ID);
    expect(restored.nanoBanana3).toMatchObject({
      mode: 'perception',
      perceptionTask: 'metric_depth',
      resolution: '4K',
    });
  });
});
