import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DebugLogEntry } from '../../services/debugLog';
import { writeClipboardText } from '../../services/clipboardService';
import { DebugLogPanel } from '../DebugLogPanel';

vi.mock('../../services/clipboardService', () => ({ writeClipboardText: vi.fn() }));

const signedUrl = 'https://media.example/image.png?Signature=AbC%2B123&Expires=999';
const resultEntry = (overrides: Partial<DebugLogEntry> = {}): DebugLogEntry => ({
  id: 'result', timestamp: 100, source: 'fal', direction: 'inbound',
  title: 'fal-ai/flux', message: 'Result received',
  generationResult: {
    endpointId: 'fal-ai/flux', modelLabel: 'Flux', requestId: 'generation-ABC',
    files: [{ kind: 'image', url: signedUrl }, { kind: 'image', url: 'https://media.example/second.png' }, { kind: 'video', url: 'https://media.example/movie.mp4' }],
  },
  data: { requestId: 'generation-ABC', data: { images: [{ url: signedUrl }, 'https://media.example/second.png'], video: { url: 'https://media.example/movie.mp4' } } },
  ...overrides,
});

const callbacks = { onClose: vi.fn(), onClear: vi.fn(), onCopy: vi.fn() };
const openMediaResults = () => fireEvent.click(screen.getByRole('button', { name: 'Media results' }));
const searchLogs = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search logs' }), { target: { value } });

describe('DebugLogPanel', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => cleanup());

  it('starts with the search and media filter it was opened with', () => {
    render(<DebugLogPanel {...callbacks} initialSearch="generation-abc" initialMediaOnly entries={[resultEntry(), resultEntry({ id: 'other', generationResult: undefined, title: 'Other model' })]} />);
    expect((screen.getByRole('searchbox', { name: 'Search logs' }) as HTMLInputElement).value).toBe('generation-abc');
    expect(screen.getByRole('button', { name: 'Media results' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Generation ID: generation-ABC')).toBeTruthy();
    expect(screen.queryByText('Other model')).toBeNull();
  });

  it('filters full diagnostics and media results live and keeps diagnostic controls working', () => {
    render(<DebugLogPanel {...callbacks} entries={[resultEntry(), resultEntry({ id: 'other', source: 'other', generationResult: undefined, title: 'Other model', message: 'Warning diagnostic' })]} />);
    expect(screen.getByText('Other model')).toBeTruthy();
    searchLogs('WARNING');
    expect(screen.getByText('Other model')).toBeTruthy();
    expect(screen.queryByText('fal-ai/flux')).toBeNull();
    openMediaResults();
    expect(screen.getByRole('status').textContent).toBe('No logs match your search.');
    searchLogs('GENERATION-abc');
    expect(screen.getByText('Generation ID: generation-ABC')).toBeTruthy();
    searchLogs('unknown model');
    expect(screen.queryByRole('article')).toBeNull();
    searchLogs('');
    expect(screen.getAllByRole('article')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Copy latest generation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.click(screen.getByRole('button', { name: /^Close$/ }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(callbacks.onCopy).toHaveBeenCalledOnce();
    expect(callbacks.onClear).toHaveBeenCalledOnce();
    expect(callbacks.onClose).toHaveBeenCalledTimes(2);
  });

  it('shows newest results first, file actions and native collapsed raw details', () => {
    render(<DebugLogPanel {...callbacks} entries={[resultEntry(), resultEntry({ id: 'newest', title: 'fal-ai/newer' })]} />);
    openMediaResults();
    const articles = screen.getAllByRole('article');
    expect(within(articles[0]).getByText('fal-ai/newer')).toBeTruthy();
    const links = within(articles[0]).getAllByRole('link', { name: 'Open in browser' });
    expect(links.map(link => link.getAttribute('href'))).toEqual([signedUrl, 'https://media.example/second.png', 'https://media.example/movie.mp4']);
    links.forEach(link => {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toContain('noreferrer');
    });
    const details = articles[0].querySelector('details');
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')?.textContent).toBe('Details');
    expect(details?.querySelector('pre')?.textContent).toContain('generation-ABC');
  });

  it('reports success per file only after the exact link reaches the clipboard', async () => {
    let finishCopy: (() => void) | undefined;
    vi.mocked(writeClipboardText).mockImplementationOnce(() => new Promise<void>(resolve => { finishCopy = resolve; }));
    render(<DebugLogPanel {...callbacks} entries={[resultEntry()]} />);
    openMediaResults();
    const copyButtons = screen.getAllByRole('button', { name: 'Copy link' });
    fireEvent.click(copyButtons[0]);
    expect(screen.queryByText('Copied!')).toBeNull();
    expect(writeClipboardText).toHaveBeenCalledWith(signedUrl);
    await act(async () => finishCopy?.());
    expect(screen.getAllByText('Copied!')).toHaveLength(1);
    expect(copyButtons[0].closest('li')?.textContent).toContain('Copied!');
    expect(copyButtons[1].closest('li')?.textContent).not.toContain('Copied!');
    await act(async () => fireEvent.click(copyButtons[1]));
    expect(screen.getAllByText('Copied!')).toHaveLength(2);
    expect(writeClipboardText).toHaveBeenLastCalledWith('https://media.example/second.png');
  });

  it('handles a rejected clipboard write and allows retry', async () => {
    vi.mocked(writeClipboardText).mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce();
    render(<DebugLogPanel {...callbacks} entries={[resultEntry()]} />);
    openMediaResults();
    const button = screen.getAllByRole('button', { name: 'Copy link' })[0];
    await act(async () => fireEvent.click(button));
    expect(screen.queryByText('Copied!')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Could not copy link. Try again.');
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole('status').textContent).toBe('Copied!');
  });

  it('shows meaningful empty and no-match states in both modes', () => {
    render(<DebugLogPanel {...callbacks} entries={[]} />);
    expect(screen.getByRole('status').textContent).toBe('No debug events logged yet.');
    searchLogs('missing');
    expect(screen.getByRole('status').textContent).toBe('No logs match your search.');
    openMediaResults();
    expect(screen.getByRole('status').textContent).toBe('No logs match your search.');
    searchLogs('');
    expect(screen.getByRole('status').textContent).toBe('No generated media results yet.');
  });

  it('does not serialize diagnostics again when typing or changing the filter', () => {
    const serialize = vi.fn(() => ({ diagnostic: 'searchable' }));
    render(<DebugLogPanel {...callbacks} entries={[resultEntry({ data: { toJSON: serialize } })]} />);
    expect(serialize).toHaveBeenCalledOnce();
    searchLogs('search');
    searchLogs('searchable');
    openMediaResults();
    expect(serialize).toHaveBeenCalledOnce();
  });

  it('only autoscrolls live full logs while search is inactive', () => {
    const first = resultEntry();
    const { container, rerender } = render(<DebugLogPanel {...callbacks} entries={[first]} />);
    const content = container.querySelector('.overflow-y-auto');
    if (!(content instanceof HTMLElement)) throw new Error('Missing log scroll container');
    Object.defineProperty(content, 'scrollHeight', { value: 300 });
    rerender(<DebugLogPanel {...callbacks} entries={[first, resultEntry({ id: 'second' })]} />);
    expect(content.scrollTop).toBe(300);
    searchLogs('flux');
    expect(content.scrollTop).toBe(0);
    content.scrollTop = 25;
    rerender(<DebugLogPanel {...callbacks} entries={[first, resultEntry({ id: 'third' })]} />);
    expect(content.scrollTop).toBe(25);
    openMediaResults();
    expect(content.scrollTop).toBe(0);
    searchLogs('');
    content.scrollTop = 40;
    rerender(<DebugLogPanel {...callbacks} entries={[first, resultEntry({ id: 'fourth' })]} />);
    expect(content.scrollTop).toBe(40);
  });
});
