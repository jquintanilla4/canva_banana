import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBlockedReasonToast } from '../useBlockedReasonToast';

describe('useBlockedReasonToast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays quiet on initial selections and shows only after 5 repeated attempts of the same block', () => {
    vi.useFakeTimers();
    const reason = 'Kling 4.5 Preview supports still images for start and end frames. Clear video or audio selections.';
    const { result, rerender } = renderHook(
      ({ currentReason, attemptKey }: { currentReason: string | null; attemptKey: string }) =>
        useBlockedReasonToast({ reason: currentReason, attemptKey, isActive: true, durationMs: 4000 }),
      { initialProps: { currentReason: null as string | null, attemptKey: 'kling|' } },
    );

    expect(result.current.message).toBeNull();

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      rerender({ currentReason: reason, attemptKey: `kling|video-${attempt}` });
      expect(result.current.message).toBeNull();
    }

    rerender({ currentReason: reason, attemptKey: 'kling|video-5' });
    expect(result.current.message).toBe(reason);

    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(result.current.message).toBe(reason);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.message).toBeNull();

    rerender({ currentReason: null, attemptKey: 'kling|' });
    rerender({ currentReason: reason, attemptKey: 'kling|video-1' });
    expect(result.current.message).toBeNull();
  });

  it('counts repeated toggle-on attempts for the same reason across clear cycles', () => {
    vi.useFakeTimers();
    const reason = 'Kling 4.5 Preview supports still images for start and end frames. Clear video or audio selections.';
    const { result, rerender } = renderHook(
      ({ currentReason }: { currentReason: string | null }) =>
        useBlockedReasonToast({ reason: currentReason, attemptKey: 'kling|v1', isActive: true, durationMs: 4000 }),
      { initialProps: { currentReason: null as string | null } },
    );

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      rerender({ currentReason: reason });
      expect(result.current.message).toBeNull();
      rerender({ currentReason: null });
    }

    rerender({ currentReason: reason });
    expect(result.current.message).toBe(reason);

    rerender({ currentReason: null });
    expect(result.current.message).toBeNull();
  });

  it('shows immediately on blocked submit, updates scrubbed text while visible, and hides when dismissed or inactive', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ reason, rawReason, reshowReason, isActive }: {
        reason: string | null;
        rawReason: string | null;
        reshowReason: string | null;
        isActive: boolean;
      }) => useBlockedReasonToast({ reason, rawReason, reshowReason, isActive, durationMs: 4000 }),
      {
        initialProps: {
          reason: 'Seedance 2 Smart requires a still image.' as string | null,
          rawReason: 'Seedance 2 Smart requires a still image.' as string | null,
          reshowReason: 'Seedance 2 Smart requires a still image.' as string | null,
          isActive: true,
        },
      },
    );

    expect(result.current.message).toBeNull();

    act(() => {
      result.current.reshow();
    });
    expect(result.current.message).toBe('Seedance 2 Smart requires a still image.');

    rerender({
      reason: 'Mystic Jaguar Smart requires a still image.',
      rawReason: 'Seedance 2 Smart requires a still image.',
      reshowReason: 'Mystic Jaguar Smart requires a still image.',
      isActive: true,
    });
    expect(result.current.message).toBe('Mystic Jaguar Smart requires a still image.');

    rerender({
      reason: 'Mystic Jaguar Smart requires a still image.',
      rawReason: 'Seedance 2 Smart requires a still image.',
      reshowReason: 'Mystic Jaguar Smart requires a still image.',
      isActive: false,
    });
    expect(result.current.message).toBeNull();

    rerender({
      reason: 'Mystic Jaguar Smart requires a still image.',
      rawReason: 'Seedance 2 Smart requires a still image.',
      reshowReason: 'Mystic Jaguar Smart requires a still image.',
      isActive: true,
    });
    expect(result.current.message).toBeNull();

    for (let i = 0; i < 6; i += 1) {
      rerender({
        reason: 'Mystic Jaguar Smart requires a still image.',
        rawReason: 'Seedance 2 Smart requires a still image.',
        reshowReason: 'Mystic Jaguar Smart requires a still image.',
        isActive: false,
      });
      rerender({
        reason: 'Mystic Jaguar Smart requires a still image.',
        rawReason: 'Seedance 2 Smart requires a still image.',
        reshowReason: 'Mystic Jaguar Smart requires a still image.',
        isActive: true,
      });
    }
    expect(result.current.message).toBeNull();
  });

  it('dismisses an open toast when switching to a different blocked reason or into drawing mode', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ reason, rawReason, reshowReason }: {
        reason: string | null;
        rawReason: string | null;
        reshowReason: string | null;
      }) => useBlockedReasonToast({ reason, rawReason, reshowReason, isActive: true, durationMs: 4000 }),
      {
        initialProps: {
          reason: 'Kling 4.5 Preview supports still images.' as string | null,
          rawReason: 'Kling 4.5 Preview supports still images.' as string | null,
          reshowReason: 'Kling 4.5 Preview supports still images.' as string | null,
        },
      },
    );

    act(() => {
      result.current.reshow();
    });
    expect(result.current.message).toBe('Kling 4.5 Preview supports still images.');

    rerender({
      reason: 'Seedance 2.5 Smart uses a still image.',
      rawReason: 'Seedance 2.5 Smart uses a still image.',
      reshowReason: 'Seedance 2.5 Smart uses a still image.',
    });
    expect(result.current.message).toBeNull();

    act(() => {
      result.current.reshow();
    });
    expect(result.current.message).toBe('Seedance 2.5 Smart uses a still image.');

    rerender({
      reason: null,
      rawReason: null,
      reshowReason: 'Finish or cancel the drawing on the canvas before generating.',
    });
    expect(result.current.message).toBeNull();
  });
});
