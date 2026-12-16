import { describe, expect, it } from 'vitest';
import type { ApprovalSummary } from '../transcriptTypes';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, fakeNode } from '../../../test/fakeAgentHost';
import { replaceCanvasTool } from '../tools/replaceCanvasTools';

const BACKUP = { id: 'backup-1', fileName: 'scene.bcsnap', updatedAt: Date.UTC(2026, 11, 1), size: 100 };

const setup = (decide: 'approved' | 'denied' | ((summary: ApprovalSummary) => Promise<'approved' | 'denied'>) = 'approved') => {
  const fake = createFakeAgentHost({ items: [fakeCanvasItem('a')] });
  fake.state.backups = [BACKUP];
  return { ...fake, ...createToolContext(fake.host, decide) };
};

const errorOf = async (promise: unknown) => {
  try {
    await promise;
  } catch (error) {
    return error as { code: string; extra?: Record<string, unknown> };
  }
  throw new Error('expected an error');
};

describe('replace_canvas', () => {
  it('asks first, saves a safety copy, then restores the backup', async () => {
    const { context, approvals, state } = setup();
    const { result } = await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context);
    expect(approvals[0]).toMatchObject({ tool: 'replace_canvas', toolClass: 'destructive', replaceCanvas: { source: 'backup', fileName: 'scene.bcsnap', savedAt: BACKUP.updatedAt } });
    expect(state.safetyBackups).toBe(1);
    expect(state.items).toHaveLength(0);
    expect(result).toMatchObject({ replaced: true, fileName: 'scene.bcsnap', safetyCopy: 'saved_to_backups' });
  });

  it('keeps the canvas when the user declines', async () => {
    const { context, state } = setup('denied');
    const { result } = await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context);
    expect(result).toMatchObject({ denied: true });
    expect(state.items).toHaveLength(1);
    expect(state.safetyBackups).toBe(0);
  });

  it('replaces nothing when the safety copy fails', async () => {
    const { context, state } = setup();
    state.safetyBackupError = new Error('Disk full');
    const error = await errorOf(replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context));
    expect(error).toMatchObject({ code: 'safety_backup_failed', extra: { reason: 'Disk full' } });
    expect(state.items).toHaveLength(1);
  });

  it('replaces nothing when the canvas changed while the user decided', async () => {
    const { context, state } = setup(async () => {
      state.documentVersion += 1;
      return 'approved';
    });
    const error = await errorOf(replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context));
    expect(error.code).toBe('canvas_changed');
    expect(state.items).toHaveLength(1);
    expect(state.safetyBackups).toBe(0);
  });

  it('refuses unknown backups and a busy canvas before asking', async () => {
    const { context, approvals, state } = setup();
    expect((await errorOf(replaceCanvasTool.run({ action: 'restore_backup', backupId: 'nope' }, context))).code).toBe('unknown_backup');
    expect((await errorOf(replaceCanvasTool.run({ action: 'restore_backup' }, context))).code).toBe('missing_backup');
    state.canvasBusy = true;
    expect((await errorOf(replaceCanvasTool.run({ action: 'open_file' }, context))).code).toBe('canvas_busy');
    expect(approvals).toHaveLength(0);
  });

  it('opens a picked file, and reports a closed picker without changes', async () => {
    const { context, approvals, state } = setup();
    expect((await replaceCanvasTool.run({ action: 'open_file' }, context)).result).toMatchObject({ replaced: false, cancelled: true });
    expect(approvals[0].replaceCanvas).toEqual({ source: 'file' });
    expect(state.items).toHaveLength(1);

    state.pickedFile = 'other.bcsnap';
    expect((await replaceCanvasTool.run({ action: 'open_file' }, context)).result).toMatchObject({ replaced: true, fileName: 'other.bcsnap', safetyCopy: 'saved_to_backups' });
  });

  it('replaces nothing when the canvas is edited while the safety copy is saved', async () => {
    const { context, state } = setup();
    state.onSafetyBackup = () => { state.items = [...state.items, fakeCanvasItem('late')]; };
    const error = await errorOf(replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context));
    expect(error.code).toBe('canvas_changed');
    expect(state.safetyBackups).toBe(1);
    expect(state.items.map(item => item.id)).toEqual(['a', 'late']);
  });

  it('replaces nothing when the canvas is edited after the safety copy, while the backup loads', async () => {
    const { context, state } = setup();
    state.onReplacementLoading = () => { state.items = [...state.items, fakeCanvasItem('late')]; };
    const error = await errorOf(replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context));
    expect(error).toMatchObject({ code: 'canvas_changed', extra: { safetyCopy: 'saved_to_backups' } });
    expect(state.items.map(item => item.id)).toEqual(['a', 'late']);
  });

  it('does not claim a new safety copy when the canvas was unchanged', async () => {
    const { context, host } = setup();
    host.saveSafetyBackup = async () => 'skipped_unchanged';
    const { result } = await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context);
    expect(result).toMatchObject({ replaced: true, safetyCopy: 'not_needed_unchanged_canvas' });
  });

  it('waits while a canvas file is opening', async () => {
    const { context, approvals, state } = setup();
    state.fileBusy = true;
    expect((await errorOf(replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context))).code).toBe('file_busy');
    expect(approvals).toHaveLength(0);
  });

  it('tells the user when the backup being restored is itself a safety copy', async () => {
    const { context, approvals, state } = setup('denied');
    state.backups = [{ ...BACKUP, kind: 'safety' }];
    await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context);
    expect(approvals[0].replaceCanvas).toMatchObject({ source: 'backup', safetyCopy: true });
  });

  it('skips the safety copy for an empty canvas', async () => {
    const { context, state } = setup();
    state.items = [];
    const { result } = await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context);
    expect(result).toMatchObject({ replaced: true, safetyCopy: 'not_needed_empty_canvas' });
    expect(state.safetyBackups).toBe(0);
  });

  it.each(['restore_backup', 'open_file'] as const)('does not ask before %s on an empty canvas', async action => {
    const { context, approvals, state } = setup('denied');
    state.items = [];
    state.pickedFile = 'other.bcsnap';
    const { result } = await replaceCanvasTool.run({ action, backupId: 'backup-1' }, context);
    expect(result).toMatchObject({ replaced: true });
    expect(approvals).toHaveLength(0);
  });

  it('asks only for the click a browser needs to show the file picker on an empty canvas', async () => {
    const { context, approvals, state } = setup();
    state.items = [];
    state.pickedFile = 'other.bcsnap';
    state.filePickerNeedsClick = true;
    await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context);
    expect(approvals).toHaveLength(0);
    expect((await replaceCanvasTool.run({ action: 'open_file' }, context)).result).toMatchObject({ replaced: true });
    expect(approvals).toEqual([{ tool: 'open_canvas_file', toolClass: 'destructive', inputIds: [], details: [] }]);
  });

  it('keeps anything added while a file is chosen for an empty canvas', async () => {
    const { context, host, state } = setup();
    state.items = [];
    state.pickedFile = 'other.bcsnap';
    const replaceCanvas = host.replaceCanvas;
    host.replaceCanvas = (...args) => {
      state.items = [fakeCanvasItem('late')];
      return replaceCanvas(...args);
    };
    expect((await errorOf(replaceCanvasTool.run({ action: 'open_file' }, context))).code).toBe('canvas_changed');
    expect(state.items.map(item => item.id)).toEqual(['late']);
  });

  it.each([['a full', false], ['an empty', true]])('says in the approval that a node is running, also on %s canvas', async (_label, isEmpty) => {
    const { context, approvals, state } = setup('denied');
    if (isEmpty) state.items = [];
    state.nodes = [fakeNode('node', { state: 'running' })];
    expect((await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context)).result).toMatchObject({ denied: true });
    expect(approvals).toMatchObject([{ replaceCanvas: { source: 'backup', nodesRunning: true } }]);
    expect(state.safetyBackups).toBe(0);
  });

  it('replaces nothing when a node run started after the user was asked', async () => {
    const { context, state } = setup(async () => {
      state.nodes = [fakeNode('node', { state: 'running' })];
      return 'approved';
    });
    expect((await errorOf(replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context))).code).toBe('nodes_running');
    expect(state.items).toHaveLength(1);
  });

  it('tells the user when the backup is the original of an older file', async () => {
    const { context, approvals, state } = setup();
    state.backups = [{ ...BACKUP, kind: 'original' }];
    await replaceCanvasTool.run({ action: 'restore_backup', backupId: 'backup-1' }, context);
    expect(approvals[0].replaceCanvas).toMatchObject({ originalCopy: true });
  });
});

describe('replace_canvas close', () => {
  const close = (context: ReturnType<typeof setup>['context']) => replaceCanvasTool.run({ action: 'close' }, context);
  const openFile = (state: ReturnType<typeof setup>['state']) => { state.files = { ...state.files, fileName: 'scene.bcsnap', savesToFile: true }; };

  it('asks with the file name, saves a safety copy, then leaves an empty canvas', async () => {
    const { context, approvals, state } = setup();
    openFile(state);
    const { result } = await close(context);
    expect(approvals).toEqual([{ tool: 'close_canvas', toolClass: 'destructive', inputIds: [], details: [], replaceCanvas: { source: 'empty', fileName: 'scene.bcsnap' } }]);
    expect(state).toMatchObject({ safetyBackups: 1, items: [], files: { fileName: null, savesToFile: false } });
    expect(result).toMatchObject({ closed: true, closedFileName: 'scene.bcsnap', appStillOpen: true, safetyCopy: 'saved_to_backups' });
  });

  it('keeps everything open when the user declines', async () => {
    const { context, state } = setup('denied');
    openFile(state);
    expect((await close(context)).result).toMatchObject({ denied: true });
    expect(state).toMatchObject({ safetyBackups: 0, files: { fileName: 'scene.bcsnap' } });
    expect(state.items).toHaveLength(1);
  });

  it('never asks about an empty canvas, and says so when no file is open', async () => {
    const { context, approvals, state } = setup();
    state.items = [];
    state.filePickerNeedsClick = true;
    expect((await close(context)).result).toMatchObject({ closed: false, nothingOpen: true });
    openFile(state);
    expect((await close(context)).result).toMatchObject({ closed: true, safetyCopy: 'not_needed_empty_canvas' });
    expect(approvals).toEqual([]);
  });

  it('closes nothing when the copy fails or an export is still running', async () => {
    const { context, state, host } = setup();
    state.safetyBackupError = new Error('Disk full');
    expect((await errorOf(close(context))).code).toBe('safety_backup_failed');
    expect(state.items).toHaveLength(1);
    host.replaceCanvas = async () => ({ status: 'exporting' });
    expect((await errorOf(close(context))).code).toBe('file_busy');
  });
});
