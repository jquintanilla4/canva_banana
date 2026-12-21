import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBlockedReasonToast } from '../useBlockedReasonToast';

describe('useBlockedReasonToast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a toast when a blocked reason becomes active and auto-dismisses it', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ reason, isActive }: { reason: string | null; isActive: boolean }) => useBlockedReasonToast({ reason, isActive, durationMs: 4000 }),
      { initialProps: { reason: null as string | null, isActive: true } },
    );

    expect(result.current.message).toBeNull();

    rerender({ reason: 'Kling 4.5 Preview supports still images for start and end frames. Clear video or audio selections.', isActive: true });
    expect(result.current.message).toBe('Kling 4.5 Preview supports still images for start and end frames. Clear video or audio selections.');

    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(result.current.message).toBe('Kling 4.5 Preview supports still images for start and end frames. Clear video or audio selections.');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.message).toBeNull();
  });

  it('clears the toast immediately when the block resolves and shows again if blocked again', () => {
    vi.useFakeTimers();
    const reason = 'Kling 4.5 Preview prompt exceeds the maximum character limit.';
    const { result, rerender } = renderHook(
      ({ currentReason }: { currentReason: string | null }) => useBlockedReasonToast({ reason: currentReason, isActive: true, durationMs: 4000 }),
      { initialProps: { currentReason: reason as string | null } },
    );

    expect(result.current.message).toBe(reason);

    rerender({ currentReason: null });
    expect(result.current.message).toBeNull();

    rerender({ currentReason: reason });
    expect(result.current.message).toBe(reason);
  });

  it('supports manual dismiss, reshowing on blocked submit, and hiding when inactive', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ reason, reshowReason, isActive }: { reason: string | null; reshowReason?: string | null; isActive: boolean }) =>
        useBlockedReasonToast({ reason, reshowReason, isActive, durationMs: 4000 }),
      { initialProps: { reason: null as string | null, reshowReason: 'Finish drawing first.' as string | null, isActive: true } },
    );

    expect(result.current.message).toBeNull();

    act(() => {
      result.current.reshow();
    });
    expect(result.current.message).toBe('Finish drawing first.');

    act(() => {
      result.current.dismiss();
    });
    expect(result.current.message).toBeNull();

    rerender({ reason: 'Blocked', reshowReason: 'Blocked', isActive: true });
    expect(result.current.message).toBe('Blocked');

    rerender({ reason: 'Blocked', reshowReason: 'Blocked', isActive: false });
    expect(result.current.message).toBeNull();
  });
});
