import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createValueStore } from '../../../utils/valueStore';
import { ZoomLevelBadge } from '../ZoomLevelBadge';

describe('ZoomLevelBadge', () => {
  afterEach(cleanup);

  it('puts the trackpad label before the zoom', () => {
    const { container } = render(<ZoomLevelBadge store={createValueStore(0.784)} trackpadMode forNodes={false} />);
    expect(screen.getByLabelText('Canvas zoom 78%, Trackpad mode on')).toBeTruthy();
    expect(container.textContent).toBe('TrackpadZoom 78%');
  });
});
