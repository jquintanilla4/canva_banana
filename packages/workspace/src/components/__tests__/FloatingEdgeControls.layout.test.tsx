import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderSwitcher } from '../ProviderSwitcher';
import { ViewToolbar } from '../ViewToolbar';
import { FLOATING_EDGE_CONTROL_BOTTOM_OFFSET, FLOATING_EDGE_CONTROL_SIDE_OFFSET } from '../../utils/promptBarFooterLayout';

afterEach(() => {
  cleanup();
});

describe('Floating edge control layout', () => {
  it('anchors the provider switcher to the shared prompt bar baseline', () => {
    render(
      <ProviderSwitcher
        providers={['fal', 'google']}
        activeProvider="fal"
        labels={{ fal: 'Fal', google: 'Google' }}
        onSelect={vi.fn()}
      />
    );

    const root = screen.getByTestId('provider-switcher-root');

    expect(root.style.bottom).toBe(FLOATING_EDGE_CONTROL_BOTTOM_OFFSET);
    expect(root.style.left).toBe(FLOATING_EDGE_CONTROL_SIDE_OFFSET);
  });

  it('keeps the provider popout behavior while using the shared bottom offset', () => {
    render(
      <ProviderSwitcher
        providers={['fal', 'google']}
        activeProvider="fal"
        labels={{ fal: 'Fal', google: 'Google' }}
        onSelect={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cloud' }));

    expect(screen.getByRole('button', { name: 'FAL' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'GOOGLE' })).toBeTruthy();
    expect(screen.getByTestId('provider-switcher-root').style.bottom).toBe(FLOATING_EDGE_CONTROL_BOTTOM_OFFSET);
    expect(screen.getByTestId('provider-switcher-root').style.left).toBe(FLOATING_EDGE_CONTROL_SIDE_OFFSET);
  });

  it('anchors the view toolbar to the shared prompt bar baseline', () => {
    render(
      <ViewToolbar
        onZoomToFit={vi.fn()}
        disabled={false}
        metadataVisible={false}
        onToggleMetadata={vi.fn()}
        blindTestEnabled={false}
        openSourceAliasEnabled={false}
        onToggleBlindTest={vi.fn()}
        isMapOpen={false}
        onToggleMap={vi.fn()}
      />
    );

    const root = screen.getByTestId('view-toolbar-root');

    expect(root.style.bottom).toBe(FLOATING_EDGE_CONTROL_BOTTOM_OFFSET);
    expect(root.style.right).toBe(FLOATING_EDGE_CONTROL_SIDE_OFFSET);
  });

  it('toggles the map with the last button and needs something to show', () => {
    const onToggleMap = vi.fn();
    const props = { onZoomToFit: vi.fn(), metadataVisible: false, onToggleMetadata: vi.fn(), blindTestEnabled: false, openSourceAliasEnabled: false, onToggleBlindTest: vi.fn(), onToggleMap };
    const { rerender } = render(<ViewToolbar {...props} disabled={false} isMapOpen={false} />);
    const show = screen.getByRole('button', { name: 'Show map', pressed: false });
    expect(screen.getAllByRole('button').at(-1)).toBe(show);
    fireEvent.click(show);
    expect(onToggleMap).toHaveBeenCalledOnce();
    rerender(<ViewToolbar {...props} disabled={false} isMapOpen />);
    expect(screen.getByRole('button', { name: 'Hide map', pressed: true })).toBeTruthy();
    rerender(<ViewToolbar {...props} disabled isMapOpen={false} />);
    expect(screen.getByRole('button', { name: 'Show map' }).hasAttribute('disabled')).toBe(true);
  });
});
