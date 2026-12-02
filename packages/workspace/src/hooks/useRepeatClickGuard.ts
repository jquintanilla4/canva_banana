import { useCallback, useRef } from 'react';

export const REPEAT_CLICK_WINDOW_MS = 1000;

export const useRepeatClickGuard = (windowMs = REPEAT_CLICK_WINDOW_MS): ((actionKey: string) => boolean) => {
  const lastAcceptedAtByAction = useRef(new Map<string, number>());
  return useCallback((actionKey: string) => {
    const now = Date.now();
    const lastAcceptedAt = lastAcceptedAtByAction.current.get(actionKey);
    if (lastAcceptedAt !== undefined && now - lastAcceptedAt < windowMs) return false;
    lastAcceptedAtByAction.current.set(actionKey, now);
    return true;
  }, [windowMs]);
};
