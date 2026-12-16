import { useCallback, useState } from 'react';

const PART_GAP_PX = 8;

type RailWidths = { rail: number; leading: number; toolbar: number; trailing: number };
export type RailFit = { isStacked: boolean; toolbarScale: number };

const FITS: RailFit = { isStacked: false, toolbarScale: 1 };

export const getRailFit = ({ rail, leading, toolbar, trailing }: RailWidths): RailFit => (
  rail > 0 && leading + toolbar + trailing + PART_GAP_PX > rail
    ? { isStacked: true, toolbarScale: toolbar > rail ? rail / toolbar : 1 }
    : FITS
);

const getContentWidth = (part: Element | null): number => (
  part ? [...part.children].reduce((width, child) => width + (child instanceof HTMLElement ? child.offsetWidth : 0), 0) : 0
);

const measureRail = (rail: HTMLElement): RailWidths => {
  const { paddingLeft, paddingRight } = getComputedStyle(rail);
  const [leading, toolbar, trailing] = [...rail.children];
  return {
    rail: rail.clientWidth - (Number.parseFloat(paddingLeft) || 0) - (Number.parseFloat(paddingRight) || 0),
    leading: getContentWidth(leading),
    toolbar: getContentWidth(toolbar),
    trailing: getContentWidth(trailing) + PART_GAP_PX * (trailing?.children.length ?? 0),
  };
};

export function useTopRailFit(): RailFit & { attachRail: (rail: HTMLElement | null) => (() => void) | undefined } {
  const [fit, setFit] = useState(FITS);
  const attachRail = useCallback((rail: HTMLElement | null) => {
    if (!rail || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const next = getRailFit(measureRail(rail));
      setFit(current => (current.isStacked === next.isStacked && current.toolbarScale === next.toolbarScale ? current : next));
    };
    const sizes = new ResizeObserver(update);
    const watchParts = () => {
      sizes.disconnect();
      [rail, ...[...rail.children].flatMap(part => [part, ...part.children])].forEach(element => sizes.observe(element));
    };
    const parts = new MutationObserver(() => {
      watchParts();
      update();
    });
    parts.observe(rail, { childList: true, subtree: true });
    watchParts();
    update();
    return () => {
      sizes.disconnect();
      parts.disconnect();
    };
  }, []);
  return { ...fit, attachRail };
}
