import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { clearDebugLogs, getDebugLogs } from '../debugLog';
import { generateImage } from '../fal/imageGenerate';
import { logFalResult } from '../fal/logging';
import { subscribeFalImage } from '../fal/queue';
import { filterDebugLogEntries, presentDebugLogEntries } from '../../utils/debugLogPresenter';

vi.mock('@fal-ai/client', () => ({ fal: { subscribe: vi.fn(), config: vi.fn() } }));

const signedUrl = 'https://media.example/Some%20Image.png?Signature=AbC%2B123&expires=99#Original';

describe('Fal result media diagnostics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearDebugLogs();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('presents provider output through the real log store regardless of display message', async () => {
    const data = { images: [{ url: signedUrl }], input: 'data:image/png;base64,large' };
    vi.mocked(fal.subscribe).mockResolvedValue({ data, requestId: 'generation-ABC' });
    await subscribeFalImage('fal-ai/nano-banana-pro', {}, { modelLabel: 'NanoBanana Pro' });
    const entry = getDebugLogs().at(-1);
    expect(entry?.data).toEqual({ requestId: 'generation-ABC', data: { ...data, input: '[See fal dashboard for base64 url string]' } });
    expect(entry?.generationResult).toEqual({
      endpointId: 'fal-ai/nano-banana-pro', modelLabel: 'NanoBanana Pro', requestId: 'generation-ABC',
      files: [{ kind: 'image', url: signedUrl }],
    });
    if (!entry) throw new Error('Missing result entry');
    const entries = presentDebugLogEntries([{ ...entry, message: 'Provider finished' }]);
    expect(entries[0].files).toEqual([{ kind: 'image', url: signedUrl }]);
    expect(entries[0].generationId).toBe('generation-ABC');
    for (const mediaOnly of [false, true]) {
      for (const search of ['NanoBanana Pro', 'fal-ai/nano-banana-pro']) {
        expect(filterDebugLogEntries({ entries, search, mediaOnly })).toHaveLength(1);
      }
    }
  });
  it('retains provider links when the later image transfer fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 400 })));
    vi.mocked(fal.subscribe).mockResolvedValue({ data: { images: [{ url: signedUrl }] }, requestId: 'download-failed' });
    await expect(generateImage('image', { modelLabel: 'NanoBanana Pro' })).rejects.toMatchObject({
      phase: 'downloading', requestId: 'download-failed',
    });
    const entries = filterDebugLogEntries({ entries: presentDebugLogEntries(getDebugLogs()), mediaOnly: true, search: 'NanoBanana Pro' });
    expect(entries).toHaveLength(1);
    expect(entries[0].files).toEqual([{ kind: 'image', url: signedUrl }]);
  });

  it('validates file links at the Fal boundary while preserving diagnostics', () => {
    const unsafeUrls = ['/relative.png', '//media.example/file', 'javascript:alert(1)', 'data:image/png;base64,x', 'file:///tmp/image', 'https://', 'https://media.example/\nfile', 'ftp://media.example/movie'];
    const data = { video: unsafeUrls[2], images: [{ url: signedUrl }] };
    logFalResult({
      endpointId: 'fal-ai/direct-call', requestId: 'direct', data,
      files: [...unsafeUrls.map(url => ({ kind: 'image' as const, url })), { kind: 'video', url: signedUrl }],
    });
    const entry = getDebugLogs().at(-1);
    expect(entry?.generationResult).toEqual({
      endpointId: 'fal-ai/direct-call', modelLabel: 'fal-ai/direct-call', requestId: 'direct',
      files: [{ kind: 'video', url: signedUrl }],
    });
    expect(entry?.data).toEqual({ requestId: 'direct', data });
  });

  it('keeps layerize output in diagnostics without inferring media links', async () => {
    const data = { layers: [{ url: signedUrl }] };
    vi.mocked(fal.subscribe).mockResolvedValue({ data, requestId: 'layerize' });
    await subscribeFalImage('fal-ai/seedream/layerize', {}, {});
    const entry = getDebugLogs().at(-1);
    expect(entry?.data).toEqual({ requestId: 'layerize', data });
    expect(presentDebugLogEntries(getDebugLogs()).at(-1)?.files).toEqual([]);
  });

});
