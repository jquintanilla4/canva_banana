import { describe, expect, it } from 'vitest';
import { getMapContent, getMapFrame, getVisibleRect } from '../mapGeometry';

const box = (id: string, x: number, y: number, rotation = 0) => ({ id, x, y, width: 200, height: 100, color: 'red', rotation });
const SIZE = { width: 190, height: 118 };

describe('map geometry', () => {
  it('surrounds turned items and pins', () => {
    expect(getMapContent([], [])).toBeNull();
    expect(getMapContent([box('a', 0, 0)], [{ id: 'p', x: -50, y: 400 }])).toEqual({ x: -50, y: 0, width: 250, height: 400 });
    const turned = getMapContent([box('a', 0, 0, Math.PI / 2)], []);
    expect([turned?.x, turned?.y, turned?.width, turned?.height].map(value => Math.round(value ?? 0))).toEqual([50, -50, 100, 200]);
  });

  it('keeps the content and the visible area inside the frame, in the shape of the map', () => {
    const visible = getVisibleRect({ scale: 0.5, pan: { x: -1000, y: 200 }, width: 800, height: 600 });
    expect(visible).toEqual({ x: 2000, y: -400, width: 1600, height: 1200 });
    const frame = getMapFrame({ x: 0, y: 0, width: 200, height: 100 }, visible, SIZE);
    expect(frame.width / frame.height).toBeCloseTo(SIZE.width / SIZE.height);
    expect(frame.x).toBeLessThan(0);
    expect(frame.x + frame.width).toBeGreaterThan(3600);
    expect(frame.y).toBeLessThan(-400);
    expect(frame.y + frame.height).toBeGreaterThan(800);
  });
});
