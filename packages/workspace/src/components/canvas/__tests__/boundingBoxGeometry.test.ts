import { describe, expect, it } from 'vitest';
import { adjustBoundingBox, getBoundingBoxEdges, getBoundingBoxFrame, getBoundingBoxPoint, resizeBoundingBoxFrameWidth } from '../boundingBoxGeometry';
import type { BoundingBoxAdjustment } from '../boundingBoxGeometry';

describe('bounding box guide', () => {
  it('places a wide guide beside existing canvas media', () => {
    const frame = getBoundingBoxFrame(
      { x: 20, y: 56, width: 1160, height: 600 },
      16 / 9,
      [{ x: 20, y: 56, width: 550, height: 600 }],
    );
    expect(frame.x).toBeGreaterThan(570);
    expect(frame.x + frame.width).toBeLessThanOrEqual(1180);
    expect(frame.width / frame.height).toBeCloseTo(16 / 9);
  });

  it('fits a portrait guide into the space above and below other items', () => {
    const frame = getBoundingBoxFrame(
      { x: 0, y: 0, width: 400, height: 500 },
      2 / 3,
      [{ x: 0, y: 208, width: 400, height: 84 }],
    );
    expect(frame.y + frame.height <= 196 || frame.y >= 304).toBe(true);
    expect(frame.width / frame.height).toBeCloseTo(2 / 3);
  });

  it('caps the initial guide width before choosing a free position', () => {
    const frame = getBoundingBoxFrame(
      { x: 0, y: 0, width: 1000, height: 600 },
      2,
      [{ x: 450, y: 0, width: 550, height: 600 }],
      320,
    );
    expect(frame.width).toBe(320);
    expect(frame.height).toBe(160);
    expect(frame.x + frame.width).toBeLessThanOrEqual(438);
  });

  it('clips a backwards drag to the guide and normalizes its coordinates', () => {
    const frame = { left: 20, top: 50, width: 400, height: 300 };
    const start = getBoundingBoxPoint({ x: 320, y: 370 }, frame);
    const end = getBoundingBoxPoint({ x: 0, y: 125 }, frame);
    expect(getBoundingBoxEdges(start, end)).toEqual({ xMin: 0, yMin: 0.25, xMax: 0.75, yMax: 1 });
  });
});

describe('bounding box adjustments', () => {
  const box = { xMin: 0.25, yMin: 0.25, xMax: 0.75, yMax: 0.75 };
  const minimumSize = { x: 0.125, y: 0.125 };

  it('moves the whole region with normalized pointer deltas', () => {
    expect(adjustBoundingBox(box, { kind: 'move' }, { x: 0.125, y: -0.125 }, minimumSize)).toEqual({
      xMin: 0.375, yMin: 0.125, xMax: 0.875, yMax: 0.625,
    });
    expect(box).toEqual({ xMin: 0.25, yMin: 0.25, xMax: 0.75, yMax: 0.75 });
  });

  it.each([
    { delta: { x: -2, y: -2 }, expected: { xMin: 0, yMin: 0, xMax: 0.5, yMax: 0.5 } },
    { delta: { x: 2, y: 2 }, expected: { xMin: 0.5, yMin: 0.5, xMax: 1, yMax: 1 } },
    { delta: { x: -2, y: 2 }, expected: { xMin: 0, yMin: 0.5, xMax: 0.5, yMax: 1 } },
  ])('preserves region size when movement reaches image edges: $delta', ({ delta, expected }) => {
    expect(adjustBoundingBox(box, { kind: 'move' }, delta, minimumSize)).toEqual(expected);
  });

  const corners: Extract<BoundingBoxAdjustment, { kind: 'resize' }>[] = [
    { kind: 'resize', horizontal: 'left', vertical: 'top' },
    { kind: 'resize', horizontal: 'right', vertical: 'top' },
    { kind: 'resize', horizontal: 'left', vertical: 'bottom' },
    { kind: 'resize', horizontal: 'right', vertical: 'bottom' },
  ];

  it.each(corners)('resizes only the grabbed $horizontal and $vertical edges', adjustment => {
    expect(adjustBoundingBox(box, adjustment, { x: 0.125, y: -0.125 }, minimumSize)).toEqual({
      xMin: adjustment.horizontal === 'left' ? 0.375 : 0.25,
      xMax: adjustment.horizontal === 'right' ? 0.875 : 0.75,
      yMin: adjustment.vertical === 'top' ? 0.125 : 0.25,
      yMax: adjustment.vertical === 'bottom' ? 0.625 : 0.75,
    });
  });

  it.each(corners)('clamps outward resizing at image bounds for $horizontal and $vertical', adjustment => {
    const delta = { x: adjustment.horizontal === 'left' ? -2 : 2, y: adjustment.vertical === 'top' ? -2 : 2 };
    expect(adjustBoundingBox(box, adjustment, delta, minimumSize)).toEqual({
      xMin: adjustment.horizontal === 'left' ? 0 : 0.25,
      xMax: adjustment.horizontal === 'right' ? 1 : 0.75,
      yMin: adjustment.vertical === 'top' ? 0 : 0.25,
      yMax: adjustment.vertical === 'bottom' ? 1 : 0.75,
    });
  });

  it.each(corners)('prevents crossed edges and enforces minimum size for $horizontal and $vertical', adjustment => {
    const delta = { x: adjustment.horizontal === 'left' ? 2 : -2, y: adjustment.vertical === 'top' ? 2 : -2 };
    expect(adjustBoundingBox(box, adjustment, delta, minimumSize)).toEqual({
      xMin: adjustment.horizontal === 'left' ? 0.625 : 0.25,
      xMax: adjustment.horizontal === 'right' ? 0.375 : 0.75,
      yMin: adjustment.vertical === 'top' ? 0.625 : 0.25,
      yMax: adjustment.vertical === 'bottom' ? 0.375 : 0.75,
    });
  });

  it.each(corners)('keeps tiny existing regions stable at the start of a $horizontal and $vertical resize', adjustment => {
    const tiny = { xMin: 0.25, yMin: 0.25, xMax: 0.28125, yMax: 0.3125 };
    expect(adjustBoundingBox(tiny, adjustment, { x: 0, y: 0 }, minimumSize)).toEqual(tiny);
    const inward = { x: adjustment.horizontal === 'left' ? 2 : -2, y: adjustment.vertical === 'top' ? 2 : -2 };
    expect(adjustBoundingBox(tiny, adjustment, inward, minimumSize)).toEqual(tiny);
  });
});


describe('bounding layout resizing', () => {
  it.each([
    { delta: { x: 80, y: 40 }, expected: 480 },
    { delta: { x: -80, y: -40 }, expected: 320 },
    { delta: { x: 100, y: 0 }, expected: 480 },
    { delta: { x: 0, y: 100 }, expected: 440 },
    { delta: { x: 40, y: -80 }, expected: 400 },
  ])('projects a $delta drag onto the locked aspect diagonal', ({ delta, expected }) => {
    expect(resizeBoundingBoxFrameWidth({ width: 400, ratio: 2, delta, maxWidth: 1024 })).toBe(expected);
  });

  it.each([0.5, 1, 2])('stops shrinking at a 64-unit shortest side for ratio %s', ratio => {
    const width = resizeBoundingBoxFrameWidth({ width: 400, ratio, delta: { x: -5000, y: -5000 }, maxWidth: 1024 });
    expect(Math.min(width, width / ratio)).toBe(64);
  });

  it('caps growth at the selected resolution', () => {
    expect(resizeBoundingBoxFrameWidth({ width: 400, ratio: 2, delta: { x: 5000, y: 5000 }, maxWidth: 768 })).toBe(768);
  });

  it('keeps initially small guides stable until they grow', () => {
    const frame = { width: 32, ratio: 2, maxWidth: 1024 };
    expect(resizeBoundingBoxFrameWidth({ ...frame, delta: { x: 0, y: 0 } })).toBe(32);
    expect(resizeBoundingBoxFrameWidth({ ...frame, delta: { x: -100, y: -100 } })).toBe(32);
    expect(resizeBoundingBoxFrameWidth({ ...frame, delta: { x: 16, y: 8 } })).toBe(48);
  });
});
