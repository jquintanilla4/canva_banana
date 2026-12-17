import { vi } from 'vitest';

type PaneSize = { width: number; height: number };

const DEFAULT_PANE: PaneSize = { width: 800, height: 600 };

class ImmediateResizeObserver implements ResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    setTimeout(() => this.callback([{ target } as ResizeObserverEntry], this), 0);
  }
  unobserve() {}
  disconnect() {}
}

class IdentityMatrix {
  readonly m22 = 1;
}

const readPixels = (element: HTMLElement, side: keyof PaneSize, pane: PaneSize) => (
  element.style[side].endsWith('px') ? Number.parseFloat(element.style[side]) : pane[side]
);

export const installReactFlowDom = (pane: PaneSize = DEFAULT_PANE): void => {
  vi.stubGlobal('ResizeObserver', ImmediateResizeObserver);
  vi.stubGlobal('DOMMatrixReadOnly', IdentityMatrix);
  (['offsetWidth', 'clientWidth'] as const).forEach(property => {
    vi.spyOn(HTMLElement.prototype, property, 'get').mockImplementation(function (this: HTMLElement) { return readPixels(this, 'width', pane); });
  });
  (['offsetHeight', 'clientHeight'] as const).forEach(property => {
    vi.spyOn(HTMLElement.prototype, property, 'get').mockImplementation(function (this: HTMLElement) { return readPixels(this, 'height', pane); });
  });
};
