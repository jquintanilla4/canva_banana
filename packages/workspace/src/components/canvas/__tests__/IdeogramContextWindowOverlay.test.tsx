import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../../localization/LocaleProvider';
import type { CanvasImage } from '../../../types';
import { IdeogramContextWindowOverlay } from '../IdeogramContextWindowOverlay';

const baseImage = {
  id: 'img-1',
  mediaType: 'image',
  x: 0,
  y: 0,
  width: 500,
  height: 500,
  rotation: 0,
  naturalWidth: 1000,
  naturalHeight: 1000,
  element: document.createElement('img'),
  file: new File(['img'], 'img.png', { type: 'image/png' }),
} as CanvasImage;

describe('IdeogramContextWindowOverlay', () => {
  afterEach(cleanup);
  it('renders box dimensions, supports drag and resize, and triggers reset', () => {
    const onChange = vi.fn();
    const onReset = vi.fn();
    render(
      <LocaleProvider standalone hasDesktopBridge={false}>
        <IdeogramContextWindowOverlay
          image={baseImage}
          box={{ xMin: 200, yMin: 200, xMax: 700, yMax: 700 }}
          scale={1}
          pan={{ x: 0, y: 0 }}
          interactive
          onChange={onChange}
          onReset={onReset}
        />
      </LocaleProvider>,
    );

    expect(screen.getByText('500×500')).toBeTruthy();

    const box = screen.getByTestId('ideogram-context-window-box');
    fireEvent.pointerDown(box, { button: 0, pointerId: 1, clientX: 250, clientY: 250 });
    fireEvent.pointerMove(box, { pointerId: 1, clientX: 300, clientY: 275 });
    fireEvent.pointerUp(box, { pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith({ xMin: 300, yMin: 250, xMax: 800, yMax: 750 });

    const seHandle = screen.getByTestId('ideogram-context-handle-se');
    fireEvent.pointerDown(seHandle, { button: 0, pointerId: 2, clientX: 350, clientY: 350 });
    fireEvent.pointerMove(seHandle, { pointerId: 2, clientX: 400, clientY: 400 });
    fireEvent.pointerUp(seHandle, { pointerId: 2 });
    expect(onChange).toHaveBeenLastCalledWith({ xMin: 200, yMin: 200, xMax: 800, yMax: 800 });

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('hides resize handles and reset button when non-interactive during Annotate mode', () => {
    render(
      <LocaleProvider standalone hasDesktopBridge={false}>
        <IdeogramContextWindowOverlay
          image={baseImage}
          box={{ xMin: 200, yMin: 200, xMax: 700, yMax: 700 }}
          scale={1}
          pan={{ x: 0, y: 0 }}
          interactive={false}
          onChange={vi.fn()}
          onReset={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(screen.queryByTestId('ideogram-context-handle-se')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  it('uses radian rotation and keeps opposite edges anchored when clamping single-edge resizes', () => {
    const onChange = vi.fn();
    const wideImage = {
      ...baseImage,
      width: 1000,
      height: 1000,
      naturalWidth: 4000,
      naturalHeight: 4000,
      rotation: Math.PI / 2,
    } as CanvasImage;
    render(
      <LocaleProvider standalone hasDesktopBridge={false}>
        <IdeogramContextWindowOverlay
          image={wideImage}
          box={{ xMin: 100, yMin: 100, xMax: 1636, yMax: 356 }}
          scale={1}
          pan={{ x: 0, y: 0 }}
          interactive
          onChange={onChange}
          onReset={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(screen.getByTestId('ideogram-context-window-overlay').style.transform).toMatch(/^rotate\(1\.570\d*rad\)$/);
    const eHandle = screen.getByTestId('ideogram-context-handle-e');
    expect(eHandle.getAttribute('aria-label')).toContain('E');
    fireEvent.pointerDown(eHandle, { button: 0, pointerId: 3, clientX: 500, clientY: 500 });
    fireEvent.pointerMove(eHandle, { pointerId: 3, clientX: 500, clientY: 600 });
    fireEvent.pointerUp(eHandle, { pointerId: 3 });
    expect(onChange).toHaveBeenLastCalledWith({ xMin: 100, yMin: 100, xMax: 1636, yMax: 356 });
  });
});
