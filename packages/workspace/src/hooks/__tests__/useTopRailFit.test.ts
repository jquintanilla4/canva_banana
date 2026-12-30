import { describe, expect, it } from 'vitest';
import { getRailFit, getSplitRailFit } from '../useTopRailFit';

describe('the top rail', () => {
  it('stays on one row while everything fits', () => {
    expect(getRailFit({ rail: 1000, leading: 40, toolbar: 600, trailing: 300 })).toMatchObject({ isStacked: false, toolbarScale: 1 });
  });

  it('moves the toolbar to a row of its own before anything touches', () => {
    expect(getRailFit({ rail: 1000, leading: 40, toolbar: 660, trailing: 300 })).toMatchObject({ isStacked: true, toolbarScale: 1 });
  });

  it('shrinks the toolbar when it is wider than the window', () => {
    expect(getRailFit({ rail: 600, leading: 40, toolbar: 800, trailing: 300 })).toMatchObject({ isStacked: true, toolbarScale: 0.75 });
  });

  it('does nothing before the window was measured', () => {
    expect(getRailFit({ rail: 0, leading: 0, toolbar: 0, trailing: 0 })).toMatchObject({ isStacked: false, toolbarScale: 1 });
  });
});

describe('the top rail in the split view', () => {
  const LEADING_START = 86;
  const measure = (width: number, share = 0.5) => {
    const panes = { canvas: { left: 0, right: width * share }, nodes: { left: width * share, right: width } };
    const trailingStart = width - 220;
    const fit = getSplitRailFit({
      panes, toolbars: { canvas: 680, nodes: 310 }, leadingStart: LEADING_START, leadingWidth: { min: 72, wanted: 240 }, trailingStart,
    });
    const getEdges = (pane: 'canvas' | 'nodes', toolbar: number) => {
      const center = (panes[pane].left + panes[pane].right) / 2 + fit.toolbars[pane].shift;
      const half = (toolbar * fit.toolbars[pane].scale) / 2;
      return { left: center - half, right: center + half };
    };
    return { ...fit, canvas: getEdges('canvas', 680), nodes: getEdges('nodes', 310), trailingStart };
  };

  it('centers each toolbar over its side and gives the rest of the line to the file name', () => {
    const fit = measure(2800);
    expect(fit).toMatchObject({ isStacked: false, toolbars: { canvas: { scale: 1, shift: 0 }, nodes: { scale: 1, shift: 0 } } });
    expect(fit.leadingRoom).toBe(360 - 8 - LEADING_START);
  });

  it.each([2600, 2000, 1800, 1500, 1400, 1300])('keeps both on the first line at %i px, clear of the file name, the divider and the view buttons', width => {
    const fit = measure(width);
    expect(fit.isStacked).toBe(false);
    expect(fit.leadingRoom).toBeGreaterThanOrEqual(72 - 0.001);
    expect(fit.canvas.left).toBeGreaterThanOrEqual(LEADING_START + 72);
    expect(fit.canvas.right).toBeLessThanOrEqual(width / 2);
    expect(fit.nodes.left).toBeGreaterThanOrEqual(width / 2);
    expect(fit.nodes.right).toBeLessThanOrEqual(fit.trailingStart);
  });

  it('moves the toolbar aside for the file name before cutting the name off', () => {
    const fit = measure(2000);
    expect(fit.toolbars.canvas.scale).toBe(1);
    expect(fit.leadingRoom).toBe(1000 - 680 - 16 - LEADING_START);
  });

  it('uses a second line only when a toolbar would get too small to use', () => {
    const fit = measure(1024);
    expect(fit.isStacked).toBe(true);
    expect(fit.toolbars.canvas).toEqual({ scale: 496 / 680, shift: 0 });
    expect(fit.toolbars.nodes).toEqual({ scale: 1, shift: 0 });
  });
});
