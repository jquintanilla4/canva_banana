import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import { hasSameDrawnGeometry } from '../services/drawnGeometry';
import { deriveGraphView, type GraphView } from '../services/nodeGraph/deriveGraph';
import { buildFlowElements, highlightEdges, highlightNodes, type FlowEdge, type FlowNode } from '../services/nodeGraph/flowElements';
import { buildFlowIds, type FlowIds } from '../services/nodeGraph/flowIds';
import { getNodeItemIds, getUpstreamNodeIds } from '../services/nodeGraph/graphFocus';
import type { ModelOptionMapper } from '../services/nodeGraph/nodePresentation';
import type { NodeOpenState } from '../services/nodeGraph/nodeMetrics';
import { findStaleNodeIds } from '../services/nodeGraph/runSignature';
import type { NodeRunStates } from '../services/nodeGraph/runStore';
import { isTurnedItem } from '../services/nodeGraph/toolSettings';
import type { NodeGraphState } from '../services/nodeGraph/types';
import type { CanvasImage } from '../types';

type NodeGraphArgs = {
  enabled: boolean;
  images: CanvasImage[];
  nodeGraph: NodeGraphState;
  openState: NodeOpenState;
  canvasSelectedIds: readonly string[];
  focusItemId: string | undefined;
  runs: NodeRunStates;
  mapModels: ModelOptionMapper;
  t: Translate;
};

type NodeSelectionUpdate = readonly string[] | ((current: readonly string[]) => readonly string[]);

export type NodeGraphModel = {
  view: GraphView | null;
  images: CanvasImage[];
  ids: FlowIds;
  nodes: FlowNode[];
  edges: FlowEdge[];
  selectedFlowIds: readonly string[];
  selectedNodeIds: readonly string[];
  selectNodes: (next: NodeSelectionUpdate) => void;
  focusNodeIds: ReadonlySet<string> | null;
  outlinedItemIds: ReadonlySet<string>;
};

const NO_ITEMS: CanvasImage[] = [];
const NO_NODES: FlowNode[] = [];
const NO_EDGES: FlowEdge[] = [];
const NO_IDS: readonly string[] = [];
const NO_ID_SET: ReadonlySet<string> = new Set();
const NO_FLOW_IDS = buildFlowIds({ nodes: [] });

const hasSameGraphItems = (current: readonly CanvasImage[], next: readonly CanvasImage[]): boolean => (
  current === next || (current.length === next.length && current.every((item, index) => {
    const other = next[index];
    return item.id === other.id && item.metadata === other.metadata && item.file === other.file
      && item.element === other.element && item.addedAt === other.addedAt && item.isFavorite === other.isFavorite
      && item.videoDuration === other.videoDuration && item.audioDuration === other.audioDuration && isTurnedItem(item) === isTurnedItem(other);
  }))
);

const hasSameSentItems = (current: readonly CanvasImage[], next: readonly CanvasImage[]): boolean => (
  hasSameGraphItems(current, next) && current.every((item, index) => hasSameDrawnGeometry(item, next[index]))
);

const useSteadyList = <List extends readonly unknown[]>(wanted: List, isSame: (current: List, next: List) => boolean): List => {
  const [list, setList] = useState(wanted);
  if (isSame(list, wanted)) return list;
  setList(wanted);
  return wanted;
};

const hasSameIds = (current: readonly string[], next: readonly string[]): boolean => (
  current.length === next.length && current.every((id, index) => id === next[index])
);

export function useNodeGraph({ enabled, images, nodeGraph, openState, canvasSelectedIds, focusItemId, runs, mapModels, t }: NodeGraphArgs): NodeGraphModel {
  const wantedItems = enabled ? images : NO_ITEMS;
  const items = useSteadyList<CanvasImage[]>(wantedItems, hasSameGraphItems);
  const sentItems = useSteadyList<CanvasImage[]>(wantedItems, hasSameSentItems);
  const view = useMemo(() => (enabled ? deriveGraphView(items, nodeGraph, openState) : null), [enabled, items, nodeGraph, openState]);
  const ids = useMemo(() => (view ? buildFlowIds(view) : NO_FLOW_IDS), [view]);
  const elements = useMemo(() => (view ? buildFlowElements({
    view, itemsById: new Map(items.map(item => [item.id, item])), mapModels, t,
  }) : null), [items, mapModels, t, view]);

  const staleIds = useSteadyList(useMemo(() => (
    view ? [...findStaleNodeIds({ view, graph: nodeGraph, images: sentItems })].map(ids.toFlowId) : NO_IDS
  ), [ids, nodeGraph, sentItems, view]), hasSameIds);
  const staleNodeIds = useMemo<ReadonlySet<string>>(() => new Set(staleIds), [staleIds]);

  const [pickedNodeIds, setPickedNodeIds] = useState(NO_IDS);
  const latestIds = useRef(ids);
  useLayoutEffect(() => { latestIds.current = ids; });
  const selectNodes = useCallback((next: NodeSelectionUpdate) => {
    setPickedNodeIds(current => {
      const wanted = typeof next === 'function' ? next(current) : next;
      const { toFlowId, toNodeId } = latestIds.current;
      const flowIds = wanted.map(id => toFlowId(toNodeId(id) ?? id));
      return hasSameIds(current, flowIds) ? current : flowIds;
    });
  }, []);

  const selectedFlowIds = useMemo(() => {
    const live = pickedNodeIds.filter(id => ids.toNodeId(id) !== undefined);
    if (live.length === 0) return NO_IDS;
    return live.length === pickedNodeIds.length ? pickedNodeIds : live;
  }, [ids, pickedNodeIds]);
  const selectedNodeIds = useMemo(
    () => (selectedFlowIds.length === 0 ? NO_IDS : selectedFlowIds.map(id => ids.toNodeId(id) ?? id)),
    [ids, selectedFlowIds],
  );
  const outlinedItemIds = useMemo<ReadonlySet<string>>(() => {
    if (!view || selectedNodeIds.length === 0) return NO_ID_SET;
    const selected = new Set(selectedNodeIds);
    return new Set(view.nodes.filter(node => selected.has(node.id)).flatMap(getNodeItemIds));
  }, [selectedNodeIds, view]);
  const focusNodeId = focusItemId === undefined ? undefined : view?.nodeIdByItemId.get(focusItemId);
  const focusNodeIds = useMemo(
    () => (view && focusNodeId !== undefined ? new Set([...getUpstreamNodeIds(view.edges, focusNodeId)].map(ids.toFlowId)) : null),
    [focusNodeId, ids, view],
  );

  const highlighted = useMemo(() => {
    if (!view || !elements) return { nodes: NO_NODES, edges: NO_EDGES };
    const highlights = {
      selectedNodeIds: new Set(selectedFlowIds),
      canvasSelectedNodeIds: new Set(canvasSelectedIds.flatMap(itemId => {
        const nodeId = view.nodeIdByItemId.get(itemId);
        return nodeId ? [ids.toFlowId(nodeId)] : [];
      })),
      focusNodeIds,
      runs,
      staleNodeIds,
      t,
    };
    return { nodes: highlightNodes(elements.nodes, highlights), edges: highlightEdges(elements.edges, highlights) };
  }, [canvasSelectedIds, elements, focusNodeIds, ids, runs, selectedFlowIds, staleNodeIds, t, view]);

  return { view, images: items, ids, ...highlighted, selectedFlowIds, selectedNodeIds, selectNodes, focusNodeIds, outlinedItemIds };
}
