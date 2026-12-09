import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import type { CanvasImage } from '../../../types';
import { redoLastChangeTool, undoLastChangeTool } from '../tools/arrangeTools';
import { AgentToolError } from '../tools/defineTool';
import { editItemsTool, transformItemsTool } from '../tools/editTools';

const box = (id: string, x: number, overrides: Partial<CanvasImage> = {}) => fakeCanvasItem(id, { x, y: 0, width: 100, height: 100, rotation: 0, naturalWidth: 400, naturalHeight: 200, mediaType: 'image', file: new File(['x'], `${id}.png`), ...overrides } as Partial<CanvasImage>);

const errorCode = async (promise: unknown) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof AgentToolError ? error.code : 'other';
  }
  return 'none';
};

const setup = (areas: Array<{ id: string; x: number; y: number; width: number; height: number }> = []) => {
  const fake = createFakeAgentHost({ items: [box('a', 0), box('b', 200), box('c', 400)] });
  fake.host.getVideoPromptAreas = () => areas;
  return { ...fake, ...createToolContext(fake.host) };
};

describe('transform_items', () => {
  it('moves, resizes and rotates several items as one undoable edit', async () => {
    const { context, state } = setup();
    const outcome = await transformItemsTool.run({ changes: [{ id: 'a', x: 10, y: 20 }, { id: 'b', width: 50, rotationDegrees: 45 }] }, context);

    expect(outcome.card).toEqual({ kind: 'canvasEdit', action: 'transform', itemCount: 2, editId: 'edit-1' });
    expect(outcome.result).toMatchObject({ changed: [{ id: 'a', x: 10, y: 20 }, { id: 'b', x: 225, y: 25, width: 50, height: 50, rotationDegrees: 45 }] });
    expect(state.items[1].rotation).toBeCloseTo(Math.PI / 4);

    await undoLastChangeTool.run({}, context);
    expect(state.items.map(item => [item.x, item.width, item.rotation])).toEqual([[0, 100, 0], [200, 100, 0], [400, 100, 0]]);
    await redoLastChangeTool.run({}, context);
    expect(state.items[0]).toMatchObject({ x: 10, y: 20 });
  });

  it('records nothing for a no-op and reports it', async () => {
    const { context, state } = setup();
    const before = state.items;
    const outcome = await transformItemsTool.run({ changes: [{ id: 'a', x: 0 }] }, context);
    expect(outcome.card).toBeUndefined();
    expect(outcome.result).toMatchObject({ changed: [], unchanged: ['a'] });
    expect(state.items).toBe(before);
  });

  it('moves items across video prompt area edges and reports membership changes', async () => {
    const { context, state, host } = setup();
    let areas = [{ id: 'area-1', x: 1000, y: 0, width: 500, height: 500, memberIds: [] as string[] }];
    host.getVideoPromptAreas = () => areas;
    const apply = host.applyCanvasEdit;
    host.applyCanvasEdit = async edit => {
      const editId = await apply(edit);
      areas = [{ ...areas[0], memberIds: state.items.filter(item => item.x >= 1000).map(item => item.id) }];
      return editId;
    };
    const outcome = await transformItemsTool.run({ changes: [{ id: 'a', x: 1100 }, { id: 'b', x: 250 }] }, context);
    expect(outcome.result).toMatchObject({ changed: [{ id: 'a', x: 1100 }, { id: 'b', x: 250 }], areaChanges: [{ id: 'a', from: null, to: 'area-1' }] });
    expect(state.items[0].x).toBe(1100);
  });

  it('rejects unknown ids and waits while the user is editing', async () => {
    const { context, state } = setup();
    expect(await errorCode(transformItemsTool.run({ changes: [{ id: 'zzz', x: 1 }] }, context))).toBe('unknown_item');
    state.canvasBusy = true;
    expect(await errorCode(transformItemsTool.run({ changes: [{ id: 'a', x: 1 }] }, context))).toBe('canvas_busy');
    expect(await errorCode(editItemsTool.run({ action: 'reorder', ids: ['a'], layer: 'front' }, context))).toBe('canvas_busy');
  });
});

describe('edit_items reorder', () => {
  it('brings items to the front as one undoable edit and reports their new order', async () => {
    const { context, state } = setup();
    const outcome = await editItemsTool.run({ action: 'reorder', ids: ['a'], layer: 'front' }, context);
    expect(state.items.map(item => item.id)).toEqual(['b', 'c', 'a']);
    expect(outcome.result).toMatchObject({ reordered: 1, orders: [{ id: 'a', order: 2 }] });
    expect(outcome.card).toMatchObject({ action: 'reorder', itemCount: 1 });
    await undoLastChangeTool.run({}, context);
    expect(state.items.map(item => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('counts repeated ids once', async () => {
    const { context } = setup();
    const outcome = await editItemsTool.run({ action: 'reorder', ids: ['a', 'a'], layer: 'front' }, context);
    expect(outcome.result).toMatchObject({ reordered: 1, orders: [{ id: 'a', order: 2 }] });
  });

  it('does nothing when the items are already there, and needs a layer', async () => {
    const { context } = setup();
    const outcome = await editItemsTool.run({ action: 'reorder', ids: ['c'], layer: 'front' }, context);
    expect(outcome.card).toBeUndefined();
    expect(outcome.result).toMatchObject({ reordered: 0 });
    expect(await errorCode(editItemsTool.run({ action: 'reorder', ids: ['c'] }, context))).toBe('missing_layer');
  });
});

describe('edit_items file edits', () => {
  const fileSetup = () => {
    const fake = createFakeAgentHost({ items: [box('a', 0), box('gif', 200, { file: new File(['g'], 'anim.gif') }), box('svg', 400, { file: new File(['s'], 'logo.svg') }), box('vid', 600, { mediaType: 'video' })] });
    return { ...fake, ...createToolContext(fake.host) };
  };

  it('duplicates items below their sources as one undoable edit', async () => {
    const { context, state } = fileSetup();
    const outcome = await editItemsTool.run({ action: 'duplicate', ids: ['a', 'vid'] }, context);
    expect(outcome.result).toEqual({ duplicated: [{ sourceId: 'a', id: 'a-copy' }, { sourceId: 'vid', id: 'vid-copy' }] });
    expect(outcome.card).toMatchObject({ action: 'duplicate', itemCount: 2 });
    expect(state.items.find(item => item.id === 'a-copy')).toMatchObject({ y: 120 });
    await undoLastChangeTool.run({}, context);
    expect(state.items).toHaveLength(4);
  });

  it('reports duplicates that could not be made', async () => {
    const { context, state } = fileSetup();
    state.failingFileEdits = ['a'];
    const outcome = await editItemsTool.run({ action: 'duplicate', ids: ['a', 'vid'] }, context);
    expect(outcome.result).toEqual({ duplicated: [{ sourceId: 'vid', id: 'vid-copy' }], failed: ['a'] });
  });

  it('crops images in place, adds a still copy for GIFs, and skips other media', async () => {
    const { context, state } = fileSetup();
    const outcome = await editItemsTool.run({ action: 'crop', ids: ['a', 'gif', 'vid'], crop: { left: 0.25, top: 0, width: 0.5, height: 1 } }, context);
    expect(outcome.result).toMatchObject({
      cropped: [{ id: 'a', width: 50, height: 100 }, { id: 'gif', newId: 'gif-crop', width: 50 }],
      skipped: [{ id: 'vid', reason: 'not_image' }],
    });
    expect(state.items.find(item => item.id === 'a')).toMatchObject({ x: 25, width: 50 });
    expect(state.items.find(item => item.id === 'gif')?.file.name).toBe('anim.gif');
    expect(state.items.some(item => item.id === 'gif-crop')).toBe(true);
    expect(outcome.card).toMatchObject({ action: 'crop', itemCount: 2 });
  });

  it('rejects a crop that does not fit and reports items that failed', async () => {
    const { context, state } = fileSetup();
    const code = async (promise: unknown) => { try { await promise; } catch (error) { return (error as AgentToolError).code; } return 'none'; };
    expect(await code(editItemsTool.run({ action: 'crop', ids: ['a'], crop: { left: 0.6, top: 0, width: 0.5, height: 1 } }, context))).toBe('invalid_crop');
    expect(await code(editItemsTool.run({ action: 'crop', ids: ['a'] }, context))).toBe('missing_crop');
    state.failingFileEdits = ['a'];
    const outcome = await editItemsTool.run({ action: 'crop', ids: ['a'], crop: { left: 0, top: 0, width: 0.5, height: 0.5 } }, context);
    expect(outcome.result).toMatchObject({ cropped: [], skipped: [{ id: 'a', reason: 'failed', message: 'decode failed' }] });
    expect(outcome.card).toBeUndefined();
  });

  it('resizes pixels keeping the aspect ratio, and leaves SVG and GIF originals alone', async () => {
    const { context, state } = fileSetup();
    const outcome = await editItemsTool.run({ action: 'resize_pixels', ids: ['a', 'svg'], pixelWidth: 200 }, context);
    expect(outcome.result).toMatchObject({ resized: [{ id: 'a', pixelWidth: 200, pixelHeight: 100 }], skipped: [{ id: 'svg', reason: 'keeps_original' }] });
    expect(state.items[0].file.name).toBe('a-resized.png');
    expect(outcome.card).toMatchObject({ action: 'resize', itemCount: 1 });
  });

  it('leaves an item alone if the user moved it while its crop was being prepared', async () => {
    const { context, host, state, editCanvas } = fileSetup();
    const prepare = host.prepareCrop;
    host.prepareCrop = async (id, rect) => {
      const prepared = await prepare(id, rect);
      editCanvas(state.items.map(item => item.id === id ? { ...item, x: 999 } : item));
      return prepared;
    };
    const outcome = await editItemsTool.run({ action: 'crop', ids: ['a'], crop: { left: 0, top: 0, width: 0.5, height: 0.5 } }, context);
    expect(outcome.result).toMatchObject({ cropped: [], changedMeanwhile: ['a'] });
    expect(state.items[0]).toMatchObject({ x: 999, width: 100 });
  });

  it('accepts a crop that reaches the far edge', async () => {
    const { context, host } = fileSetup();
    const rects: Array<{ x: number; width: number }> = [];
    const prepare = host.prepareCrop;
    host.prepareCrop = async (id, rect) => {
      rects.push(rect);
      return prepare(id, rect);
    };
    await editItemsTool.run({ action: 'crop', ids: ['a'], crop: { left: 0.5, top: 0, width: 0.50009, height: 1 } }, context);
    expect(rects[0].x + rects[0].width).toBeLessThanOrEqual(100);
  });

  it('leaves an item alone if its file changed while the edit was being prepared', async () => {
    const { context, host, state, editCanvas } = fileSetup();
    const prepare = host.prepareResize;
    host.prepareResize = async (id, width, height) => {
      const image = await prepare(id, width, height);
      editCanvas(state.items.map(item => item.id === id ? { ...item, file: new File(['u'], 'user.png') } : item));
      return image;
    };
    const outcome = await editItemsTool.run({ action: 'resize_pixels', ids: ['a'], pixelWidth: 200 }, context);
    expect(outcome.result).toMatchObject({ resized: [], changedMeanwhile: ['a'] });
    expect(outcome.card).toBeUndefined();
    expect(state.items[0].file.name).toBe('user.png');
  });
});
