import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { MapState } from '../utils/workspaceLayout';

const MAP_GAP = 10;

type Edges = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>;

export const getMapLift = (map: Edges, footer: Edges, gap = MAP_GAP): number => {
  const isCovered = footer.left < map.right && footer.right > map.left && footer.top < map.bottom && footer.bottom > map.top;
  return isCovered ? Math.ceil(map.bottom - footer.top + gap) : 0;
};

export const useMapLift = (footerRef: RefObject<HTMLElement | null>, map: MapState): number => {
  const [lift, setLift] = useState(0);
  const shownLift = useRef(0);
  useLayoutEffect(() => { shownLift.current = lift; }, [lift]);

  useLayoutEffect(() => {
    const footer = footerRef.current;
    const workspace = footer?.closest('.canva-banana-workspace');
    const measure = () => {
      const element = workspace?.querySelector<HTMLElement>('[data-testid="workspace-map"]');
      if (!footer?.isConnected || !element) {
        setLift(0);
        return;
      }
      const { left, right, top, bottom } = element.getBoundingClientRect();
      const resting = { left, right, top: top + shownLift.current, bottom: bottom + shownLift.current };
      setLift(getMapLift(resting, footer.getBoundingClientRect()));
    };
    measure();
    if (map === 'off' || !footer || !workspace) return;
    const resizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    resizes?.observe(footer);
    resizes?.observe(workspace);
    const moves = new MutationObserver(measure);
    moves.observe(footer, { attributes: true, attributeFilter: ['style', 'class'] });
    return () => {
      resizes?.disconnect();
      moves.disconnect();
    };
  });

  return lift;
};
