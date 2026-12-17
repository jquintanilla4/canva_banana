import { describe, expect, it } from 'vitest';
import { getMapLift } from '../useMapLift';

const map = { left: 800, right: 990, top: 500, bottom: 618 };

describe('getMapLift', () => {
  it('raises the map just above the prompt bar that would cover it', () => {
    expect(getMapLift(map, { left: 100, right: 820, top: 540, bottom: 690 })).toBe(88);
  });

  it('leaves the map in the corner when the prompt bar is beside or below it', () => {
    expect(getMapLift(map, { left: 100, right: 800, top: 540, bottom: 690 })).toBe(0);
    expect(getMapLift(map, { left: 100, right: 990, top: 620, bottom: 690 })).toBe(0);
  });
});
