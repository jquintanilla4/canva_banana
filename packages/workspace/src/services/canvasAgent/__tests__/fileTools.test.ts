import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, fakeNode } from '../../../test/fakeAgentHost';
import { AgentToolError } from '../tools/defineTool';
import { canvasFilesTool } from '../tools/fileTools';

const setup = () => {
  const fake = createFakeAgentHost({ items: [fakeCanvasItem('a'), fakeCanvasItem('b')] });
  return { ...fake, ...createToolContext(fake.host) };
};

const errorCode = async (promise: unknown) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof AgentToolError ? error.code : 'other';
  }
  return 'none';
};

describe('canvas_files', () => {
  it('downloads the given ids, or the selection', async () => {
    const { context, state } = setup();
    expect((await canvasFilesTool.run({ action: 'download', ids: ['a', 'b', 'a'] }, context)).result).toEqual({ downloaded: 2, zip: true });
    state.selection = { ...state.selection, selectedIds: ['b'] };
    expect((await canvasFilesTool.run({ action: 'download' }, context)).result).toEqual({ downloaded: 1 });
    expect(state.downloads).toEqual([['a', 'b'], ['b']]);
  });

  it('reports cancels, skips, a busy download, and nothing to download', async () => {
    const { context, state } = setup();
    state.downloadOutcome = { status: 'cancelled', downloaded: 0, skipped: [] };
    expect((await canvasFilesTool.run({ action: 'download', ids: ['a'] }, context)).result).toMatchObject({ cancelled: true });
    state.downloadOutcome = { status: 'done', downloaded: 1, skipped: [{ id: 'b', fileName: 'b.png', message: 'unreadable' }] };
    expect((await canvasFilesTool.run({ action: 'download', ids: ['a', 'b'] }, context)).result).toEqual({ downloaded: 1, skipped: [{ id: 'b', message: 'unreadable' }] });
    state.downloadOutcome = { status: 'busy', downloaded: 0, skipped: [] };
    expect(await errorCode(canvasFilesTool.run({ action: 'download', ids: ['a'] }, context))).toBe('download_busy');
    expect(await errorCode(canvasFilesTool.run({ action: 'download' }, context))).toBe('nothing_to_download');
    expect(await errorCode(canvasFilesTool.run({ action: 'download', ids: ['zzz'] }, context))).toBe('unknown_item');
  });

  it('opens the upload picker or asks the user to click Upload', async () => {
    const { context, state } = setup();
    expect((await canvasFilesTool.run({ action: 'open_upload_picker' }, context)).result).toMatchObject({ opened: true });
    state.uploadPicker = 'needs_user_click';
    expect((await canvasFilesTool.run({ action: 'open_upload_picker' }, context)).result).toMatchObject({ opened: false, needsUserClick: true });
  });

  it('opens the folder picker of an Auto download node and saves on request', async () => {
    const { context, state } = setup();
    state.nodes = [fakeNode('saver', { kind: 'autoDownload', autoDownload: { folder: 'Campaign', savedSinceOpened: 0 } }), fakeNode('other')];
    expect((await canvasFilesTool.run({ action: 'choose_save_folder', nodeId: 'saver' }, context)).result).toMatchObject({ chosen: true, folder: 'Campaign' });
    expect((await canvasFilesTool.run({ action: 'save_now', nodeId: 'saver' }, context)).result).toMatchObject({ saving: true });
    const choose = async () => JSON.stringify((await canvasFilesTool.run({ action: 'choose_save_folder', nodeId: 'saver' }, context)).result);
    expect(await choose()).toContain('No file was waiting');
    state.nodes = [fakeNode('saver', { kind: 'autoDownload', autoDownload: { folder: 'Campaign', savedSinceOpened: 0, waiting: 2 } }), fakeNode('other')];
    expect(await choose()).toContain('do not call save_now');
    state.saveFolderChoice = 'cancelled';
    expect((await canvasFilesTool.run({ action: 'choose_save_folder', nodeId: 'saver' }, context)).result).toMatchObject({ chosen: false, cancelled: true });
    state.saveFolderChoice = 'needs_user_click';
    expect((await canvasFilesTool.run({ action: 'choose_save_folder', nodeId: 'saver' }, context)).result).toMatchObject({ needsUserClick: true });
    state.saveNowResult = 'no_folder';
    expect(await errorCode(canvasFilesTool.run({ action: 'save_now', nodeId: 'saver' }, context))).toBe('no_folder');
    state.saveNowResult = 'nothing_to_save';
    expect(await errorCode(canvasFilesTool.run({ action: 'save_now', nodeId: 'saver' }, context))).toBe('nothing_to_save');
    expect(await errorCode(canvasFilesTool.run({ action: 'save_now', nodeId: 'other' }, context))).toBe('not_an_auto_download_node');
    expect(await errorCode(canvasFilesTool.run({ action: 'choose_save_folder' }, context))).toBe('missing_node_id');
  });
});
