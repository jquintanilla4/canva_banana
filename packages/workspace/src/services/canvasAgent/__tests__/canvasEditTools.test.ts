import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import type { CanvasImage } from '../../../types';
import { redoLastChangeTool, undoLastChangeTool } from '../tools/arrangeTools';
import { AgentToolError } from '../tools/defineTool';
import { editItemsTool, transformItemsTool } from '../tools/editTools';

const box = (id: string, x: number) => fakeCanvasItem(id, { x, y: 0, width: 100, height: 100, rotation: 0 } as Partial<CanvasImage>);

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

  it('skips moves into or out of a video prompt area', async () => {
    const { context, state } = setup([{ id: 'area-1', x: 1000, y: 0, width: 500, height: 500 }]);
    const outcome = await transformItemsTool.run({ changes: [{ id: 'a', x: 1100 }, { id: 'b', x: 250 }] }, context);
    expect(outcome.result).toMatchObject({ changed: [{ id: 'b', x: 250 }], skipped: [{ id: 'a', reason: 'prompt_area' }] });
    expect(state.items[0].x).toBe(0);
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

  it('does nothing when the items are already there, and needs a layer', async () => {
    const { context } = setup();
    const outcome = await editItemsTool.run({ action: 'reorder', ids: ['c'], layer: 'front' }, context);
    expect(outcome.card).toBeUndefined();
    expect(outcome.result).toMatchObject({ reordered: 0 });
    expect(await errorCode(editItemsTool.run({ action: 'reorder', ids: ['c'] }, context))).toBe('missing_layer');
  });
});
