import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasImage, CanvasTranscript } from '../../types';
import type { TranscribeOptions } from '../../services/fal/transcribe';
import { useItemTranscription } from '../useItemTranscription';

const transcript: CanvasTranscript = { text: 'hi', segments: [{ start: 0, end: 1, text: 'hi' }], modelId: 'fal-ai/wizper', createdAt: 1 };

const clip = (overrides: Partial<CanvasImage> = {}) => ({
  id: 'v', mediaType: 'video', file: new File(['v'], 'v.mp4'), videoDuration: 6,
  metadata: { source: 'generated', generation: { kind: 'text_to_video', prompt: '女孩说：你好', provider: 'fal', modelId: 'm' } },
  ...overrides,
}) as unknown as CanvasImage;

const setup = (images: CanvasImage[], transcribe: (file: File, options: TranscribeOptions) => Promise<CanvasTranscript> = vi.fn(async () => transcript)) => {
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
    expect(transcribe).toHaveBeenCalledWith(expect.any(File), { language: 'zh', durationSeconds: 6, abortSignal: expect.any(AbortSignal) });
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

  describe('with a signal', () => {
    const hold = () => {
      let finish: (value: CanvasTranscript) => void = () => undefined;
      const transcribe = vi.fn((_file: File, _options: TranscribeOptions) => new Promise<CanvasTranscript>(resolve => { finish = resolve; }));
      const app = setup([clip()], transcribe);
      const ask = () => {
        const controller = new AbortController();
        const wait: { result?: Promise<unknown> } = {};
        act(() => { wait.result = app.hook.result.current.transcribeItem('v', { signal: controller.signal }); });
        wait.result?.catch(() => undefined);
        return { result: wait.result, stop: () => act(() => controller.abort()) };
      };
      const isRequestStopped = (call = 0) => transcribe.mock.calls[call][1].abortSignal?.aborted;
      const isWaiting = () => app.hook.result.current.transcribingIds.has('v');
      return { ...app, transcribe, ask, isRequestStopped, isWaiting, finish: () => finish(transcript) };
    };

    it('stops the request when its only caller stops', async () => {
      const { ask, isRequestStopped, isWaiting } = hold();
      const only = ask();
      expect(isRequestStopped()).toBe(false);
      only.stop();
      await expect(only.result).rejects.toMatchObject({ name: 'AbortError' });
      expect(isRequestStopped()).toBe(true);
      expect(isWaiting()).toBe(false);
    });

    it('keeps the request for the others when the caller that started it stops', async () => {
      const { document, hook, transcribe, ask, isRequestStopped, isWaiting, finish } = hold();
      const first = ask();
      let button: Promise<unknown> = Promise.resolve();
      act(() => { button = hook.result.current.transcribeItem('v'); });
      first.stop();
      await expect(first.result).rejects.toMatchObject({ name: 'AbortError' });
      expect([isRequestStopped(), isWaiting()]).toEqual([false, true]);
      await act(async () => {
        finish();
        await expect(button).resolves.toEqual({ transcript, charged: true, stored: true });
      });
      expect(transcribe).toHaveBeenCalledTimes(1);
      expect(document.images[0].metadata?.transcript).toBe(transcript);
    });

    it('stops the request once every caller has stopped, in any order', async () => {
      const { ask, isRequestStopped } = hold();
      const [first, second, third] = [ask(), ask(), ask()];
      second.stop();
      first.stop();
      expect(isRequestStopped()).toBe(false);
      third.stop();
      expect(isRequestStopped()).toBe(true);
      await Promise.all([first, second, third].map(({ result }) => expect(result).rejects.toMatchObject({ name: 'AbortError' })));
    });

    it('starts a new request after everyone stopped, and the end of the old one does not touch it', async () => {
      const held: Array<{ resolve: (value: CanvasTranscript) => void; reject: (error: Error) => void }> = [];
      const transcribe = vi.fn((_file: File, _options: TranscribeOptions) => new Promise<CanvasTranscript>((resolve, reject) => { held.push({ resolve, reject }); }));
      const { document, hook } = setup([clip()], transcribe);
      const controller = new AbortController();
      let old: Promise<unknown> = Promise.resolve();
      let next: Promise<unknown> = Promise.resolve();
      act(() => { old = hook.result.current.transcribeItem('v', { signal: controller.signal }); });
      act(() => controller.abort());
      act(() => { next = hook.result.current.transcribeItem('v'); });
      await expect(old).rejects.toMatchObject({ name: 'AbortError' });
      await act(async () => { held[0].reject(new Error('Stopped')); });
      expect(transcribe).toHaveBeenCalledTimes(2);
      expect(hook.result.current.transcribingIds.has('v')).toBe(true);
      await act(async () => {
        held[1].resolve(transcript);
        await next;
      });
      expect(document.images[0].metadata?.transcript).toBe(transcript);
      expect(hook.result.current.transcribingIds.size).toBe(0);
    });

    it('sends nothing for a caller that has already stopped', async () => {
      const { hook, transcribe } = hold();
      await expect(hook.result.current.transcribeItem('v', { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
      expect(transcribe).not.toHaveBeenCalled();
    });

    it('lets one caller leave a request that another one started, and still keeps the transcript', async () => {
      const { document, hook, transcribe, finish } = hold();
      const controller = new AbortController();
      let first: Promise<unknown> = Promise.resolve();
      let second: Promise<unknown> = Promise.resolve();
      act(() => {
        first = hook.result.current.transcribeItem('v');
        second = hook.result.current.transcribeItem('v', { signal: controller.signal });
      });
      controller.abort();
      await expect(second).rejects.toMatchObject({ name: 'AbortError' });
      await act(async () => {
        finish();
        await first;
      });
      expect(transcribe).toHaveBeenCalledTimes(1);
      expect(document.images[0].metadata?.transcript).toBe(transcript);
    });
  });
});
