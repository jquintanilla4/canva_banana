import { cleanup, createEvent, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCanvasApi } from '../../test/nodeWorkspaceHarness';
import { useFilePaste } from '../useFilePaste';

const picture = new File(['x'], 'image.png', { type: 'image/png' });

const open = (options: { disabled?: boolean; isNodePaneActive?: boolean } = {}) => {
  const [addToNodes, addToCanvas] = [vi.fn(), vi.fn()];
  renderHook(() => useFilePaste({ disabled: false, isNodePaneActive: false, canvasViewApiRef: { current: createCanvasApi() }, addToNodes, addToCanvas, ...options }));
  const paste = (files: File[], target: Element = document.body) => {
    const event = createEvent.paste(target);
    Object.defineProperty(event, 'clipboardData', { value: { files } });
    fireEvent(target, event);
    return event;
  };
  return { addToNodes, addToCanvas, paste };
};

describe('pasting files', () => {
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
  });

  it('puts a picture in the middle of what the canvas shows', () => {
    const { addToCanvas, addToNodes, paste } = open();
    expect(paste([picture]).defaultPrevented).toBe(true);
    expect(addToCanvas).toHaveBeenCalledWith([picture], { x: 760, y: 540 });
    expect(addToNodes).not.toHaveBeenCalled();
  });

  it('goes to the nodes when they are in use', () => {
    const { addToCanvas, addToNodes, paste } = open({ isNodePaneActive: true });
    paste([picture]);
    expect(addToNodes).toHaveBeenCalledWith([picture]);
    expect(addToCanvas).not.toHaveBeenCalled();
  });

  it('leaves text, text boxes and a busy app alone', () => {
    const field = document.body.appendChild(document.createElement('textarea'));
    const { addToCanvas, paste } = open();
    expect(paste([]).defaultPrevented).toBe(false);
    expect(paste([picture], field).defaultPrevented).toBe(false);
    cleanup();
    const busy = open({ disabled: true });
    busy.paste([picture]);
    expect([addToCanvas.mock.calls.length, busy.addToCanvas.mock.calls.length]).toEqual([0, 0]);
  });
});
