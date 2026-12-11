import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import type { CanvasImage } from '../../../types';
import { planArrangement } from '../arrangeLayout';
import { formatAddedAt, newerFirst } from '../itemRecency';
import { listItemsTool } from '../tools/inspectTools';

const item = (id: string, addedAt?: number) => fakeCanvasItem(id, { x: 0, y: 0, width: 100, height: 100, ...(addedAt === undefined ? {} : { addedAt }) } as Partial<CanvasImage>);

describe('item recency', () => {
  it('prefers added times, puts unknown times first among the oldest, and falls back to layer order', () => {
    const keys = [{ id: 'old-front', order: 3 }, { id: 'new', order: 0, addedAt: 20 }, { id: 'older', order: 1, addedAt: 10 }, { id: 'old-back', order: 2 }];
    expect([...keys].sort(newerFirst).map(key => key.id)).toEqual(['new', 'older', 'old-front', 'old-back']);
    expect(formatAddedAt(Date.UTC(2026, 11, 9, 10, 31, 5, 400))).toBe('2026-12-09T10:31:05Z');
  });

  it('lists and arranges by when items were added, not by layer', async () => {
    const items = [item('newest', 3_000), item('oldest', 1_000), item('middle', 2_000)];
    const fake = createFakeAgentHost({ items });
    const { context } = createToolContext(fake.host);
    const { result } = await listItemsTool.run({}, context);
    expect((result as { items: Array<{ id: string; added?: string }> }).items.map(entry => entry.id)).toEqual(['newest', 'middle', 'oldest']);
    expect((result as { items: Array<{ added?: string }> }).items[0].added).toBe('1970-01-01T00:00:03Z');
    expect(planArrangement(items, items.map(entry => entry.id), 'recency').groups[0].ids).toEqual(['newest', 'middle', 'oldest']);
  });
});
