import { describe, expect, it } from 'vitest';
import { fakeCanvasItem } from '../../../test/fakeAgentHost';
import type { CanvasImage } from '../../../types';
import { MIN_ITEM_SIZE, applyGeometry, geometryChanged, reorderImages, resolveTransform, sameOrder } from '../canvasEdits';

const box = (id: string, overrides: Partial<CanvasImage> = {}) => fakeCanvasItem(id, { x: 0, y: 0, width: 200, height: 100, rotation: 0, ...overrides } as Partial<CanvasImage>);
const ids = (images: readonly CanvasImage[]) => images.map(image => image.id);

describe('resolveTransform', () => {
  it('keeps the aspect ratio and centre when only one side is given', () => {
    expect(resolveTransform(box('a'), { id: 'a', width: 100 })).toEqual({ x: 50, y: 25, width: 100, height: 50, rotation: 0 });
    expect(resolveTransform(box('a'), { id: 'a', height: 50, x: 10 })).toMatchObject({ x: 10, width: 100, height: 50 });
  });

  it('uses both sides as given, clamps tiny sizes, and stores rotation in radians', () => {
    expect(resolveTransform(box('a'), { id: 'a', width: 300, height: 300 })).toMatchObject({ width: 300, height: 300 });
    expect(resolveTransform(box('a'), { id: 'a', width: 1, height: 1 })).toMatchObject({ width: MIN_ITEM_SIZE, height: MIN_ITEM_SIZE });
    expect(resolveTransform(box('a'), { id: 'a', rotationDegrees: 90 }).rotation).toBeCloseTo(Math.PI / 2);
  });

  it('detects a no-op', () => {
    const item = box('a', { x: 5 });
    expect(geometryChanged(item, resolveTransform(item, { id: 'a', x: 5 }))).toBe(false);
    expect(geometryChanged(item, resolveTransform(item, { id: 'a', x: 6 }))).toBe(true);
    expect(geometryChanged(item, resolveTransform(item, { id: 'a', rotationDegrees: 0.2 }))).toBe(true);
  });

  it('applies geometry only to the named items', () => {
    const images = [box('a'), box('b')];
    const next = applyGeometry(images, new Map([['b', { x: 1, y: 2, width: 30, height: 40, rotation: 0 }]]));
    expect(next[0]).toBe(images[0]);
    expect(next[1]).toMatchObject({ x: 1, y: 2, width: 30, height: 40 });
  });
});

describe('reorderImages', () => {
  const images = ['a', 'b', 'c', 'd', 'e'].map(id => box(id));

  it('moves a set to the front or back, keeping its relative order', () => {
    expect(ids(reorderImages(images, new Set(['b', 'd']), 'front'))).toEqual(['a', 'c', 'e', 'b', 'd']);
    expect(ids(reorderImages(images, new Set(['b', 'd']), 'back'))).toEqual(['b', 'd', 'a', 'c', 'e']);
  });

  it('moves a set one step forward or backward', () => {
    expect(ids(reorderImages(images, new Set(['b', 'c']), 'forward'))).toEqual(['a', 'd', 'b', 'c', 'e']);
    expect(ids(reorderImages(images, new Set(['b', 'e']), 'forward'))).toEqual(['a', 'c', 'b', 'd', 'e']);
    expect(ids(reorderImages(images, new Set(['a', 'd']), 'backward'))).toEqual(['a', 'b', 'd', 'c', 'e']);
  });

  it('reports when nothing moved', () => {
    expect(sameOrder(images, reorderImages(images, new Set(['e']), 'front'))).toBe(true);
    expect(sameOrder(images, reorderImages(images, new Set(['a']), 'backward'))).toBe(true);
  });
});
