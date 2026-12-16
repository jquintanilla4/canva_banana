import { describe, expect, it } from 'vitest';
import { getSidePanelWidthPx } from '../floatingPanelLayout';
import {
  clampSplitRatio, getSplitRatioRange, resolveWorkspaceLayout, type WorkspaceLayoutInput, type WorkspaceMode, type WorkspacePane,
} from '../workspaceLayout';

const EDGE = 10;
const WIDTHS = [1920, 1440, 1280, 1024, 800] as const;
type Width = typeof WIDTHS[number];
const PANES = {
  none: { chatOpen: false, notesOpen: false },
  chat: { chatOpen: true, notesOpen: false },
  notes: { chatOpen: false, notesOpen: true },
  both: { chatOpen: true, notesOpen: true },
} as const;
type Panes = keyof typeof PANES;

const SPLIT_FITS: Record<Width, Record<'none' | 'one' | 'both', boolean>> = {
  1920: { none: true, one: true, both: false },
  1440: { none: true, one: true, both: false },
  1280: { none: true, one: true, both: false },
  1024: { none: true, one: false, both: false },
  800: { none: false, one: false, both: false },
};
const INSETS_FIT: Record<Width, Record<'none' | 'one' | 'both', boolean>> = {
  1920: { none: true, one: true, both: true },
  1440: { none: true, one: true, both: true },
  1280: { none: true, one: true, both: false },
  1024: { none: true, one: true, both: false },
  800: { none: true, one: false, both: false },
};
const countOf = (panes: Panes) => (panes === 'none' || panes === 'both' ? panes : 'one');

const layoutOf = (width: number, panes: Panes, preferredMode: WorkspaceMode, overrides: Partial<WorkspaceLayoutInput> = {}) => {
  const paneWidth = getSidePanelWidthPx(width) + EDGE;
  return resolveWorkspaceLayout({
    width, ...PANES[panes], chatWidth: paneWidth, notesWidth: paneWidth, preferredMode, activePane: 'canvas', presentation: false, ...overrides,
  });
};

const cases = WIDTHS.flatMap(width => (Object.keys(PANES) as Panes[]).map(panes => ({ width, panes })));

describe('resolveWorkspaceLayout', () => {
  it.each(cases)('keeps the canvas view as it was at $width px with panes: $panes', ({ width, panes }) => {
    expect(layoutOf(width, panes, 'canvas')).toMatchObject({ effectiveMode: 'canvas', insetLeft: 0, insetRight: 0, footerScope: 'workspace' });
  });

  it.each(cases)('insets the node view by each open pane at $width px with panes: $panes', ({ width, panes }) => {
    const paneWidth = getSidePanelWidthPx(width) + EDGE;
    const fits = INSETS_FIT[width][countOf(panes)];
    expect(layoutOf(width, panes, 'nodes')).toMatchObject({
      effectiveMode: 'nodes',
      insetLeft: fits && PANES[panes].chatOpen ? paneWidth : 0,
      insetRight: fits && PANES[panes].notesOpen ? paneWidth : 0,
      footerScope: 'hidden',
    });
  });

  it.each(cases.flatMap(entry => (['canvas', 'nodes'] as WorkspacePane[]).map(activePane => ({ ...entry, activePane }))))(
    'splits only with room at $width px with panes: $panes, else shows the $activePane pane', ({ width, panes, activePane }) => {
      const fits = SPLIT_FITS[width][countOf(panes)];
      const layout = layoutOf(width, panes, 'split', { activePane });
      expect(layout.splitAvailable).toBe(fits);
      expect(layout.effectiveMode).toBe(fits ? 'split' : activePane);
      expect(layout.footerScope).toBe(fits ? 'canvasPane' : activePane === 'canvas' ? 'workspace' : 'hidden');
      if (fits) expect(width - layout.insetLeft - layout.insetRight).toBeGreaterThanOrEqual(840);
    },
  );

  it('needs exactly 840 px for split and 420 px for insets', () => {
    const at = (width: number, mode: WorkspaceMode) => resolveWorkspaceLayout({
      width, chatOpen: true, notesOpen: false, chatWidth: 400, notesWidth: 400, preferredMode: mode, activePane: 'nodes', presentation: false,
    });
    expect(at(1240, 'split').effectiveMode).toBe('split');
    expect(at(1239, 'split').effectiveMode).toBe('nodes');
    expect(at(820, 'nodes').insetLeft).toBe(400);
    expect(at(819, 'nodes').insetLeft).toBe(0);
  });

  it.each(['canvas', 'split', 'nodes'] as const)('shows the canvas alone while presenting from %s', mode => {
    expect(layoutOf(1920, 'none', mode, { presentation: true, activePane: 'nodes' })).toMatchObject({ effectiveMode: 'canvas', insetLeft: 0, insetRight: 0 });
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
