import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTopRailFit } from '../useTopRailFit';

const CHARACTER_WIDTH = 8;
const NAME_PADDING = 20;
const RAIL_WIDTH = 2000;

const readNumber = (element: HTMLElement, name: string): number => Number(element.dataset[name] ?? 0);
const getTextWidth = (element: Element): number => (element.textContent ?? '').length * CHARACTER_WIDTH;

const Rail = ({ fileName }: { fileName: string }) => {
  const { fit, attachRail } = useTopRailFit();
  return (
    <div ref={attachRail} data-testid="rail" data-stacked={fit.isStacked}>
      <div data-rail-part="leading">
        <div data-rail-file-name="true"><span data-file-name-text="true">{fileName}</span></div>
      </div>
      <div data-rail-part="canvas" data-left="0" data-width="1000"><div data-width="680" /></div>
      <div data-rail-part="nodes" data-left="1000" data-width="1000"><div data-width="310" /></div>
      <div data-rail-part="trailing"><div data-width="200" /></div>
    </div>
  );
};

const getRoom = (): number => Number.parseFloat(screen.getByTestId('rail').style.getPropertyValue('--rail-leading-room'));

describe('the measured top rail', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); disconnect = vi.fn(); });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function clientWidth(this: HTMLElement) {
      return this.dataset.testid === 'rail' ? RAIL_WIDTH : getTextWidth(this);
    });
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function scrollWidth(this: HTMLElement) { return getTextWidth(this); });
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function offsetLeft(this: HTMLElement) { return readNumber(this, 'left'); });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function offsetWidth(this: HTMLElement) {
      return this.dataset.railFileName ? getTextWidth(this) + NAME_PADDING : readNumber(this, 'width');
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('leaves the toolbar centered for a short name and moves it aside for a long one', async () => {
    const { rerender } = render(<Rail fileName="a.bcsnap" />);
    const rail = screen.getByTestId('rail');
    expect(rail.dataset.stacked).toBe('false');
    expect(rail.style.getPropertyValue('--rail-canvas-shift')).toBe('0px');
    expect(getRoom()).toBe(160 - 8);

    await act(async () => { rerender(<Rail fileName="banana-canvas-snapshot-2026.bcsnap" />); });
    expect(rail.style.getPropertyValue('--rail-canvas-scale')).toBe('1');
    expect(getRoom()).toBe(240);
  });
});
