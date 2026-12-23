import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSnapshotAriaShortcut, getSnapshotShortcutLabel } from '../../utils/snapshotShortcuts';
import { useSnapshotShortcuts } from '../useSnapshotShortcuts';

const originalPlatform = navigator.platform;
const setPlatform = (value: string) => Object.defineProperty(navigator, 'platform', { configurable: true, value });

const press = (init: KeyboardEventInit, target: EventTarget = window): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

const setup = (isBlocked = false) => {
  const actions = { import: vi.fn(), save: vi.fn(), export: vi.fn(), close: vi.fn() };
  const { rerender } = renderHook((props: Parameters<typeof useSnapshotShortcuts>[0]) => useSnapshotShortcuts(props), { initialProps: { isBlocked, actions } });
  return { actions, rerender };
};

beforeEach(() => setPlatform('Win32'));
afterEach(() => { cleanup(); setPlatform(originalPlatform); });

describe('useSnapshotShortcuts', () => {
  it.each([
    ['Win32', { ctrlKey: true }, { metaKey: true }, 'Ctrl+Shift+S', 'Control+Shift+S'],
    ['MacIntel', { metaKey: true }, { ctrlKey: true }, 'Cmd+Shift+S', 'Meta+Shift+S'],
  ])('uses the %s modifier', (platform, modifier, otherModifier, label, ariaShortcut) => {
    setPlatform(platform);
    const { actions } = setup();
    press({ key: 'o', ...otherModifier });
    expect(actions.import).not.toHaveBeenCalled();
    expect(press({ key: 'o', ...modifier }).defaultPrevented).toBe(true);
    press({ key: 'S', shiftKey: true, ...modifier });
    press({ key: 's', ...modifier });
    press({ key: 'w', ...modifier });
    Object.values(actions).forEach(action => expect(action).toHaveBeenCalledOnce());
    expect(getSnapshotShortcutLabel('export')).toBe(label);
    expect(getSnapshotAriaShortcut('export')).toBe(ariaShortcut);
  });

  it('ignores near misses', () => {
    const { actions } = setup();
    [{ key: 's' }, { key: 'O', ctrlKey: true, shiftKey: true }, { key: 'o', ctrlKey: true, altKey: true }, { key: 'o' }, { key: 'r', code: 'KeyO', ctrlKey: true }]
      .forEach(init => expect(press(init).defaultPrevented).toBe(false));
    Object.values(actions).forEach(action => expect(action).not.toHaveBeenCalled());
  });

  it('works while typing and on a keyboard without Latin letters', () => {
    const { actions } = setup();
    const input = document.createElement('input');
    document.body.appendChild(input);
    press({ key: 'щ', code: 'KeyO', ctrlKey: true }, input);
    input.remove();
    expect(actions.import).toHaveBeenCalledOnce();
  });

  it('saves from a popover that keeps other shortcuts inside', () => {
    const { actions } = setup();
    const input = document.createElement('input');
    input.addEventListener('keydown', event => event.stopPropagation());
    document.body.appendChild(input);
    expect(press({ key: 's', ctrlKey: true }, input).defaultPrevented).toBe(true);
    press({ key: 'o', ctrlKey: true }, input);
    input.remove();
    expect(actions.save).toHaveBeenCalledOnce();
    expect(actions.import).not.toHaveBeenCalled();
  });

  it('keeps the browser from acting, but does nothing, on a held key or under a window', () => {
    const { actions, rerender } = setup();
    expect(press({ key: 'o', ctrlKey: true, repeat: true }).defaultPrevented).toBe(true);
    rerender({ isBlocked: true, actions });
    expect(press({ key: 'o', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(actions.import).not.toHaveBeenCalled();
  });

  it('leaves a shortcut without an action to the browser', () => {
    renderHook(() => useSnapshotShortcuts({ isBlocked: false, actions: { import: vi.fn() } }));
    expect(press({ key: 'w', ctrlKey: true }).defaultPrevented).toBe(false);
  });
});
