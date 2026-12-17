import { describe, expect, it } from 'vitest';
import {
  clampSplitRatio, getSplitRatioRange, resolveWorkspaceLayout, type WorkspaceLayoutInput, type WorkspaceMode, type WorkspacePane,
} from '../workspaceLayout';

const layoutOf = (width: number, preferredMode: WorkspaceMode, overrides: Partial<WorkspaceLayoutInput> = {}) => (
  resolveWorkspaceLayout({ width, preferredMode, activePane: 'canvas', presentation: false, ...overrides })
);

describe('resolveWorkspaceLayout', () => {
  it.each([1920, 1024, 400])('shows one view at any width, here %i px', width => {
    expect(layoutOf(width, 'canvas')).toMatchObject({ effectiveMode: 'canvas', footerScope: 'workspace' });
    expect(layoutOf(width, 'nodes')).toMatchObject({ effectiveMode: 'nodes', footerScope: 'hidden' });
  });

  it.each(['canvas', 'nodes'] as WorkspacePane[])('splits from 840 px, and below that shows the active %s pane', activePane => {
    expect(layoutOf(840, 'split', { activePane })).toEqual({ effectiveMode: 'split', splitAvailable: true, footerScope: 'canvasPane' });
    expect(layoutOf(839, 'split', { activePane })).toEqual({
      effectiveMode: activePane, splitAvailable: false, footerScope: activePane === 'canvas' ? 'workspace' : 'hidden',
    });
  });

  it.each(['canvas', 'split', 'nodes'] as const)('shows the canvas alone while presenting from %s', mode => {
    expect(layoutOf(1920, mode, { presentation: true, activePane: 'nodes' })).toMatchObject({ effectiveMode: 'canvas' });
  });
});

describe('split ratio', () => {
  it('keeps 30 to 70 percent and both panes at least 420 px wide', () => {
    expect(getSplitRatioRange(1920)).toEqual({ min: 0.3, max: 0.7 });
    expect(getSplitRatioRange(1000).min).toBeCloseTo(0.42);
    expect(getSplitRatioRange(840)).toEqual({ min: 0.5, max: 0.5 });
    expect(clampSplitRatio(0.1, 1920)).toBe(0.3);
    expect(clampSplitRatio(0.9, 1920)).toBe(0.7);
    expect(clampSplitRatio(0.6, 1920)).toBe(0.6);
  });
});
