import { useCallback, useState } from 'react';
import { getRootFontSizePx } from '../utils/uiScale';

const PART_GAP_PX = 8;
const FILE_NAME_MIN_PX = 72;
const FILE_NAME_COMFORTABLE_PX = 240;
const SMALLEST_SCALE = 0.65;
const SECOND_ROW_REM = 3.5;

type Span = { left: number; right: number };
type RailWidths = { rail: number; leading: number; toolbar: number; trailing: number };
type PaneId = 'canvas' | 'nodes';
type SplitRail = {
  panes: Record<PaneId, Span>;
  toolbars: Record<PaneId, number>;
  leadingStart: number;
  leadingWidth: { min: number; wanted: number };
  trailingStart: number;
};
type ToolbarPlace = { scale: number; shift: number };
export type RailFit = { isStacked: boolean; toolbarScale: number };
export type SplitRailFit = { isStacked: boolean; toolbars: Record<PaneId, ToolbarPlace>; leadingRoom: number };

const FITS: RailFit = { isStacked: false, toolbarScale: 1 };

export const getRailFit = ({ rail, leading, toolbar, trailing }: RailWidths): RailFit => (
  rail > 0 && leading + toolbar + trailing + PART_GAP_PX > rail
    ? { isStacked: true, toolbarScale: toolbar > rail ? rail / toolbar : 1 }
    : FITS
);

const getCenter = ({ left, right }: Span): number => (left + right) / 2;

const placeToolbar = (pane: Span, free: Span, width: number): ToolbarPlace => {
  const left = Math.max(pane.left, free.left) + PART_GAP_PX;
  const right = Math.min(pane.right, free.right) - PART_GAP_PX;
  const scale = width > 0 ? Math.min(1, Math.max(0, right - left) / width) : 1;
  const half = (width * scale) / 2;
  const center = Math.max(left + half, Math.min(getCenter(pane), right - half));
  return { scale, shift: center - getCenter(pane) };
};

export const getSplitRailFit = ({ panes, toolbars, leadingStart, leadingWidth, trailingStart }: SplitRail): SplitRailFit => {
  const placeBoth = (free: Span): Record<PaneId, ToolbarPlace> => ({
    canvas: placeToolbar(panes.canvas, free, toolbars.canvas),
    nodes: placeToolbar(panes.nodes, free, toolbars.nodes),
  });
  const spare = panes.canvas.right - toolbars.canvas - PART_GAP_PX * 2 - leadingStart;
  const leadingEnd = leadingStart + Math.max(leadingWidth.min, Math.min(spare, leadingWidth.wanted));
  const beside = placeBoth({ left: leadingEnd, right: trailingStart });
  if (Math.min(beside.canvas.scale, beside.nodes.scale) < SMALLEST_SCALE) {
    return {
      isStacked: true,
      toolbars: placeBoth({ left: -Infinity, right: Infinity }),
      leadingRoom: Math.min(panes.canvas.right, trailingStart) - PART_GAP_PX - leadingStart,
    };
  }
  const toolbarLeft = getCenter(panes.canvas) + beside.canvas.shift - (toolbars.canvas * beside.canvas.scale) / 2;
  return { isStacked: false, toolbars: beside, leadingRoom: toolbarLeft - PART_GAP_PX - leadingStart };
};

const getContentWidth = (part: Element | null): number => (
  part ? [...part.children].reduce((width, child) => width + (child instanceof HTMLElement ? child.offsetWidth : 0), 0) : 0
);

const getLeadingWidth = (part: Element | null): SplitRail['leadingWidth'] => {
  const name = part?.querySelector<HTMLElement>('[data-rail-file-name]');
  const text = name?.querySelector<HTMLElement>('[data-file-name-text]');
  const width = getContentWidth(part);
  if (!name || !text) return { min: width, wanted: width };
  const others = width - name.offsetWidth;
  const whole = name.offsetWidth + text.scrollWidth - text.clientWidth;
  return { min: others + Math.min(whole, FILE_NAME_MIN_PX), wanted: others + Math.min(whole, FILE_NAME_COMFORTABLE_PX) };
};

const getPart = (rail: HTMLElement, name: string): HTMLElement | null => rail.querySelector<HTMLElement>(`[data-rail-part="${name}"]`);

const getSpan = ({ offsetLeft, offsetWidth }: HTMLElement): Span => ({ left: offsetLeft, right: offsetLeft + offsetWidth });

const writeSplitFit = (rail: HTMLElement, { toolbars, leadingRoom }: SplitRailFit): void => {
  rail.style.setProperty('--rail-leading-room', `${Math.max(0, leadingRoom)}px`);
  for (const pane of ['canvas', 'nodes'] as const) {
    rail.style.setProperty(`--rail-${pane}-scale`, String(toolbars[pane].scale));
    rail.style.setProperty(`--rail-${pane}-shift`, `${toolbars[pane].shift}px`);
  }
};

const measureFit = (rail: HTMLElement): RailFit => {
  const { paddingLeft, paddingRight } = getComputedStyle(rail);
  const inset = { left: Number.parseFloat(paddingLeft) || 0, right: Number.parseFloat(paddingRight) || 0 };
  const trailingPart = getPart(rail, 'trailing');
  const leading = getLeadingWidth(getPart(rail, 'leading'));
  const trailing = getContentWidth(trailingPart) + PART_GAP_PX * (trailingPart?.children.length ?? 0);
  const canvas = getPart(rail, 'canvas');
  const nodes = getPart(rail, 'nodes');
  if (rail.clientWidth > 0 && canvas && nodes) {
    const fit = getSplitRailFit({
      panes: { canvas: getSpan(canvas), nodes: getSpan(nodes) },
      toolbars: { canvas: getContentWidth(canvas), nodes: getContentWidth(nodes) },
      leadingStart: inset.left,
      leadingWidth: leading,
      trailingStart: rail.clientWidth - inset.right - trailing,
    });
    writeSplitFit(rail, fit);
    return { isStacked: fit.isStacked, toolbarScale: 1 };
  }
  return getRailFit({ rail: rail.clientWidth - inset.left - inset.right, leading: leading.min, toolbar: getContentWidth(getPart(rail, 'toolbar')), trailing });
};

const isSameFit = (a: RailFit, b: RailFit): boolean => a.isStacked === b.isStacked && a.toolbarScale === b.toolbarScale;

export function useTopRailFit(): { fit: RailFit; secondRowHeight: number; attachRail: (rail: HTMLElement | null) => (() => void) | undefined } {
  const [fit, setFit] = useState(FITS);
  const [rowHeight, setRowHeight] = useState(0);
  const attachRail = useCallback((rail: HTMLElement | null) => {
    if (!rail || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const next = measureFit(rail);
      setRowHeight(SECOND_ROW_REM * getRootFontSizePx());
      setFit(current => (isSameFit(current, next) ? current : next));
    };
    const sizes = new ResizeObserver(update);
    const watchParts = () => {
      sizes.disconnect();
      [rail, ...[...rail.querySelectorAll('[data-rail-part]')].flatMap(part => [part, ...part.children])].forEach(element => sizes.observe(element));
    };
    const parts = new MutationObserver(() => {
      watchParts();
      update();
    });
    parts.observe(rail, { childList: true, characterData: true, subtree: true });
    watchParts();
    update();
    return () => {
      sizes.disconnect();
      parts.disconnect();
    };
  }, []);
  return { fit, secondRowHeight: fit.isStacked ? rowHeight : 0, attachRail };
}
