import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { formatMessage } from '../../../../../localization/index.mjs';
import type { FluxImageBoundingBox, FluxImageLayoutAnchor } from '../../../types';
import { BoundingBoxesGuide } from '../BoundingBoxesGuide';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps a saved guide in place when the viewport shrinks and grows', () => {
  const container = document.createElement('div');
  const containerRef = { current: container };
  let viewport = { width: 1440, height: 960 };
  Object.defineProperties(container, {
    clientWidth: { get: () => viewport.width },
    clientHeight: { get: () => viewport.height },
  });
  let measure: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(onResize: () => void) { measure = onResize; }
    observe() {}
    disconnect() {}
  });

  const ratio = 16 / 9;
  const ignoreChange = () => {};
  function Guide() {
    const [anchor, setAnchor] = useState<FluxImageLayoutAnchor>();
    return <BoundingBoxesGuide
      containerRef={containerRef}
      scale={0.8}
      pan={{ x: 150, y: -35 }}
      maxWidth={2048}
      ratio={ratio}
      ratioLabel="16:9"
      images={[]}
      notes={[]}
      promptAreas={[]}
      isToolActive={false}
      canDraw={false}
      regions={[{ label: 'subject', description: 'An owl', box: { xMin: 0.1, yMin: 0.2, xMax: 0.4, yMax: 0.7 } }]}
      frame={anchor && { ...anchor, height: anchor.width / ratio }}
      onChangeFrame={setAnchor}
      onMoveFrame={position => setAnchor(current => current && { ...current, ...position })}
      onSave={ignoreChange}
      onDelete={ignoreChange}
      onChangeBounds={ignoreChange}
      onDeleteLayout={ignoreChange}
    />;
  }

  render(<Guide />);
  const guide = screen.getByRole('group', { name: /Bounding box guide/ });
  const originalStyle = guide.getAttribute('style');
  expect(guide.style.width).toMatch(/^[1-9][\d.]*px$/);

  for (const nextViewport of [{ width: 930, height: 740 }, { width: 1590, height: 1050 }]) {
    viewport = nextViewport;
    act(() => measure?.());
    expect(guide.getAttribute('style')).toBe(originalStyle);
    expect(screen.getByText('@subject')).toBeTruthy();
  }
});


const resizeLabel = formatMessage('en', 'boundingBoxes.resizeLayout');
const moveLabel = formatMessage('en', 'boundingBoxes.moveLayout');

const renderResizableGuide = ({ scale = 1, canDraw = true, maxWidth = 800, frameY = 200, footerTop }: {
  scale?: number; canDraw?: boolean; maxWidth?: number; frameY?: number; footerTop?: number;
} = {}) => {
  const container = document.createElement('div');
  Object.defineProperties(container, { clientWidth: { value: 1200 }, clientHeight: { value: 800 } });
  const onChangeFrame = vi.fn();
  const onMoveFrame = vi.fn();
  const onChangeBounds = vi.fn();
  const onOuterKeyDown = vi.fn();
  const region = { label: 'subject', description: 'An owl', box: { xMin: 0.1, yMin: 0.2, xMax: 0.4, yMax: 0.7 } };
  const footer = document.createElement('footer');
  if (footerTop !== undefined) vi.spyOn(footer, 'getBoundingClientRect').mockReturnValue({ ...footer.getBoundingClientRect(), top: footerTop });
  const containerRef = { current: container };
  const promptFooterRef = { current: footerTop === undefined ? null : footer };
  const guide = (regions: FluxImageBoundingBox[]) => <div onKeyDown={onOuterKeyDown}>
    <BoundingBoxesGuide
      containerRef={containerRef} promptFooterRef={promptFooterRef} scale={scale} pan={{ x: 25, y: 15 }}
      ratio={2} ratioLabel="2:1" maxWidth={maxWidth}
      images={[]} notes={[]} promptAreas={[]} isToolActive={canDraw} canDraw={canDraw}
      regions={regions} frame={{ x: 100, y: frameY, width: 400, height: 200 }}
      onChangeFrame={onChangeFrame} onMoveFrame={onMoveFrame} onChangeBounds={onChangeBounds}
      onSave={vi.fn()} onDelete={vi.fn()} onDeleteLayout={vi.fn()}
    />
  </div>;
  const { rerender } = render(guide([region]));
  return { onChangeFrame, onMoveFrame, onChangeBounds, onOuterKeyDown, removeRegion: () => rerender(guide([])), restoreRegion: () => rerender(guide([region])) };
};

const preparePointer = (label = resizeLabel) => {
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    readonly pointerId: number;
    readonly isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.isPrimary = init.isPrimary ?? true;
    }
  });
  const handle = screen.getByRole('button', { name: label });
  const captures = new Set<number>();
  const setPointerCapture = vi.fn((pointerId: number) => { captures.add(pointerId); });
  Object.assign(handle, {
    setPointerCapture,
    hasPointerCapture: (pointerId: number) => captures.has(pointerId),
    releasePointerCapture: (pointerId: number) => { captures.delete(pointerId); },
  });
  return { handle, setPointerCapture };
};

it('previews a fixed-anchor resize at canvas scale and commits it once on release', () => {
  const { onChangeFrame, onChangeBounds } = renderResizableGuide({ scale: 0.5 });
  const { handle, setPointerCapture } = preparePointer();
  const guide = screen.getByRole('group', { name: /Bounding box guide/ });
  const originalRegion = screen.getByText('@subject').parentElement?.getAttribute('style');
  fireEvent.pointerDown(handle, { clientX: 300, clientY: 200, pointerId: 7, button: 0 });
  expect(setPointerCapture).toHaveBeenCalledWith(7);
  fireEvent.pointerMove(handle, { clientX: 340, clientY: 220, pointerId: 7 });
  expect(guide.style.width).toBe('240px');
  expect(guide.style.height).toBe('120px');
  expect(guide.style.left).toBe('75px');
  expect(guide.style.top).toBe('115px');
  expect(screen.getByText('@subject').parentElement?.getAttribute('style')).toBe(originalRegion);
  expect(onChangeFrame).not.toHaveBeenCalled();
  expect(onChangeBounds).not.toHaveBeenCalled();
  fireEvent.pointerUp(handle, { clientX: 340, clientY: 220, pointerId: 7 });
  fireEvent.lostPointerCapture(handle, { pointerId: 7 });
  expect(onChangeFrame).toHaveBeenCalledExactlyOnceWith({ x: 100, y: 200, width: 480 });
});

it.each(['pointerCancel', 'lostPointerCapture'])('discards the local layout preview after %s', eventName => {
  const { onChangeFrame } = renderResizableGuide();
  const { handle } = preparePointer();
  const guide = screen.getByRole('group', { name: /Bounding box guide/ });
  fireEvent.pointerDown(handle, { clientX: 300, clientY: 200, pointerId: 7, button: 0 });
  fireEvent.pointerMove(handle, { clientX: 380, clientY: 240, pointerId: 7 });
  expect(guide.style.width).toBe('480px');
  if (eventName === 'pointerCancel') fireEvent.pointerCancel(handle, { pointerId: 7 });
  else fireEvent.lostPointerCapture(handle, { pointerId: 7 });
  expect(guide.style.width).toBe('400px');
  expect(onChangeFrame).not.toHaveBeenCalled();
});

it('supports proportional keyboard resizing and stops canvas keyboard shortcuts', () => {
  const { onChangeFrame, onOuterKeyDown } = renderResizableGuide({ maxWidth: 416 });
  const handle = screen.getByRole('button', { name: resizeLabel });
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  fireEvent.keyDown(handle, { key: 'ArrowDown', shiftKey: true });
  fireEvent.keyDown(handle, { key: 'ArrowLeft' });
  fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
  expect(onChangeFrame.mock.calls.map(([anchor]) => anchor)).toEqual([
    { x: 100, y: 200, width: 408 }, { x: 100, y: 200, width: 416 },
    { x: 100, y: 200, width: 392 }, { x: 100, y: 200, width: 368 },
  ]);
  expect(onOuterKeyDown).not.toHaveBeenCalled();
});

it('hides layout transform controls when drawing controls are inactive', () => {
  renderResizableGuide({ canDraw: false });
  expect(screen.queryByRole('button', { name: resizeLabel })).toBeNull();
  expect(screen.queryByRole('button', { name: moveLabel })).toBeNull();
  expect(screen.getByText('2:1')).toBeTruthy();
});

it('hides layout transform controls while a region editor is open', () => {
  renderResizableGuide();
  fireEvent.click(screen.getByRole('button', { name: /Edit.*subject/i }));
  expect(screen.queryByRole('button', { name: resizeLabel })).toBeNull();
  expect(screen.queryByRole('button', { name: moveLabel })).toBeNull();
  expect(screen.getByText('2:1')).toBeTruthy();
});

it('clears the editor when history removes its box and keeps it closed when the box returns', () => {
  const { removeRegion, restoreRegion } = renderResizableGuide();
  const editRegion = () => screen.getByRole('button', { name: /Edit.*subject/i });
  fireEvent.click(editRegion());
  expect(screen.getByRole('form')).toBeTruthy();
  removeRegion();
  expect(screen.queryByRole('form')).toBeNull();
  expect(screen.getByRole('button', { name: resizeLabel })).toBeTruthy();
  restoreRegion();
  expect(screen.queryByRole('form')).toBeNull();
  expect(editRegion().hasAttribute('disabled')).toBe(false);
});

it('keeps a bottom region editor above the measured prompt footer', () => {
  renderResizableGuide({ frameY: 450, footerTop: 500 });
  fireEvent.click(screen.getByRole('button', { name: /Edit.*subject/i }));
  const form = screen.getByRole('form');
  expect(parseFloat(form.style.top) + parseFloat(form.style.maxHeight)).toBe(492);
});

it('keeps Delete and Backspace on bounding-box controls out of canvas shortcuts', () => {
  const { onOuterKeyDown } = renderResizableGuide();
  const handle = screen.getByRole('button', { name: /Move.*subject/i });
  expect(fireEvent.keyDown(handle, { key: 'Delete' })).toBe(false);
  expect(fireEvent.keyDown(handle, { key: 'Backspace' })).toBe(false);
  expect(onOuterKeyDown).not.toHaveBeenCalled();
});

it('moves the whole layout at canvas scale while preserving its size and region fractions', () => {
  const { onChangeFrame, onMoveFrame, onChangeBounds } = renderResizableGuide({ scale: 0.5 });
  const { handle, setPointerCapture } = preparePointer(moveLabel);
  const guide = screen.getByRole('group', { name: /Bounding box guide/ });
  const originalRegion = screen.getByText('@subject').parentElement?.getAttribute('style');
  fireEvent.pointerDown(handle, { clientX: 50, clientY: 80, pointerId: 7, button: 0 });
  expect(setPointerCapture).toHaveBeenCalledWith(7);
  fireEvent.pointerMove(handle, { clientX: 90, clientY: 50, pointerId: 8 });
  expect(guide.style.left).toBe('75px');
  expect(guide.style.top).toBe('115px');
  fireEvent.pointerMove(handle, { clientX: 90, clientY: 50, pointerId: 7 });
  expect(guide.style.left).toBe('115px');
  expect(guide.style.top).toBe('85px');
  expect(guide.style.width).toBe('200px');
  expect(guide.style.height).toBe('100px');
  expect(screen.getByText('@subject').parentElement?.getAttribute('style')).toBe(originalRegion);
  expect(onMoveFrame).not.toHaveBeenCalled();
  fireEvent.pointerUp(handle, { clientX: 90, clientY: 50, pointerId: 7 });
  fireEvent.lostPointerCapture(handle, { pointerId: 7 });
  fireEvent.pointerUp(handle, { clientX: 90, clientY: 50, pointerId: 7 });
  expect(onMoveFrame).toHaveBeenCalledExactlyOnceWith({ x: 180, y: 140 });
  expect(onChangeFrame).not.toHaveBeenCalled();
  expect(onChangeBounds).not.toHaveBeenCalled();
});

it.each(['pointerCancel', 'lostPointerCapture'])('discards a layout move after %s', eventName => {
  const { onChangeFrame, onMoveFrame, onChangeBounds } = renderResizableGuide();
  const { handle } = preparePointer(moveLabel);
  const guide = screen.getByRole('group', { name: /Bounding box guide/ });
  fireEvent.pointerDown(handle, { clientX: 50, clientY: 80, pointerId: 7, button: 0 });
  fireEvent.pointerMove(handle, { clientX: 90, clientY: 50, pointerId: 7 });
  expect(guide.style.left).toBe('165px');
  expect(guide.style.top).toBe('185px');
  if (eventName === 'pointerCancel') fireEvent.pointerCancel(handle, { pointerId: 7 });
  else fireEvent.lostPointerCapture(handle, { pointerId: 7 });
  expect(guide.style.left).toBe('125px');
  expect(guide.style.top).toBe('215px');
  expect(onMoveFrame).not.toHaveBeenCalled();
  expect(onChangeFrame).not.toHaveBeenCalled();
  expect(onChangeBounds).not.toHaveBeenCalled();
});

it('moves with arrow keys and larger shift steps without triggering canvas shortcuts', () => {
  const { onChangeFrame, onMoveFrame, onChangeBounds, onOuterKeyDown } = renderResizableGuide();
  const handle = screen.getByRole('button', { name: moveLabel });
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  fireEvent.keyDown(handle, { key: 'ArrowDown', shiftKey: true });
  fireEvent.keyDown(handle, { key: 'ArrowLeft' });
  fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
  expect(onMoveFrame.mock.calls.map(([position]) => position)).toEqual([
    { x: 108, y: 200 }, { x: 100, y: 232 }, { x: 92, y: 200 }, { x: 100, y: 168 },
  ]);
  expect(onChangeFrame).not.toHaveBeenCalled();
  expect(onChangeBounds).not.toHaveBeenCalled();
  expect(onOuterKeyDown).not.toHaveBeenCalled();
});
