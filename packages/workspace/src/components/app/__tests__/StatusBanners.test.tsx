import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UiMessage } from '../../../localization/uiMessage';
import { StatusBanners } from '../StatusBanners';

const renderBanners = (toast: UiMessage | null, error: string | null = null, blockedReason: string | null = null) => {
  const actions = { onDismissError: vi.fn(), onDismissBlockedReason: vi.fn(), onDismissToast: vi.fn(), onOpenNodes: vi.fn() };
  render(
    <StatusBanners
      error={error}
      blockedReason={blockedReason}
      toast={toast}
      displayMessage={message => (typeof message === 'string' ? message : message.key)}
      isLowered={false}
      isBelowChip={false}
      {...actions}
    />,
  );
  return actions;
};

describe('StatusBanners', () => {
  afterEach(cleanup);

  it('opens the node view from the message about converted areas and closes the message', () => {
    const actions = renderBanners({ key: 'snapshot.videoAreasAreNodes', values: { count: 2 }, action: 'openNodes' });
    fireEvent.click(screen.getByRole('button', { name: 'Open nodes' }));
    expect(actions.onOpenNodes).toHaveBeenCalledOnce();
    expect(actions.onDismissToast).toHaveBeenCalledOnce();
  });

  it('closes that message without changing the view', () => {
    const actions = renderBanners({ key: 'snapshot.videoAreaIsNode', action: 'openNodes' });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(actions.onDismissToast).toHaveBeenCalledOnce();
    expect(actions.onOpenNodes).not.toHaveBeenCalled();
  });

  it('shows an error and a message together, and no button on an ordinary message', () => {
    renderBanners('Snapshot saved.', 'Something failed.');
    expect(screen.getByText('Something failed.')).toBeTruthy();
    expect(screen.getByText('Snapshot saved.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open nodes' })).toBeNull();
  });

  it('shows and dismisses a blocked-reason toast without duplicating an identical error', () => {
    const reason = 'Kling 4.5 Preview supports still images for start and end frames. Clear video or audio selections.';
    const actions = renderBanners(null, null, reason);
    expect(screen.getByText(reason)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(actions.onDismissBlockedReason).toHaveBeenCalledOnce();

    cleanup();
    renderBanners(null, reason, reason);
    expect(screen.getAllByText(reason)).toHaveLength(1);
  });
});
