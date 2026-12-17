import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../localization/LocaleProvider';
import { ChatApprovalCard } from '../chat/ChatApprovalCard';
import { BackupsModal } from '../BackupsModal';
import type { ApprovalEntry } from '../../services/canvasAgent/transcriptTypes';

const withLocale = (node: React.ReactNode) => render(<LocaleProvider standalone hasDesktopBridge={false}>{node}</LocaleProvider>);

const approval = (replaceCanvas: ApprovalEntry['summary']['replaceCanvas']): ApprovalEntry => ({
  kind: 'approval',
  id: 'approval-1',
  toolCallId: 'call-1',
  requestId: 'request-1',
  status: 'pending',
  summary: { tool: 'replace_canvas', toolClass: 'destructive', inputIds: [], details: [], replaceCanvas },
});

const actions = { decide: vi.fn(() => true), getPreview: () => null };

afterEach(cleanup);

describe('replacing the canvas', () => {
  it('names the backup and warns that undo cannot bring the canvas back', () => {
    withLocale(<ChatApprovalCard entry={approval({ source: 'backup', fileName: 'scene.bcsnap', savedAt: Date.UTC(2026, 11, 1) })} actions={actions} />);
    expect(screen.getByRole('heading', { name: 'Replace the canvas' })).toBeTruthy();
    expect(screen.getByText(/Replace the whole canvas with the backup “scene\.bcsnap”, saved/)).toBeTruthy();
    expect(screen.getByText('A safety copy of the current canvas is saved to Backups first. Undo cannot bring the current canvas back.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Replace canvas' })).toBeTruthy();
  });

  it('explains that a file is chosen next', () => {
    withLocale(<ChatApprovalCard entry={approval({ source: 'file' })} actions={actions} />);
    expect(screen.getByText('Replace the whole canvas with a canvas file you choose next.')).toBeTruthy();
  });

  it('says that a running node puts its result in the canvas that opens', () => {
    const note = 'A node is still running. Media it makes will be added to the canvas that opens. Text it is writing and steps that have not started are dropped.';
    withLocale(<ChatApprovalCard entry={approval({ source: 'file', nodesRunning: true })} actions={actions} />);
    expect(screen.getByText(note)).toBeTruthy();
  });

  it.each([
    [{ source: 'empty', fileName: 'scene.bcsnap' } as const, 'Close “scene.bcsnap” and leave an empty canvas. The app stays open.'],
    [{ source: 'empty' } as const, 'Close this canvas and leave an empty one. The app stays open.'],
  ])('says what closing the canvas does', (replaceCanvas, text) => {
    const entry = approval(replaceCanvas);
    withLocale(<ChatApprovalCard entry={{ ...entry, summary: { ...entry.summary, tool: 'close_canvas' } }} actions={actions} />);
    expect(screen.getByRole('heading', { name: 'Close the canvas' })).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close canvas' })).toBeTruthy();
  });

  it('asks for a plain click when a browser needs one to show the files', () => {
    const entry = approval(undefined);
    const { container } = withLocale(<ChatApprovalCard entry={{ ...entry, summary: { ...entry.summary, tool: 'open_canvas_file' } }} actions={actions} />);
    expect(screen.getByRole('heading', { name: 'Open a canvas file' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose file' }).className).not.toContain('red');
    expect(container.textContent).not.toContain('Undo cannot');
  });

  it('labels safety copies and original files in the Backups window', () => {
    withLocale(
      <BackupsModal
        isOpen
        isLoading={false}
        onClose={vi.fn()}
        onRestore={vi.fn()}
        sessions={[
          { id: 'a', createdAt: 1, updatedAt: 1, fileName: 'safe.bcsnap', size: 10, kind: 'safety' },
          { id: 'b', createdAt: 1, updatedAt: 1, fileName: 'normal.bcsnap', size: 10 },
          { id: 'c', createdAt: 1, updatedAt: 1, fileName: 'old.bcsnap', size: 10, kind: 'original' },
        ]}
      />,
    );
    expect(screen.getAllByText('Safety copy, saved before it was replaced')).toHaveLength(1);
    expect(screen.getAllByText('Original file, as it was before its first save in this version')).toHaveLength(1);
  });
});
