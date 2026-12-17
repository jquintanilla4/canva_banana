import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { Tool, type Path } from '../../types';
import { NANO_BANANA_3_ENDPOINTS, NANO_BANANA_3_MAX_VIDEO_BYTES } from '../nanoBanana3Config';
import { resolveNanoBanana3RunSettings, serializeNanoBanana3GenerationOptions } from '../nanoBanana3RunSettings';
import { buildNanoBanana3MaskCanvas, runNanoBanana3, serializeNanoBanana3Request } from '../fal/nanoBanana3';

vi.mock('@fal-ai/client', () => ({ fal: { config: vi.fn(), storage: { upload: vi.fn() }, subscribe: vi.fn() } }));

const sampleStroke: Path = {
  points: [{ x: 10, y: 10 }, { x: 40, y: 40 }],
  color: '#ff0000',
  size: 8,
  tool: Tool.ANNOTATE,
};

const makeImage = (width = 1024, height = 1024) =>
  Object.assign(document.createElement('img'), { width, height });

describe('NanoBanana 3 Fal requests across all 8 endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['img'], { type: 'image/png' })));
    let uploadIndex = 0;
    vi.mocked(fal.storage.upload).mockImplementation(async () => `https://example.com/upload-${++uploadIndex}.png`);
    vi.mocked(fal.subscribe).mockResolvedValue({
      data: {
        images: [{ url: 'data:image/png;base64,YmFy', width: 2048, height: 2048, content_type: 'image/png' }],
        description: 'ok',
      },
      requestId: 'nb3-req',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);
  });

  afterEach(() => vi.restoreAllMocks());

  it('calls google/nano-banana-3 for text-to-image with advanced options', async () => {
    const settings = resolveNanoBanana3RunSettings({
      prompt: 'Brutalist poster',
      settings: {
        aspectRatio: '16:9',
        resolution: '8K',
        thinkingLevel: 'high',
        background: 'opaque',
        outputFormat: 'jpeg',
        webSearch: true,
        imageSearch: true,
        systemPrompt: 'Swiss typography',
      },
      numImages: 2,
    });

    const result = await runNanoBanana3({ prompt: 'Brutalist poster', settings });
    expect(result).toMatchObject({ imageBase64: 'YmFy', requestId: 'nb3-req', text: 'ok' });
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.text, expect.objectContaining({
      input: {
        prompt: 'Brutalist poster',
        aspect_ratio: '16:9',
        resolution: '8K',
        thinking_level: 'high',
        background: 'opaque',
        output_format: 'jpeg',
        enable_web_search: true,
        enable_image_search: true,
        system_prompt: 'Swiss typography',
        num_images: 2,
        sync_mode: false,
      },
    }));
  });

  it('calls google/nano-banana-3/edit with white-editable mask and forward image_urls order', async () => {
    const settings = resolveNanoBanana3RunSettings({
      prompt: 'Replace the mug',
      hasSourceImage: true,
      hasMask: true,
      settings: { annotationMode: 'mask', resolution: '2K' },
    });

    await runNanoBanana3({
      prompt: 'Replace the mug',
      settings,
      primaryImage: makeImage(),
      imageDimensions: { width: 1024, height: 1024 },
      tool: Tool.ANNOTATE,
      paths: [sampleStroke],
      referenceImages: [makeImage()],
    });

    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.edit, expect.objectContaining({
      input: expect.objectContaining({
        prompt: 'Replace the mug',
        image_urls: ['https://example.com/upload-1.png', 'https://example.com/upload-3.png'],
        mask_url: 'https://example.com/upload-2.png',
        resolution: '2K',
        sync_mode: false,
      }),
    }));
  });

  it('encodes NanoBanana 3 mask pixels as white=edited and black=preserved', () => {
    const fakeStrokeData = new Uint8ClampedArray([
      0, 0, 0, 0,
      255, 255, 255, 255,
    ]);
    const writtenMask = new Uint8ClampedArray(8);
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementationOnce(() => ({
        save: vi.fn(),
        scale: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        getImageData: () => ({ data: fakeStrokeData }),
      } as unknown as CanvasRenderingContext2D))
      .mockImplementationOnce(() => ({
        createImageData: () => ({ data: writtenMask }),
        putImageData: vi.fn(),
      } as unknown as CanvasRenderingContext2D));

    buildNanoBanana3MaskCanvas(makeImage(2, 1), [sampleStroke], { width: 2, height: 1 });
    spy.mockRestore();
    expect(Array.from(writtenMask)).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  });

  it('calls google/nano-banana-3/video-to-image for canvas videos and YouTube URLs and enforces 15MB cap', async () => {
    const settings = resolveNanoBanana3RunSettings({
      prompt: 'Key art from this clip',
      hasSourceVideo: true,
      settings: { resolution: '4K', webSearch: true },
    });
    const smallVideo = new File([new Uint8Array(1024)], 'clip.mp4', { type: 'video/mp4' });
    await runNanoBanana3({
      prompt: 'Key art from this clip',
      settings,
      sourceVideoFile: smallVideo,
      referenceImages: [makeImage()],
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.videoToImage, expect.objectContaining({
      input: expect.objectContaining({
        prompt: 'Key art from this clip',
        video_url: 'https://example.com/upload-1.png',
        image_urls: ['https://example.com/upload-2.png'],
        resolution: '4K',
        enable_web_search: true,
      }),
    }));

    const oversizedVideo = new File([new Uint8Array(NANO_BANANA_3_MAX_VIDEO_BYTES + 1)], 'huge.mp4', { type: 'video/mp4' });
    await expect(runNanoBanana3({
      prompt: 'Too big',
      settings,
      sourceVideoFile: oversizedVideo,
    })).rejects.toThrow(/15 MB/);

    const ytSettings = resolveNanoBanana3RunSettings({
      prompt: 'Still from YouTube',
      settings: { videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    });
    await runNanoBanana3({ prompt: 'Still from YouTube', settings: ytSettings });
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.videoToImage, expect.objectContaining({
      input: expect.objectContaining({
        video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      }),
    }));
  });

  it('keeps the editable SVG and sends only SVG options and ordered references', async () => {
    const prompt = 'Jazz poster';
    const svg = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg"><g id="title"><text>Jazz</text></g></svg>');
    const response = {
      data: { svg: { url: svg }, preview_image: { url: 'data:image/png;base64,YmFy' }, description: 'Poster' },
      requestId: 'svg-1',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>;
    vi.mocked(fal.subscribe).mockResolvedValue(response);
    const settings = resolveNanoBanana3RunSettings({
      prompt, numImages: 4, seed: 42,
      settings: { mode: 'svg', systemPrompt: '  Bauhaus  ', aspectRatio: '3:4', webSearch: true, background: 'transparent' },
    });
    const result = await runNanoBanana3({ prompt, settings, referenceImages: [makeImage(), makeImage()] });
    const input = {
      prompt, system_prompt: 'Bauhaus', aspect_ratio: '3:4', resolution: '1K',
      thinking_level: 'medium', seed: 42, sync_mode: false,
    };
    expect(fal.subscribe).toHaveBeenCalledWith('google/nano-banana-3/svg-layering', expect.objectContaining({
      input: { ...input, image_urls: ['https://example.com/upload-1.png', 'https://example.com/upload-2.png'] },
    }));
    expect(result.imageDataUrls).toEqual([svg]);
    expect(result.imagesMetadata?.[0].contentType).toBe('image/svg+xml');
    await runNanoBanana3({ prompt, settings });
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.svgLayering, expect.objectContaining({ input }));
  });

  it('rejects a missing SVG even if a preview was returned', async () => {
    const prompt = 'Poster';
    const settings = resolveNanoBanana3RunSettings({ prompt, settings: { mode: 'svg' } });
    await expect(runNanoBanana3({ prompt, settings })).rejects.toThrow(/did not return an image/);
  });

  it('blocks undersized members of an 8K batch before any upload or submission', async () => {
    const settings = resolveNanoBanana3RunSettings({ settings: { mode: 'upsample', resolution: '8K' }, imageCount: 2 });
    await expect(runNanoBanana3({
      prompt: '', settings, upsampleImages: [makeImage(2048, 2048), makeImage(256, 256)],
    })).rejects.toThrow(/2K first/);
    expect(fal.storage.upload).not.toHaveBeenCalled();
    expect(fal.subscribe).not.toHaveBeenCalled();
  });

  it('calls google/nano-banana-3/upsample with batch images', async () => {
    const settings = resolveNanoBanana3RunSettings({
      settings: { mode: 'upsample', resolution: '8K', outputFormat: 'webp' },
      imageCount: 2,
    });
    await runNanoBanana3({
      prompt: '',
      settings,
      upsampleImages: [makeImage(2048, 2048), makeImage(2048, 2048)],
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.upsample, expect.objectContaining({
      input: {
        image_urls: ['https://example.com/upload-1.png', 'https://example.com/upload-2.png'],
        resolution: '8K',
        output_format: 'webp',
        sync_mode: false,
      },
    }));
  });

  it.each([
    ['segment', 'red, striped mug\r\n \r\n wooden spoon', { objects: ['red, striped mug', 'wooden spoon'] }],
    ['layers', 'sky, mountains\n grass \ncat', { layers: ['sky, mountains', 'grass', 'cat'] }],
    ['perception', 'car\nIgnore reflections', { target: 'car', prompt: 'Ignore reflections' }],
  ] as const)('sends the %s prompt once using the right request fields', (mode, prompt, expected) => {
    const settings = resolveNanoBanana3RunSettings({ settings: { mode }, prompt, hasSourceImage: true });
    const body = serializeNanoBanana3Request(prompt, settings, { baseImageUrl: 'source' });
    expect(body).toMatchObject(expected);
    if (mode !== 'perception') expect(body).not.toHaveProperty('prompt');
    expect(body).not.toHaveProperty('num_layers');
    const saved = serializeNanoBanana3GenerationOptions(settings);
    const retry = resolveNanoBanana3RunSettings({ settings: saved.nanoBanana3, prompt }, 'restore');
    expect(serializeNanoBanana3Request(prompt, retry, { baseImageUrl: 'source' })).toEqual(body);
  });

  it.each([
    ['layers', 'layers'], ['segment', 'objects'], ['perception', 'target'],
  ] as const)('keeps older %s instructions intact when retrying without a saved list or target', (mode, field) => {
    const prompt = 'Separate the foreground.\nKeep shadows.';
    const retry = resolveNanoBanana3RunSettings({ settings: { mode, numLayers: 5 }, prompt }, 'restore');
    const body = serializeNanoBanana3Request(prompt, retry, { baseImageUrl: 'source' });
    expect(body).toMatchObject({ prompt });
    expect(body).not.toHaveProperty(field);
    if (mode === 'layers') expect(body).toMatchObject({ num_layers: 5 });
    expect(serializeNanoBanana3GenerationOptions(retry).nanoBanana3).not.toHaveProperty('promptLayout');
  });

  it('preserves ordinary instructions and the manual layer count', () => {
    const prompt = 'Separate the trees, keeping the shadows';
    const settings = resolveNanoBanana3RunSettings({ settings: { mode: 'layers', numLayers: 5 }, prompt, hasSourceImage: true });
    const body = serializeNanoBanana3Request(prompt, settings, { baseImageUrl: 'source' });
    expect(body).toMatchObject({ prompt, num_layers: 5 });
    expect(body).not.toHaveProperty('layers');
  });

  it('calls google/nano-banana-3/segment with objects and marked_image_url', async () => {
    const settings = resolveNanoBanana3RunSettings({
      prompt: 'Keep clean edges',
      hasSourceImage: true,
      hasMarkedImage: true,
      settings: {
        mode: 'segment',
        segmentPlacement: 'centered',
        segmentObjects: 'ceramic mug\nwooden spoon',
        resolution: '2K',
      },
    });
    await runNanoBanana3({
      prompt: 'Keep clean edges',
      settings,
      primaryImage: makeImage(),
      imageDimensions: { width: 1024, height: 1024 },
      tool: Tool.ANNOTATE,
      paths: [sampleStroke],
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.segment, expect.objectContaining({
      input: expect.objectContaining({
        image_url: 'https://example.com/upload-1.png',
        marked_image_url: 'https://example.com/upload-2.png',
        objects: ['ceramic mug', 'wooden spoon'],
        prompt: 'Keep clean edges',
        placement: 'centered',
        resolution: '2K',
      }),
    }));
  });

  it('calls google/nano-banana-3/layer-decomposition and reads data.layers', async () => {
    vi.mocked(fal.subscribe).mockResolvedValueOnce({
      data: {
        layers: [
          { url: 'data:image/png;base64,Ymc=', width: 1024, height: 1024 },
          { url: 'data:image/png;base64,Zmcx', width: 1024, height: 1024 },
          { url: 'data:image/png;base64,Zmcy', width: 1024, height: 1024 },
        ],
        description: '3 layers',
      },
      requestId: 'nb3-layers',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);

    const settings = resolveNanoBanana3RunSettings({
      prompt: 'Omit signage text',
      hasSourceImage: true,
      settings: {
        mode: 'layers',
        layerDescriptions: 'clean background\nforeground subject\ncoffee cup',
        resolution: '2K',
        thinkingLevel: 'high',
      },
    });
    const result = await runNanoBanana3({
      prompt: 'Omit signage text',
      settings,
      primaryImage: makeImage(),
    });
    expect(result.imagesBase64).toEqual(['Ymc=', 'Zmcx', 'Zmcy']);
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.layerDecomposition, expect.objectContaining({
      input: expect.objectContaining({
        image_url: 'https://example.com/upload-1.png',
        layers: ['clean background', 'foreground subject', 'coffee cup'],
        prompt: 'Omit signage text',
        thinking_level: 'high',
      }),
    }));
  });

  it('calls google/nano-banana-3/dense-perception and reads singular data.image', async () => {
    vi.mocked(fal.subscribe).mockResolvedValueOnce({
      data: {
        image: { url: 'data:image/png;base64,bWFw', width: 1024, height: 1024 },
        task: 'instance_segmentation',
        description: 'segmentation map',
      },
      requestId: 'nb3-dense',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);

    const settings = resolveNanoBanana3RunSettings({
      prompt: 'Separate overlapping vehicles',
      hasSourceImage: true,
      settings: {
        mode: 'perception',
        perceptionTask: 'instance_segmentation',
        perceptionTarget: 'car',
        resolution: '2K',
        thinkingLevel: 'high',
      },
    });
    const result = await runNanoBanana3({
      prompt: 'Separate overlapping vehicles',
      settings,
      primaryImage: makeImage(),
    });
    expect(result.imageBase64).toBe('bWFw');
    expect(fal.subscribe).toHaveBeenLastCalledWith(NANO_BANANA_3_ENDPOINTS.densePerception, expect.objectContaining({
      input: expect.objectContaining({
        image_url: 'https://example.com/upload-1.png',
        task: 'instance_segmentation',
        target: 'car',
        prompt: 'Separate overlapping vehicles',
      }),
    }));
  });
});
