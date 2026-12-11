import { describe, expect, it } from 'vitest';
import { fakeCanvasItem } from '../../../test/fakeAgentHost';
import type { CanvasImage } from '../../../types';
import { GROUP_GAP, ITEM_GAP, applyPositions, groupItems, planArrangement } from '../arrangeLayout';

const item = (id: string, extra: Partial<CanvasImage> & { prompt?: string; generation?: Record<string, unknown> } = {}) => {
  const { generation, prompt, ...rest } = extra;
  return fakeCanvasItem(id, {
    width: 100,
    height: 100,
    ...rest,
    ...(generation || prompt ? { metadata: { source: 'generated', ...(prompt ? { prompt } : {}), ...(generation ? { generation } : {}) } } : {}),
  } as Partial<CanvasImage>);
};

describe('groupItems', () => {
  it('orders by recency, newest first', () => {
    const items = [item('a'), item('b'), item('c')];
    expect(groupItems(items, ['a', 'b', 'c'], 'recency')).toEqual([{ key: 'recency', ids: ['c', 'b', 'a'] }]);
  });

  it('groups by prompt ignoring case and spacing, with loose items last', () => {
    const items = [
      item('a', { prompt: 'A red kite' }),
      item('b', { prompt: 'blue sea' }),
      item('c', { prompt: 'a  red KITE ' }),
      item('d'),
    ];
    expect(groupItems(items, ['a', 'b', 'c', 'd'], 'prompt')).toEqual([
      { key: 'a red kite', ids: ['a', 'c'] },
      { key: 'ungrouped', ids: ['d', 'b'] },
    ]);
  });

  it('groups several videos and edits under their root source', () => {
    const items = [
      item('root'),
      item('edit', { generation: { primaryImageId: 'root' } }),
      item('video-1', { mediaType: 'video', generation: { primaryImageId: 'edit' } }),
      item('video-2', { mediaType: 'video', generation: { originalSourceImageId: 'root' } }),
      item('styled', { generation: { referenceImageIds: ['gone', 'root'] } }),
      item('alone'),
      item('orphan', { generation: { primaryImageId: 'deleted' } }),
    ];
    expect(groupItems(items, items.map(entry => entry.id), 'source')).toEqual([
      { key: 'root', ids: ['root', 'edit', 'video-1', 'video-2', 'styled'] },
      { key: 'ungrouped', ids: ['orphan', 'alone'] },
    ]);
  });

  it('survives a source cycle', () => {
    const items = [item('a', { generation: { primaryImageId: 'b' } }), item('b', { generation: { primaryImageId: 'a' } })];
    expect(groupItems(items, ['a', 'b'], 'source')).toHaveLength(1);
  });
});

describe('planArrangement', () => {
  it('lays groups out in rows from the top-left of the arranged items', () => {
    const items = [
      item('root', { x: 500, y: 300 }),
      item('edit', { x: 40, y: 900, generation: { primaryImageId: 'root' } }),
      item('other', { x: 80, y: 200 }),
    ];
    const plan = planArrangement(items, ['root', 'edit', 'other'], 'source', { columns: 4 });

    expect(Object.fromEntries(plan.positions)).toEqual({
      root: { x: 40, y: 200 },
      edit: { x: 40 + 100 + ITEM_GAP, y: 200 },
      other: { x: 40, y: 200 + 100 + GROUP_GAP },
    });
    expect(applyPositions(items, plan.positions).map(entry => [entry.id, entry.x, entry.y])).toEqual([
      ['root', 40, 200], ['edit', 40 + 100 + ITEM_GAP, 200], ['other', 40, 200 + 100 + GROUP_GAP],
    ]);
  });

  it('skips moves that would change video prompt area membership', () => {
    const area = { id: 'area-1', x: 0, y: 0, width: 300, height: 300 };
    const items = [item('inside', { x: 400, y: 400 }), item('newer', { x: 10, y: 10 })];
    const plan = planArrangement(items, ['inside', 'newer'], 'recency', { columns: 1, areas: [area] });

    expect(plan.skipped).toEqual([{ id: 'inside', reason: 'video_prompt_area' }]);
    expect(plan.positions.has('inside')).toBe(false);
  });

  it('leaves out items that are already in place', () => {
    const plan = planArrangement([item('a', { x: 0, y: 0 })], ['a'], 'recency');
    expect(plan.positions.size).toBe(0);
  });
});
