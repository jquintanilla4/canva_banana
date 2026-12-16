import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ViewSwitcher } from '../ViewSwitcher';

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

describe('ViewSwitcher', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the open view and asks for another', () => {
    vi.stubGlobal('innerWidth', 1440);
    const onModeChange = vi.fn();
    render(<ViewSwitcher mode="split" chatOpen={false} notesOpen={false} onModeChange={onModeChange} />);
    expect(['Canvas view', 'Split view', 'Node view'].map(name => button(name).getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    fireEvent.click(button('Node view'));
    expect(onModeChange).toHaveBeenCalledWith('nodes');
  });

  it.each([['MacIntel', 'Cmd+Option+3'], ['Win32', 'Ctrl+Shift+3']])('names the shortcut of this computer on %s', async (platform, shortcut) => {
    vi.stubGlobal('innerWidth', 1440);
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    render(<ViewSwitcher mode="canvas" chatOpen={false} notesOpen={false} onModeChange={vi.fn()} />);
    fireEvent.focus(button('Node view'));
    expect((await screen.findByRole('tooltip')).textContent).toContain(shortcut);
  });

  it('blocks split while two side panes leave no room', () => {
    vi.stubGlobal('innerWidth', 1440);
    const { rerender } = render(<ViewSwitcher mode="canvas" chatOpen notesOpen onModeChange={vi.fn()} />);
    expect(button('Split view').disabled).toBe(true);
    expect(button('Node view').disabled).toBe(false);
    rerender(<ViewSwitcher mode="canvas" chatOpen notesOpen={false} onModeChange={vi.fn()} />);
    expect(button('Split view').disabled).toBe(false);
  });

  it('listens for window resizes only while in use or away from the canvas view', () => {
    vi.stubGlobal('innerWidth', 1440);
    const listen = vi.spyOn(window, 'addEventListener');
    const resizeListeners = () => listen.mock.calls.filter(([type]) => type === 'resize').length;
    render(<ViewSwitcher mode="canvas" chatOpen={false} notesOpen={false} onModeChange={vi.fn()} />);
    expect(resizeListeners()).toBe(0);
    fireEvent.pointerEnter(screen.getByRole('group', { name: 'View' }));
    expect(resizeListeners()).toBe(1);
    vi.stubGlobal('innerWidth', 700);
    fireEvent(window, new Event('resize'));
    expect(button('Split view').disabled).toBe(true);
  });
});
