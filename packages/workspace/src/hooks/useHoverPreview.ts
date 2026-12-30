import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const HOVER_PREVIEW_DELAY_MS = 250;
const DRAG_THRESHOLD = 4;

const prefersReducedMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

export const useHoverPreview = (target: HTMLElement | null, isAllowed: boolean) => {
  const [isActive, setIsActive] = useState(false);
  const allowed = useRef(isAllowed);
  useLayoutEffect(() => { allowed.current = isAllowed; });
  const stop = useCallback(() => setIsActive(false), []);

  useEffect(() => {
    if (!target) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pressedAt: { x: number; y: number } | null = null;
    const enter = ({ pointerType, buttons }: PointerEvent) => {
      if (pointerType === 'touch' || buttons > 0 || prefersReducedMotion()) return;
      clearTimeout(timer);
      timer = setTimeout(() => setIsActive(allowed.current), HOVER_PREVIEW_DELAY_MS);
    };
    const leave = () => {
      clearTimeout(timer);
      setIsActive(false);
    };
    const press = ({ clientX: x, clientY: y }: PointerEvent) => {
      clearTimeout(timer);
      pressedAt = { x, y };
    };
    const move = ({ buttons, clientX, clientY }: PointerEvent) => {
      if (buttons === 0) pressedAt = null;
      else if (pressedAt && Math.hypot(clientX - pressedAt.x, clientY - pressedAt.y) >= DRAG_THRESHOLD) leave();
    };
    target.addEventListener('pointerenter', enter);
    target.addEventListener('pointerdown', press);
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerleave', leave);
    target.addEventListener('pointercancel', leave);
    return () => {
      leave();
      target.removeEventListener('pointerenter', enter);
      target.removeEventListener('pointerdown', press);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerleave', leave);
      target.removeEventListener('pointercancel', leave);
    };
  }, [target]);

  useEffect(() => {
    if (!isAllowed) setIsActive(false);
  }, [isAllowed]);

  return { isActive: isActive && isAllowed, stop };
};
