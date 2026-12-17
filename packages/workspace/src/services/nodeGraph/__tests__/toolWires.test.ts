import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { canConnect, type ConnectionTarget } from '../connections';
import { deriveGraphView, getDeliveredItemId } from '../deriveGraph';
import { connect, duplicateNode, fillSlot } from '../graphEdits';
import { normalizeNodeGraph } from '../guards';
import { createTemplate, insertTemplate } from '../templates';
import type { GraphEdge, NodeGraphState, NodeRunRecord } from '../types';
import { generateNode, graphOf, item, made, imageRecipe, sequentialIds, toolNode, videoNode, wire } from './fixtures';

const photo = item('photo');
const cropped = item('cropped', { metadata: { source: 'derived', revision: 'rev-1' } });
const drawn = made('drawn', imageRecipe(), { addedAt: 1 });
const images: readonly CanvasImage[] = [photo, cropped, drawn];
const record = (itemId: string): NodeRunRecord => ({ runId: `run-${itemId}`, itemIds: [itemId], signature: 's', at: 1, resultRevision: 'rev-1' });
const GRAPH = graphOf({
  nodes: [toolNode('crop', 'crop', {}, { pickedItemId: 'cropped' }), generateNode('draw'), toolNode('resize', 'resize'), videoNode('film'), generateNode('sketch')],
  edges: [wire('in', { nodeId: 'media:photo' }, 'crop', 'source')],
  positions: { crop: { x: 400, y: 0 }, draw: { x: 400, y: 600 }, resize: { x: 800, y: 0 }, film: { x: 800, y: 600 }, sketch: { x: 800, y: 1200 } },
  runs: { crop: [record('cropped')], draw: [record('drawn')] },
});
const withWires = (...edges: GraphEdge[]): NodeGraphState => ({ ...GRAPH, edges: [...GRAPH.edges, ...edges] });
const PINNED = withWires(wire('tool', { nodeId: 'crop', itemId: 'cropped' }, 'film', 'start'), wire('made', { nodeId: 'draw', itemId: 'drawn' }, 'resize', 'source'));
const reopen = (graph: NodeGraphState) => normalizeNodeGraph(JSON.parse(JSON.stringify(graph)));
const sourcesOf = ({ edges }: NodeGraphState) => Object.fromEntries(edges.map(({ id, from }) => [id, from]));
const wireTo = (from: GraphEdge['from'], to: ConnectionTarget) => connect(GRAPH, view(GRAPH), { from, to }, sequentialIds());
const view = (graph: NodeGraphState, items = images) => deriveGraphView(items, graph);

describe('a wire out of a tool node', () => {
  it.each(['cropped', undefined])('is stored without the result it was made from (%s)', itemId => {
    const result = wireTo({ nodeId: 'crop', ...(itemId ? { itemId } : {}) }, { nodeId: 'film', port: 'start' });
    expect(result).toMatchObject({ ok: true });
    expect(result.ok && result.graph.edges.at(-1)?.from).toEqual({ nodeId: 'crop' });
  });

  it('is the same wire with and without its result', () => {
    const wired = withWires(wire('tool', { nodeId: 'crop' }, 'sketch', 'references'));
    expect(canConnect(view(wired), { nodeId: 'crop', itemId: 'cropped' }, { nodeId: 'sketch', port: 'references' })).toEqual({ ok: false, reason: 'already_connected' });
  });

  it('keeps the wire of a generation node on its own result', () => {
    const result = wireTo({ nodeId: 'draw', itemId: 'drawn' }, { nodeId: 'resize', port: 'source' });
    expect(result.ok && result.graph.edges.at(-1)?.from).toEqual({ nodeId: 'draw', itemId: 'drawn' });
  });

  it('follows the node after a project is reopened', () => {
    const graph = reopen(PINNED);
    expect(sourcesOf(graph)).toEqual({ in: { nodeId: 'media:photo' }, tool: { nodeId: 'crop' }, made: { nodeId: 'draw', itemId: 'drawn' } });
  });

  it('is kept once when a saved project holds it with and without its result', () => {
    const graph = reopen(withWires(wire('first', { nodeId: 'crop', itemId: 'cropped' }, 'sketch', 'references'), wire('second', { nodeId: 'crop' }, 'sketch', 'references', 1), wire('other', { nodeId: 'media:photo' }, 'sketch', 'references', 2)));
    expect(graph.edges.map(({ id }) => id)).toEqual(['in', 'first', 'other']);
  });

  it('gives the new result of the node when the old one was edited by hand and stays on the canvas', () => {
    const again = item('again', { metadata: { source: 'derived', revision: 'rev-2' } });
    const rerun = { ...PINNED, runs: { ...PINNED.runs, crop: [record('again')] }, nodes: PINNED.nodes.map(node => (node.id === 'crop' ? { ...node, pickedItemId: 'again' } : node)) };
    const now = view(rerun, [...images, again]);
    const [input] = now.edges.filter(({ to }) => to.nodeId === 'film');
    expect(input.from).toEqual({ nodeId: 'crop' });
    expect(getDeliveredItemId(now.nodes, input.from)).toBe('again');
    expect(now.nodeIdByItemId.get('cropped')).toBe('media:cropped');
    expect(canConnect(now, { nodeId: 'media:cropped' }, { nodeId: 'sketch', port: 'references' })).toMatchObject({ ok: true });
  });

  it('stays free of its result when the node after it is duplicated', () => {
    const copied = duplicateNode(PINNED, view(PINNED), 'film', { at: 9, position: { x: 0, y: 900 } }, sequentialIds());
    expect(copied?.graph.edges.filter(({ to }) => to.nodeId === copied.nodeId).map(({ from }) => from)).toEqual([{ nodeId: 'crop' }]);
  });

  it('goes into a saved workflow and comes out of it without its result', () => {
    const saved = createTemplate(view(PINNED), ['crop', 'film'], { id: 'template', name: 'Crop and film', createdAt: 1 });
    if (saved.ok === false) throw new Error(saved.reason);
    const { graph, nodeIds } = insertTemplate(PINNED, view(PINNED), saved.template, { center: { x: 0, y: 0 }, at: 900 }, sequentialIds());
    const copies = new Set(nodeIds);
    expect(graph.edges.filter(({ from }) => copies.has(from.nodeId)).map(({ from }) => Object.keys(from))).toEqual([['nodeId'], ['nodeId']]);
  });

  it('is written without a result when a slot is filled from the node', () => {
    const slotted = graphOf({ ...GRAPH, nodes: [...GRAPH.nodes, { id: 'slot', kind: 'media', itemId: null, accepts: 'image' }], edges: [...GRAPH.edges, wire('empty', { nodeId: 'slot' }, 'film', 'start')] });
    const filled = fillSlot(slotted, view(slotted), 'slot', cropped);
    if (filled.ok === false) throw new Error(filled.reason);
    expect(filled.graph.edges.find(({ to }) => to.nodeId === 'film')?.from).toEqual({ nodeId: 'crop' });
  });
});
