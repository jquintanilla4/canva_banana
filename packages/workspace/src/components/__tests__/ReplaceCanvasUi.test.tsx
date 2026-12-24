import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

  it('shows a listing failure instead of an empty backup list', () => {
    withLocale(<BackupsModal isOpen isLoading={false} backupError="Listing failed" sessions={[]}
      onRestore={vi.fn()} onDelete={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toBe('Listing failed');
    expect(screen.queryByText(/No backups yet/)).toBeNull();
  });

  it('labels safety copies and original files in the Backups window', () => {
    withLocale(
      <BackupsModal
        isOpen
        isLoading={false}
        onClose={vi.fn()}
        onRestore={vi.fn()}
        onDelete={vi.fn()}
        sessions={[
          { id: 'a', createdAt: 1, updatedAt: 1, fileName: 'safe.bcsnap', size: 10, kind: 'safety' },
          { id: 'b', createdAt: 1, updatedAt: 1, fileName: 'normal.bcsnap', size: 10 },
          { id: 'c', createdAt: 1, updatedAt: 1, fileName: 'old.bcsnap', size: 10, kind: 'original' },
        ]}
      />,
    );
    expect(screen.getAllByTitle('Safety copy, saved before it was replaced')).toHaveLength(1);
    expect(screen.getAllByTitle('Original file, as it was before its first save in this version')).toHaveLength(1);
  });
});

it('asks about the selected copy, lets the user cancel, and confirms only that backup', () => {
  const onDelete = vi.fn();
  const onClose = vi.fn();
  const backup = { id: 'b', createdAt: 2, updatedAt: 20000, fileName: 'scene.bcsnap', size: 2048 };
  withLocale(<BackupsModal isOpen isLoading={false} onRestore={vi.fn()} onDelete={onDelete} onClose={onClose}
    sessions={[{ ...backup, id: 'a', updatedAt: 10000, size: 1024 }, backup]} />);
  const remove = screen.getAllByRole('button', { name: /Delete backup of scene/ })[1];
  fireEvent.click(remove);
  const prompt = within(screen.getByRole('dialog', { name: 'Delete this backup?' }));
  expect(prompt.getByText('scene', { exact: false })).toBeTruthy();
  expect(prompt.getByText('2.0 KB')).toBeTruthy();
  expect(prompt.getByText(/permanently deletes/)).toBeTruthy();
  fireEvent.click(prompt.getByRole('button', { name: 'Cancel' }));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole('button', { name: 'Delete backup' }));
  expect(onDelete.mock.calls).toEqual([[[backup]]]);
  expect(onClose).not.toHaveBeenCalled();
});

it('totals only selected copies and keeps the selection on cancel', () => {
  const onDelete = vi.fn();
  const sessions = ['one', 'two', 'three'].map((id, i) => ({
    id, createdAt: i, updatedAt: i, fileName: id + '.bcsnap', size: 1024 * (i + 1),
  }));
  withLocale(<BackupsModal isOpen isLoading={false} onRestore={vi.fn()} onDelete={onDelete} onClose={vi.fn()} sessions={sessions} />);
  const remove = screen.getByRole('button', { name: 'Delete selected' }) as HTMLButtonElement;
  const all = screen.getByRole('checkbox', { name: 'Select all' }) as HTMLInputElement;
  expect(remove.disabled).toBe(true);
  fireEvent.click(all);
  expect(screen.getByText('3 selected · 6.0 KB')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: /Select backup of two/ }));
  expect(all.indeterminate).toBe(true);
  fireEvent.click(remove);
  const prompt = within(screen.getByRole('dialog', { name: 'Delete 2 backups?' }));
  expect(prompt.getByText('You’ll free up about 4.0 KB.')).toBeTruthy();
  expect(prompt.getAllByRole('listitem')).toHaveLength(2);
  expect(prompt.getAllByRole('time')).toHaveLength(2);
  expect(prompt.getAllByText('Autosave')).toHaveLength(2);
  expect(prompt.queryByText(/two/)).toBeNull();
  expect(document.activeElement).toBe(prompt.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(prompt.getByRole('button', { name: 'Cancel' }));
  expect(onDelete).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(remove);
  expect(screen.getByText('2 selected · 4.0 KB')).toBeTruthy();
  fireEvent.click(remove);
  fireEvent.click(screen.getByRole('button', { name: 'Delete 2 backups' }));
  expect(onDelete.mock.calls).toEqual([[[sessions[0], sessions[2]]]]);
  expect(remove.disabled).toBe(true);
});

it('shows the batch count and total in the assistant approval', () => {
  const entry = approval(undefined);
  const summary = { ...entry.summary, tool: 'delete_backup', outputCount: 2, details: [{ key: 'Estimated space freed', value: '4.0 KB' }] };
  withLocale(<ChatApprovalCard entry={{ ...entry, summary }} actions={actions} />);
  expect(screen.getByRole('heading', { name: 'Delete 2 backups?' })).toBeTruthy();
  expect(screen.getByText('4.0 KB')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete 2 backups' })).toBeTruthy();
});

it('cancels the sheet before closing the backup manager and links back to storage', () => {
  const onDelete = vi.fn();
  const onClose = vi.fn();
  const onBack = vi.fn();
  const sessions = [{ id: 'a', createdAt: 0, updatedAt: 10000, fileName: 'test.bcsnap', size: 1024 }];
  withLocale(<BackupsModal isOpen isLoading={false} onRestore={vi.fn()} onDelete={onDelete}
    onClose={onClose} onBack={onBack} sessions={sessions} />);
  const dialog = screen.getByRole('dialog', { name: 'Manage backups' });
  expect(screen.getByText('1 backup · 1.0 KB')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Delete backup of test/ }));
  expect(dialog.querySelector('[inert]')).toBeTruthy();
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog', { name: 'Delete this backup?' })).toBeNull();
  expect(onDelete).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Back to storage' }));
  expect(onBack).toHaveBeenCalledOnce();
});

it('distinguishes copies saved under the same name seconds apart in the review', () => {
  const sessions = [10000, 20000].map(updatedAt => ({
    id: String(updatedAt), createdAt: 1, updatedAt, fileName: 'same.bcsnap', size: 1024,
  }));
  withLocale(<BackupsModal isOpen isLoading={false} onRestore={vi.fn()} onDelete={vi.fn()} onClose={vi.fn()} sessions={sessions} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));
  const prompt = screen.getByRole('dialog', { name: 'Delete 2 backups?' });
  const dates = Array.from(prompt.querySelectorAll('time'), time => time.textContent);
  expect(new Set(dates).size).toBe(2);
});
