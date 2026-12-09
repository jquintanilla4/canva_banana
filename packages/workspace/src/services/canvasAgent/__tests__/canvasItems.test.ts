import { describe, expect, it } from 'vitest';
import { fakeCanvasItem } from '../../../test/fakeAgentHost';
import { describeCanvasItems, filterCanvasItems, getContentBounds, regionOf } from '../canvasItems';

const grid = [
  fakeCanvasItem('tl', { x: 0, y: 0, width: 100, height: 100 }),
  fakeCanvasItem('c', { x: 450, y: 450, width: 100, height: 100 }),
  fakeCanvasItem('br', { x: 900, y: 900, width: 100, height: 100 }),
  fakeCanvasItem('r', { x: 900, y: 450, width: 100, height: 100 }),
];

describe('spatial item descriptors', () => {
  it('places items on a 3x3 grid over all canvas content', () => {
    const described = describeCanvasItems(grid, []);
    expect(described.map(item => [item.id, item.region])).toEqual([['tl', 'top-left'], ['c', 'center'], ['br', 'bottom-right'], ['r', 'right']]);
  });

  it('calls a lone item or flat content the center', () => {
    expect(describeCanvasItems([grid[0]], [])[0].region).toBe('center');
    expect(regionOf({ x: 0, y: 0, width: 10, height: 10 }, null)).toBe('center');
    const row = [fakeCanvasItem('a', { x: 0, y: 0, width: 100, height: 100 }), fakeCanvasItem('b', { x: 900, y: 0, width: 100, height: 100 })];
    expect(describeCanvasItems(row, []).map(item => item.region)).toEqual(['left', 'right']);
    expect(getContentBounds([])).toBeNull();
  });

  it('marks on-screen items only when the view is known', () => {
    expect(describeCanvasItems(grid, []).some(item => item.onScreen)).toBe(false);
    const visible = { x: 0, y: 0, width: 600, height: 600 };
    const described = describeCanvasItems(grid, [], { visible });
    expect(described.filter(item => item.onScreen).map(item => item.id)).toEqual(['tl', 'c']);
    expect(filterCanvasItems(described, { onScreenOnly: true }).map(item => item.id)).toEqual(['tl', 'c']);
  });

  it('names the prompt area each item belongs to', () => {
    const areas = [{ id: 'area-1', memberIds: ['c', 'r'] }, { id: 'area-2', memberIds: ['r'] }];
    const described = describeCanvasItems(grid, [], { areas });
    expect(described.map(item => item.areaId)).toEqual([undefined, 'area-1', undefined, 'area-1']);
    expect(filterCanvasItems(described, { areaId: 'area-1' }).map(item => item.id)).toEqual(['c', 'r']);
  });
});
