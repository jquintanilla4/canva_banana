import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusBanner } from '../StatusBanner';

const readTop = (props: { isLowered?: boolean; isBelowChip?: boolean }) => {
  render(<StatusBanner message="Saved" variant="error" {...props} />);
  const top = /top-\S+/.exec(screen.getByText('Saved').closest('.absolute')?.className ?? '')?.[0];
  cleanup();
  return top;
};

describe('StatusBanner', () => {
  afterEach(cleanup);

  it('leaves the chip that returns to a node free', () => {
    expect(readTop({})).toBe('top-20');
    expect(readTop({ isBelowChip: true })).toBe('top-[128px]');
    expect(readTop({ isLowered: true })).toBe('top-[104px]');
    expect(readTop({ isLowered: true, isBelowChip: true })).toBe('top-[180px]');
  });
});
