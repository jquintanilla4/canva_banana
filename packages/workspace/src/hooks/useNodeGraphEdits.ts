import { useLayoutEffect, useMemo, useRef } from 'react';
import { findCompatiblePort, type ConnectionRefusal, type ConnectionSource, type ConnectionTarget } from '../services/nodeGraph/connections';
import { deriveGraphView, isProducingView, type GraphNodeView, type GraphView } from '../services/nodeGraph/deriveGraph';
import { buildFlowIds } from '../services/nodeGraph/flowIds';
import { pinSlotNotes } from '../services/nodeGraph/notePins';
import { ALL_OPEN, withRoomForResults, type NodeOpenState } from '../services/nodeGraph/nodeMetrics';
import { createGroup, removeGroup, updateGroup, type GroupChanges } from '../services/nodeGraph/groups';
import { findFreePosition, spreadNodes } from '../services/nodeGraph/layout';
import {
  addNode, connect, disconnect, duplicateNode, editNode, fillSlot, foldNodes, holdPlaces, keepPlaces, moveNodes, removeNodes, removeUnusedWires, reorderWire,
  renameNode, replaceMedia, tidy,
  type ConnectResult,
} from '../services/nodeGraph/graphEdits';
import { addDraft, applyAiTextChanges, type AiTextChanges } from '../services/nodeGraph/textDrafts';
import { insertTemplate, type WorkflowTemplate } from '../services/nodeGraph/templates';
import { withLanguage } from '../services/nodeGraph/transcribeSettings';
import { isProducingNode, type AiTextNode, type GraphNode, type MediaToolSettings, type NodeGroupColor, type NodeGraphState, type NodeInputPortId, type NodeRecipe, type SaveFolder } from '../services/nodeGraph/types';
import { rebaseNodeGraphDraft } from '../utils/nodeGraphDraftMerge';
import type { CanvasImage, Point } from '../types';
import type { AppState } from './useCanvasHistory';

export type CanvasDocument = { version: number; images: CanvasImage[]; state: AppState };

type NodeGraphEditsArgs = {
  getCanvasDocument: () => CanvasDocument;
  setState: (updater: (state: AppState) => AppState) => void;
  getOpenState?: () => NodeOpenState;
};

export type NodeGraphReading = { version: number; images: CanvasImage[]; graph: NodeGraphState; view: GraphView };

export type NodeLink = { from: ConnectionSource; port?: NodeInputPortId } | { to: ConnectionTarget };

type NodeContentChanges = { recipe?: NodeRecipe; text?: string; pickedItemId?: string; aiText?: AiTextChanges; folder?: SaveFolder; tool?: MediaToolSettings; language?: string | null };
type NodeChanges = NodeContentChanges & { title?: string };

type AddedNode = { nodeId: string; refusal?: ConnectionRefusal };

export type NodeGraphEdits = {
  read: () => NodeGraphReading;
  resolve: (id: string) => string | undefined;
  add: (node: GraphNode, position: Point, link?: NodeLink) => AddedNode;
  updateRecipe: (id: string, update: (recipe: NodeRecipe) => NodeRecipe) => void;
  updateTool: (id: string, update: (settings: MediaToolSettings) => MediaToolSettings) => void;
  update: (id: string, changes: NodeChanges) => boolean;
  setText: (id: string, text: string) => void;
  addDraft: (id: string, draft: { text: string; signature: string; modelId: string }) => boolean;
  pickResult: (id: string, itemId: string) => void;
  connect: (from: ConnectionSource, to: ConnectionTarget, recipe?: NodeRecipe) => ConnectResult;
  disconnect: (edgeId: string) => boolean;
  reorder: (edgeId: string, offset: number) => boolean;
  removeUnusedWires: (id: string) => void;
  remove: (ids: readonly string[]) => { removedIds: string[]; skippedIds: string[] };
  move: (positions: ReadonlyMap<string, Point>) => void;
  duplicate: (id: string, offset: Point) => string | null;
  tidy: (ids?: readonly string[]) => void;
  fold: (ids: readonly string[], isFolded: boolean) => void;
  group: (ids: readonly string[], look: { title: string; color: NodeGroupColor }) => string | null;
  updateGroup: (groupId: string, changes: GroupChanges) => boolean;
  ungroup: (groupId: string) => boolean;
  insertTemplate: (template: WorkflowTemplate, center: Point) => string[];
  unfoldAll: () => void;
};

const createId = (): string => crypto.randomUUID();

export const linkNewNode = (graph: NodeGraphState, view: GraphView, nodeId: string, link: NodeLink): ConnectResult => {
  const { toNodeId } = buildFlowIds(view);
  if ('to' in link) return connect(graph, view, { from: { nodeId }, to: { ...link.to, nodeId: toNodeId(link.to.nodeId) ?? link.to.nodeId } }, createId);
  const from = { ...link.from, nodeId: toNodeId(link.from.nodeId) ?? link.from.nodeId };
  const port = link.port ?? findCompatiblePort(view, from, nodeId)?.id;
  return port ? connect(graph, view, { from, to: { nodeId, port } }, createId) : { ok: false, reason: 'type_mismatch' };
};

export type UploadTarget = { slotId?: string; replacesId?: string; position?: Point; to?: ConnectionTarget };

const connectItem = (state: AppState, item: CanvasImage, to: ConnectionTarget, openState: NodeOpenState): NodeGraphState => {
  const view = deriveGraphView(state.images, state.nodeGraph, openState);
  const sourceId = view.nodeIdByItemId.get(item.id);
  const targetId = buildFlowIds(view).toNodeId(to.nodeId);
  if (!sourceId || !targetId) return state.nodeGraph;
  const result = connect(state.nodeGraph, view, { from: { nodeId: sourceId }, to: { ...to, nodeId: targetId } }, createId);
  return result.ok ? result.graph : state.nodeGraph;
};

const placeItems = (state: AppState, added: readonly CanvasImage[], { slotId, position }: UploadTarget, openState: NodeOpenState): AppState => {
  const [first] = added;
  if (!first) return state;
  const view = deriveGraphView(state.images, state.nodeGraph, openState);
  const filled = slotId === undefined ? null : fillSlot(state.nodeGraph, view, slotId, first);
  const graph = filled?.ok ? filled.graph : state.nodeGraph;
  const notes = filled?.ok && slotId !== undefined ? pinSlotNotes(state.notes, slotId, first, state.images) : state.notes;
  const unplaced = filled?.ok ? added.slice(1) : added;
  const origin = position ?? (slotId === undefined ? undefined : state.nodeGraph.positions[slotId]);
  if (!origin || unplaced.length === 0) return { ...state, notes, nodeGraph: graph };
  const placed = unplaced.reduce((current, item) => {
    const currentView = deriveGraphView(state.images, current, openState);
    const nodeId = currentView.nodeIdByItemId.get(item.id);
    if (!nodeId) return current;
    const sizes = withRoomForResults(currentView.nodes, currentView.sizes);
    const others = { ...currentView, sizes, nodes: currentView.nodes.filter(({ id }) => id !== nodeId && Object.hasOwn(current.positions, id)) };
    return moveNodes(current, { [nodeId]: findFreePosition(others, currentView.sizes[nodeId], origin) });
  }, graph);
  return { ...state, notes, nodeGraph: placed };
};

const replaceItem = (state: AppState, item: CanvasImage, replacesId: string, openState: NodeOpenState): AppState | null => {
  const view = deriveGraphView(state.images.filter(({ id }) => id !== item.id), state.nodeGraph, openState);
  const nodeId = buildFlowIds(view).toNodeId(replacesId);
  const replaced = nodeId === undefined ? null : replaceMedia(state.nodeGraph, view, nodeId, item, createId);
  const old = state.images.find(({ id }) => id === replaced?.replacedItemId);
  if (!replaced || !old) return null;
  const { x, y } = old;
  return {
    ...state,
    images: state.images.flatMap(image => {
      if (image.id === item.id) return [];
      return image === old ? [{ ...item, x, y }] : [image];
    }),
    nodeGraph: replaced.graph,
  };
};

export const attachItems = (state: AppState, added: readonly CanvasImage[], target: UploadTarget, openState: NodeOpenState = ALL_OPEN): AppState => {
  const [first] = added;
  if (first && target.replacesId !== undefined) return replaceItem(state, first, target.replacesId, openState) ?? state;
  const placed = placeItems(state, added, target, openState);
  return first && target.to ? { ...placed, nodeGraph: connectItem(placed, first, target.to, openState) } : placed;
};

const getDefaultOpenState = (): NodeOpenState => ALL_OPEN;

export function useNodeGraphEdits({ getCanvasDocument, setState, getOpenState = getDefaultOpenState }: NodeGraphEditsArgs): NodeGraphEdits {
  const pending = useRef<{ base: AppState; version: number; graph: NodeGraphState } | null>(null);
  useLayoutEffect(() => {
    if (pending.current && pending.current.base !== getCanvasDocument().state) pending.current = null;
  });
  const derived = useRef<{ images: CanvasImage[]; graph: NodeGraphState; openState: NodeOpenState; view: GraphView } | null>(null);

  return useMemo<NodeGraphEdits>(() => {
    const read = (): NodeGraphReading => {
      const { version, state } = getCanvasDocument();
      const isPending = pending.current?.base === state && pending.current.version === version;
      const graph = isPending && pending.current ? pending.current.graph : state.nodeGraph;
      const { images } = state;
      const openState = getOpenState();
      if (derived.current?.images !== images || derived.current.graph !== graph || derived.current.openState !== openState) {
        derived.current = { images, graph, openState, view: deriveGraphView(images, graph, openState) };
      }
      return { version, images, graph, view: derived.current.view };
    };

    const write = (next: NodeGraphState) => {
      const { version, state } = getCanvasDocument();
      const baseline = read().graph;
      if (next === baseline) return;
      pending.current = { base: state, version, graph: next };
      setState(previous => ({
        ...previous,
        nodeGraph: previous.nodeGraph === baseline ? next : rebaseNodeGraphDraft({ graph: next, baseline }, previous.nodeGraph).graph,
      }));
    };

    const writeInPlace = (next: NodeGraphState) => {
      const { images, view } = read();
      const openState = getOpenState();
      write(openState.showSettings ? holdPlaces(next, view, graph => deriveGraphView(images, graph, openState)) : next);
    };

    const resolveIn = (view: GraphView, id: string): string | undefined => buildFlowIds(view).toNodeId(id);

    const withRecipe = (reading: NodeGraphReading, id: string, recipe: NodeRecipe | undefined): NodeGraphReading => {
      const { graph, view, images } = reading;
      const node = view.nodes.find(candidate => candidate.id === resolveIn(view, id));
      if (!recipe || !node || !isProducingView(node) || node.node.kind === 'mediaTool') return reading;
      const edited = editNode(graph, view, node.id, { kind: node.node.kind, update: current => ({ ...current, recipe }) }, createId);
      return edited ? { ...reading, graph: edited.graph, view: deriveGraphView(images, edited.graph, getOpenState()) } : reading;
    };

    const editContent = ({ graph, view }: NodeGraphReading, { id, node }: GraphNodeView, { recipe, text, pickedItemId, aiText, folder, tool, language }: NodeContentChanges) => {
      if (!node) return null;
      if (node.kind === 'aiText') {
        if (!aiText) return null;
        const update = (current: AiTextNode): AiTextNode => applyAiTextChanges(current, aiText);
        return update(node) === node ? { graph, nodeId: id } : editNode(graph, view, id, { kind: 'aiText', update }, createId);
      }
      if (node.kind === 'autoDownload') {
        return folder ? editNode(graph, view, id, { kind: 'autoDownload', update: current => ({ ...current, folder }) }, createId) : null;
      }
      if (node.kind === 'mediaTool') {
        return tool ? editNode(graph, view, id, { kind: 'mediaTool', update: current => ({ ...current, settings: tool }) }, createId) : null;
      }
      if (node.kind === 'transcribe') {
        return language === undefined ? null : editNode(graph, view, id, { kind: 'transcribe', update: current => withLanguage(current, language ?? undefined) }, createId);
      }
      return isProducingNode(node)
        ? editNode(graph, view, id, {
          kind: node.kind, update: current => ({ ...current, ...(recipe ? { recipe } : {}), ...(pickedItemId === undefined ? {} : { pickedItemId }) }),
        }, createId)
        : editNode(graph, view, id, { kind: 'text', update: current => ({ ...current, text: text ?? current.text }) }, createId);
    };

    return {
      read,
      resolve: id => resolveIn(read().view, id),
      add: (node, position, link) => {
        const { graph, view, images } = read();
        const opened = deriveGraphView(images, { ...addNode(graph, node, { at: Date.now(), position }), folded: undefined }, ALL_OPEN);
        const sizes = withRoomForResults(opened.nodes, opened.sizes);
        const added = addNode(graph, node, {
          at: Date.now(), position: findFreePosition({ ...view, sizes }, sizes[node.id], position, link ? 'below' : 'beside'),
        });
        if (!link) {
          writeInPlace(added);
          return { nodeId: node.id };
        }
        const addedView = deriveGraphView(images, added, getOpenState());
        const result = linkNewNode(added, addedView, node.id, link);
        const linkedId = 'from' in link ? link.from.nodeId : link.to.nodeId;
        writeInPlace(result.ok ? keepPlaces(result.graph, view, [resolveIn(view, linkedId) ?? linkedId]) : added);
        return { nodeId: node.id, ...(result.ok === false ? { refusal: result } : {}) };
      },
      updateRecipe: (id, update) => {
        const { graph, view } = read();
        const nodeId = resolveIn(view, id);
        const node = view.nodes.find(candidate => candidate.id === nodeId);
        if (!nodeId || !node || !isProducingView(node) || node.node.kind === 'mediaTool' || !node.node.recipe) return;
        const recipe = update(node.node.recipe);
        if (recipe === node.node.recipe) return;
        const edited = editNode(graph, view, nodeId, { kind: node.node.kind, update: current => ({ ...current, recipe }) }, createId);
        if (edited) write(edited.graph);
      },
      updateTool: (id, update) => {
        const { graph, view } = read();
        const edited = editNode(graph, view, resolveIn(view, id) ?? id, {
          kind: 'mediaTool',
          update: node => {
            const settings = update(node.settings);
            return settings === node.settings ? node : { ...node, settings };
          },
        }, createId);
        if (edited && edited.graph !== graph) write(edited.graph);
      },
      update: (id, { title, ...changes }) => {
        const reading = read();
        const node = reading.view.nodes.find(candidate => candidate.id === resolveIn(reading.view, id));
        if (!node) return false;
        const hasContent = Object.values(changes).some(value => value !== undefined);
        const edited = hasContent ? editContent(reading, node, changes) : { graph: reading.graph, nodeId: node.id };
        if (!edited) return false;
        write(title === undefined ? edited.graph : renameNode(edited.graph, reading.view, edited.nodeId, title, createId));
        return true;
      },
      setText: (id, text) => {
        const { graph, view } = read();
        const edited = editNode(graph, view, resolveIn(view, id) ?? id, { kind: 'text', update: node => (node.text === text ? node : { ...node, text }) }, createId);
        if (edited) write(edited.graph);
      },
      addDraft: (id, { text, ...info }) => {
        const { graph, view } = read();
        const edited = editNode(graph, view, resolveIn(view, id) ?? id, { kind: 'aiText', update: node => addDraft(node, text, info) }, createId);
        if (edited) write(edited.graph);
        return edited !== null;
      },
      pickResult: (id, itemId) => {
        const { graph, view } = read();
        const node = view.nodes.find(candidate => candidate.id === resolveIn(view, id));
        if (!node || !('pickedItemId' in node) || node.pickedItemId === itemId) return;
        const { kind } = node.node;
        const edited = editNode(graph, view, node.id, { kind, update: current => ({ ...current, pickedItemId: itemId }) }, createId);
        if (edited) write(edited.graph);
      },
      connect: (from, to, recipe) => {
        const { graph, view } = withRecipe(read(), to.nodeId, recipe);
        const wire = {
          from: { ...from, nodeId: resolveIn(view, from.nodeId) ?? from.nodeId },
          to: { ...to, nodeId: resolveIn(view, to.nodeId) ?? to.nodeId },
        };
        const placed = keepPlaces(graph, view, [wire.from.nodeId, wire.to.nodeId]);
        const result = connect(placed, view, wire, createId);
        if (result.ok) writeInPlace(result.graph);
        return result;
      },
      disconnect: edgeId => {
        const { graph, view } = read();
        const edge = view.edges.find(candidate => candidate.id === edgeId);
        const result = edge ? disconnect(keepPlaces(graph, view, [edge.to.nodeId]), view, edgeId, createId) : null;
        if (result) writeInPlace(result.graph);
        return result !== null;
      },
      reorder: (edgeId, offset) => {
        const { graph, view } = read();
        const result = reorderWire(graph, view, edgeId, offset, createId);
        if (result) write(result.graph);
        return result !== null;
      },
      removeUnusedWires: id => {
        const { graph, view } = read();
        const nodeId = resolveIn(view, id);
        if (nodeId) write(removeUnusedWires(graph, view, nodeId));
      },
      remove: ids => {
        const { graph, view, images } = read();
        const nodeIds = ids.map(id => resolveIn(view, id) ?? id);
        const { removedIds } = removeNodes(graph, images, nodeIds);
        const skippedIds = nodeIds.filter(nodeId => !removedIds.includes(nodeId));
        if (removedIds.length > 0) writeInPlace(removeNodes(keepPlaces(graph, view, removedIds), images, removedIds).graph);
        return { removedIds, skippedIds };
      },
      move: positions => {
        const { graph, view } = read();
        const moved = Object.fromEntries([...positions].flatMap(([id, position]) => {
          const nodeId = resolveIn(view, id);
          return nodeId ? [[nodeId, position]] : [];
        }));
        write(moveNodes(keepPlaces(graph, view, Object.keys(moved)), moved));
      },
      duplicate: (id, offset) => {
        const { graph, view } = read();
        const nodeId = resolveIn(view, id);
        const origin = nodeId ? view.positions[nodeId] : undefined;
        if (!nodeId || !origin) return null;
        const copy = duplicateNode(graph, view, nodeId, { at: Date.now(), position: { x: origin.x + offset.x, y: origin.y + offset.y } }, createId);
        if (copy) writeInPlace(keepPlaces(copy.graph, view, [nodeId]));
        return copy?.nodeId ?? null;
      },
      tidy: ids => {
        const { graph, view } = read();
        write(tidy(graph, ids?.map(id => resolveIn(view, id) ?? id)));
      },
      fold: (ids, isFolded) => {
        const { graph, view } = read();
        write(foldNodes(graph, ids.flatMap(id => resolveIn(view, id) ?? []), isFolded));
      },
      group: (ids, look) => {
        const { graph, view } = read();
        const nodeIds = [...new Set(ids.flatMap(id => resolveIn(view, id) ?? []))];
        if (nodeIds.length === 0) return null;
        const id = createId();
        write(createGroup(keepPlaces(graph, view, nodeIds), { id, ...look, nodeIds }));
        return id;
      },
      updateGroup: (groupId, changes) => {
        const { graph } = read();
        const next = updateGroup(graph, groupId, changes);
        write(next);
        return next !== graph;
      },
      ungroup: groupId => {
        const { graph, view } = read();
        const next = removeGroup(graph, groupId);
        if (next === graph) return false;
        write(keepPlaces(next, view, view.groups.find(({ id }) => id === groupId)?.nodeIds ?? []));
        return true;
      },
      insertTemplate: (template, center) => {
        const { graph, view, images } = read();
        const opened = deriveGraphView(images, { ...graph, folded: undefined }, ALL_OPEN);
        const sizes = withRoomForResults(opened.nodes, opened.sizes);
        const inserted = insertTemplate(graph, { ...view, sizes }, template, { center, at: Date.now() }, createId);
        writeInPlace(inserted.graph);
        return inserted.nodeIds;
      },
      unfoldAll: () => {
        const { graph, images } = read();
        const unfolded = foldNodes(graph, Object.keys(graph.folded ?? {}), false);
        write(moveNodes(unfolded, spreadNodes(deriveGraphView(images, unfolded, ALL_OPEN), new Set(Object.keys(unfolded.positions)))));
      },
    };
  }, [getCanvasDocument, getOpenState, setState]);
}
