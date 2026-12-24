import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NodeChangeset } from '@xyflow/react';
import { placeEdges, placeNodes, type FlowEdge, type FlowNode } from '../services/nodeGraph/flowElements';
import type { Point } from '../types';

const KEYBOARD_MOVE_DELAY_MS = 350;

type NodePlacementArgs = {
  nodes: readonly FlowNode[];
  edges: readonly FlowEdge[];
  selectedEdgeId: string | null;
  onMove: (positions: ReadonlyMap<string, Point>) => void;
  onDraggingChange: (isDragging: boolean) => void;
};

const NO_POSITIONS: ReadonlyMap<string, Point> = new Map();

export function useNodePlacement({ nodes, edges, selectedEdgeId, onMove, onDraggingChange }: NodePlacementArgs) {
  const [draggedPositions, setDraggedPositions] = useState(NO_POSITIONS);
  const pending = useRef<Map<string, Point>>(new Map());
  const keyboardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPointerDragging = useRef(false);
  const latest = useRef({ onMove, onDraggingChange });
  useLayoutEffect(() => { latest.current = { onMove, onDraggingChange }; });

  const settle = useCallback(() => {
    if (keyboardTimer.current !== null) clearTimeout(keyboardTimer.current);
    keyboardTimer.current = null;
    isPointerDragging.current = false;
    const positions = pending.current;
    pending.current = new Map();
    if (positions.size > 0) latest.current.onMove(positions);
    setDraggedPositions(NO_POSITIONS);
    latest.current.onDraggingChange(false);
  }, []);

  useEffect(() => () => {
    if (keyboardTimer.current !== null) clearTimeout(keyboardTimer.current);
    latest.current.onDraggingChange(false);
  }, []);

  const moveNodes = useCallback((positions: ReadonlyMap<string, Point>) => {
    if (positions.size === 0) return;
    positions.forEach(({ x, y }, id) => pending.current.set(id, { x: Math.round(x), y: Math.round(y) }));
    setDraggedPositions(new Map(pending.current));
    if (isPointerDragging.current) return;
    if (keyboardTimer.current !== null) clearTimeout(keyboardTimer.current);
    keyboardTimer.current = setTimeout(settle, KEYBOARD_MOVE_DELAY_MS);
  }, [settle]);

  const applyChanges = useCallback((changes: NodeChangeset<FlowNode>) => {
    moveNodes(new Map([...changes].flatMap(change => (change.type === 'position' && change.position ? [[change.id, change.position] as const] : []))));
  }, [moveNodes]);

  const startDragging = useCallback(() => {
    isPointerDragging.current = true;
    latest.current.onDraggingChange(true);
  }, []);

  const isDragging = useCallback(() => isPointerDragging.current, []);

  const placement = useMemo(
    () => ({ draggedPositions, selectedEdgeId }),
    [draggedPositions, selectedEdgeId],
  );
  return {
    nodes: useMemo(() => placeNodes(nodes, placement), [nodes, placement]),
    edges: useMemo(() => placeEdges(edges, placement), [edges, placement]),
    applyChanges,
    moveNodes,
    isDragging,
    startDragging,
    stopDragging: settle,
    settle,
  };
}
