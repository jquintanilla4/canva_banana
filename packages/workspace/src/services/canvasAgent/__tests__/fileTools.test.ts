import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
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
});
