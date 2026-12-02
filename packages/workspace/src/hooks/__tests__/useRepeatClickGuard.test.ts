import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REPEAT_CLICK_WINDOW_MS, useRepeatClickGuard } from '../useRepeatClickGuard';

describe('useRepeatClickGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('drops a second click on the same action inside the window', () => {
    const { result } = renderHook(() => useRepeatClickGuard());

    expect(result.current('rerun:video-1')).toBe(true);
    vi.advanceTimersByTime(500);
    expect(result.current('rerun:video-1')).toBe(false);
  });

  it('accepts the same action again once the window has passed', () => {
    const { result } = renderHook(() => useRepeatClickGuard());

    expect(result.current('rerun:video-1')).toBe(true);
    vi.advanceTimersByTime(REPEAT_CLICK_WINDOW_MS);
    expect(result.current('rerun:video-1')).toBe(true);
  });

  it('measures the window from the last accepted click, not from dropped ones', () => {
    const { result } = renderHook(() => useRepeatClickGuard());

    expect(result.current('generate')).toBe(true);
    vi.advanceTimersByTime(900);
    expect(result.current('generate')).toBe(false);
    vi.advanceTimersByTime(100);
    expect(result.current('generate')).toBe(true);
  });

  it('keeps different actions independent', () => {
    const { result } = renderHook(() => useRepeatClickGuard());

    expect(result.current('rerun:video-1')).toBe(true);
    expect(result.current('rerun:video-2')).toBe(true);
    expect(result.current('generate')).toBe(true);
  });
});
