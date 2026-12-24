import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { Tool, type Ideogram46Quality, type Path } from '../../types';
import { generateImage, generateImageEdit } from '../falService';
import { FAL_IMAGE_MODEL_OPTIONS, getFalNumImageMaxForModel, getFalNumImageOptionsForModel, getMaxReferenceImages, normalizeFalModelId } from '../modelConfig';
import { IDEOGRAM_46_EDIT_MODEL_ID, IDEOGRAM_46_IMAGE_SIZE_OPTIONS, IDEOGRAM_46_MODEL_ID } from '../ideogram46Config';
import { buildIdeogram46MaskCanvas } from '../fal/ideogram46';
import * as runSettings from '../ideogram46RunSettings';

vi.mock('@fal-ai/client', () => ({ fal: { config: vi.fn(), storage: { upload: vi.fn() }, subscribe: vi.fn() } }));

const sampleStroke: Path = {
  points: [{ x: 100, y: 100 }, { x: 200, y: 200 }],
  color: '#ff0000',
  size: 20,
  tool: Tool.ANNOTATE,
};

const editParams = (referenceCount = 0, tool = Tool.SELECTION, paths: Path[] = []) => ({
  prompt: 'Keep the subject and change the sign',
  image: Object.assign(document.createElement('img'), { width: 1024, height: 1024 }),
  tool,
  paths,
  imageDimensions: { width: 1024, height: 1024 },
  referenceImages: Array.from({ length: referenceCount }, () => document.createElement('img')),
});

describe('Ideogram 4.6 Fal requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['image'], { type: 'image/png' })));
    vi.mocked(fal.storage.upload).mockResolvedValue('https://example.com/input.png');
    vi.mocked(fal.subscribe).mockResolvedValue({
      data: { images: [{ url: 'data:image/png;base64,YmFy', width: 1024, height: 1024 }], seed: 123456 },
      requestId: 'ideogram-46-request',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);
  });
  afterEach(() => vi.restoreAllMocks());

  it('registers Ideogram 4.6 and seamlessly upgrades legacy Ideogram 4.5 ids', () => {
    expect(FAL_IMAGE_MODEL_OPTIONS.filter(option => option.value.startsWith('ideogram/'))).toEqual([
      { value: IDEOGRAM_46_MODEL_ID, label: 'Ideogram 4.6' },
    ]);
    expect(normalizeFalModelId(IDEOGRAM_46_EDIT_MODEL_ID)).toBe(IDEOGRAM_46_MODEL_ID);
    expect(normalizeFalModelId('ideogram/v4.5')).toBe(IDEOGRAM_46_MODEL_ID);
    expect(normalizeFalModelId('ideogram/v4.5/edit')).toBe(IDEOGRAM_46_MODEL_ID);
    expect(getFalNumImageMaxForModel(IDEOGRAM_46_MODEL_ID)).toBe(8);
    expect(getFalNumImageOptionsForModel(IDEOGRAM_46_EDIT_MODEL_ID)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(getMaxReferenceImages(IDEOGRAM_46_MODEL_ID)).toBe(4);
  });

  it.each([IDEOGRAM_46_MODEL_ID, IDEOGRAM_46_EDIT_MODEL_ID, 'ideogram/v4.5', 'ideogram/v4.5/edit'])(
    'routes generation and editing from %s to v4.6 endpoints with documented defaults',
    async modelId => {
      const generated = await generateImage('A sign reading hello', { modelId, numImages: 9 });
      expect(generated).toMatchObject({ imageBase64: 'YmFy', imagesBase64: ['YmFy'], requestId: 'ideogram-46-request' });
      expect(fal.subscribe).toHaveBeenLastCalledWith(IDEOGRAM_46_MODEL_ID, expect.objectContaining({
        input: {
          prompt: 'A sign reading hello',
          image_size: 'auto',
          quality: 'medium',
          num_images: 8,
          enable_prompt_expansion: true,
          sync_mode: false,
        },
      }));

      await generateImageEdit(editParams(2), { modelId, numImages: 8 });
      expect(fal.subscribe).toHaveBeenLastCalledWith(IDEOGRAM_46_EDIT_MODEL_ID, expect.objectContaining({
        input: {
          prompt: editParams().prompt,
          image_url: 'https://example.com/input.png',
          reference_image_urls: Array(2).fill('https://example.com/input.png'),
          image_size: 'auto',
          quality: 'medium',
          edit_precision: 'regular',
          num_images: 8,
          sync_mode: false,
        },
      }));
    },
  );

  it('serializes background transparency, prompt expansion, and 4K sizes', async () => {
    await generateImage('Transparent badge', {
      modelId: IDEOGRAM_46_MODEL_ID,
      imageSize: '4096x2304',
      ideogram46Quality: 'high',
      ideogram46Background: 'transparent',
      ideogram46PromptExpansion: false,
      seed: 99,
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(IDEOGRAM_46_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'Transparent badge',
        image_size: { width: 4096, height: 2304 },
        quality: 'high',
        background: 'transparent',
        enable_prompt_expansion: false,
        seed: 99,
        sync_mode: false,
      },
    }));

    await generateImageEdit(editParams(), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46EditPrecision: 'regular',
      ideogram46Background: 'opaque',
      ideogram46Quality: 'very_low',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(IDEOGRAM_46_EDIT_MODEL_ID, expect.objectContaining({
      input: expect.objectContaining({
        background: 'opaque',
        quality: 'very_low',
        edit_precision: 'regular',
      }),
    }));

    await generateImageEdit(editParams(), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46EditPrecision: 'high',
      ideogram46Background: 'transparent',
      ideogram46Quality: 'very_low',
    });
    const preciseInput = vi.mocked(fal.subscribe).mock.calls.at(-1)?.[1].input;
    expect(preciseInput).not.toHaveProperty('background');
    expect(preciseInput).toMatchObject({ quality: 'very_low', edit_precision: 'high', image_size: 'auto' });
  });

  it('sends mask_url in mask mode and visual reference in reference mode', async () => {
    vi.mocked(fal.storage.upload)
      .mockResolvedValueOnce('https://example.com/source.png')
      .mockResolvedValueOnce('https://example.com/mask.png')
      .mockResolvedValueOnce('https://example.com/ref1.png');

    await generateImageEdit(editParams(1, Tool.ANNOTATE, [sampleStroke]), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46AnnotationMode: 'mask',
      ideogram46EditPrecision: 'high',
      ideogram46ContextWindow: 'auto',
      imageSize: '2560x1440',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(IDEOGRAM_46_EDIT_MODEL_ID, expect.objectContaining({
      input: {
        prompt: editParams().prompt,
        image_url: 'https://example.com/source.png',
        mask_url: 'https://example.com/mask.png',
        reference_image_urls: ['https://example.com/ref1.png'],
        image_size: 'auto',
        quality: 'medium',
        edit_precision: 'high',
        context_window: 'auto',
        sync_mode: false,
      },
    }));

    vi.mocked(fal.storage.upload)
      .mockResolvedValueOnce('https://example.com/source.png')
      .mockResolvedValueOnce('https://example.com/annotation-ref.png')
      .mockResolvedValueOnce('https://example.com/ref2.png');

    await generateImageEdit(editParams(1, Tool.ANNOTATE, [sampleStroke]), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46AnnotationMode: 'reference',
      ideogram46EditPrecision: 'regular',
    });
    const refInput = vi.mocked(fal.subscribe).mock.calls.at(-1)?.[1].input;
    expect(refInput).not.toHaveProperty('mask_url');
    expect(refInput).toHaveProperty('reference_image_urls', ['https://example.com/annotation-ref.png', 'https://example.com/ref2.png']);
  });

  it('sends context_window_box in source pixels without redundant context_window', async () => {
    await generateImageEdit(editParams(), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46EditPrecision: 'high',
      ideogram46ContextWindow: 'box',
      ideogram46ContextWindowBox: { xMin: 120, yMin: 80, xMax: 632, yMax: 592 },
    });
    const wire = vi.mocked(fal.subscribe).mock.calls.at(-1)?.[1].input;
    expect(wire).toMatchObject({
      edit_precision: 'high',
      context_window_box: { x_min: 120, y_min: 80, x_max: 632, y_max: 592 },
    });
    expect(wire).not.toHaveProperty('context_window');
  });

  it('thresholds painted strokes into black-edits and white-preserves mask pixels', () => {
    const pixelBuffer = new Uint8ClampedArray(4 * 4 * 4);
    pixelBuffer[3] = 128;
    const putImageData = vi.fn();
    const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      scale: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      getImageData: () => ({ data: pixelBuffer }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData,
    }) as unknown as CanvasRenderingContext2D);
    try {
      const img = Object.assign(document.createElement('img'), { width: 4, height: 4 });
      buildIdeogram46MaskCanvas(img, [sampleStroke], { width: 4, height: 4 });
      const written = putImageData.mock.calls[0]?.[0]?.data as Uint8ClampedArray;
      expect(Array.from(written.slice(0, 4))).toEqual([0, 0, 0, 255]);
      expect(Array.from(written.slice(4, 8))).toEqual([255, 255, 255, 255]);

      pixelBuffer.fill(0);
      expect(() => buildIdeogram46MaskCanvas(img, [sampleStroke], { width: 4, height: 4 })).toThrow('create a mask');
      expect(() => buildIdeogram46MaskCanvas(img, [sampleStroke], { width: 4, height: 4 }, { xMin: 0, yMin: 0, xMax: 2, yMax: 2 })).toThrow('localized mask');

      for (let i = 3; i < pixelBuffer.length; i += 4) pixelBuffer[i] = 255;
      expect(() => buildIdeogram46MaskCanvas(img, [sampleStroke], { width: 4, height: 4 })).toThrow('unmasked');
    } finally {
      getContextSpy.mockRestore();
    }
  });

  it('rejects invalid pre-resolved retry context windows, sizes, and excessive references before uploading', async () => {
    await expect(generateImageEdit(editParams(5, Tool.SELECTION), { modelId: IDEOGRAM_46_MODEL_ID })).rejects.toThrow('4 reference images');
    await expect(generateImageEdit(editParams(4, Tool.ANNOTATE, [sampleStroke]), { modelId: IDEOGRAM_46_MODEL_ID })).rejects.toThrow('4 reference images');
    await expect(generateImage('A subject', { modelId: IDEOGRAM_46_MODEL_ID, imageSize: '4096x4096', ideogram46Quality: 'very_low' })).rejects.toThrow('up to 2K');
    await expect(generateImage('A subject', { modelId: IDEOGRAM_46_MODEL_ID, imageSize: 'auto_2K' })).rejects.toThrow('supported Ideogram 4.6 image size');
    await expect(generateImageEdit(editParams(), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46EditPrecision: 'high',
      ideogram46ContextWindow: 'auto',
    })).rejects.toThrow('painted mask');
    const staleBoxRetry = runSettings.resolveIdeogram46RunSettings({
      kind: 'image_edit',
      editPrecision: 'high',
      contextWindow: 'box',
      contextWindowBox: { xMin: 500, yMin: 500, xMax: 1500, yMax: 1500 },
    }, 'restore');
    await expect(generateImageEdit(editParams(), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46RunSettings: staleBoxRetry,
    })).rejects.toThrow('stay inside');
    const masklessAutoRetry = runSettings.resolveIdeogram46RunSettings({
      kind: 'image_edit',
      editPrecision: 'high',
      contextWindow: 'auto',
      hasMask: false,
    }, 'restore');
    await expect(generateImageEdit(editParams(), {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46RunSettings: masklessAutoRetry,
    })).rejects.toThrow('painted mask');
    expect(fal.subscribe).not.toHaveBeenCalled();
    expect(fal.storage.upload).not.toHaveBeenCalled();
  });

  it('uses pre-resolved run settings without resolving again', async () => {
    const text = runSettings.resolveIdeogram46RunSettings({
      kind: 'text_to_image',
      quality: 'high',
      background: 'transparent',
      enablePromptExpansion: false,
      imageSizeSelection: '2048x2048',
      numImages: 7,
      seed: 42,
    });
    const resolver = vi.spyOn(runSettings, 'resolveIdeogram46RunSettings');
    await generateImage('A subject', {
      modelId: IDEOGRAM_46_MODEL_ID,
      ideogram46RunSettings: text,
      ideogram46Quality: 'bad' as Ideogram46Quality,
      imageSize: 'auto_2K',
    });
    expect(vi.mocked(fal.subscribe).mock.calls[0][1].input).toEqual({
      prompt: 'A subject',
      image_size: { width: 2048, height: 2048 },
      quality: 'high',
      background: 'transparent',
      enable_prompt_expansion: false,
      num_images: 7,
      seed: 42,
      sync_mode: false,
    });
    expect(resolver).not.toHaveBeenCalled();
  });

  it.each(IDEOGRAM_46_IMAGE_SIZE_OPTIONS.map(option => option.value))(
    'serializes %s cleanly for text-to-image and regular edits',
    async imageSize => {
      await generateImage('A subject', { modelId: IDEOGRAM_46_MODEL_ID, imageSize });
      await generateImageEdit(editParams(), { modelId: IDEOGRAM_46_MODEL_ID, imageSize });
      const explicit = imageSize.match(/^(\d+)x(\d+)$/);
      const expected = explicit ? { width: Number(explicit[1]), height: Number(explicit[2]) } : imageSize;
      expect(vi.mocked(fal.subscribe).mock.calls[0][1].input).toHaveProperty('image_size', expected);
      expect(vi.mocked(fal.subscribe).mock.calls[1][1].input).toHaveProperty('image_size', expected);
    },
  );
});
