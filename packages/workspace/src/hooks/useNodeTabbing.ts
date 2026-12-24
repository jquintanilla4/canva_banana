import { useCallback, useRef, type KeyboardEvent } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { FlowEdge, FlowNode } from '../services/nodeGraph/flowElements';

const MAX_FOCUS_ATTEMPTS = 30;

type NodeTabbingArgs = {
  nodes: readonly FlowNode[];
  getNodeElement: (nodeId: string) => HTMLElement | null;
  isMostlyHidden: (node: FlowNode) => boolean;
  onPan: () => void;
};

export function useNodeTabbing({ nodes, getNodeElement, isMostlyHidden, onPan }: NodeTabbingArgs): (event: KeyboardEvent<HTMLElement>) => void {
  const { getZoom, setCenter } = useReactFlow<FlowNode, FlowEdge>();
  const wantedId = useRef<string | null>(null);
  return useCallback(event => {
    const { target } = event;
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!(target instanceof HTMLElement) || !target.classList.contains('react-flow__node')) return;
    const index = nodes.findIndex(({ id }) => id === target.dataset.id);
    const next = index < 0 ? undefined : nodes[index + (event.shiftKey ? -1 : 1)];
    if (!next) return;
    event.preventDefault();
    wantedId.current = next.id;
    const focus = (attempt: number) => {
      if (wantedId.current !== next.id) return;
      const element = getNodeElement(next.id);
      if (element) element.focus({ preventScroll: true });
      else if (attempt < MAX_FOCUS_ATTEMPTS) requestAnimationFrame(() => focus(attempt + 1));
    };
    if (!getNodeElement(next.id) || isMostlyHidden(next)) {
      const { position: { x, y }, width = 0, height = 0 } = next;
      onPan();
      void setCenter(x + width / 2, y + height / 2, { zoom: getZoom() });
    }
    focus(0);
  }, [getNodeElement, getZoom, isMostlyHidden, nodes, onPan, setCenter]);
}
