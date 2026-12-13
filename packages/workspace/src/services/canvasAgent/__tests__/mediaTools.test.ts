import { describe, expect, it, vi } from 'vitest';
import { formatMessage, type Translate } from '../../../../../localization/index.mjs';
import { getToolLabel } from '../../../components/chat/agentToolLabels';
import type { CanvasImage, GenerationInputs } from '../../../types';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { describeCanvasItems, filterCanvasItems } from '../canvasItems';
import { editItemsTool } from '../tools/editTools';
import { mediaPlaybackTool, videoFrameTool } from '../tools/mediaTools';
import { setGenerationSettingsTool } from '../tools/settingsTools';

const clip = (extra: Partial<CanvasImage> = {}) => fakeCanvasItem('clip', { mediaType: 'video', file: new File(['v'], 'clip.mp4'), ...extra } as Partial<CanvasImage>);
const errorOf = async (work: () => unknown) => {
  try {
    await work();
    return null;
  } catch (error) {
    return error as { code: string; message: string };
  }
};

const setup = (extra: Partial<CanvasImage> = {}) => {
  const { host, state } = createFakeAgentHost({ items: [clip(extra), fakeCanvasItem('photo')] });
  const { context } = createToolContext(host);
  type FrameRequest = Parameters<typeof videoFrameTool.run>[0];
  type PlaybackRequest = Parameters<typeof mediaPlaybackTool.run>[0];
  return {
    host, state, context,
    frame: async (request: Partial<FrameRequest>) => videoFrameTool.run({ action: 'capture', itemId: 'clip', ...request }, context),
    play: async (request: Partial<PlaybackRequest>) => mediaPlaybackTool.run({ action: 'play', itemId: 'clip', ...request }, context),
  };
};

describe('video_frame', () => {
  it('adds the last frame beside the video with an Undo card', async () => {
    const { state, frame } = setup();
    expect(await frame({ frame: 'last' })).toMatchObject({
      result: { newItemId: 'clip-frame', sourceId: 'clip', atSeconds: 10, next: expect.stringContaining('firstFrameId') },
      card: { kind: 'canvasEdit', action: 'captureFrame', itemCount: 1 },
    });
    expect(state.items.map(item => item.id)).toEqual(['clip', 'photo', 'clip-frame']);
  });

  it('captures at a time and refuses times past the end', async () => {
    const { state, frame } = setup();
    expect((await frame({ atSeconds: 2.5 })).result).toMatchObject({ atSeconds: 2.5 });
    state.items = state.items.slice(0, 2);
    expect(await errorOf(() => frame({ atSeconds: 12 }))).toMatchObject({ code: 'past_end', message: expect.stringContaining('10 seconds') });
    expect(await errorOf(() => frame({ atSeconds: 1, frame: 'last' }))).toMatchObject({ code: 'two_positions' });
    expect(state.items).toHaveLength(2);
  });

  it.each(['start', 'end', 'reference'] as const)('assigns a captured frame as %s using the active model roles', async destination => {
    const { host, state, frame } = setup();
    state.videoFrameRoles = [destination];
    const assign = vi.spyOn(host, 'assignVideoFrame');
    expect(await frame({ atSeconds: 3, destination })).toMatchObject({
      result: { newItemId: 'clip-frame', assignedRole: destination, atSeconds: 3 },
      card: { kind: 'canvasEdit', action: 'captureFrame' },
    });
    expect(assign).toHaveBeenCalledWith(destination, expect.objectContaining({ id: 'clip-frame' }), 'clip');
    expect(state.items.map(item => item.id)).toEqual(['clip', 'photo', 'clip-frame']);
  });

  it('does not add frames when a role is unavailable or rejected', async () => {
    const { host, state, frame } = setup();
    const prepare = vi.spyOn(host, 'prepareVideoFrame');
    expect(await errorOf(() => frame({ destination: 'end' }))).toMatchObject({ code: 'unsupported_frame_role' });
    expect(prepare).not.toHaveBeenCalled();
    state.videoFrameRoles = ['reference'];
    vi.spyOn(host, 'assignVideoFrame').mockReturnValue(false);
    expect(await errorOf(() => frame({ destination: 'reference' }))).toMatchObject({ code: 'frame_assignment_rejected' });
    expect(state.items).toHaveLength(2);
  });

  it('downloads a frame without placing it on the canvas', async () => {
    const { state, frame } = setup();
    expect((await frame({ destination: 'download', atSeconds: 4 })).result).toMatchObject({
      sourceId: 'clip', atSeconds: 4, fileName: 'clip-frame.png', downloadStarted: true,
    });
    expect(state.downloads).toEqual([['clip-frame']]);
    expect(state.items).toHaveLength(2);
  });

  it('downloads a trimmed copy without changing the original, and refuses invalid ranges', async () => {
    const { state, frame } = setup();
    const original = state.items;
    expect((await frame({ action: 'trim', startSeconds: 2, endSeconds: 6 })).result).toEqual({
      sourceId: 'clip', startSeconds: 2, endSeconds: 6, fileName: 'clip-trimmed.mp4', downloadStarted: true,
    });
    expect(await errorOf(() => frame({ action: 'trim', startSeconds: 2, endSeconds: 2 }))).toMatchObject({ code: 'invalid_range' });
    expect(await errorOf(() => frame({ action: 'trim', startSeconds: 2, endSeconds: 12 }))).toMatchObject({ code: 'past_end' });
    expect(state.trimDownloads).toEqual([{ id: 'clip', start: 2, end: 6 }]);
    expect(state.items).toBe(original);
  });

  it('removes an assigned frame input without disturbing other roles', async () => {
    const { state, frame } = setup();
    state.selection = {
      ...state.selection,
      selectedIds: ['photo'],
      primaryId: 'photo',
      tailFrameId: 'end-frame',
      referenceIds: ['ref-1', 'ref-2'],
    };
    expect(await errorOf(() => frame({ action: 'remove', itemId: 'end-frame' }))).toMatchObject({ code: 'missing_role' });
    expect((await frame({ action: 'remove', itemId: 'end-frame', role: 'end' })).result).toMatchObject({
      removed: true,
      itemId: 'end-frame',
      role: 'end',
      selection: { primaryId: 'photo', tailFrameId: null, referenceIds: ['ref-1', 'ref-2'] },
    });
    expect((await frame({ action: 'remove', itemId: 'ref-1', role: 'reference' })).result).toMatchObject({
      removed: true,
      selection: { primaryId: 'photo', referenceIds: ['ref-2'] },
    });
    expect((await frame({ action: 'remove', itemId: 'photo', role: 'start' })).result).toMatchObject({
      removed: true,
      selection: { primaryId: null, selectedIds: [], referenceIds: ['ref-2'] },
    });
    expect((await frame({ action: 'remove', itemId: 'photo', role: 'start' })).result).toMatchObject({
      removed: false,
      note: expect.stringContaining('not assigned'),
    });
    state.canvasBusy = true;
    expect(await errorOf(() => frame({ action: 'remove', itemId: 'ref-2', role: 'reference' }))).toMatchObject({ code: 'canvas_busy' });
  });

  it('explains items without frames and frames that cannot be read', async () => {
    const { state, frame } = setup();
    expect(await errorOf(() => frame({ itemId: 'photo' }))).toMatchObject({ code: 'not_a_video' });
    state.failingFileEdits = ['clip'];
    expect(await errorOf(() => frame({}))).toMatchObject({ code: 'capture_failed', message: expect.stringContaining('decode failed') });
  });

  it('fetches a missing last frame again and reports why it could not', async () => {
    const missing = { metadata: { source: 'generated', volcengineLastFrameTaskId: 'task' } } as Partial<CanvasImage>;
    expect(await errorOf(() => setup().frame({ action: 'retry_last_frame' }))).toMatchObject({ code: 'nothing_to_retry' });
    const { state, frame } = setup(missing);
    expect(describeCanvasItems(state.items, [])[0]).toMatchObject({ lastFrameMissing: true });
    state.lastFrameOutcomes = { clip: { status: 'failed', message: 'expired' } };
    expect(await errorOf(() => frame({ action: 'retry_last_frame' }))).toMatchObject({ code: 'last_frame_failed', message: expect.stringContaining('expired') });
    state.lastFrameOutcomes = { clip: { status: 'placed', frameId: 'end' } };
    state.lastFrameVanishes = true;
    expect(await errorOf(() => frame({ action: 'retry_last_frame' }))).toMatchObject({ code: 'changed_meanwhile' });
    state.lastFrameVanishes = false;
    expect((await frame({ action: 'retry_last_frame' })).result).toEqual({ newItemId: 'end', sourceId: 'clip' });
  });
});

describe('media_playback', () => {
  it('plays from a time, pauses and reports the position', async () => {
    const { play } = setup();
    expect((await play({ atSeconds: 4 })).result).toEqual({ itemId: 'clip', playing: true, atSeconds: 4, durationSeconds: 10 });
    expect((await play({ action: 'pause' })).result).toMatchObject({ playing: false, atSeconds: 4 });
    expect((await play({ action: 'seek', atSeconds: 7 })).result).toMatchObject({ playing: false, atSeconds: 7 });
    expect((await play({ atSeconds: 1 })).result).toMatchObject({ playing: true });
    expect((await play({ action: 'seek', atSeconds: 3 })).result).toMatchObject({ note: expect.stringContaining('pause with atSeconds') });
    expect((await play({ action: 'pause', atSeconds: 7 })).result).toEqual({ itemId: 'clip', playing: false, atSeconds: 7, durationSeconds: 10 });
    expect((await play({ action: 'status', atSeconds: 1 })).result).toMatchObject({ atSeconds: 7 });
  });

  it('refuses pictures, times past the end, a seek without a time and blocked playback', async () => {
    const { state, play } = setup();
    expect(await errorOf(() => play({ itemId: 'photo' }))).toMatchObject({ code: 'not_playable' });
    expect(await errorOf(() => play({ atSeconds: 11 }))).toMatchObject({ code: 'past_end' });
    expect(await errorOf(() => play({ action: 'seek' }))).toMatchObject({ code: 'missing_time' });
    state.playbackBlocked = true;
    expect(await errorOf(() => play({}))).toMatchObject({ code: 'playback_blocked', message: expect.stringContaining('press Play') });
    state.canvasBusy = true;
    expect(await errorOf(() => play({ action: 'seek', atSeconds: 2 }))).toMatchObject({ code: 'canvas_busy' });
    const t: Translate = (key, values) => formatMessage('en', key, values);
    expect(getToolLabel('media_playback', t, 'running')).toBe('Controlling playback');
  });
});

describe('favorites', () => {
  it('stars and unstars items in one undo step and reports those already done', async () => {
    const { host, state, context } = setup({ isFavorite: true });
    const starred = () => filterCanvasItems(describeCanvasItems(state.items, []), { favoritesOnly: true }).map(item => item.id);
    expect(starred()).toEqual(['clip']);
    const added = await editItemsTool.run({ action: 'add_favorite', ids: ['clip', 'photo'] }, context);
    expect(added).toMatchObject({ result: { changed: ['photo'], unchanged: ['clip'] }, card: { action: 'favorite', itemCount: 1 } });
    expect(starred()).toEqual(['clip', 'photo']);
    host.undoEdit((added.card as { editId: string }).editId);
    expect(starred()).toEqual(['clip']);
    await editItemsTool.run({ action: 'remove_favorite', ids: ['clip'] }, context);
    expect(starred()).toEqual([]);
    expect(await editItemsTool.run({ action: 'remove_favorite', ids: ['clip'] }, context)).not.toHaveProperty('card');
  });
});

describe('loading the settings of an item', () => {
  it('says which inputs and strokes were not restored', async () => {
    const generation = { kind: 'image_edit', prompt: 'a fox', provider: 'fal', primaryImageId: 'gone', referenceImageIds: ['photo'], editPaths: [{}], falOptions: { negativePrompt: 'blurry' } } as unknown as GenerationInputs;
    const { state, context } = setup({ metadata: { source: 'generated', generation } } as Partial<CanvasImage>);
    state.savedSettings = { clip: { prompt: 'a fox', modelId: 'image-model-a', selectedIds: ['photo'] } };
    expect((await setGenerationSettingsTool.run({ fromItemId: 'clip' }, context)).result).toMatchObject({
      loadedFrom: { itemId: 'clip', prompt: 'a fox', selectedIds: ['photo'], missingInputs: ['gone'], strokes: expect.stringContaining('not restored'), negativePrompt: expect.stringContaining('not restored') },
    });
    state.negativePrompt = { available: true, value: 'blurry' };
    expect((await setGenerationSettingsTool.run({ fromItemId: 'clip' }, context)).result).not.toHaveProperty('loadedFrom.negativePrompt');
    expect((await setGenerationSettingsTool.run({}, context)).result).not.toHaveProperty('loadedFrom');
  });
});
