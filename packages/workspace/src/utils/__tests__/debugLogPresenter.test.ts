import { describe, expect, it } from 'vitest';
import type { DebugLogEntry } from '../../services/debugLog';
import { filterDebugLogEntries, getFalMediaFiles, presentDebugLogEntries } from '../debugLogPresenter';

const resultEntry = (overrides: Partial<DebugLogEntry> = {}): DebugLogEntry => ({
  id: 'result',
  timestamp: 100,
  direction: 'inbound',
  source: 'fal',
  title: 'fal-ai/Flux/model',
  message: 'Result received',
  data: { requestId: 'Generation-AbC', data: { images: [{ url: 'https://media.example/image.png' }] } },
  ...overrides,
});

describe('Debug Log presenter', () => {
  it('extracts each supported image and video output without changing signed URLs', () => {
    const signedUrl = 'https://media.example/Some%20Image.png?Signature=AbC%2B123&expires=99#Original';
    expect(getFalMediaFiles(resultEntry({ data: { data: {
      images: [signedUrl, { url: 'http://media.example/second.jpg' }],
      image: { url: 'https://media.example/third.webp' },
      video: { url: 'https://media.example/movie.mp4' },
    } } }))).toEqual([
      { kind: 'image', url: signedUrl },
      { kind: 'image', url: 'http://media.example/second.jpg' },
      { kind: 'image', url: 'https://media.example/third.webp' },
      { kind: 'video', url: 'https://media.example/movie.mp4' },
    ]);
    expect(getFalMediaFiles(resultEntry({ data: { data: { image: 'https://media.example/image', video: 'https://media.example/video' } } }))).toHaveLength(2);
  });

  it('ignores malformed and unsafe URLs and links outside the structured output fields', () => {
    expect(getFalMediaFiles(resultEntry({ data: {
      url: 'https://media.example/request',
      data: {
        images: [null, 42, {}, { url: false }, '/relative.png', '//media.example/file', 'javascript:alert(1)', 'data:image/png;base64,x', 'file:///tmp/image', 'https://', 'https://media.example/\nfile'],
        image: { nested: { url: 'https://media.example/nested' } },
        video: 'ftp://media.example/movie',
        input: { image: 'https://media.example/input' },
        message: 'https://media.example/text',
      },
    } }))).toEqual([]);
    expect(getFalMediaFiles(resultEntry({ data: { data: null } }))).toEqual([]);
    expect(getFalMediaFiles(resultEntry({ data: undefined }))).toEqual([]);
  });

  it('only presents inbound fal results as generated media', () => {
    for (const overrides of [
      { source: 'gemini' },
      { direction: 'outbound' },
      { direction: 'error' },
      { message: 'Request submitted' },
    ] satisfies Partial<DebugLogEntry>[]) {
      expect(getFalMediaFiles(resultEntry(overrides))).toEqual([]);
    }
  });

  it('filters both modes case-insensitively across model, Generation ID, messages and payload URLs', () => {
    const entries = presentDebugLogEntries([
      resultEntry(),
      resultEntry({ id: 'ordinary', title: 'Ordinary log', direction: 'info', message: 'Diagnostic warning', data: undefined }),
    ]);
    for (const mediaOnly of [true, false]) {
      for (const search of [' FLUX ', 'generation-abc', 'RESULT RECEIVED', 'MEDIA.EXAMPLE/IMAGE']) {
        expect(filterDebugLogEntries({ entries, search, mediaOnly }).map(item => item.entry.id)).toEqual(['result']);
      }
      expect(filterDebugLogEntries({ entries, search: 'absent', mediaOnly })).toEqual([]);
    }
    expect(filterDebugLogEntries({ entries, search: 'WARNING', mediaOnly: false }).map(item => item.entry.id)).toEqual(['ordinary']);
    expect(filterDebugLogEntries({ entries, search: 'WARNING', mediaOnly: true })).toEqual([]);
  });

  it('sorts media newest first with reverse insertion order for ties and retains oldest-first full logs', () => {
    const entries = presentDebugLogEntries([
      resultEntry({ id: 'old', timestamp: 1 }),
      resultEntry({ id: 'first-tie', timestamp: 3 }),
      resultEntry({ id: 'last-tie', timestamp: 3 }),
      resultEntry({ id: 'middle', timestamp: 2 }),
    ]);
    expect(filterDebugLogEntries({ entries, search: '', mediaOnly: true }).map(item => item.entry.id)).toEqual(['last-tie', 'first-tie', 'middle', 'old']);
    expect(filterDebugLogEntries({ entries, search: '', mediaOnly: false }).map(item => item.entry.id)).toEqual(['old', 'middle', 'first-tie', 'last-tie']);
  });
});
