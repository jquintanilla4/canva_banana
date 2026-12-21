import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_BLOCKED_REASON_TOAST_DURATION_MS = 4000;

type UseBlockedReasonToastOptions = {
  reason: string | null;
  reshowReason?: string | null;
  isActive: boolean;
  durationMs?: number;
};

export type BlockedReasonToastResult = {
  message: string | null;
  dismiss: () => void;
  reshow: () => void;
};

export const useBlockedReasonToast = ({
  reason,
  reshowReason = reason,
  isActive,
  durationMs = DEFAULT_BLOCKED_REASON_TOAST_DURATION_MS,
}: UseBlockedReasonToastOptions): BlockedReasonToastResult => {
  const effectiveReason = isActive ? reason : null;
  const effectiveReshowReason = isActive ? reshowReason : null;
  const [message, setMessage] = useState<string | null>(null);
  const lastReasonRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const showMessage = useCallback((nextMessage: string) => {
    clearTimer();
    setMessage(nextMessage);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setMessage(current => (current === nextMessage ? null : current));
    }, durationMs);
  }, [clearTimer, durationMs]);

  const dismiss = useCallback(() => {
    clearTimer();
    setMessage(null);
  }, [clearTimer]);

  const reshow = useCallback(() => {
    if (effectiveReshowReason) {
      showMessage(effectiveReshowReason);
    }
  }, [effectiveReshowReason, showMessage]);

  useEffect(() => {
    if (!effectiveReason) {
      lastReasonRef.current = null;
      dismiss();
      return;
    }
    if (lastReasonRef.current !== effectiveReason) {
      lastReasonRef.current = effectiveReason;
      showMessage(effectiveReason);
    }
  }, [dismiss, effectiveReason, showMessage]);

  useEffect(() => clearTimer, [clearTimer]);

  return { message: effectiveReshowReason ? message : null, dismiss, reshow };
};
