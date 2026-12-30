import { describe, expect, it } from 'vitest';
import { CROP_HANDLES, moveCropRect, resizeCropRect, setCropSide } from '../cropBox';
import { CROP_ASPECTS } from '../mediaTools';
import { fitCropRect, getAspectRatio } from '../toolGeometry';
import type { CropRect } from '../types';

const INPUTS = [{ width: 1920, height: 1080 }, { width: 900, height: 1600 }, { width: 1000, height: 1000 }];
const RECT: CropRect = { x: 0.3, y: 0.25, width: 0.4, height: 0.5 };
const SHIFTS = [{ x: 0.1, y: 0.05 }, { x: -0.15, y: -0.2 }, { x: 5, y: 5 }, { x: -5, y: -5 }, { x: 0.2, y: -3 }];
const LOCKED = CROP_ASPECTS.filter(aspect => aspect !== 'free');

const expectInside = ({ x, y, width, height }: CropRect) => {
  expect(Math.min(x, y, 1 - x - width + 1e-9, 1 - y - height + 1e-9)).toBeGreaterThanOrEqual(-1e-9);
  expect(Math.min(width, height)).toBeGreaterThan(0);
};
const edgesOf = ({ x, y, width, height }: CropRect) => ({ w: x, e: x + width, n: y, s: y + height });
const OPPOSITE = { w: 'e', e: 'w', n: 's', s: 'n' } as const;

describe('the crop box', () => {
  it('moves without changing its size and stops at the edges', () => {
    const moved = moveCropRect(RECT, { x: 0.1, y: -0.1 });
    expect([moved.x, moved.y, moved.width, moved.height]).toEqual([0.4, 0.15, 0.4, 0.5]);
    expect(moveCropRect(RECT, { x: 9, y: -9 })).toEqual({ x: 0.6, y: 0, width: 0.4, height: 0.5 });
  });

  describe.each(CROP_HANDLES)('pulled by %s', handle => {
    const sides = [...handle] as ('n' | 'e' | 's' | 'w')[];

    it('moves only its own sides without a ratio', () => {
      const pulled = edgesOf(resizeCropRect(RECT, handle, { x: 0.05, y: 0.04 }, { aspect: 'free', input: INPUTS[0] }));
      const before = edgesOf(RECT);
      (['n', 'e', 's', 'w'] as const).forEach(side => {
        const shift = !sides.includes(side) ? 0 : side === 'e' || side === 'w' ? 0.05 : 0.04;
        expect(pulled[side]).toBeCloseTo(before[side] + shift, 9);
      });
    });

    it.each(LOCKED)('keeps %s, stays inside and keeps the opposite sides', aspect => {
      INPUTS.forEach(input => SHIFTS.forEach(shift => {
        const start = fitCropRect(RECT, aspect, input);
        const pulled = resizeCropRect(start, handle, shift, { aspect, input });
        expect((pulled.width * input.width) / (pulled.height * input.height)).toBeCloseTo(getAspectRatio(aspect, input) ?? 0, 6);
        expectInside(pulled);
        sides.forEach(side => expect(edgesOf(pulled)[OPPOSITE[side]]).toBeCloseTo(edgesOf(start)[OPPOSITE[side]], 9));
        const fitted = fitCropRect(pulled, aspect, input);
        (['x', 'y', 'width', 'height'] as const).forEach(key => expect(fitted[key]).toBeCloseTo(pulled[key], 9));
      }));
    });

    it('never turns inside out', () => {
      const away = { x: handle.includes('w') ? 9 : -9, y: handle.includes('n') ? 9 : -9 };
      (['free', '16:9'] as const).forEach(aspect => {
        const start = fitCropRect(RECT, aspect, INPUTS[0]);
        const pulled = resizeCropRect(start, handle, away, { aspect, input: INPUTS[0] });
        expectInside(pulled);
        expect(sides.some(side => (side === 'e' || side === 'w' ? pulled.width * 1920 : pulled.height * 1080) <= 2)).toBe(true);
      });
    });
  });

  it('follows the pointer along the diagonal of a locked corner', () => {
    const input = INPUTS[0];
    const start: CropRect = { x: 0, y: 0, width: 0.5, height: 0.5 };
    const pulled = resizeCropRect(start, 'se', { x: 0.2, y: 0.2 }, { aspect: '16:9', input });
    expect(pulled.width).toBeCloseTo(0.7, 9);
    expect(pulled.height).toBeCloseTo(0.7, 9);
  });

  it('takes a typed side, moving the box only when it would not fit', () => {
    const shape = { aspect: 'free', input: INPUTS[0] } as const;
    expect(setCropSide(RECT, 'width', 0.5, shape)).toEqual({ ...RECT, width: 0.5 });
    expect(setCropSide(RECT, 'width', 0.9, shape)).toMatchObject({ width: 0.9, height: 0.5, y: 0.25 });
    expect(setCropSide(RECT, 'width', 0.9, shape).x).toBeCloseTo(0.1, 9);
    const square = setCropSide({ x: 0, y: 0, width: 0.5, height: 0.5 }, 'height', 1, { aspect: '1:1', input: INPUTS[0] });
    expect(square.width * 1920).toBeCloseTo(1080, 6);
  });
});
