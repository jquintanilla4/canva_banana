import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { item } from '../../../services/nodeGraph/__tests__/fixtures';
import { createValueStore } from '../../../utils/valueStore';
import type { CanvasViewApi, CanvasViewState } from '../../Canvas';
import { CanvasMap } from '../CanvasMap';

const openMap = () => {
  const centerOn = vi.fn();
  const props = {
    images: [{ ...item('a'), x: 0, y: 0, width: 400, height: 300 }, { ...item('b', { mediaType: 'video' }), x: 2000, y: 900, width: 400, height: 300 }],
    notes: [{ id: 'pinned', text: 'Here', createdAt: 1, anchor: { x: 50, y: 60 } }, { id: 'loose', text: 'No place', createdAt: 2 }],
    viewStore: createValueStore<CanvasViewState | null>({ scale: 1, pan: { x: 0, y: 0 }, width: 800, height: 600 }),
    viewApiRef: { current: { centerOn } as unknown as CanvasViewApi },
  };
  return { ...render(<CanvasMap {...props} map="open" />), props, centerOn };
};

describe('CanvasMap', () => {
  afterEach(cleanup);

  it('draws every item, every pinned note and the area on screen', () => {
    const { container } = openMap();
    expect(screen.getByRole('img', { name: 'Map of the canvas' })).toBeTruthy();
    expect([...container.querySelectorAll('[data-map-item]')].map(element => element.getAttribute('data-map-item'))).toEqual(['a', 'b']);
    expect(container.querySelectorAll('[data-map-pin]')).toHaveLength(1);
    expect(screen.getByTestId('map-visible-area').getAttribute('width')).toBe('800');
  });

  it('centers the clicked place and moves by the dragged distance', () => {
    const { centerOn } = openMap();
    const map = screen.getByRole('img', { name: 'Map of the canvas' });
    const [x, y, width] = (map.getAttribute('viewBox') ?? '').split(' ').map(Number);
    fireEvent.pointerDown(map, { pointerId: 1, button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerUp(map, { pointerId: 1, clientX: 0, clientY: 0 });
    expect(centerOn).toHaveBeenLastCalledWith({ x, y }, false);
    fireEvent.pointerDown(map, { pointerId: 1, button: 0, clientX: 100, clientY: 50 });
    fireEvent.pointerMove(map, { pointerId: 1, clientX: 119, clientY: 50 });
    fireEvent.pointerUp(map, { pointerId: 1, clientX: 119, clientY: 50 });
    expect(centerOn).toHaveBeenCalledTimes(2);
    const [center, isDragging] = centerOn.mock.lastCall ?? [];
    expect([center.x, center.y, isDragging]).toEqual([expect.closeTo(400 + 19 * (width / 190)), 300, true]);
  });

  it('has no button of its own and leaves nothing behind while off', () => {
    const { rerender, container, props } = openMap();
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<CanvasMap {...props} map="off" />);
    expect(container.childElementCount).toBe(0);
  });
});
