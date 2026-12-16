import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { mapWizperChunks, transcribeMediaWithFal, WIZPER_MODEL_ID } from '../fal/transcribe';
import { resolveTranscriptLanguage } from '../transcript';
import { beginWorkspaceSession } from '../workspaceSession';

vi.mock('@fal-ai/client', () => ({ fal: { config: vi.fn(), storage: { upload: vi.fn() }, subscribe: vi.fn() } }));

const clip = new File(['video'], 'clip.mp4', { type: 'video/mp4' });

describe('Wizper transcription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FAL_API_KEY = 'test';
    vi.mocked(fal.storage.upload).mockResolvedValue('https://example.com/clip.mp4');
  });

  it('always sends a language so Wizper never silently assumes English', async () => {
    vi.mocked(fal.subscribe).mockResolvedValue({ data: { text: 'こんにちは', chunks: [{ timestamp: [0, 1.2], text: 'こんにちは' }], languages: ['ja'] }, requestId: 'r1' });
    const transcript = await transcribeMediaWithFal(clip, { language: null, durationSeconds: 2 });
    expect(fal.subscribe).toHaveBeenCalledWith(WIZPER_MODEL_ID, expect.objectContaining({
      input: { audio_url: 'https://example.com/clip.mp4', task: 'transcribe', language: null, chunk_level: 'segment' },
    }));
    expect(transcript).toMatchObject({ text: 'こんにちは', language: 'ja', modelId: WIZPER_MODEL_ID, segments: [{ start: 0, end: 1.2, text: 'こんにちは' }] });

    await transcribeMediaWithFal(clip, { language: 'zh' });
    expect(vi.mocked(fal.subscribe).mock.lastCall?.[1]?.input).toMatchObject({ language: 'zh' });
  });

  it('fills a missing end time from the next line or the clip length', () => {
    expect(mapWizperChunks([
      { timestamp: [0, null], text: 'one' },
      { timestamp: [2, 3], text: 'two' },
      { timestamp: [3, null], text: 'three' },
      { timestamp: ['x', 1], text: 'bad' },
      { timestamp: [4, 5], text: '  ' },
    ], 7)).toEqual([{ start: 0, end: 2, text: 'one' }, { start: 2, end: 3, text: 'two' }, { start: 3, end: 7, text: 'three' }]);
    expect(mapWizperChunks('nope')).toEqual([]);
  });

  it('wraps provider failures', async () => {
    vi.mocked(fal.subscribe).mockRejectedValue(new Error('quota'));
    await expect(transcribeMediaWithFal(clip, { language: null })).rejects.toThrow();
  });

  it.each([
    ['the workspace closes', (endSession: () => void, _caller: AbortController) => endSession()],
    ['the caller stops', (_endSession: () => void, caller: AbortController) => caller.abort()],
  ])('stops the request when %s', async (_name, stop) => {
    const endSession = beginWorkspaceSession();
    const caller = new AbortController();
    vi.mocked(fal.subscribe).mockImplementation((_model, options) => new Promise((_resolve, reject) => {
      options.abortSignal?.addEventListener('abort', () => reject(new Error('stopped')), { once: true });
      stop(endSession, caller);
      if (!options.abortSignal?.aborted) reject(new Error('kept running'));
    }));
    try {
      await expect(transcribeMediaWithFal(clip, { language: null, abortSignal: caller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    } finally {
      endSession();
    }
  });

  it('prefers an explicit language, then the prompt script, then auto-detect', () => {
    expect(resolveTranscriptLanguage('KO', 'A man speaks')).toBe('ko');
    expect(resolveTranscriptLanguage(undefined, '男人说：你好')).toBe('zh');
    expect(resolveTranscriptLanguage('not a code', 'A man speaks')).toBeNull();
    expect(resolveTranscriptLanguage(null, undefined)).toBeNull();
  });
});
