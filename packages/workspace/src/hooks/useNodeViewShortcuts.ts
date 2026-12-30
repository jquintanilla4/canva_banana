import type { KeyboardEvent } from 'react';

type NodeViewShortcuts = {
  onAdd: () => void;
  onSelectAll: () => void;
  onConnect: (nodeId: string, anchor: HTMLElement) => void;
  onDisconnect: (nodeId: string, anchor: HTMLElement) => void;
  onEnter: (nodeId: string) => void;
  onRename: (nodeId: string) => void;
  onDelete: () => void;
  onEscape: () => void;
  onGroup: () => void;
  onUngroup: (nodeId: string) => void;
  onBypass: (focusedNodeId?: string) => void;
  getNodeInUse: () => string | undefined;
};

const isTextEntry = (target: HTMLElement): boolean => (
  target.closest('textarea, [contenteditable="true"], input:not([type="range"]):not([type="checkbox"])') !== null
);

export const isBypassShortcut = ({ key, metaKey, ctrlKey, altKey, shiftKey }: KeyboardEvent<HTMLElement>): boolean => (
  (metaKey || ctrlKey) && !altKey && !shiftKey && key.toLowerCase() === 'b'
);

const getNodeElement = (root: HTMLElement, nodeId: string): HTMLElement | null => (
  root.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`)
);

const keepFocus = (node: HTMLElement): void => {
  node.focus({ preventScroll: true });
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) node.focus({ preventScroll: true });
  });
};

export function useNodeViewShortcuts({ onAdd, onSelectAll, onConnect, onDisconnect, onEnter, onRename, onDelete, onEscape, onGroup, onUngroup, onBypass, getNodeInUse }: NodeViewShortcuts) {
  return (event: KeyboardEvent<HTMLElement>): void => {
    const { target, currentTarget, key } = event;
    if (!(target instanceof HTMLElement) || !currentTarget.contains(target) || event.nativeEvent.isComposing) return;
    const focusedNode = target.closest<HTMLElement>('.react-flow__node');
    const isInsideNode = focusedNode !== null && focusedNode !== target;
    if (key === 'Escape') {
      if (focusedNode) keepFocus(focusedNode);
      if (!isInsideNode) onEscape();
      return;
    }
    if (key === ' ' && focusedNode && !isInsideNode) {
      keepFocus(focusedNode);
      return;
    }
    if (!isTextEntry(target) && (event.metaKey || event.ctrlKey) && !event.altKey && key.toLowerCase() === 'g') {
      event.preventDefault();
      event.stopPropagation();
      const nodeId = focusedNode?.dataset.id ?? getNodeInUse();
      if (!event.shiftKey) onGroup();
      else if (nodeId) onUngroup(nodeId);
      return;
    }
    if (!isTextEntry(target) && isBypassShortcut(event)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) onBypass(focusedNode?.dataset.id);
      return;
    }
    if (!isTextEntry(target) && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && key.toLowerCase() === 'a') {
      event.preventDefault();
      event.stopPropagation();
      onSelectAll();
      return;
    }
    if (isTextEntry(target) || event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === 'Delete' || key === 'Backspace') {
      if (!isInsideNode) onDelete();
      return;
    }
    if (key === 'Enter') {
      const nodeId = focusedNode?.dataset.id;
      if (!nodeId || isInsideNode) return;
      event.preventDefault();
      event.stopPropagation();
      onEnter(nodeId);
      return;
    }
    if (key === 'F2') {
      const nodeId = focusedNode?.dataset.id ?? getNodeInUse();
      if (!nodeId) return;
      event.preventDefault();
      event.stopPropagation();
      onRename(nodeId);
      return;
    }
    const letter = key.toLowerCase();
    if (letter === 'a') {
      event.preventDefault();
      event.stopPropagation();
      onAdd();
      return;
    }
    const nodeId = focusedNode?.dataset.id ?? getNodeInUse();
    const anchor = nodeId ? getNodeElement(currentTarget, nodeId) : null;
    if (letter !== 'c' || !nodeId || !anchor) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.shiftKey) onDisconnect(nodeId, anchor);
    else onConnect(nodeId, anchor);
  };
}
