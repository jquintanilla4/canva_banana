import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext } from '../../../test/fakeAgentHost';
import { snapshotFileTool } from '../tools/snapshotFileTools';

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
    expect(result.backups).toHaveLength(10);
    expect(result.backups[0]).toMatchObject({ id: 'b0', savedAt: '2026-01-01T00:00:00.000Z' });
    expect(result.backups[0].fileName).toHaveLength(120);
    expect(result.backups[0]).not.toHaveProperty('safetyCopy');
    expect(result.backups[1]).toMatchObject({ safetyCopy: true });
    expect(result.backups[2]).toMatchObject({ originalCopy: true });
    expect(result.backups[2]).not.toHaveProperty('safetyCopy');
  });
});
