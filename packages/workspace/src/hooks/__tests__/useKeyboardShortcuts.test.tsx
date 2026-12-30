import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Tool } from '../../types';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';

describe('useKeyboardShortcuts', () => {
  it('keeps presentation mode shortcut global but not from a text input', () => {
    const onTogglePresentationMode = vi.fn();
    const onGenerate = vi.fn();
    const onToolChange = vi.fn();
    const requestZoomIn = vi.fn();
    const requestZoomOut = vi.fn();

    renderHook(() => useKeyboardShortcuts({
      onGenerate,
      appMode: 'CANVAS',
      onToolChange,
      requestZoomIn,
      requestZoomOut,
      onTogglePresentationMode,
    }));

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, shiftKey: true, bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'P', metaKey: true, shiftKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, shiftKey: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'P', metaKey: true, shiftKey: true }));
    });

    expect(onTogglePresentationMode).toHaveBeenCalledTimes(2);

    input.remove();
  });

  it('keeps shortcuts working after a slider was used', () => {
    const onDelete = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onGenerate: vi.fn(), appMode: 'CANVAS', onToolChange: vi.fn(), requestZoomIn: vi.fn(), requestZoomOut: vi.fn(), onDelete }));
    const press = (type: string) => {
      const input = document.createElement('input');
      input.type = type;
      document.body.appendChild(input);
      act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })); });
      input.remove();
    };
    press('text');
    expect(onDelete).not.toHaveBeenCalled();
    press('range');
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('suppresses edit shortcuts but keeps zoom shortcuts in presentation mode', () => {
    const onGenerate = vi.fn();
    const onToolChange = vi.fn();
    const requestZoomIn = vi.fn();
    const requestZoomOut = vi.fn();
    const onZoomToFit = vi.fn();
    const onZoomToSelection = vi.fn();
    const onDelete = vi.fn();
    const onRecordToggle = vi.fn();
    const onAdjustStrokeSize = vi.fn();

    renderHook(() => useKeyboardShortcuts({
      onGenerate,
      appMode: 'CANVAS',
      onToolChange,
      requestZoomIn,
      requestZoomOut,
      onZoomToFit,
      onZoomToSelection,
      onDelete,
      onRecordToggle,
      onAdjustStrokeSize,
      isPresentationMode: true,
    }));

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '[' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '-' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '=' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '.' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ',' }));
    });

    expect(onGenerate).not.toHaveBeenCalled();
    expect(onToolChange).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(onRecordToggle).not.toHaveBeenCalled();
    expect(onAdjustStrokeSize).not.toHaveBeenCalled();
    expect(requestZoomOut).toHaveBeenCalledTimes(1);
    expect(requestZoomIn).toHaveBeenCalledTimes(1);
    expect(onZoomToFit).toHaveBeenCalledTimes(1);
    expect(onZoomToSelection).toHaveBeenCalledTimes(1);
  });

  it('runs the selected node instead of the prompt bar while the node pane is in use', () => {
    const onGenerate = vi.fn();
    const onRunNode = vi.fn();
    const onDelete = vi.fn();
    const args = { onGenerate, onRunNode, onDelete, appMode: 'CANVAS' as const, onToolChange: vi.fn(), requestZoomIn: vi.fn(), requestZoomOut: vi.fn() };
    const { rerender } = renderHook(({ isNodePaneActive }: { isNodePaneActive: boolean }) => useKeyboardShortcuts({ ...args, isNodePaneActive }), { initialProps: { isNodePaneActive: true } });
    const press = (init: KeyboardEventInit) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', init)); });
    press({ key: 'Enter', metaKey: true });
    press({ key: 'Enter', ctrlKey: true });
    press({ key: 'Delete' });
    expect([onRunNode.mock.calls.length, onGenerate.mock.calls.length, onDelete.mock.calls.length]).toEqual([2, 0, 0]);
    rerender({ isNodePaneActive: false });
    press({ key: 'Enter', metaKey: true });
    press({ key: 'Delete' });
    expect([onRunNode.mock.calls.length, onGenerate.mock.calls.length, onDelete.mock.calls.length]).toEqual([2, 1, 1]);
  });

  it('triggers zoom to fit on "."', () => {
    const onZoomToFit = vi.fn();
    const onGenerate = vi.fn();
    const onToolChange = vi.fn();
    const requestZoomIn = vi.fn();
    const requestZoomOut = vi.fn();

    renderHook(() => useKeyboardShortcuts({
      onGenerate,
      appMode: 'CANVAS',
      onToolChange,
      requestZoomIn,
      requestZoomOut,
      onZoomToFit,
    }));

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '.' }));
    });

    expect(onZoomToFit).toHaveBeenCalledTimes(1);
  });

  it('adjusts stroke size on bracket shortcuts', () => {
    const onAdjustStrokeSize = vi.fn();
    const onGenerate = vi.fn();
    const onToolChange = vi.fn();
    const requestZoomIn = vi.fn();
    const requestZoomOut = vi.fn();

    renderHook(() => useKeyboardShortcuts({
      onGenerate,
      appMode: 'ANNOTATE',
      onToolChange,
      requestZoomIn,
      requestZoomOut,
      onAdjustStrokeSize,
    }));

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '[' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ']' }));
    });

    expect(onAdjustStrokeSize).toHaveBeenCalledTimes(2);
    expect(onAdjustStrokeSize).toHaveBeenNthCalledWith(1, -1);
    expect(onAdjustStrokeSize).toHaveBeenNthCalledWith(2, 1);
  });

  it('triggers undo/redo on shift shortcuts when canvas is focused', () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const onGenerate = vi.fn();
    const onToolChange = vi.fn();
    const requestZoomIn = vi.fn();
    const requestZoomOut = vi.fn();

    renderHook(() => useKeyboardShortcuts({
      onGenerate,
      appMode: 'CANVAS',
      onToolChange,
      requestZoomIn,
      requestZoomOut,
      onUndo,
      onRedo,
    }));

    const canvasRoot = document.createElement('div');
    canvasRoot.setAttribute('data-canvas-root', 'true');
    canvasRoot.tabIndex = 0;
    document.body.appendChild(canvasRoot);
    canvasRoot.focus();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Z', shiftKey: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Y', shiftKey: true }));
    });

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(1);

    canvasRoot.remove();
  });

  it('does not trigger undo when focus is outside the canvas', () => {
    const onUndo = vi.fn();
    const onGenerate = vi.fn();
    const onToolChange = vi.fn();
    const requestZoomIn = vi.fn();
    const requestZoomOut = vi.fn();

    renderHook(() => useKeyboardShortcuts({
      onGenerate,
      appMode: 'CANVAS',
      onToolChange,
      requestZoomIn,
      requestZoomOut,
      onUndo,
    }));

    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.focus();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Z', shiftKey: true }));
    });

    expect(onUndo).not.toHaveBeenCalled();

    textarea.remove();
  });

  it('leaves the G key free now that nodes replaced video prompt areas', () => {
    const onToolChange = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onGenerate: vi.fn(), appMode: 'CANVAS', onToolChange, requestZoomIn: vi.fn(), requestZoomOut: vi.fn() }));
    const press = new KeyboardEvent('keydown', { key: 'g', cancelable: true });
    act(() => { window.dispatchEvent(press); });
    expect(onToolChange).not.toHaveBeenCalled();
    expect(press.defaultPrevented).toBe(false);
  });

  describe('with the node view', () => {
    const setup = (isNodePaneActive: boolean, isPresentationMode = false) => {
      const handlers = {
        onGenerate: vi.fn(), onToolChange: vi.fn(), requestZoomIn: vi.fn(), requestZoomOut: vi.fn(), onZoomToFit: vi.fn(), onZoomToSelection: vi.fn(),
        onDelete: vi.fn(), onRecordToggle: vi.fn(), onAdjustStrokeSize: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn(), onViewModeChange: vi.fn(),
      };
      const { unmount } = renderHook(() => useKeyboardShortcuts({ ...handlers, appMode: 'ANNOTATE', isNodePaneActive, isPresentationMode }));
      return { handlers, unmount };
    };
    const press = (init: KeyboardEventInit, target: EventTarget = window) => act(() => {
      target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
    });
    const CANVAS_KEYS = ['v', 'f', 'h', 'n', 'b', 'e', '[', ']', 'Delete', 'Backspace'];

    it('keeps canvas tools, delete and stroke size for the canvas pane', () => {
      const nodes = setup(true);
      CANVAS_KEYS.forEach(key => press({ key }));
      press({ key: 'Enter', metaKey: true });
      expect(nodes.handlers.onToolChange).not.toHaveBeenCalled();
      expect(nodes.handlers.onDelete).not.toHaveBeenCalled();
      expect(nodes.handlers.onAdjustStrokeSize).not.toHaveBeenCalled();
      expect(nodes.handlers.onGenerate).not.toHaveBeenCalled();
      nodes.unmount();

      const canvas = setup(false);
      CANVAS_KEYS.forEach(key => press({ key }));
      press({ key: 'Enter', metaKey: true });
      expect(canvas.handlers.onToolChange).toHaveBeenCalledTimes(6);
      expect(canvas.handlers.onDelete).toHaveBeenCalledTimes(2);
      expect(canvas.handlers.onAdjustStrokeSize).toHaveBeenCalledTimes(2);
      expect(canvas.handlers.onGenerate).toHaveBeenCalledOnce();
    });

    it('passes zoom and recording keys through once from the node pane', () => {
      const { handlers } = setup(true);
      ['+', '-', '.', ',', 'm'].forEach(key => press({ key }));
      [handlers.requestZoomIn, handlers.requestZoomOut, handlers.onZoomToFit, handlers.onZoomToSelection, handlers.onRecordToggle]
        .forEach(handler => expect(handler).toHaveBeenCalledOnce());
    });

    it('undoes and redoes while the node view has focus', () => {
      const { handlers } = setup(true);
      const root = document.createElement('div');
      root.tabIndex = -1;
      root.dataset.nodeViewRoot = 'true';
      document.body.append(root);
      press({ key: 'Z', shiftKey: true });
      expect(handlers.onUndo).not.toHaveBeenCalled();
      root.focus();
      press({ key: 'Z', shiftKey: true }, root);
      press({ key: 'Y', shiftKey: true }, root);
      expect(handlers.onUndo).toHaveBeenCalledOnce();
      expect(handlers.onRedo).toHaveBeenCalledOnce();
      root.remove();
    });

    it.each([
      { platform: 'MacIntel', modifiers: { metaKey: true, altKey: true }, others: [{ metaKey: true, shiftKey: true }, { ctrlKey: true, shiftKey: true }, { altKey: true }] },
      { platform: 'Win32', modifiers: { ctrlKey: true, shiftKey: true }, others: [{ ctrlKey: true, altKey: true }, { ctrlKey: true }, { metaKey: true, shiftKey: true }] },
    ])('switches views on any keyboard layout, also from a text box, on $platform', ({ platform, modifiers, others }) => {
      vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
      const { handlers, unmount } = setup(false);
      press({ key: '¡', code: 'Digit1', ...modifiers });
      press({ key: '"', code: 'Digit2', ...modifiers });
      others.forEach(other => press({ key: '3', code: 'Digit3', ...other }));
      const input = document.createElement('input');
      document.body.append(input);
      press({ key: '#', code: 'Digit3', ...modifiers }, input);
      input.remove();
      expect(handlers.onViewModeChange.mock.calls).toEqual([['canvas'], ['split'], ['nodes']]);
      unmount();

      const presenting = setup(false, true);
      press({ key: '#', code: 'Digit3', ...modifiers });
      expect(presenting.handlers.onViewModeChange).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    });

    it('submits the prompt bar when the node pane has nothing to run', () => {
      const onRunNode = vi.fn(() => false);
      const onGenerate = vi.fn();
      renderHook(() => useKeyboardShortcuts({ onGenerate, appMode: 'CANVAS', onToolChange: vi.fn(), requestZoomIn: vi.fn(), requestZoomOut: vi.fn(), isNodePaneActive: true, onRunNode }));
      press({ key: 'Enter', metaKey: true });
      expect(onGenerate).toHaveBeenCalledOnce();
      onRunNode.mockReturnValue(true);
      press({ key: 'Enter', metaKey: true });
      expect(onGenerate).toHaveBeenCalledOnce();
    });

    it('listens once and always uses the latest handlers', () => {
      const listen = vi.spyOn(window, 'addEventListener');
      const base = { appMode: 'CANVAS', onToolChange: vi.fn(), requestZoomIn: vi.fn(), requestZoomOut: vi.fn() } as const;
      const onGenerate = vi.fn();
      const { rerender } = renderHook(({ generate }) => useKeyboardShortcuts({ ...base, onGenerate: generate }), { initialProps: { generate: vi.fn() } });
      rerender({ generate: onGenerate });
      press({ key: 'Enter', ctrlKey: true });
      expect(onGenerate).toHaveBeenCalledOnce();
      expect(listen.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
      listen.mockRestore();
    });
  });

  it('picks the brush with B alone, not with the bypass shortcut', () => {
    const onToolChange = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onGenerate: vi.fn(), appMode: 'ANNOTATE', onToolChange, requestZoomIn: vi.fn(), requestZoomOut: vi.fn() }));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }));
    });
    expect(onToolChange).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true })); });
    expect(onToolChange).toHaveBeenCalledWith(Tool.BRUSH);
  });
});
