import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSoundCaptions } from '../useSoundCaptions';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('useSoundCaptions', () => {
  it('defaults off and remembers the choice', () => {
    const first = renderHook(() => useSoundCaptions());
    expect(first.result.current.soundCaptions).toBe(false);
    act(() => first.result.current.toggleSoundCaptions());
    expect(first.result.current.soundCaptions).toBe(true);
    first.unmount();

    const second = renderHook(() => useSoundCaptions());
    expect(second.result.current.soundCaptions).toBe(true);
    act(() => second.result.current.setSoundCaptions(false));
    expect(second.result.current.soundCaptions).toBe(false);
    second.unmount();
    expect(renderHook(() => useSoundCaptions()).result.current.soundCaptions).toBe(false);
  });

  it('stays off when stored preferences cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage is unavailable.', 'SecurityError');
    });
    expect(renderHook(() => useSoundCaptions()).result.current.soundCaptions).toBe(false);
  });
});
