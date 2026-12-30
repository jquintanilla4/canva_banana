import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { generateImageToVideo } from '../falService';
import { getFalErrorPhase, getFalErrorRequestId } from '../fal/errors';
import type { GenerateVideoOptions } from '../fal/types';
import {
  MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_MODEL_ID,
  MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID,
} from '../museVideo2Config';

vi.mock('@fal-ai/client', () => ({ fal: { config: vi.fn(), storage: { upload: vi.fn() }, subscribe: vi.fn() } }));

const createImage = (name?: string): HTMLImageElement => {
  const image = Object.assign(document.createElement('img'), { width: 512, height: 512 });
  if (name) image.src = `https://example.com/${name}.png`;
  return image;
};
const createVideo = (index = 1): File => new File(['video'], `clip-${index}.mp4`, { type: 'video/mp4' });
const createAudio = (index = 1): File => new File(['audio'], `voice-${index}.wav`, { type: 'audio/wav' });
const lastInput = (): Record<string, unknown> => vi.mocked(fal.subscribe).mock.lastCall?.[1]?.input as Record<string, unknown>;

describe('Muse Video 2 Fal video requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FAL_API_KEY = 'test';
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['image'], { type: 'image/png' })));
    let imageIndex = 0;
    vi.mocked(fal.storage.upload).mockImplementation(async blob => blob instanceof File
      ? `https://example.com/${blob.name}`
      : `https://example.com/image-${++imageIndex}.png`);
    vi.mocked(fal.subscribe).mockResolvedValue({
      data: { video: { url: 'https://example.com/muse-output.mp4' } },
      requestId: 'muse2-request',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);
  });

  afterEach(() => {
    for (const [, request] of vi.mocked(fal.subscribe).mock.calls) {
      for (const field of ['generate_audio', 'negative_prompt', 'seed', 'end_image_url', 'start_image_url']) {
        expect(request.input).not.toHaveProperty(field);
      }
    }
    vi.restoreAllMocks();
  });

  it('routes text-to-video, image-to-video, reference-to-video, video-to-video, and continue-video with exact fal schemas', async () => {
    const t2v = await generateImageToVideo('  A red apple rolls across a table  ', null, {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      museVideo2AspectRatio: 'auto',
      museVideo2Duration: '8',
    });
    expect(t2v).toEqual({ videoUrl: 'https://example.com/muse-output.mp4', requestId: 'muse2-request' });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: { prompt: 'A red apple rolls across a table', duration: 8, resolution: '720p', aspect_ratio: '16:9' },
    }));
    expect(fal.storage.upload).not.toHaveBeenCalled();

    await generateImageToVideo('The person slowly turns and smiles', createImage('first'), {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      museVideo2AspectRatio: 'auto',
      museVideo2Duration: '6',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'The person slowly turns and smiles',
        duration: 6,
        resolution: '720p',
        image_url: 'https://example.com/image-1.png',
      },
    }));

    await generateImageToVideo('The person from @ image 1 speaks in @ audio 1 voice', null, {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      referenceImages: [createImage('ref-a')],
      referenceAudios: [createAudio(1)],
      museVideo2AspectRatio: '4:3',
      museVideo2Duration: '10',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'The person from @Image1 speaks in @Audio1 voice',
        duration: 10,
        resolution: '720p',
        aspect_ratio: '4:3',
        reference_image_urls: ['https://example.com/image-2.png'],
        reference_audio_urls: ['https://example.com/voice-1.wav'],
      },
    }));

    await generateImageToVideo('Turn @ video 1 into winter with @ image 1 and @ audio 1', null, {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      referenceImages: [createImage('style')],
      referenceVideos: [createVideo(1)],
      referenceAudios: [createAudio(2)],
      museVideo2AspectRatio: 'auto',
      museVideo2Duration: '15',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'Turn @Video1 into winter with @Image1 and @Audio1',
        duration: 15,
        resolution: '720p',
        reference_image_urls: ['https://example.com/image-3.png'],
        video_urls: ['https://example.com/clip-1.mp4'],
        reference_audio_urls: ['https://example.com/voice-2.wav'],
      },
    }));

    await generateImageToVideo('Hard cut to @ image 1 with @ audio 1 after @ video 1', null, {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      museVideo2Variant: 'continue',
      sourceVideoUrl: 'https://example.com/source.mp4',
      referenceImages: [createImage('next-scene')],
      referenceAudios: [createAudio(3)],
      museVideo2AspectRatio: 'auto',
      museVideo2Duration: '30',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'Hard cut to @Image1 with @Audio1 after @Video1',
        duration: 30,
        resolution: '720p',
        video_url: 'https://example.com/source.mp4',
        reference_image_urls: ['https://example.com/image-4.png'],
        reference_audio_urls: ['https://example.com/voice-3.wav'],
      },
    }));

    await generateImageToVideo('Continue from explicit endpoint', null, {
      modelId: MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
      museVideo2Variant: 'generate',
      sourceVideoUrl: 'https://example.com/source.mp4',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'Continue from explicit endpoint',
        duration: 5,
        resolution: '720p',
        video_url: 'https://example.com/source.mp4',
      },
    }));
  });

  it('routes a single image to reference-to-video when the prompt mentions @Image1 and supports audio-only references', async () => {
    await generateImageToVideo('Place @image 1 inside a neon bookstore', createImage('hero'), {
      modelId: MUSE_VIDEO_2_MODEL_ID,
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'Place @Image1 inside a neon bookstore',
        duration: 5,
        resolution: '720p',
        aspect_ratio: '16:9',
        reference_image_urls: ['https://example.com/image-1.png'],
      },
    }));

    await generateImageToVideo('A singer performs with @audio 1', null, {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      referenceAudios: [createAudio(1)],
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'A singer performs with @Audio1',
        duration: 5,
        resolution: '720p',
        aspect_ratio: '16:9',
        reference_audio_urls: ['https://example.com/voice-1.wav'],
      },
    }));
  });

  it('handles max 20 images, 5 videos, and 5 audios with bounded concurrency and lazy snapshot files', async () => {
    const bytes = new TextEncoder().encode('lazy-video');
    const slice = vi.fn((start: number, end: number) => ({ arrayBuffer: async () => bytes.slice(start, end).buffer }));
    const lazyVideo = { name: 'lazy.mp4', type: 'video/mp4', size: bytes.byteLength, lastModified: 1, slice } as unknown as File;

    let active = 0;
    let peak = 0;
    vi.mocked(fal.storage.upload).mockImplementation(async blob => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 0));
      active -= 1;
      return blob instanceof File ? `https://example.com/${blob.name}` : 'https://example.com/image.png';
    });

    await generateImageToVideo('Combine everything', null, {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      referenceImages: Array.from({ length: 20 }, () => createImage()),
      referenceVideos: [lazyVideo, createVideo(2), createVideo(3), createVideo(4), createVideo(5)],
      referenceAudios: Array.from({ length: 5 }, (_, index) => createAudio(index + 1)),
    });

    expect(lastInput().reference_image_urls).toHaveLength(20);
    expect(lastInput().video_urls).toHaveLength(5);
    expect(lastInput().reference_audio_urls).toHaveLength(5);
    expect(slice).toHaveBeenCalled();
    expect(peak).toBeLessThanOrEqual(3);
  });

  it.each([
    { label: 'blank prompt', prompt: '   ', options: {}, message: 'requires a prompt' },
    { label: 'end frame', options: { tailImage: createImage() }, message: 'end frame' },
    { label: 'element images', options: { elementImages: [createImage()] }, message: 'element image inputs' },
    { label: 'source audio', options: { sourceAudioUrl: 'https://example.com/a.wav' }, message: 'audio references' },
    { label: 'missing continue source', options: { museVideo2Variant: 'continue' }, message: 'requires a source video' },
    { label: 'continue with extra videos', options: { museVideo2Variant: 'continue', sourceVideoUrl: 'https://example.com/s.mp4', referenceVideos: [createVideo()] }, message: 'one source video only' },
    { label: 'generate with source video', options: { sourceVideoUrl: 'https://example.com/s.mp4' }, message: 'Switch to Continue' },
    { label: '21 reference images', options: { referenceImages: Array.from({ length: 21 }, () => createImage()) }, message: '20 reference images' },
    { label: '6 reference videos', options: { referenceVideos: Array.from({ length: 6 }, (_, i) => createVideo(i + 1)) }, message: '5 reference videos' },
    { label: '6 reference audios', options: { referenceAudios: Array.from({ length: 6 }, (_, i) => createAudio(i + 1)) }, message: '5 reference audio' },
    { label: 'out-of-range mention', prompt: 'Show @Image2', options: { referenceImages: [createImage()] }, message: '@Image2' },
    { label: 'overlong prompt', prompt: 'a'.repeat(10001), options: {}, message: '10000 characters' },
  ] satisfies Array<{ label: string; prompt?: string; options: GenerateVideoOptions; message: string }>)('rejects $label before uploading or submitting', async ({ prompt, options, message }) => {
    await expect(generateImageToVideo(prompt ?? 'A scene', null, { modelId: MUSE_VIDEO_2_MODEL_ID, ...options })).rejects.toThrow(message);
    expect(fal.storage.upload).not.toHaveBeenCalled();
    expect(fal.subscribe).not.toHaveBeenCalled();
  });

  it('enforces the 9964 character prompt limit on image-to-video', async () => {
    await expect(generateImageToVideo('a'.repeat(9965), createImage(), { modelId: MUSE_VIDEO_2_MODEL_ID }))
      .rejects.toThrow('9964 characters');
    expect(fal.storage.upload).not.toHaveBeenCalled();
  });

  it('retains phase-aware errors and honors cancellation', async () => {
    vi.mocked(fal.subscribe).mockImplementationOnce(async (_modelId, request) => {
      request.onQueueUpdate?.({ status: 'IN_PROGRESS', request_id: 'muse-failed-id' } as unknown as Parameters<NonNullable<typeof request.onQueueUpdate>>[0]);
      throw new Error('Provider error');
    });
    const error = await generateImageToVideo('A scene', null, { modelId: MUSE_VIDEO_2_MODEL_ID }).catch(err => err);
    expect(getFalErrorPhase(error)).toBe('processing');
    expect(getFalErrorRequestId(error)).toBe('muse-failed-id');

    const controller = new AbortController();
    controller.abort();
    await expect(generateImageToVideo('A scene', createImage(), {
      modelId: MUSE_VIDEO_2_MODEL_ID,
      abortSignal: controller.signal,
    })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
