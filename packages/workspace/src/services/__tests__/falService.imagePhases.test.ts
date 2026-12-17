import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@fal-ai/client', () => ({
  fal: {
    config: vi.fn(),
    storage: { upload: vi.fn() },
    subscribe: vi.fn(),
  },
}));

import { fal } from '@fal-ai/client';
import { getFalErrorPhase, getFalErrorRequestId } from '../fal/errors';
import { GPT_IMAGE_25_MODEL_ID } from '../modelConfig';
import { generateImage } from '../falService';

describe('Fal image generation phases', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('emits Fal phase updates for text-to-image queue progress and download start', async () => {
    const onPhaseUpdate = vi.fn();
    vi.mocked(fal.subscribe).mockImplementation(async (_modelId, options) => {
      options.onQueueUpdate?.({ status: 'IN_QUEUE', position: 2, request_id: 'req-queued', logs: ['queued'] } as never);
      options.onQueueUpdate?.({ status: 'IN_PROGRESS', requestId: 'req-processing', logs: [{ message: 'processing' }] } as never);
      return {
        data: { images: [{ url: 'data:image/png;base64,Zm9v' }] },
        requestId: 'req-complete',
      } as unknown as Awaited<ReturnType<typeof fal.subscribe>>;
    });

    await generateImage('phase prompt', {
      modelId: GPT_IMAGE_25_MODEL_ID,
      onPhaseUpdate,
    });

    expect(onPhaseUpdate).toHaveBeenNthCalledWith(1, { phase: 'submitting', message: 'Submitting to Fal...' });
    expect(onPhaseUpdate).toHaveBeenNthCalledWith(2, {
      phase: 'queued',
      message: 'Waiting in Fal queue...',
      requestId: 'req-queued',
    });
    expect(onPhaseUpdate).toHaveBeenNthCalledWith(3, {
      phase: 'processing',
      message: 'Processing on provider...',
      requestId: 'req-processing',
    });
    expect(onPhaseUpdate).toHaveBeenNthCalledWith(4, {
      phase: 'downloading',
      message: 'Downloading generated image...',
      requestId: 'req-complete',
    });
  });

  it('wraps Fal submit failures with the submitting phase', async () => {
    vi.mocked(fal.subscribe).mockRejectedValue(new Error('provider unavailable'));

    let caughtError: unknown;
    try {
      await generateImage('failed prompt', { modelId: GPT_IMAGE_25_MODEL_ID });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Error);
    expect(getFalErrorPhase(caughtError)).toBe('submitting');
    expect(getFalErrorRequestId(caughtError)).toBeUndefined();
  });

  it('wraps Fal download parsing failures with the downloading phase and request id', async () => {
    vi.mocked(fal.subscribe).mockResolvedValue({
      data: { images: [{ url: 'data:image/png;base64' }] },
      requestId: 'req-download-failed',
    } as unknown as Awaited<ReturnType<typeof fal.subscribe>>);

    let caughtError: unknown;
    try {
      await generateImage('bad data prompt', { modelId: GPT_IMAGE_25_MODEL_ID });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(Error);
    expect(getFalErrorPhase(caughtError)).toBe('downloading');
    expect(getFalErrorRequestId(caughtError)).toBe('req-download-failed');
  });
});
