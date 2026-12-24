import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fal } from '@fal-ai/client';
import { generateImageToVideo } from '../falService';
import { completeFalKlingV45Draft } from '../fal/klingV45Draft';
import {
  KLING_V45_DRAFT_TO_VIDEO_MODEL_ID,
  KLING_V45_IMAGE_TO_VIDEO_MODEL_ID,
  KLING_V45_TEXT_TO_VIDEO_MODEL_ID,
  KLING_V45_VIDEO_MODEL_ID,
} from '../klingV45Config';
import {
  SeedanceDraftSubmissionRejected,
  SeedanceDraftTaskUnavailable,
  SeedanceRemoteJobFailed,
} from '../seedanceDraft/draft';

vi.mock('@fal-ai/client', async importOriginal => {
  const actual = await importOriginal<typeof import('@fal-ai/client')>();
  return {
    ...actual,
    fal: {
      config: vi.fn(),
      storage: { upload: vi.fn() },
      subscribe: vi.fn(),
      queue: {
        submit: vi.fn(),
        subscribeToStatus: vi.fn(),
        result: vi.fn(),
      },
    },
  };
});

const createImage = (width = 512, height = 512): HTMLImageElement => {
  const image = document.createElement('img');
  Object.defineProperty(image, 'naturalWidth', { value: width, configurable: true });
  Object.defineProperty(image, 'naturalHeight', { value: height, configurable: true });
  image.width = width;
  image.height = height;
  return image;
};

describe('Kling 4.5 Preview fal requests and draft completion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FAL_API_KEY = 'test';
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['image'], { type: 'image/png' })));
    let uploadIndex = 0;
    vi.mocked(fal.storage.upload).mockImplementation(async () => `https://example.com/frame-${++uploadIndex}.png`);
    vi.mocked(fal.subscribe).mockResolvedValue({
      data: {
        video: { url: 'https://example.com/output.mp4' },
        draft_id: 'draft-45-1',
        draft_expires_at: 1800000000000,
      },
      requestId: 'kling45-request',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('routes text-to-video, returns draft metadata for 480p, and sends null for auto duration', async () => {
    const result = await generateImageToVideo('A lighthouse at dusk', null, {
      modelId: KLING_V45_VIDEO_MODEL_ID,
      klingV45Resolution: '480p',
      klingV45AspectRatio: 'auto',
      klingV45Duration: 'auto',
    });

    expect(result).toEqual({
      videoUrl: 'https://example.com/output.mp4',
      requestId: 'kling45-request',
      draftId: 'draft-45-1',
      draftExpiresAt: 1800000000000,
    });
    expect(fal.subscribe).toHaveBeenCalledWith(KLING_V45_TEXT_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'A lighthouse at dusk',
        resolution: '480p',
        duration: null,
        aspect_ratio: 'auto',
        enable_safety_checker: true,
      },
    }));
    expect(fal.storage.upload).not.toHaveBeenCalled();
  });

  it('routes image-to-video with start frame, end frame only, or both, with optional prompt and mention normalization', async () => {
    await generateImageToVideo('Move from @Image1 to @Image2', createImage(), {
      modelId: KLING_V45_VIDEO_MODEL_ID,
      tailImage: createImage(),
      klingV45Resolution: '1080p',
      klingV45Duration: '15',
      klingV45AspectRatio: '21:9',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(KLING_V45_IMAGE_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        prompt: 'Move from @image_1 to @image_2',
        start_image_url: 'https://example.com/frame-1.png',
        end_image_url: 'https://example.com/frame-2.png',
        resolution: '1080p',
        duration: 15,
        enable_safety_checker: true,
      },
    }));

    await generateImageToVideo('   ', null, {
      modelId: KLING_V45_VIDEO_MODEL_ID,
      tailImage: createImage(),
      klingV45Duration: '45',
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(KLING_V45_IMAGE_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: {
        end_image_url: 'https://example.com/frame-3.png',
        resolution: '1080p',
        duration: 45,
        enable_safety_checker: true,
      },
    }));
  });

  it('rejects missing text prompt, unsupported inputs, and out-of-range image dimensions before uploading', async () => {
    await expect(generateImageToVideo('  ', null, { modelId: KLING_V45_VIDEO_MODEL_ID })).rejects.toThrow('requires a prompt');
    await expect(generateImageToVideo('x', createImage(200, 400), { modelId: KLING_V45_VIDEO_MODEL_ID })).rejects.toThrow('300x300');
    await expect(generateImageToVideo('x', null, { modelId: KLING_V45_VIDEO_MODEL_ID, tailImage: createImage(300, 1000) })).rejects.toThrow('2:5 and 5:2');
    await expect(generateImageToVideo('x', null, { modelId: KLING_V45_VIDEO_MODEL_ID, referenceImages: [createImage()] })).rejects.toThrow('start and end frame');
    await expect(generateImageToVideo('x', null, { modelId: KLING_V45_VIDEO_MODEL_ID, sourceVideoUrl: 'https://example.com/v.mp4' })).rejects.toThrow('source video');
    expect(fal.storage.upload).not.toHaveBeenCalled();
    expect(fal.subscribe).not.toHaveBeenCalled();
  });

  it('finalizes a 480p draft via kling/v4.5-preview/draft-to-video using only draft_id', async () => {
    vi.mocked(fal.queue.submit).mockResolvedValue({ request_id: 'req-final-45' } as never);
    vi.mocked(fal.queue.subscribeToStatus).mockResolvedValue(undefined as never);
    vi.mocked(fal.queue.result).mockResolvedValue({
      data: { video: { url: 'https://example.com/final-1080p.mp4' } },
      requestId: 'req-final-45',
    } as never);

    const onBeforeSubmit = vi.fn();
    const onQueueUpdate = vi.fn();
    const result = await completeFalKlingV45Draft(
      { kind: 'finalize', draftId: 'draft-45-1' },
      { onBeforeSubmit, onQueueUpdate },
    );

    expect(onBeforeSubmit).toHaveBeenCalledTimes(1);
    expect(fal.queue.submit).toHaveBeenCalledWith(KLING_V45_DRAFT_TO_VIDEO_MODEL_ID, {
      input: { draft_id: 'draft-45-1' },
    });
    expect(fal.queue.subscribeToStatus).toHaveBeenCalledWith(
      KLING_V45_DRAFT_TO_VIDEO_MODEL_ID,
      expect.objectContaining({ requestId: 'req-final-45', logs: true }),
    );
    expect(result).toEqual({
      videoUrl: 'https://example.com/final-1080p.mp4',
      requestId: 'req-final-45',
    });
  });

  it('maps draft completion errors to shared draft error types', async () => {
    vi.mocked(fal.queue.submit).mockRejectedValueOnce(new ApiError({ message: 'Expired', status: 422, body: { detail: 'Draft expired' } }));
    await expect(completeFalKlingV45Draft({ kind: 'finalize', draftId: 'draft-old' })).rejects.toBeInstanceOf(SeedanceDraftSubmissionRejected);

    vi.mocked(fal.queue.submit).mockRejectedValueOnce(new ApiError({ message: 'Gone', status: 410, body: { detail: 'Draft expired' } }));
    await expect(completeFalKlingV45Draft({ kind: 'finalize', draftId: 'draft-gone' })).rejects.toBeInstanceOf(SeedanceDraftSubmissionRejected);

    vi.mocked(fal.queue.subscribeToStatus).mockRejectedValueOnce(new ApiError({ message: 'Not found', status: 404, body: {} }));
    await expect(completeFalKlingV45Draft({ kind: 'resume', requestId: 'req-gone' })).rejects.toBeInstanceOf(SeedanceDraftTaskUnavailable);

    vi.mocked(fal.queue.subscribeToStatus).mockResolvedValueOnce(undefined as never);
    vi.mocked(fal.queue.result).mockResolvedValueOnce({ data: {}, requestId: 'req-empty' } as never);
    await expect(completeFalKlingV45Draft({ kind: 'resume', requestId: 'req-empty' })).rejects.toBeInstanceOf(SeedanceRemoteJobFailed);
  });

  it('normalizes Unix-second draft_expires_at values to milliseconds', async () => {
    vi.mocked(fal.subscribe).mockResolvedValueOnce({
      data: { video: { url: 'https://fal.media/draft-sec.mp4' }, draft_id: 'draft-sec', draft_expires_at: 1800000000 },
      requestId: 'req-sec',
    } as never);

    const result = await generateImageToVideo('Prompt', null, {
      modelId: KLING_V45_VIDEO_MODEL_ID,
      klingV45Resolution: '480p',
    });

    expect(result.draftExpiresAt).toBe(1800000000000);
  });
});
