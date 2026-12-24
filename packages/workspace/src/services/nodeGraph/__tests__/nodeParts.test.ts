import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage } from '../../../types';
import { EMPTY_CAMERA_SELECTION } from '../../../utils/cameraSettings';
import { attachItems } from '../../../hooks/useNodeGraphEdits';
import { deriveGraphView } from '../deriveGraph';
import { buildFlowIds } from '../flowIds';
import { foldNodes, materializeNode, recordCopies } from '../graphEdits';
import { getNewestWorkflow } from '../graphFocus';
import { findFreePosition } from '../layout';
import { isFreshNode } from '../newNodes';
import { createNodeEditors } from '../nodeEditors';
import { getPreviewHeight, isNodeOpen, NODE_PARTS, type NodeOpenState } from '../nodeMetrics';
import { getOpeningViewport, getReadableViewport, holdPlace, isMostlyOffScreen, keepBottomClear, revealBox, type NodeBox } from '../nodeViewport';
import { createNodeRunStore } from '../runStore';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../types';
import { findWireLanes, getLanePath, type WireBox } from '../wireRoutes';
import { generateNode, graphOf, imageRecipe, item, made, nodeOf, sequentialIds, videoRecipe, wire } from './fixtures';

const stateOf = (images: CanvasImage[], nodeGraph: NodeGraphState = EMPTY_NODE_GRAPH) => ({
  images, paths: [], notes: [], nodeGraph,
});

afterEach(() => { vi.restoreAllMocks(); });

describe('fresh nodes', () => {
  const { recipe } = generateNode('n');
  const models = { createRecipe: () => recipe, createToolRecipe: () => undefined };

  it('are only those that still look as they were added', () => {
    const fresh = { ...generateNode('n'), createdAt: 5 };
    expect(isFreshNode(fresh, models)).toBe(true);
    expect(isFreshNode({ ...fresh, title: 'Hero' }, models)).toBe(false);
    expect(isFreshNode({ ...fresh, recipe: { ...recipe, modelId: 'other' } }, models)).toBe(false);
    expect(isFreshNode({ ...fresh, recipe: { ...recipe, options: { numImages: 3 } } }, models)).toBe(false);
    expect(isFreshNode({ ...fresh, recipe: { ...recipe, extras: { cameraSettings: { ...EMPTY_CAMERA_SELECTION, cameraId: 'imax-camera' } } } }, models)).toBe(false);
    expect(isFreshNode({ id: 't', kind: 'text', text: '' }, models)).toBe(true);
    expect(isFreshNode({ id: 't', kind: 'text', text: 'x' }, models)).toBe(false);
    expect(isFreshNode({ id: 'm', kind: 'media', itemId: null, title: 'Photo' }, models)).toBe(false);
  });
});

describe('run states', () => {
  it('counts from the first run still going and ends with the last', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const store = createNodeRunStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.start('n', 'one');
    now.mockReturnValue(5_000);
    store.start('n', 'two');
    expect(store.getSnapshot().get('n')).toEqual({ status: 'running', startedAt: 1_000 });
    store.finish('n', 'one', { resultCount: 1 });
    expect(store.isRunning('n')).toBe(true);
    now.mockReturnValue(12_400);
    store.finish('n', 'two', { resultCount: 1 });
    expect(store.getSnapshot().get('n')).toEqual({ status: 'done', seconds: 7, resultCount: 1 });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('remembers a run still going when the project changes, and forgets everything else', () => {
    const store = createNodeRunStore();
    store.start('n', 'one');
    store.fail('broken', 'Down');
    store.reserve('chain', ['waiting']);
    store.changeProject();
    expect([...store.getSnapshot().keys()]).toEqual(['n']);
    expect([store.isBusy('n'), store.isBusy('waiting')]).toEqual([true, false]);
    store.finish('n', 'one', { resultCount: 1 });
    expect(store.getSnapshot().size).toBe(0);
    expect(store.isBusy('n')).toBe(false);
  });

  it('ignores the end of a run it does not know', () => {
    const store = createNodeRunStore();
    store.finish('n', 'one', { resultCount: 1 });
    expect(store.getSnapshot().size).toBe(0);
  });
});

describe('open editors', () => {
  it('flushes all of them and forgets closed ones', () => {
    const editors = createNodeEditors();
    const [first, second] = [vi.fn(), vi.fn()];
    const close = editors.register('n', { flush: first, getError: () => 'Too long' });
    editors.register('n', { flush: second });
    expect(editors.getError('n')).toBe('Too long');
    close();
    editors.flush();
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([0, 1]);
    expect(editors.getError('n')).toBeUndefined();
  });
});

describe('ids on screen', () => {
  it('stay the same when a derived node becomes stored', () => {
    const images = [made('a', imageRecipe(), { addedAt: 1 })];
    const before = deriveGraphView(images, EMPTY_NODE_GRAPH);
    const derivedId = nodeOf(before, 'a');
    const stored = materializeNode(EMPTY_NODE_GRAPH, before, derivedId, sequentialIds());
    const ids = buildFlowIds(deriveGraphView(images, stored?.graph ?? EMPTY_NODE_GRAPH));
    expect(stored?.nodeId).not.toBe(derivedId);
    expect(ids.toFlowId(stored?.nodeId ?? '')).toBe(derivedId);
    expect([ids.toNodeId(derivedId), ids.toNodeId(stored?.nodeId ?? '')]).toEqual([stored?.nodeId, stored?.nodeId]);
    expect(ids.toNodeId('gone')).toBeUndefined();
  });
});

describe('folding', () => {
  const open: NodeOpenState = { showSettings: true, reopenedIds: new Set() };
  const closed: NodeOpenState = { showSettings: false, reopenedIds: new Set(['flow']) };

  it('is stored once per node and leaves no trace when undone by hand', () => {
    const folded = foldNodes(EMPTY_NODE_GRAPH, ['a', 'b'], true);
    expect(folded.folded).toEqual({ a: true, b: true });
    expect(foldNodes(folded, ['a'], true)).toBe(folded);
    expect(foldNodes(folded, ['a', 'b'], false)).toEqual(EMPTY_NODE_GRAPH);
  });

  it('opens every node but the folded ones, or only the ones opened by hand', () => {
    const graph = graphOf({ folded: { a: true } });
    expect([isNodeOpen(graph, open, { nodeId: 'a', flowId: 'flow' }), isNodeOpen(graph, open, { nodeId: 'b', flowId: 'b' })]).toEqual([false, true]);
    expect([isNodeOpen(graph, closed, { nodeId: 'a', flowId: 'flow' }), isNodeOpen(graph, closed, { nodeId: 'b', flowId: 'b' })]).toEqual([true, false]);
  });

  it('follows a node that becomes stored', () => {
    const images = [made('a', imageRecipe(), { addedAt: 1 })];
    const derivedId = nodeOf(deriveGraphView(images, EMPTY_NODE_GRAPH), 'a');
    const graph = foldNodes(EMPTY_NODE_GRAPH, [derivedId], true);
    const view = deriveGraphView(images, graph);
    expect(view.openNodeIds.has(derivedId)).toBe(false);
    expect(view.sizes[derivedId].height).toBe(NODE_PARTS.folded);
    const stored = materializeNode(graph, view, derivedId, sequentialIds());
    expect(stored?.graph.folded).toEqual({ [stored?.nodeId ?? '']: true });
  });
});

describe('sizes', () => {
  it('shows a square picture whole and limits tall and wide ones', () => {
    const sized = (naturalWidth: number, naturalHeight: number) => Object.assign({}, item('a'), { naturalWidth, naturalHeight });
    expect(getPreviewHeight(sized(1024, 1024), 336)).toBe(316);
    expect(getPreviewHeight(sized(1000, 4000), 336)).toBe(316);
    expect(getPreviewHeight(sized(4000, 500), 336)).toBe(100);
    expect(getPreviewHeight(sized(1600, 800), 336)).toBe(158);
  });

  it('gives an open node more room when it gets results', () => {
    const graph = graphOf({ nodes: [generateNode('n')] });
    const withRun = graphOf({ nodes: [generateNode('n')], runs: { n: [{ runId: 'r', itemIds: ['a', 'b'], signature: 's', at: 1 }] } });
    const empty = deriveGraphView([], graph).sizes.n;
    const filled = deriveGraphView([item('a'), item('b')], withRun).sizes.n;
    expect(filled.width).toBe(empty.width);
    expect(filled.height).toBeGreaterThan(empty.height + 300);
  });
});

describe('placing nodes', () => {
  const view = deriveGraphView([], graphOf({ nodes: [generateNode('a'), generateNode('b')], positions: { a: { x: 0, y: 0 }, b: { x: 600, y: 0 } } }));

  it('keeps a free place and moves below what is in the way', () => {
    const size = { width: 300, height: 200 };
    expect(findFreePosition(view, size, { x: 0, y: -900 })).toEqual({ x: 0, y: -900 });
    const moved = findFreePosition(view, size, { x: 40, y: 10 });
    expect(moved).toEqual({ x: 40, y: view.sizes.a.height + 24 });
  });

  it('puts uploads in a grid where they were dropped, in order and without covering each other', () => {
    const uploads = Array.from({ length: 8 }, (_, index) => item(`u${index}`));
    const { images, nodeGraph } = attachItems(stateOf(uploads), uploads, { position: { x: 100, y: 100 } });
    const after = deriveGraphView(images, nodeGraph);
    const places = uploads.map(({ id }) => after.positions[`media:${id}`]);
    expect(places[0]).toEqual({ x: 100, y: 100 });
    expect([new Set(places.map(({ x }) => x)).size, new Set(places.map(({ y }) => y)).size]).toEqual([3, 3]);
    expect([places[1].y, places[3].x]).toEqual([places[0].y, places[0].x]);
    const { width, height } = after.sizes['media:u0'];
    expect([places[1].x - places[0].x >= width, places[3].y - places[0].y >= height]).toEqual([true, true]);
  });

  it('places uploads left of the node they go into and wires them in order', () => {
    const uploads = ['one', 'two', 'three'].map(id => item(id));
    const graph = graphOf({ nodes: [generateNode('n')], positions: { n: { x: 600, y: 40 } } });
    const { images, nodeGraph } = attachItems(stateOf(uploads, graph), uploads, { intoId: 'n' });
    expect(nodeGraph.edges.map(({ from, to }) => [from.nodeId, to.port])).toEqual([['media:one', 'source'], ['media:two', 'references'], ['media:three', 'references']]);
    const after = deriveGraphView(images, nodeGraph);
    uploads.forEach(({ id }) => expect(after.positions[`media:${id}`].x + after.sizes[`media:${id}`].width).toBeLessThan(600));
    expect(nodeGraph.positions.n).toEqual({ x: 600, y: 40 });
  });

  it('keeps the input a node already has when a file is dropped on it', () => {
    const [old, fresh] = [item('old', { addedAt: 1 }), item('fresh')];
    const upscale = generateNode('n', { recipe: { provider: 'google', modelId: 'gemini', modelMode: 'image', prompt: '', options: {} } });
    const graph = graphOf({ nodes: [upscale], edges: [wire('w', { nodeId: 'media:old' }, 'n', 'source')], positions: { n: { x: 600, y: 0 } } });
    const { nodeGraph } = attachItems(stateOf([old, fresh], graph), [fresh], { intoId: 'n' });
    expect(nodeGraph.edges.map(({ from }) => from.nodeId)).toEqual(['media:old']);
    expect(nodeGraph.positions).toHaveProperty(['media:fresh']);
  });

  describe('next to videos made on the canvas', () => {
    const shots = [1, 2, 3, 4].flatMap(shot => [
      item(`photo${shot}`, { addedAt: shot * 10 }),
      made(`clip${shot}`, videoRecipe({ prompt: `Shot ${shot}`, primaryImageId: `photo${shot}` }), { mediaType: 'video', addedAt: shot * 10 + 5 }),
    ]);
    const before = deriveGraphView(shots, EMPTY_NODE_GRAPH);
    const uploads = [item('one'), item('two')];
    const clip = before.positions[nodeOf(before, 'clip1')];
    const overlaps = ({ positions, sizes }: typeof before, left: string, right: string): boolean => (
      positions[left].x < positions[right].x + sizes[right].width && positions[right].x < positions[left].x + sizes[left].width
      && positions[left].y < positions[right].y + sizes[right].height && positions[right].y < positions[left].y + sizes[left].height
    );

    it.each([
      ['on a picture', before.positions[nodeOf(before, 'photo1')]],
      ['on a video', clip],
      ['just above a picture', { x: 0, y: -150 }],
      ['between two rows', { x: 200, y: 600 }],
      ['in empty space', { x: 0, y: 5000 }],
    ])('puts uploads dropped %s in free space and moves nothing else', (_place, position) => {
      const { images, nodeGraph } = attachItems(stateOf([...shots, ...uploads]), uploads, { position });
      const after = deriveGraphView(images, nodeGraph);
      expect(after.positions).toMatchObject(before.positions);
      const uploadIds = uploads.map(({ id }) => nodeOf(after, id));
      uploadIds.forEach(uploadId => {
        expect(after.nodes.filter(({ id }) => id !== uploadId && overlaps(after, uploadId, id))).toEqual([]);
      });
    });

    it('moves nothing while the settings of the nodes are hidden', () => {
      const openState: NodeOpenState = { showSettings: false, reopenedIds: new Set() };
      const compact = deriveGraphView(shots, EMPTY_NODE_GRAPH, openState);
      const { images, nodeGraph } = attachItems(stateOf([...shots, ...uploads]), uploads, { position: compact.positions[nodeOf(compact, 'photo1')] }, openState);
      expect(deriveGraphView(images, nodeGraph, openState).positions).toMatchObject(compact.positions);
    });

    it.each(['pic1', 'pic2', 'pic3'])('moves nothing while the settings are hidden and files are dropped on %s', target => {
      const openState: NodeOpenState = { showSettings: false, reopenedIds: new Set() };
      const rows = [...shots, ...[1, 2, 3].map(row => made(`pic${row}`, imageRecipe({ prompt: `Picture ${row}` }), { addedAt: row * 10 + 7 }))];
      const compact = deriveGraphView(rows, EMPTY_NODE_GRAPH, openState);
      const intoId = buildFlowIds(compact).toFlowId(nodeOf(compact, target));
      const { images, nodeGraph } = attachItems(stateOf([...rows, ...uploads]), uploads, { intoId }, openState);
      const after = deriveGraphView(images, nodeGraph, openState);
      expect(nodeGraph.edges).toHaveLength(2);
      rows.forEach(({ id }) => expect(after.positions[nodeOf(after, id)]).toEqual(compact.positions[nodeOf(compact, id)]));
      expect(overlaps(deriveGraphView(images, nodeGraph), 'media:one', 'media:two')).toBe(false);
    });

    it('moves nothing when an upload is wired into one of the videos', () => {
      const [photo] = uploads;
      const state = attachItems(stateOf([...shots, photo]), [photo], { position: { x: clip.x - 340, y: clip.y }, to: { nodeId: nodeOf(before, 'clip1'), port: 'start' } });
      const after = deriveGraphView(state.images, state.nodeGraph);
      expect(state.nodeGraph.edges.map(({ from }) => from.nodeId)).toEqual(['media:one']);
      shots.forEach(({ id }) => expect(after.positions[nodeOf(after, id)]).toEqual(before.positions[nodeOf(before, id)]));
    });
  });

  it('wires an upload that was added from an input', () => {
    const photo = item('photo', { addedAt: 1 });
    const { nodeGraph } = attachItems(stateOf([photo], graphOf({ nodes: [generateNode('n')], positions: { n: { x: 600, y: 0 } } })), [photo], { position: { x: 0, y: 0 }, to: { nodeId: 'n', port: 'source' } });
    expect(nodeGraph.edges.map(({ from, to }) => [from.nodeId, to.nodeId, to.port])).toEqual([['media:photo', 'n', 'source']]);
  });

  it('replaces a file where it stands and keeps what it feeds', () => {
    const old = Object.assign({}, item('old', { addedAt: 1 }), { x: 40, y: 50 });
    const fresh = item('fresh', { addedAt: 9 });
    const graph = graphOf({ nodes: [generateNode('n')], edges: [wire('w', { nodeId: 'media:old' }, 'n', 'source')], positions: { n: { x: 600, y: 0 }, 'media:old': { x: 5, y: 6 } } });
    const next = attachItems(stateOf([old, fresh], graph), [fresh], { replacesId: 'media:old' });
    expect(next.images.map(({ id, x, y }) => [id, x, y])).toEqual([['fresh', 40, 50]]);
    expect(next.nodeGraph.edges[0].from.nodeId).toBe('media:fresh');
    expect(next.nodeGraph.positions['media:fresh']).toEqual({ x: 5, y: 6 });
    const video = item('clip', { mediaType: 'video' });
    const state = stateOf([old, video], graph);
    expect(attachItems(state, [video], { replacesId: 'media:old' })).toBe(state);
  });
});

describe('copies of results', () => {
  it('join the run of the original and change nothing else', () => {
    const graph = graphOf({ runs: { n: [{ runId: 'r', itemIds: ['a', 'b'], signature: 's', at: 1 }] } });
    expect(recordCopies(graph, new Map([['a', ['a2']]])).runs.n[0].itemIds).toEqual(['a', 'a2', 'b']);
    expect(recordCopies(graph, new Map([['other', ['x']]]))).toBe(graph);
  });
});

describe('opening the view', () => {
  const pane = { width: 1200, height: 800 };
  const box = (id: string, x: number): NodeBox => ({ id, position: { x, y: 0 }, width: 336, height: 600 });

  it('shows everything when it stays readable, and the subject at a readable size when not', () => {
    const few = [box('a', 0), box('b', 448)];
    expect(getOpeningViewport(few, { nodeIds: new Set(['b']), anchorId: 'b' }, pane)?.zoom).toBe(1);
    const many = Array.from({ length: 30 }, (_, index) => box(`n${index}`, index * 448));
    const opened = getOpeningViewport(many, { nodeIds: new Set(['n29']), anchorId: 'n29' }, pane);
    if (!opened) throw new Error('Nothing to show');
    expect(opened.zoom).toBeGreaterThanOrEqual(0.7);
    const left = 29 * 448 * opened.zoom + opened.x;
    expect([left >= 0, left + 336 * opened.zoom <= pane.width]).toEqual([true, true]);
  });

  it('keeps the end of a long workflow in view', () => {
    const chain = Array.from({ length: 10 }, (_, index) => box(`n${index}`, index * 448));
    const viewport = getReadableViewport(chain, { nodeIds: new Set(chain.map(({ id }) => id)), anchorId: 'n9' }, pane);
    if (!viewport) throw new Error('Nothing to show');
    const left = 9 * 448 * viewport.zoom + viewport.x;
    expect([viewport.zoom, left > pane.width / 2, left + 336 * viewport.zoom < pane.width]).toEqual([0.7, true, true]);
  });

  it('tells a node that is mostly off screen from one a person can read', () => {
    const viewport = { x: 0, y: 0, zoom: 1 };
    const size = { width: 800, height: 600 };
    const isHidden = (x: number, y = 0, height = 400) => isMostlyOffScreen({ id: 'n', position: { x, y }, width: 300, height }, viewport, size);
    expect([isHidden(0), isHidden(600), isHidden(700), isHidden(900), isHidden(-200), isHidden(0, 450)]).toEqual([false, false, true, true, true, true]);
    expect([isHidden(0, -500, 2000), isHidden(0, 400, 2000)]).toEqual([false, true]);
  });

  it('moves only as far as a node needs', () => {
    expect(revealBox(box('a', 100), { x: 0, y: 90, zoom: 1 }, { width: 1200, height: 900 })).toBeNull();
    expect(revealBox(box('a', 1000), { x: 0, y: 90, zoom: 1 }, { width: 1200, height: 900 })).toEqual({ x: -488, y: 90, zoom: 1 });
    expect(revealBox(box('a', 1000), { x: 0, y: 90, zoom: 1 }, { width: 800, height: 900 })).toEqual({ x: -592, y: 90, zoom: 1 });
  });

  it('keeps the node at the middle of the screen in place when all nodes change size', () => {
    const viewport = { x: -100, y: -1200, zoom: 1 };
    const open = [box('a', 0), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(row => ({ ...box(`b${row}`, 448), position: { x: 448, y: row * 700 } }))];
    const folded = open.map(node => ({ ...node, height: 60, position: { x: node.position.x, y: node.position.y / 7 } }));
    const held = holdPlace(open, folded, viewport, pane);
    const top = (index: number) => folded[index].position.y * held.zoom + held.y;
    expect(top(2)).toBe(open[2].position.y + viewport.y);
    expect([held.x, held.zoom]).toEqual([56, 1]);
    expect(holdPlace(folded, open, held, pane).y).toBeLessThan(held.y);
    expect(holdPlace([], folded, viewport, pane)).toEqual(viewport);
  });

  it('brings a held node back when its top was above the screen', () => {
    const tall = { ...box('a', 400), height: 3000 };
    const held = holdPlace([tall], [{ ...tall, height: 60 }], { x: 0, y: -1200, zoom: 1 }, pane);
    expect(held).toEqual({ x: 0, y: 84, zoom: 1 });
  });

  it('does not leave the screen empty when the workflow became shorter', () => {
    const column = (height: number, step: number) => Array.from({ length: 12 }, (_, row) => ({ ...box(`n${row}`, 400), height, position: { x: 400, y: row * step } }));
    const held = holdPlace(column(600, 700), column(60, 100), { x: 0, y: -7700, zoom: 1 }, pane);
    expect(11 * 100 + 60 + held.y).toBe(pane.height - 72);
  });

  it('finds the workflow that was worked on last', () => {
    const images = [item('a', { addedAt: 1 }), made('b', imageRecipe({ kind: 'image_edit', primaryImageId: 'a' }), { addedAt: 2 }), item('c', { addedAt: 1 })];
    const view = deriveGraphView(images, EMPTY_NODE_GRAPH);
    const newest = getNewestWorkflow(view.nodes, view.edges);
    expect([...newest?.nodeIds ?? []].sort()).toEqual([nodeOf(view, 'a'), nodeOf(view, 'b')].sort());
    expect(newest?.anchorId).toBe(nodeOf(view, 'b'));
    expect(getNewestWorkflow([], [])).toBeNull();
  });
});

describe('wires around nodes', () => {
  const ends = { source: { x: 0, y: 100 }, target: { x: 1000, y: 100 } };
  const blocker: WireBox = { id: 'b', x: 400, y: 0, width: 200, height: 300 };

  it('go straight when nothing is in the way', () => {
    expect(findWireLanes(ends, [])).toEqual([]);
    expect(findWireLanes(ends, [{ ...blocker, y: 500 }])).toEqual([]);
  });

  it('pass above or below a node they do not belong to', () => {
    const [lane] = findWireLanes(ends, [blocker]);
    expect(lane.y < blocker.y || lane.y > blocker.y + blocker.height).toBe(true);
    expect([lane.fromX <= blocker.x, lane.toX >= blocker.x + blocker.width]).toEqual([true, true]);
    expect(getLanePath(ends, [lane])).toContain(`L${lane.toX},${lane.y}`);
  });

  it('do not lie on top of each other', () => {
    const [first] = findWireLanes(ends, [blocker]);
    const [second] = findWireLanes({ source: { x: 0, y: 110 }, target: { x: 1000, y: 110 } }, [blocker], [first]);
    expect(Math.abs(first.y - second.y)).toBeGreaterThanOrEqual(8);
  });
});

describe('keeping the Run button clear', () => {
  const pane = { width: 1200, height: 800 };
  const view = { x: 0, y: 0, zoom: 1 };
  const box = (height: number): NodeBox => ({ id: 'n', position: { x: 100, y: 200 }, width: 300, height });

  it('pans up by exactly what the bottom bar would cover', () => {
    expect(keepBottomClear(box(400), box(600), view, pane)).toEqual({ x: 0, y: -72, zoom: 1 });
  });

  it('stays still while the button is clear, the node shrinks or was out of sight', () => {
    expect(keepBottomClear(box(300), box(500), view, pane)).toBeNull();
    expect(keepBottomClear(box(600), box(590), view, pane)).toBeNull();
    expect(keepBottomClear(box(900), box(1000), view, pane)).toBeNull();
    expect(keepBottomClear(box(2000), box(2400), { ...view, zoom: 0.2 }, pane)).toBeNull();
  });
});
