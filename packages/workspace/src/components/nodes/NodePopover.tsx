import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPortalTracking } from '../../hooks/useAnchoredPortalTracking';
import { getWorkspacePortal } from '../../services/runtimeConfig';
import type { Point } from '../../types';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';
import { OVERLAY_LAYER_CLASS_NAMES } from '../../utils/overlayLayers';
import { getIntrinsicElementSize, getViewportMenuPosition, type ViewportMenuPosition } from '../../utils/viewportMenuPosition';

export type PopoverAnchor = HTMLElement | Point;

type NodePopoverProps = {
  anchor: PopoverAnchor;
  label: string;
  role?: 'dialog' | 'menu';
  className?: string;
  onClose: (restoreFocus: boolean) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
};

const GAP = 6;
const MARGIN = 8;

const stopPropagation = (event: SyntheticEvent) => event.stopPropagation();

const getAnchorRect = (anchor: PopoverAnchor) => (
  anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : { left: anchor.x, top: anchor.y, bottom: anchor.y }
);

export const NodePopover = ({ anchor, label, role = 'dialog', className = '', onClose, onKeyDown, children }: NodePopoverProps) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => { anchorRef.current = anchor instanceof HTMLElement ? anchor : null; }, [anchor]);
  const [position, setPosition] = useState<ViewportMenuPosition | null>(null);

  const updatePosition = useCallback(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    const { width, height } = getIntrinsicElementSize(popover);
    const next = getViewportMenuPosition({
      anchorRect: getAnchorRect(anchor), menuWidth: width, menuHeight: height,
      viewportWidth: window.innerWidth, viewportHeight: window.innerHeight, gapPx: GAP, marginPx: MARGIN, preferredPlacement: 'bottom',
    });
    setPosition(current => (current && current.left === next.left && current.top === next.top && current.maxHeight === next.maxHeight ? current : next));
  }, [anchor]);

  useLayoutEffect(updatePosition, [updatePosition]);
  useAnchoredPortalTracking({ active: true, anchorRef, portalRef: popoverRef, updatePosition });

  const latestClose = useRef(onClose);
  useLayoutEffect(() => { latestClose.current = onClose; });
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const { target } = event;
      if (!(target instanceof Node) || popoverRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      latestClose.current(false);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onClose(true);
      return;
    }
    onKeyDown?.(event);
  };

  return createPortal(
    <div
      {...CANVAS_INTERACTION_BOUNDARY_PROPS}
      ref={popoverRef}
      role={role}
      aria-label={label}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onClick={stopPropagation}
      onDoubleClick={stopPropagation}
      onPointerDown={stopPropagation}
      onMouseDown={stopPropagation}
      onContextMenu={stopPropagation}
      className={`fixed ${OVERLAY_LAYER_CLASS_NAMES.anchoredPopover} overflow-y-auto overscroll-contain rounded-[10px] border border-white/10 bg-[#111a2b] p-[4px] text-gray-200 shadow-2xl shadow-black/50 outline-none ${className}`}
      style={{
        left: position?.left ?? 0, top: position?.top ?? 0, maxWidth: position?.maxWidth, maxHeight: position?.maxHeight, opacity: position ? 1 : 0,
      }}
    >
      {children}
    </div>,
    getWorkspacePortal(),
  );
};
