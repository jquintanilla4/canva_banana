import { describe, expect, it } from 'vitest';
import { getRailFit } from '../useTopRailFit';

describe('the top rail', () => {
  it('stays on one row while everything fits', () => {
    expect(getRailFit({ rail: 1000, leading: 40, toolbar: 600, trailing: 300 })).toEqual({ isStacked: false, toolbarScale: 1 });
  });

  it('moves the toolbar to a row of its own before anything touches', () => {
    expect(getRailFit({ rail: 1000, leading: 40, toolbar: 660, trailing: 300 })).toEqual({ isStacked: true, toolbarScale: 1 });
  });

  it('shrinks the toolbar when it is wider than the window', () => {
    expect(getRailFit({ rail: 600, leading: 40, toolbar: 800, trailing: 300 })).toEqual({ isStacked: true, toolbarScale: 0.75 });
  });

  it('does nothing before the window was measured', () => {
    expect(getRailFit({ rail: 0, leading: 0, toolbar: 0, trailing: 0 })).toEqual({ isStacked: false, toolbarScale: 1 });
  });
});
