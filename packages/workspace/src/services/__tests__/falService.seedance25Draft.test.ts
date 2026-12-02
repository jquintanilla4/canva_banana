import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@fal-ai/client', async importOriginal => ({
  ApiError: (await importOriginal<typeof import('@fal-ai/client')>()).ApiError,
  fal: {
    config: vi.fn(),
    storage: { upload: vi.fn() },
    subscribe: vi.fn(),
    queue: { submit: vi.fn(), subscribeToStatus: vi.fn(), result: vi.fn() },
  },
}));

import { ApiError, fal } from '@fal-ai/client';
import {
  FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID,
  FAL_SEEDANCE_25_REFERENCE_TO_VIDEO_MODEL_ID,
  FAL_SEEDANCE_25_TEXT_TO_VIDEO_MODEL_ID,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
} from '../modelConfig';
import { generateImageToVideo } from '../falService';
import { completeFalSeedanceDraft } from '../fal/seedance25Draft';
import { SeedanceDraftSubmissionRejected, SeedanceDraftTaskUnavailable, SeedanceRemoteJobFailed } from '../seedanceDraft/draft';

const apiError = (status: number) => new ApiError({ message: `HTTP ${status}`, status, body: {} });
const moderationError = (msg: string) => new ApiError({
  message: 'Unprocessable Entity',
  status: 422,
  body: { detail: [{ loc: ['body'], msg, type: 'content_policy_violation', ctx: { extra_info: { reason: 'partner_validation_failed' } } }] },
});

describe('fal Seedance 2.5 drafts', () => {
  beforeEach(() => {
    process.env.FAL_API_KEY = 'test';
    vi.clearAllMocks();
    vi.mocked(fal.subscribe).mockResolvedValue({
      data: { video: { url: 'https://example.com/draft.mp4' }, seed: 7, draft_id: 'draft-123' },
      requestId: 'draft-request',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);
    vi.mocked(fal.queue.submit).mockResolvedValue({ request_id: 'final-request', status: 'IN_QUEUE' } as never);
    vi.mocked(fal.queue.subscribeToStatus).mockImplementation(async (_endpoint, options) => {
      options.onQueueUpdate?.({ status: 'IN_PROGRESS', request_id: 'final-request', logs: [{ message: 'rendering' }] } as never);
      return { status: 'COMPLETED', request_id: 'final-request' } as never;
    });
    vi.mocked(fal.queue.result).mockResolvedValue({
      data: { video: { url: 'https://example.com/final.mp4' }, seed: 7 },
      requestId: 'final-request',
    } as never);
  });

  it('uses the US Seedance 2.5 endpoints', () => {
    expect(FAL_SEEDANCE_25_TEXT_TO_VIDEO_MODEL_ID).toBe('bytedance/seedance-2.5/us/text-to-video');
    expect(FAL_SEEDANCE_25_REFERENCE_TO_VIDEO_MODEL_ID).toBe('bytedance/seedance-2.5/us/reference-to-video');
    expect(FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID).toBe('bytedance/seedance-2.5/us/draft/complete');
  });

  it('requests a 480p draft from the full model and returns its draft id', async () => {
    const result = await generateImageToVideo('A draft shot', null, {
      modelId: FAL_SEEDANCE_25_VIDEO_MODEL_ID,
      seedance25Variant: 'smart',
      seedance25Resolution: '720p',
      seedance25Draft: true,
    });

    expect(fal.subscribe).toHaveBeenCalledWith(FAL_SEEDANCE_25_TEXT_TO_VIDEO_MODEL_ID, expect.objectContaining({
      input: expect.objectContaining({ resolution: '480p', draft: true }),
    }));
    expect(result).toEqual({ videoUrl: 'https://example.com/draft.mp4', requestId: 'draft-request', draftId: 'draft-123' });
  });

  it('omits the draft flag for regular renders', async () => {
    vi.mocked(fal.subscribe).mockResolvedValueOnce({
      data: { video: { url: 'https://example.com/full.mp4' }, seed: 7, draft_id: null },
      requestId: 'full-request',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);

    const result = await generateImageToVideo('A full shot', null, {
      modelId: FAL_SEEDANCE_25_VIDEO_MODEL_ID,
      seedance25Variant: 'smart',
      seedance25Resolution: '720p',
    });

    const input = vi.mocked(fal.subscribe).mock.calls[0]?.[1]?.input as Record<string, unknown>;
    expect(input).not.toHaveProperty('draft');
    expect(input.resolution).toBe('720p');
    expect(result).not.toHaveProperty('draftId');
  });

  it('completes a draft on the matching US endpoint and reports the request id before waiting', async () => {
    const events: string[] = [];
    const result = await completeFalSeedanceDraft({ kind: 'finalize', draftId: 'draft-123', resolution: '4k' }, {
      onBeforeSubmit: () => events.push('before-submit'),
      onQueueUpdate: update => events.push(`${update.status}:${update.requestId}:${update.logs.join('|')}`),
    });

    expect(fal.queue.submit).toHaveBeenCalledWith(FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID, expect.objectContaining({
      input: { draft_id: 'draft-123', resolution: '4k' },
    }));
    expect(fal.queue.subscribeToStatus).toHaveBeenCalledWith(FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID, expect.objectContaining({ requestId: 'final-request' }));
    expect(events).toEqual(['before-submit', 'IN_QUEUE:final-request:', 'IN_PROGRESS:final-request:rendering']);
    expect(result).toEqual({ videoUrl: 'https://example.com/final.mp4', requestId: 'final-request' });
  });

  it('resumes a submitted completion without submitting again', async () => {
    const onBeforeSubmit = vi.fn();
    const result = await completeFalSeedanceDraft({ kind: 'resume', requestId: 'final-request' }, { onBeforeSubmit });

    expect(fal.queue.submit).not.toHaveBeenCalled();
    expect(onBeforeSubmit).not.toHaveBeenCalled();
    expect(fal.queue.result).toHaveBeenCalledWith(FAL_SEEDANCE_25_DRAFT_COMPLETE_MODEL_ID, expect.objectContaining({ requestId: 'final-request' }));
    expect(result.videoUrl).toBe('https://example.com/final.mp4');
  });

  it.each([
    ['a rejected submission', () => vi.mocked(fal.queue.submit).mockRejectedValueOnce(apiError(422)), SeedanceDraftSubmissionRejected],
    ['a missing request', () => vi.mocked(fal.queue.result).mockRejectedValueOnce(apiError(404)), SeedanceDraftTaskUnavailable],
    ['a failed render', () => vi.mocked(fal.queue.result).mockRejectedValueOnce(apiError(500)), SeedanceRemoteJobFailed],
  ])('maps %s to the shared draft error', async (_label, arrange, ErrorType) => {
    arrange();
    await expect(completeFalSeedanceDraft({ kind: 'finalize', draftId: 'draft-123', resolution: '1080p' })).rejects.toBeInstanceOf(ErrorType);
  });

  it('explains when the generated audio is blocked by the provider safety check', async () => {
    vi.mocked(fal.queue.result).mockRejectedValueOnce(moderationError('Output audio has sensitive content.'));

    const failure = completeFalSeedanceDraft({ kind: 'finalize', draftId: 'draft-123', resolution: '1080p' });

    await expect(failure).rejects.toBeInstanceOf(SeedanceRemoteJobFailed);
    await expect(failure).rejects.toThrow(
      "The final render was blocked by the model provider's safety check: the audio the model generated was flagged as sensitive. "
      + 'This is about the generated sound, not your prompt. Render again to get new audio, or make a new draft with Audio Off.',
    );
  });

  it('explains blocked generated video without blaming the audio', async () => {
    vi.mocked(fal.queue.result).mockRejectedValueOnce(moderationError('Output video has sensitive content.'));

    await expect(completeFalSeedanceDraft({ kind: 'finalize', draftId: 'draft-123', resolution: '4k' })).rejects.toThrow(
      "The final render was blocked by the model provider's safety check: the video the model generated was flagged as sensitive. "
      + 'Render again, or make a new draft with a different prompt.',
    );
  });

  it('shows fal error detail instead of the bare HTTP status for other failures', async () => {
    vi.mocked(fal.queue.result).mockRejectedValueOnce(new ApiError({
      message: 'Unprocessable Entity', status: 422, body: { detail: [{ msg: 'Draft has expired.', type: 'value_error' }] },
    }));

    await expect(completeFalSeedanceDraft({ kind: 'finalize', draftId: 'draft-123', resolution: '1080p' }))
      .rejects.toThrow('fal could not finish the final render: Draft has expired.');
  });

  it('explains a blocked draft generation in the queue error', async () => {
    vi.mocked(fal.subscribe).mockRejectedValueOnce(moderationError('Output audio has sensitive content.'));

    await expect(generateImageToVideo('A draft shot', null, {
      modelId: FAL_SEEDANCE_25_VIDEO_MODEL_ID,
      seedance25Variant: 'smart',
      seedance25Draft: true,
    })).rejects.toThrow(
      "Blocked by the model provider's safety check: the audio the model generated was flagged as sensitive. "
      + 'This is about the generated sound, not your prompt. Try again, or turn Audio off.',
    );
  });

  it('shows why the local fal proxy failed instead of a bare Bad Gateway', async () => {
    vi.mocked(fal.subscribe).mockRejectedValueOnce(new ApiError({
      message: 'Bad Gateway', status: 502, body: { detail: 'Fal proxy request failed: fetch failed' },
    }));

    await expect(generateImageToVideo('A full shot', null, {
      modelId: FAL_SEEDANCE_25_VIDEO_MODEL_ID,
      seedance25Variant: 'smart',
      seedance25Resolution: '1080p',
    })).rejects.toThrow('Fal proxy request failed: fetch failed');
  });

  it('keeps transport failures after submission resumable', async () => {
    vi.mocked(fal.queue.subscribeToStatus).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const failure = completeFalSeedanceDraft({ kind: 'finalize', draftId: 'draft-123', resolution: '1080p' });
    await expect(failure).rejects.toBeInstanceOf(TypeError);
    await expect(failure).rejects.not.toBeInstanceOf(SeedanceRemoteJobFailed);
  });
});
