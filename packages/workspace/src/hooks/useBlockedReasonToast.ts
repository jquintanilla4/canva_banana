import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_BLOCKED_REASON_TOAST_DURATION_MS = 4000;
const DEFAULT_BLOCKED_REASON_REPEAT_THRESHOLD = 5;

type UseBlockedReasonToastOptions = {
  reason: string | null;
  rawReason?: string | null;
  reshowReason?: string | null;
  attemptKey?: string;
  isActive: boolean;
  repeatThreshold?: number;
  durationMs?: number;
};

export type BlockedReasonToastResult = {
  message: string | null;
  dismiss: () => void;
  reshow: () => void;
};

export const useBlockedReasonToast = ({
  reason,
  rawReason = reason,
  reshowReason = reason,
  attemptKey = '',
  isActive,
  repeatThreshold = DEFAULT_BLOCKED_REASON_REPEAT_THRESHOLD,
  durationMs = DEFAULT_BLOCKED_REASON_TOAST_DURATION_MS,
}: UseBlockedReasonToastOptions): BlockedReasonToastResult => {
  const effectiveRawReason = isActive ? rawReason : null;
  const effectiveReshowReason = isActive ? reshowReason : null;
  const reasonIdentity = effectiveRawReason ?? (effectiveReshowReason ? `reshow:${effectiveReshowReason}` : null);
  const attemptToken = effectiveRawReason ? `${effectiveRawReason}\0${attemptKey}` : null;
  const [shownReasonKey, setShownReasonKey] = useState<string | null>(null);
  const lastAttemptTokenRef = useRef<string | null>(null);
  const repeatTrackerRef = useRef<{ rawReason: string; count: number } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const show = useCallback((identity: string) => {
    clearTimer();
    setShownReasonKey(identity);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setShownReasonKey(current => (current === identity ? null : current));
    }, durationMs);
  }, [clearTimer, durationMs]);

  const dismiss = useCallback(() => {
    clearTimer();
    setShownReasonKey(null);
  }, [clearTimer]);

  const reshow = useCallback(() => {
    if (effectiveReshowReason && reasonIdentity) {
      if (effectiveRawReason) {
        repeatTrackerRef.current = { rawReason: effectiveRawReason, count: 0 };
      }
      show(reasonIdentity);
    }
  }, [effectiveRawReason, effectiveReshowReason, reasonIdentity, show]);

  useEffect(() => {
    if (shownReasonKey !== null && shownReasonKey !== reasonIdentity) {
      dismiss();
    }
  }, [dismiss, reasonIdentity, shownReasonKey]);

  useEffect(() => {
    if (!rawReason) {
      lastAttemptTokenRef.current = null;
      return;
    }
    if (!isActive || !reasonIdentity) {
      return;
    }
    if (lastAttemptTokenRef.current !== attemptToken) {
      lastAttemptTokenRef.current = attemptToken;
      const previousCount = repeatTrackerRef.current?.rawReason === rawReason
        ? repeatTrackerRef.current.count
        : 0;
      const nextCount = previousCount + 1;
      if (nextCount >= repeatThreshold) {
        repeatTrackerRef.current = { rawReason, count: 0 };
        show(reasonIdentity);
      } else {
        repeatTrackerRef.current = { rawReason, count: nextCount };
      }
    }
  }, [attemptToken, isActive, rawReason, reasonIdentity, repeatThreshold, show]);

  useEffect(() => clearTimer, [clearTimer]);

  const isCurrentToastVisible = shownReasonKey !== null && shownReasonKey === reasonIdentity;
  return { message: isCurrentToastVisible && effectiveReshowReason ? effectiveReshowReason : null, dismiss, reshow };
};
