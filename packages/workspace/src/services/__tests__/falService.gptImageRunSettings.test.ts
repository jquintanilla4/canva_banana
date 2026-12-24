import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { Tool, type FalImageSizeOption } from '../../types';
import { generateImage, generateImageEdit } from '../falService';
import * as gptImage25Policy from '../gptImage25RunSettings';
import { GPT_IMAGE_25_MODEL_ID, getGptImage25Endpoint } from '../gptImage25Config';

vi.mock('@fal-ai/client', () => ({ fal: { config: vi.fn(), storage: { upload: vi.fn() }, subscribe: vi.fn() } }));

const editParams = {
  prompt: 'Keep the subject', image: document.createElement('img'), tool: Tool.SELECTION, paths: [],
  imageDimensions: { width: 1024, height: 1024 },
};

describe('resolved GPT image requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['image'], { type: 'image/png' })));
    vi.mocked(fal.storage.upload).mockResolvedValue('https://example.com/input.png');
    vi.mocked(fal.subscribe).mockResolvedValue({
      data: { images: [{ url: 'data:image/png;base64,YmFy', width: 1024, height: 1024 }] }, requestId: 'gpt-request',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(['text_to_image', 'image_edit'] as const)(
    'uses supplied GPT Image 2.5 %s settings without resolving conflicting raw options',
    async kind => {
      const settings = gptImage25Policy.resolveGptImage25RunSettings({ kind, variant: 'flare', quality: 'max', background: 'transparent', imageSizeSelection: '2560x1440', numImages: 2 });
      const resolver = vi.spyOn(gptImage25Policy, 'resolveGptImage25RunSettings');
      const options = {
        modelId: GPT_IMAGE_25_MODEL_ID, imageSize: 'square' as const, numImages: 4,
        gptImage25Quality: 'low' as const, gptImage25Variant: 'sunburst' as const, gptImage25Background: 'opaque' as const,
      };
      if (settings.kind === 'text_to_image') {
        await generateImage('A subject', { ...options, gptImage25RunSettings: settings });
      } else {
        await generateImageEdit(editParams, { ...options, gptImage25RunSettings: settings });
      }
      expect(resolver).not.toHaveBeenCalled();
      expect(fal.subscribe).toHaveBeenCalledWith(settings.endpoint, expect.objectContaining({
        input: expect.objectContaining({
          quality: 'max', image_size: { width: 2560, height: 1440 }, num_images: 2,
          background: 'transparent',
        }),
      }));
    },
  );

  it.each((['flare', 'sunburst'] as const).flatMap(variant =>
    (['edit', 'text-to-image'] as const).map(mode => ({ variant, mode })),
  ))('preserves $variant direct endpoint aliases while routing to the requested operation', async ({ variant, mode }) => {
    const options = {
      modelId: getGptImage25Endpoint(variant, mode), gptImage25Variant: variant === 'flare' ? 'sunburst' as const : 'flare' as const,
    };
    await generateImage('A subject', options);
    expect(fal.subscribe).toHaveBeenLastCalledWith(getGptImage25Endpoint(variant, 'text-to-image'), expect.any(Object));
    await generateImageEdit(editParams, options);
    expect(fal.subscribe).toHaveBeenLastCalledWith(getGptImage25Endpoint(variant, 'edit'), expect.any(Object));
  });

  it('rejects invalid GPT Image 2.5 sizes before uploads or provider calls', async () => {
    const options = { modelId: GPT_IMAGE_25_MODEL_ID, imageSize: 'bad' as FalImageSizeOption };
    await expect(generateImage('A subject', options)).rejects.toThrow('supported GPT Image 2.5 image size');
    await expect(generateImageEdit(editParams, options)).rejects.toThrow('supported GPT Image 2.5 image size');
    expect(fal.storage.upload).not.toHaveBeenCalled();
    expect(fal.subscribe).not.toHaveBeenCalled();
  });
});
