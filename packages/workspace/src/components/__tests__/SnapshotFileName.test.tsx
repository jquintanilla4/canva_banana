import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SnapshotFileName } from '../SnapshotFileName';

describe('SnapshotFileName', () => {
  afterEach(cleanup);

  it('shows the full name in a tooltip, since the label may be cut off', () => {
    const fileName = 'banana-canvas-snapshot-2026-12-16T10-09-53-721Z.bcsnap';
    render(<SnapshotFileName fileName={fileName} />);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(screen.getByTestId('snapshot-file-name'));
    expect(screen.getByRole('tooltip').textContent).toBe(fileName);
  });
});
