import { describe, expect, it } from 'vitest';
import { getEditingViewport, keepBottomClear, keepRunClear, type NodeBox, type NodeViewport } from '../nodeViewport';

const PANE = { width: 720, height: 900 };
const BAR_TOP = 828;
const TOOLBAR_BOTTOM = 84;
const box = (height: number): NodeBox => ({ id: 'node', position: { x: 1000, y: 400 }, width: 336, height });

const place = ({ position, width, height }: NodeBox, { x, y, zoom }: NodeViewport) => ({
  left: position.x * zoom + x, right: (position.x + width) * zoom + x, top: position.y * zoom + y, bottom: (position.y + height) * zoom + y,
});

describe('framing the node of an edit session', () => {
  const start = { x: -880, y: -300, zoom: 1 };

  it('keeps the zoom of a node that fits', () => {
    const viewport = getEditingViewport({ box: box(700), workTop: 250 }, start, PANE);
    expect(viewport.zoom).toBe(1);
    expect(place(box(700), viewport).top).toBeGreaterThanOrEqual(TOOLBAR_BOTTOM);
    expect(place(box(700), viewport).bottom).toBeLessThanOrEqual(BAR_TOP);
  });

  it('zooms out until a tall node fits', () => {
    const viewport = getEditingViewport({ box: box(950), workTop: 250 }, start, PANE);
    expect(viewport.zoom).toBeCloseTo(744 / 950);
    expect(place(box(950), viewport).top).toBeCloseTo(TOOLBAR_BOTTOM);
    expect(place(box(950), viewport).bottom).toBeCloseTo(BAR_TOP);
  });

  it('favours the part from the chips to Run when the whole node would be too small', () => {
    const viewport = getEditingViewport({ box: box(1250), workTop: 350 }, start, PANE);
    const { top, bottom } = place(box(1250), viewport);
    expect(bottom).toBeCloseTo(BAR_TOP);
    expect(top + 350 * viewport.zoom).toBeGreaterThanOrEqual(TOOLBAR_BOTTOM - 0.01);
    expect(viewport.zoom).toBeGreaterThan(0.8);
  });

  it('never zooms out below 60 percent and keeps Run clear', () => {
    const viewport = getEditingViewport({ box: box(2000), workTop: 350 }, start, PANE);
    expect(viewport.zoom).toBe(0.6);
    expect(place(box(2000), viewport).bottom).toBeCloseTo(BAR_TOP);
  });

  it('raises a zoom that is too small to read and keeps a narrow node inside its pane', () => {
    expect(getEditingViewport({ box: box(700), workTop: 250 }, { ...start, zoom: 0.2 }, PANE).zoom).toBe(0.7);
    const narrow = getEditingViewport({ box: box(700), workTop: 250 }, start, { width: 400, height: 900 });
    expect(place(box(700), narrow).left).toBeGreaterThanOrEqual(56);
    expect(place(box(700), narrow).right).toBeLessThanOrEqual(400 - 56 + 0.01);
  });
});

describe('keeping Run clear of floating controls', () => {
  const node: NodeBox = { id: 'node', position: { x: 300, y: 100 }, width: 336, height: 700 };
  const still = { x: 0, y: 0, zoom: 1 };

  it('leaves the view alone when nothing covers Run', () => {
    expect(keepRunClear(node, still, [{ x: 662, y: 750, width: 32, height: 32 }])).toBe(still);
  });

  it('moves the node aside, or up when there is no room beside it', () => {
    const panel = { x: 550, y: 730, width: 170, height: 60 };
    expect(place(node, keepRunClear(node, still, [panel])).right - 10).toBe(542);
    const wide = { x: 250, y: 730, width: 450, height: 60 };
    expect(place(node, keepRunClear(node, still, [wide])).bottom).toBe(722);
  });

  it('counts an obstacle when the node grows above the bottom bar', () => {
    const before = { ...node, height: 500 };
    const panel = { x: 550, y: 730, width: 170, height: 60 };
    expect(keepBottomClear(before, node, still, PANE)).toBeNull();
    expect(keepBottomClear(before, node, still, PANE, [panel])).toEqual({ x: -84, y: 0, zoom: 1 });
  });
});
