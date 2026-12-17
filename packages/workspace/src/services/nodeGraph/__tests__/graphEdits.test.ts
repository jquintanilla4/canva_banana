import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { deriveGraphView } from '../deriveGraph';
import { addNode, connect, disconnect, editNode, fillSlot, materializeNode, moveNodes, recordRun, removeNodes, tidy, type ConnectResult } from '../graphEdits';
import { normalizeNodeGraph } from '../guards';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../types';
import { frameOf, generateNode, graphOf, imageRecipe, inputsOf, item, klingNode, made, nodeOf, producing, runsOf, sequentialIds, videoNode, videoRecipe, wire } from './fixtures';

const photo = item('photo', { addedAt: 1 });
const spare = item('spare', { addedAt: 1 });
const edited = made('edited', imageRecipe({ kind: 'image_edit', primaryImageId: 'photo', referenceImageIds: ['spare'] }), { addedAt: 2 });
const clip = made('clip', videoRecipe({ primaryImageId: 'edited' }), { mediaType: 'video', addedAt: 3 });
const images: readonly CanvasImage[] = Object.freeze([photo, spare, edited, clip]);
const viewOf = (graph: NodeGraphState, items = images) => deriveGraphView(items, graph);
const history = viewOf(EMPTY_NODE_GRAPH);
const editedId = nodeOf(history, 'edited');
const clipId = nodeOf(history, 'clip');

const expectConnected = (result: ConnectResult) => {
  if (result.ok === false) throw new Error(result.reason);
  return result;
};
const materialize = (graph: NodeGraphState, nodeId: string, items = images) => {
  const result = materializeNode(graph, viewOf(graph, items), nodeId, sequentialIds());
  if (!result) throw new Error(`Cannot store ${nodeId}`);
  return result;
};

describe('materializing a derived node', () => {
  it('keeps the results, inputs, recipe and place of the node', () => {
    const { graph, nodeId } = materialize(EMPTY_NODE_GRAPH, editedId);
    const view = viewOf(graph);
    expect(nodeId).toBe('new-1');
    expect(producing(view, nodeId)).toMatchObject({ origin: 'stored', results: producing(history, editedId).results });
    expect(producing(view, nodeId).node.recipe).toEqual(producing(history, editedId).node.recipe);
    expect(inputsOf(view, nodeId)).toEqual(inputsOf(history, editedId));
    expect(view.positions[nodeId]).toEqual(history.positions[editedId]);
    expect(view.nodes).toHaveLength(history.nodes.length);
    expect(new Set(graph.edges.map(edge => edge.id)).size).toBe(graph.edges.length);
    expect(graph.edges.every(edge => Object.keys(edge).sort().join() === 'from,id,to')).toBe(true);
  });

  it('points stored wires and positions at the new id', () => {
    const before = graphOf({
      nodes: [videoNode('later')],
      edges: [wire('following', { nodeId: editedId }, 'later', 'start'), wire('pinned', { nodeId: editedId, itemId: 'edited' }, 'later', 'references')],
      positions: { [editedId]: { x: 7, y: 8 } },
    });
    const { graph, nodeId } = materialize(before, editedId);
    expect(graph.edges.slice(0, 2).map(edge => edge.from)).toEqual([{ nodeId }, { nodeId, itemId: 'edited' }]);
    expect(graph.positions).toEqual({ [nodeId]: { x: 7, y: 8 } });
    expect(viewOf(graph).edges.some(edge => edge.missing)).toBe(false);
  });

  it('adopts later items of the same recipe and leaves downstream history attached', () => {
    const { graph, nodeId } = materialize(EMPTY_NODE_GRAPH, editedId);
    const rerun: CanvasImage = { ...edited, id: 'rerun', addedAt: 9 };
    const view = viewOf(graph, [...images, rerun]);
    expect(runsOf(view, nodeId)).toEqual([['rerun'], ['edited']]);
    expect(inputsOf(view, clipId)[0].nodeId).toBe(nodeId);
  });

  it('leaves stored nodes alone and refuses media nodes', () => {
    const graph = graphOf({ nodes: [generateNode('node')] });
    expect(materializeNode(graph, viewOf(graph), 'node', sequentialIds())?.graph).toBe(graph);
    expect(materializeNode(graph, viewOf(graph), 'media:photo', sequentialIds())).toBeNull();
    expect(materializeNode(graph, viewOf(graph), 'gen:unknown', sequentialIds())).toBeNull();
  });

  it('survives a save and reopen', () => {
    const { graph } = materialize(EMPTY_NODE_GRAPH, editedId);
    expect(normalizeNodeGraph(JSON.parse(JSON.stringify(graph)))).toEqual(graph);
  });
});

describe('editing nodes', () => {
  it('stores a derived node on its first edit without losing its results', () => {
    const result = editNode(EMPTY_NODE_GRAPH, history, editedId, {
      kind: 'generate', update: node => ({ ...node, id: 'hijacked', recipe: { ...node.recipe, prompt: 'A blue fox' } }),
    }, sequentialIds());
    const view = viewOf(result?.graph ?? EMPTY_NODE_GRAPH);
    expect(producing(view, 'new-1').node.recipe?.prompt).toBe('A blue fox');
    expect(runsOf(view, 'new-1')).toEqual([['edited']]);
  });

  it('refuses the wrong kind of node', () => {
    expect(editNode(EMPTY_NODE_GRAPH, history, 'media:photo', { kind: 'generate', update: node => node }, sequentialIds())).toBeNull();
    expect(editNode(EMPTY_NODE_GRAPH, history, editedId, { kind: 'text', update: node => node }, sequentialIds())).toBeNull();
  });

  it('adds a node once', () => {
    const graph = addNode(EMPTY_NODE_GRAPH, generateNode('node'), { at: 5, position: { x: 1, y: 2 } });
    expect(graph).toMatchObject({ nodes: [{ id: 'node', createdAt: 5 }], positions: { node: { x: 1, y: 2 } } });
    expect(addNode(graph, generateNode('node'), { at: 6 })).toBe(graph);
    expect(EMPTY_NODE_GRAPH.nodes).toEqual([]);
  });

  it('moves and tidies nodes, and reports no change as the same graph', () => {
    const graph = moveNodes(graphOf({ positions: { a: { x: 0, y: 0 } } }), { 'media:photo': { x: 3, y: 4 } });
    expect(graph.positions).toEqual({ a: { x: 0, y: 0 }, 'media:photo': { x: 3, y: 4 } });
    expect(moveNodes(graph, { a: { x: 0, y: 0 } })).toBe(graph);
    expect(tidy(graph, ['a']).positions).toEqual({ 'media:photo': { x: 3, y: 4 } });
    expect(tidy(graph).positions).toEqual({});
    expect(tidy(graph, ['b'])).toBe(graph);
  });
});

describe('wires', () => {
  const graph = graphOf({
    nodes: [klingNode('video')],
    edges: [wire('start', { nodeId: 'media:photo' }, 'video', 'start'), wire('ref', { nodeId: 'media:photo' }, 'video', 'references', 4)],
  });

  it('replaces a single input and appends to a list', () => {
    const replaced = expectConnected(connect(graph, viewOf(graph), { from: { nodeId: 'media:spare' }, to: { nodeId: 'video', port: 'start' } }, sequentialIds()));
    expect(replaced.replacedEdgeIds).toEqual(['start']);
    expect(replaced.graph.edges.map(edge => [edge.from.nodeId, edge.to.port, edge.to.order])).toEqual([
      ['media:photo', 'references', 4], ['media:spare', 'start', 0],
    ]);
    const appended = expectConnected(connect(graph, viewOf(graph), { from: { nodeId: 'media:spare' }, to: { nodeId: 'video', port: 'references' } }, sequentialIds()));
    expect(appended.graph.edges.at(-1)?.to.order).toBe(5);
  });

  it('keeps a parked wire parked when the wire in use is replaced', () => {
    const crowded = graphOf({ ...graph, edges: [wire('used', { nodeId: 'media:photo' }, 'video', 'start', 0), wire('parked', { nodeId: 'media:photo' }, 'video', 'start', 1)] });
    const { graph: next, edgeId } = expectConnected(connect(crowded, viewOf(crowded), { from: { nodeId: 'media:spare' }, to: { nodeId: 'video', port: 'start' } }, sequentialIds()));
    expect(viewOf(next, [photo, spare]).edges.map(edge => [edge.id, edge.active])).toEqual([['parked', false], [edgeId, true]]);
  });

  it('stores a derived target and replaces the wire it had', () => {
    const result = expectConnected(connect(EMPTY_NODE_GRAPH, history, { from: { nodeId: 'media:spare' }, to: { nodeId: editedId, port: 'source' } }, sequentialIds()));
    expect(inputsOf(viewOf(result.graph), result.nodeId).map(({ port, nodeId }) => [port, nodeId])).toEqual([
      ['references', 'media:spare'], ['source', 'media:spare'],
    ]);
  });

  it('changes nothing when a wire is refused', () => {
    const later = viewOf(EMPTY_NODE_GRAPH, [...images, made('later', imageRecipe({ kind: 'image_edit', primaryImageId: 'edited' }), { addedAt: 4 })]);
    expect(connect(EMPTY_NODE_GRAPH, later, { from: { nodeId: nodeOf(later, 'later') }, to: { nodeId: editedId, port: 'references' } }, sequentialIds()))
      .toEqual({ ok: false, reason: 'cycle' });
  });

  it('disconnects stored wires, and derived wires by storing their node', () => {
    expect(disconnect(graph, viewOf(graph), 'start', sequentialIds())?.graph.edges.map(edge => edge.id)).toEqual(['ref']);
    const source = history.edges.find(edge => edge.to.nodeId === editedId && edge.to.port === 'source');
    const result = disconnect(EMPTY_NODE_GRAPH, history, source?.id ?? '', sequentialIds());
    expect(inputsOf(viewOf(result?.graph ?? EMPTY_NODE_GRAPH), 'new-1').map(input => input.port)).toEqual(['references']);
    expect(disconnect(graph, viewOf(graph), 'unknown', sequentialIds())).toBeNull();
  });

  it('cannot cut a captured frame from its video', () => {
    const view = viewOf(EMPTY_NODE_GRAPH, [clip, frameOf('frame', clip)]);
    const frameWire = view.edges.find(edge => edge.to.nodeId === 'media:frame');
    expect(disconnect(EMPTY_NODE_GRAPH, view, frameWire?.id ?? '', sequentialIds())).toBeNull();
  });
});

describe('media slots', () => {
  const graph = graphOf({
    nodes: [{ id: 'slot', kind: 'media', itemId: null, accepts: 'image' }, videoNode('video')],
    edges: [wire('start', { nodeId: 'slot' }, 'video', 'start')],
    positions: { slot: { x: 5, y: 6 } },
  });
  const fill = (target: Pick<CanvasImage, 'id' | 'mediaType'>, items = images, from = graph) => fillSlot(from, viewOf(from, items), 'slot', target);

  it('hands its wires and place to a new upload', () => {
    const result = fill({ id: 'upload', mediaType: 'image' });
    if (result.ok === false) throw new Error(result.reason);
    const view = viewOf(result.graph, [...images, item('upload')]);
    expect(result.graph.nodes.map(node => node.id)).toEqual(['video']);
    expect(view.edges.find(edge => edge.id === 'start')).toMatchObject({ from: { nodeId: 'media:upload', itemId: 'upload' }, active: true });
    expect(view.edges.find(edge => edge.id === 'start')?.missing).toBeUndefined();
    expect(view.positions['media:upload']).toEqual({ x: 5, y: 6 });
  });

  it('wires a generated item from the node that made it', () => {
    const result = fill({ id: 'edited', mediaType: 'image' });
    if (result.ok === false) throw new Error(result.reason);
    expect(inputsOf(viewOf(result.graph), 'video')).toMatchObject([{ nodeId: editedId, itemId: 'edited' }]);
    expect(result.graph.positions).toEqual({});
  });

  it('refuses the wrong media, a loop, and a node that is not a slot', () => {
    expect(fill({ id: 'clip', mediaType: 'video' })).toEqual({ ok: false, reason: 'type_mismatch' });
    const unrestricted = graphOf({ ...graph, nodes: [{ id: 'slot', kind: 'media', itemId: null }, videoNode('video')] });
    expect(fill({ id: 'clip', mediaType: 'video' }, images, unrestricted)).toEqual({ ok: false, reason: 'type_mismatch' });
    const ran = graphOf({ ...graph, runs: { video: [{ runId: 'run', itemIds: ['still'], signature: '', at: 1 }] } });
    expect(fill({ id: 'still', mediaType: 'image' }, [...images, item('still')], ran)).toEqual({ ok: false, reason: 'cycle' });
    expect(fillSlot(graph, viewOf(graph), 'video', photo)).toEqual({ ok: false, reason: 'not_a_slot' });
  });
});

describe('runs and removal', () => {
  const run = (runId: string, itemIds: string[], at: number) => ({ runId, itemIds, signature: 's', at });

  it('stacks runs and picks the first result of the newest', () => {
    const results = ['a', 'b', 'c'].map(id => item(id));
    const first = recordRun(graphOf({ nodes: [generateNode('node')] }), 'node', run('1', ['a'], 1));
    expect(producing(viewOf(first, results), 'node').node).toMatchObject({ pickedItemId: 'a' });
    const second = recordRun(first, 'node', run('2', ['b', 'c'], 2));
    expect(runsOf(viewOf(second, results), 'node')).toEqual([['b', 'c'], ['a']]);
    expect(producing(viewOf(second, results), 'node').pickedItemId).toBe('b');
    expect(recordRun(second, 'node', run('2', ['b', 'c'], 2)).runs.node).toHaveLength(2);
    expect(recordRun(second, 'node', run('3', [], 3))).toBe(second);
    expect(recordRun(second, 'gone', run('3', ['a'], 3))).toBe(second);
  });

  it('returns the results of a removed node to the canvas history and keeps what they feed', () => {
    const stored = materialize(EMPTY_NODE_GRAPH, editedId);
    const withRun = recordRun(stored.graph, stored.nodeId, run('1', ['spare'], 5));
    const graph = graphOf({
      ...withRun,
      nodes: [...withRun.nodes, videoNode('video')],
      edges: [
        ...withRun.edges, wire('following', { nodeId: stored.nodeId }, 'video', 'start'),
        wire('pinned', { nodeId: stored.nodeId, itemId: 'edited' }, 'video', 'references'),
      ],
    });
    const result = removeNodes(graph, images, [stored.nodeId, 'media:photo']);
    const view = viewOf(result.graph);
    expect(result).toMatchObject({ removedIds: [stored.nodeId], skippedIds: ['media:photo'] });
    expect(JSON.stringify(result.graph)).not.toContain(stored.nodeId);
    expect(nodeOf(view, 'edited')).toBe(editedId);
    expect(inputsOf(view, 'video').map(({ nodeId, itemId }) => [nodeId, itemId])).toEqual([['media:spare', 'spare'], [editedId, 'edited']]);
  });

  it('drops wires from removed nodes that leave nothing behind', () => {
    const graph = graphOf({
      nodes: [{ id: 'words', kind: 'text', text: 'Fox' }, generateNode('draft'), videoNode('video')],
      edges: [wire('prompt', { nodeId: 'words' }, 'video', 'prompt'), wire('start', { nodeId: 'draft' }, 'video', 'start')],
    });
    expect(removeNodes(graph, images, ['words', 'draft']).graph.edges).toEqual([]);
    expect(removeNodes(graph, images, ['media:photo']).graph).toBe(graph);
  });
});
