import { describe, expect, it } from 'vitest';
import type { DebugLogEntry } from '../../services/debugLog';
import { filterDebugLogEntries, presentDebugLogEntries } from '../debugLogPresenter';

const resultEntry = (overrides: Partial<DebugLogEntry> = {}): DebugLogEntry => ({
  id: 'result',
  timestamp: 100,
  direction: 'inbound',
  source: 'fal',
  title: 'fal-ai/Flux/model',
  message: 'Result received',
  generationResult: { endpointId: 'fal-ai/Flux/model', modelLabel: 'Flux', requestId: 'Generation-AbC', files: [{ kind: 'image', url: 'https://media.example/image.png' }] },
  data: { requestId: 'Generation-AbC', data: { images: [{ url: 'https://media.example/image.png' }] } },
  ...overrides,
});

describe('Debug Log presenter', () => {
  it('reads typed result metadata independently of display prose and raw data', () => {
    const entry = resultEntry({ message: 'Provider finished', data: undefined });
    expect(presentDebugLogEntries([entry])[0].files).toEqual([{ kind: 'image', url: 'https://media.example/image.png' }]);
    expect(presentDebugLogEntries([entry])[0].generationId).toBe('Generation-AbC');
  });

  it('does not infer generated media from untyped diagnostics', () => {
    expect(presentDebugLogEntries([resultEntry({ generationResult: undefined })])[0].files).toEqual([]);
  });

  it('filters both modes case-insensitively across model, Generation ID, messages and payload URLs', () => {
    const entries = presentDebugLogEntries([
      resultEntry(),
      resultEntry({ id: 'ordinary', title: 'Ordinary log', direction: 'info', message: 'Diagnostic warning', data: undefined, generationResult: undefined }),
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
