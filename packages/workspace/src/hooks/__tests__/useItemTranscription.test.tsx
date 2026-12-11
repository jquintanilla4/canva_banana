import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasImage, CanvasTranscript } from '../../types';
import { useItemTranscription } from '../useItemTranscription';

const transcript: CanvasTranscript = { text: 'hi', segments: [{ start: 0, end: 1, text: 'hi' }], modelId: 'fal-ai/wizper', createdAt: 1 };

const clip = (overrides: Partial<CanvasImage> = {}) => ({
  id: 'v', mediaType: 'video', file: new File(['v'], 'v.mp4'), videoDuration: 6,
  metadata: { source: 'generated', generation: { kind: 'text_to_video', prompt: '女孩说：你好', provider: 'fal', modelId: 'm' } },
  ...overrides,
}) as unknown as CanvasImage;

const setup = (images: CanvasImage[], transcribe = vi.fn(async () => transcript)) => {
  const document = { version: 1, images };
  const updateImagesMetadata = vi.fn((update: (metadata: CanvasImage['metadata'], image: CanvasImage) => CanvasImage['metadata']) => {
    document.images = document.images.map(image => ({ ...image, metadata: update(image.metadata, image) }));
  });
  const hook = renderHook(() => useItemTranscription({ getCanvasDocument: () => document, updateImagesMetadata, transcribe }));
  return { document, hook, transcribe, updateImagesMetadata };
};

describe('useItemTranscription', () => {
  it('transcribes once, passes the prompt language, and stores the transcript on the item', async () => {
    const { document, hook, transcribe } = setup([clip()]);
    let first: Promise<unknown> = Promise.resolve();
    act(() => {
      first = hook.result.current.transcribeItem('v');
      void hook.result.current.transcribeItem('v');
    });
    expect(hook.result.current.transcribingIds.has('v')).toBe(true);
    await act(async () => { await first; });
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(transcribe).toHaveBeenCalledWith(expect.any(File), { language: 'zh', durationSeconds: 6 });
    expect(document.images[0].metadata?.transcript).toBe(transcript);
    expect(hook.result.current.transcribingIds.size).toBe(0);
  });

  it('returns a stored transcript without charging again', async () => {
    const { hook, transcribe } = setup([clip({ metadata: { source: 'imported', transcript } })]);
    await expect(hook.result.current.transcribeItem('v')).resolves.toEqual({ transcript, charged: false, stored: true });
    expect(transcribe).not.toHaveBeenCalled();
  });

  it('honors an explicit language and refuses stills', async () => {
    const { hook, transcribe } = setup([clip(), { ...clip(), id: 'still', mediaType: 'image' } as CanvasImage]);
    await act(async () => { await hook.result.current.transcribeItem('v', { language: 'ja' }); });
    expect(transcribe).toHaveBeenCalledWith(expect.any(File), expect.objectContaining({ language: 'ja' }));
    await expect(hook.result.current.transcribeItem('still')).rejects.toThrow('Only video and audio');
  });

  it('does not write into a different document opened mid-transcription', async () => {
    let finish: (value: CanvasTranscript) => void = () => undefined;
    const { document, hook, updateImagesMetadata } = setup([clip()], vi.fn(() => new Promise<CanvasTranscript>(resolve => { finish = resolve; })));
    let job: Promise<unknown> = Promise.resolve();
    act(() => { job = hook.result.current.transcribeItem('v'); });
    document.version = 2;
    await act(async () => { finish(transcript); await expect(job).resolves.toEqual({ transcript, charged: true, stored: false }); });
    expect(updateImagesMetadata).not.toHaveBeenCalled();
  });
});
