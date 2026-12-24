import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext } from '../../../test/fakeAgentHost';
import { deleteBackupTool, snapshotFileTool } from '../tools/snapshotFileTools';

const run = (fake: ReturnType<typeof createFakeAgentHost>, args: Parameters<typeof snapshotFileTool.run>[0]) => snapshotFileTool.run(args, createToolContext(fake.host).context);

describe('snapshot_file', () => {
  it('asks for an export before a canvas without a file can be saved', async () => {
    const fake = createFakeAgentHost();
    expect((await run(fake, { action: 'status' })).result).toMatchObject({ fileName: null, autosave: true });
    await expect(run(fake, { action: 'save' })).rejects.toMatchObject({ code: 'no_file' });

    const exported = await run(fake, { action: 'export' });
    expect(exported.result).toMatchObject({ exported: true, via: 'download', savesToFile: false });

    expect((await run(fake, { action: 'save' })).result).toMatchObject({ saved: true, savedTo: 'backups_only' });
    expect(fake.state.saveCount).toBe(1);
  });

  it('reports a cancelled save dialog without an error', async () => {
    const fake = createFakeAgentHost();
    fake.host.exportSnapshot = async () => ({ status: 'cancelled' });
    expect((await run(fake, { action: 'export' })).result).toMatchObject({ exported: false, cancelled: true });
    fake.host.exportSnapshot = async () => ({ status: 'failed', message: 'Disk full' });
    await expect(run(fake, { action: 'export' })).rejects.toMatchObject({ code: 'export_failed', message: 'Disk full' });
  });

  it('says when the file saved but its backup did not, and waits for an opening file', async () => {
    const fake = createFakeAgentHost();
    fake.host.saveSnapshotNow = async () => ({ status: 'saved', savedTo: 'file_only' });
    expect((await run(fake, { action: 'save' })).result).toMatchObject({ saved: true, savedTo: 'file_only', message: expect.stringContaining('Backups') });
    fake.state.fileBusy = true;
    await expect(run(fake, { action: 'export' })).rejects.toMatchObject({ code: 'file_busy' });
    await expect(run(fake, { action: 'save' })).rejects.toMatchObject({ code: 'file_busy' });
  });

  it('keeps saving to the open file after a downloaded copy', async () => {
    const fake = createFakeAgentHost();
    fake.host.exportSnapshot = async () => ({ status: 'exported', fileName: 'copy.bcsnap', via: 'download', savesToFile: true });
    expect((await run(fake, { action: 'export' })).result).toMatchObject({ savesToFile: true, message: 'The browser downloaded a copy. Saves still go to the open file.' });
  });

  it('turns autosave off and on', async () => {
    const fake = createFakeAgentHost();
    expect((await run(fake, { action: 'set_autosave', enabled: false })).result).toEqual({ autosave: false, changed: true });
    expect(fake.state.files.autosave).toBe(false);
    await expect(run(fake, { action: 'set_autosave' })).rejects.toMatchObject({ code: 'missing_enabled' });
  });

  it('lists at most ten backups with short names', async () => {
    const fake = createFakeAgentHost();
    fake.state.backups = Array.from({ length: 12 }, (_, index) => ({ id: `b${index}`, fileName: `${'x'.repeat(200)}${index}`, updatedAt: Date.UTC(2026, 0, 1 + index), size: 10, ...(index === 1 ? { kind: 'safety' as const } : {}), ...(index === 2 ? { kind: 'original' as const } : {}) }));
    const { result } = await run(fake, { action: 'list_backups' }) as { result: { total: number; backups: Array<{ id: string; fileName: string; savedAt: string }> } };
    expect(result.total).toBe(12);
    expect(result).toMatchObject({ nextOffset: 10 });
    expect((await run(fake, { action: 'list_backups', offset: 10 })).result).toMatchObject({ backups: [{ id: 'b10' }, { id: 'b11' }] });
    expect(result.backups).toHaveLength(10);
    expect(result.backups[0]).toMatchObject({ id: 'b0', savedAt: '2026-01-01T00:00:00.000Z' });
    expect(result.backups[0].fileName).toHaveLength(120);
    expect(result.backups[0]).not.toHaveProperty('safetyCopy');
    expect(result.backups[1]).toMatchObject({ safetyCopy: true });
    expect(result.backups[2]).toMatchObject({ originalCopy: true });
    expect(result.backups[2]).not.toHaveProperty('safetyCopy');
  });
});

describe('delete_backup', () => {
  const setup = () => {
    const fake = createFakeAgentHost();
    fake.state.backups = ['first', 'second'].map(id => ({ id, fileName: 'scene.bcsnap', updatedAt: 2000, size: 1024, revision: id }));
    return fake;
  };

  it('requires approval and keeps every backup on denial', async () => {
    const fake = setup();
    const { context, approvals } = createToolContext(fake.host, 'denied');
    const result = await deleteBackupTool.run({ backupId: 'first' }, context);
    expect(result.denied).toBe(true);
    expect(approvals[0]).toMatchObject({ tool: 'delete_backup', toolClass: 'destructive', alwaysAsk: true, prompt: 'scene.bcsnap' });
    expect(fake.state.backups).toHaveLength(2);
  });

  it('deletes just the approved id and refuses a missing backup', async () => {
    const fake = setup();
    const { context, approvals } = createToolContext(fake.host);
    expect((await deleteBackupTool.run({ backupId: 'second' }, context)).result).toMatchObject({ deleted: true, backupId: 'second' });
    expect(fake.state.backups.map(item => item.id)).toEqual(['first']);
    await expect(deleteBackupTool.run({ backupId: 'second' }, context)).rejects.toMatchObject({ code: 'unknown_backup' });
    expect(approvals).toHaveLength(1);
  });

  it('preserves an autosave that replaced the approved backup with one of the same size', async () => {
    const fake = setup();
    const { context } = createToolContext(fake.host, async () => {
      fake.state.backups[0].revision = 'newer';
      return 'approved';
    });
    await expect(deleteBackupTool.run({ backupId: 'first' }, context)).rejects.toMatchObject({ code: 'backup_changed' });
    expect(fake.state.backups).toHaveLength(2);
  });

  it('asks once for distinct copies and reports a newer version separately', async () => {
    const fake = setup();
    const { context, approvals } = createToolContext(fake.host, async () => {
      fake.state.backups[0].revision = 'newer';
      return 'approved';
    });
    const { result } = await deleteBackupTool.run({ backupIds: ['second', 'first', 'second'] }, context);
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({
      alwaysAsk: true, outputCount: 2, details: [{ key: 'Estimated space freed', value: '2.0 KB' }],
    });
    expect(result).toMatchObject({
      requestedCount: 2, deletedCount: 1, estimatedFreedBytes: 1024, changedIds: ['first'], deletedIds: ['second'],
    });
    expect(fake.state.backups.map(item => item.revision)).toEqual(['newer']);
  });

  it('rejects ambiguous or missing ids before approval and respects a declined batch', async () => {
    const fake = setup();
    const { context, approvals } = createToolContext(fake.host, 'denied');
    await expect(deleteBackupTool.run({ backupIds: ['first', 'gone'] }, context)).rejects.toMatchObject({ code: 'unknown_backup' });
    await expect(deleteBackupTool.run({ backupId: 'first', backupIds: ['second'] }, context)).rejects.toMatchObject({ code: 'invalid_selection' });
    expect(approvals).toHaveLength(0);
    expect((await deleteBackupTool.run({ backupIds: ['first', 'second'] }, context)).denied).toBe(true);
    expect(fake.state.backups).toHaveLength(2);
  });
});
