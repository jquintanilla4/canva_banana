import { isWorkspaceEventTarget } from '../services/runtimeConfig';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { AppMode, Tool } from '../types';
import { findViewMode } from '../utils/viewModeShortcuts';
import type { WorkspaceMode } from '../utils/workspaceLayout';

type KeyboardShortcutsArgs = {
  disabled?: boolean;
  onGenerate: () => void;
  appMode: AppMode;
  onToolChange: (tool: Tool) => void;
  requestZoomIn: () => void;
  requestZoomOut: () => void;
  onZoomToFit?: () => void;
  onZoomToSelection?: () => void;
  onDelete?: () => void;
  onRecordToggle?: () => void;
  onAdjustStrokeSize?: (delta: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onTogglePresentationMode?: () => void;
  isPresentationMode?: boolean;
  isNodePaneActive?: boolean;
  onViewModeChange?: (mode: WorkspaceMode) => void;
  onRunNode?: () => boolean;
};

export function useKeyboardShortcuts(args: KeyboardShortcutsArgs) {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  useEffect(() => {
    // Guard against hijacking shortcuts while typing in inputs.
    const isTextInput = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el || !(el instanceof HTMLElement)) {
        return false;
      }
      if (el instanceof HTMLInputElement && el.type === 'range') return false;
      const tagName = el.tagName;
      return tagName === 'INPUT' || tagName === 'TEXTAREA' || el.isContentEditable || !!el.closest('input, textarea, [contenteditable="true"]');
    };

    const isViewFocused = (): boolean => {
      const activeElement = document.activeElement;
      if (!activeElement || !(activeElement instanceof HTMLElement)) {
        return false;
      }
      return Boolean(activeElement.closest('[data-canvas-root="true"], [data-node-view-root="true"]'));
    };

    const handleKeyboardShortcuts = (event: KeyboardEvent) => {
      const {
        disabled = false,
        onGenerate,
        appMode,
        onToolChange,
        requestZoomIn,
        requestZoomOut,
        onZoomToFit,
        onZoomToSelection,
        onDelete,
        onRecordToggle,
        onAdjustStrokeSize,
        onUndo,
        onRedo,
        onTogglePresentationMode,
        isPresentationMode = false,
        isNodePaneActive = false,
        onViewModeChange,
        onRunNode,
      } = latest.current;
      if (disabled || event.isComposing || event.keyCode === 229) return;
      if (!isWorkspaceEventTarget(event.target)) return;
      const focusedInTextInput = isTextInput(event.target);
      const key = event.key.toLowerCase();

      if (!focusedInTextInput && (event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey && key === 'p' && onTogglePresentationMode) {
        event.preventDefault();
        onTogglePresentationMode();
        return;
      }

      const viewMode = findViewMode(event);
      if (!isPresentationMode && viewMode && onViewModeChange) {
        event.preventDefault();
        onViewModeChange(viewMode);
        return;
      }

      const handleViewportZoomShortcut = (): boolean => {
        if (!event.metaKey && !event.ctrlKey && (key === '-' || key === '_')) {
          event.preventDefault();
          requestZoomOut();
          return true;
        }
        if (!event.metaKey && !event.ctrlKey && (key === '=' || key === '+')) {
          event.preventDefault();
          requestZoomIn();
          return true;
        }
        if (!event.metaKey && !event.ctrlKey && key === '.' && onZoomToFit) {
          event.preventDefault();
          onZoomToFit();
          return true;
        }
        if (!event.metaKey && !event.ctrlKey && key === ',' && onZoomToSelection) {
          event.preventDefault();
          onZoomToSelection();
          return true;
        }
        return false;
      };

      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        // Prompt/negative prompt inputs handle Cmd/Ctrl+Enter themselves; skip here to avoid double submissions.
        if (!focusedInTextInput && !isPresentationMode) {
          event.preventDefault();
          if (!isNodePaneActive || onRunNode?.() === false) onGenerate();
        }
        return;
      }

      if (focusedInTextInput) {
        return;
      }

      if (isPresentationMode) {
        handleViewportZoomShortcut();
        return;
      }

      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.shiftKey && isViewFocused()) {
        if (key === 'z' && onUndo) {
          event.preventDefault();
          onUndo();
          return;
        }
        if (key === 'y' && onRedo) {
          event.preventDefault();
          onRedo();
          return;
        }
      }
      if (key === 'm' && onRecordToggle) {
        event.preventDefault();
        onRecordToggle();
        return;
      }
      if (isNodePaneActive) {
        handleViewportZoomShortcut();
        return;
      }
      if ((key === 'delete' || key === 'backspace') && onDelete) {
        event.preventDefault();
        onDelete();
        return;
      }
      if (key === 'v') {
        onToolChange(Tool.SELECTION);
        return;
      }
      if (key === 'f') {
        onToolChange(Tool.FREE_SELECTION);
        return;
      }
      if (key === 'h') {
        onToolChange(Tool.PAN);
        return;
      }
      if (key === 'n') {
        onToolChange(Tool.NOTE);
        return;
      }
      if (key === 'b') {
        if (appMode !== 'CANVAS') {
          onToolChange(Tool.BRUSH);
        }
        return;
      }
      if (key === 'e') {
        if (appMode !== 'CANVAS') {
          onToolChange(Tool.ERASE);
        }
        return;
      }
      const isDecreaseStrokeKey = key === '[' || event.code === 'BracketLeft';
      const isIncreaseStrokeKey = key === ']' || event.code === 'BracketRight';
      if (!event.metaKey && !event.ctrlKey && !event.altKey && onAdjustStrokeSize && (isDecreaseStrokeKey || isIncreaseStrokeKey)) {
        event.preventDefault();
        onAdjustStrokeSize(isDecreaseStrokeKey ? -1 : 1);
        return;
      }
      handleViewportZoomShortcut();
    };

    window.addEventListener('keydown', handleKeyboardShortcuts);
    return () => {
      window.removeEventListener('keydown', handleKeyboardShortcuts);
    };
  }, []);
}
