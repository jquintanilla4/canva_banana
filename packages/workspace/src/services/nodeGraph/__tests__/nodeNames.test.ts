import { describe, expect, it } from 'vitest';
import { rebaseNodeGraphDraft } from '../../../utils/nodeGraphDraftMerge';
import { deriveGraphView } from '../deriveGraph';
import { renameNode, replaceMedia } from '../graphEdits';
import { normalizeNodeGraph } from '../guards';
import { cleanNodeName, MAX_NODE_NAME_CHARS } from '../nodeNames';
import type { NodeGraphState } from '../types';
import { generateNode, graphOf, imageRecipe, item, made } from './fixtures';

const photo = item('photo', { addedAt: 1 });
const fox = made('fox', imageRecipe(), { addedAt: 2 });
const tree = item('tree', { addedAt: 3 });
const IMAGES = [photo, fox, tree];
const rename = (graph: NodeGraphState, nodeId: string, name: string): NodeGraphState => renameNode(graph, deriveGraphView(IMAGES, graph), nodeId, name, () => 'made-id');

describe('node names', () => {
  it('keeps one tidy line of at most 80 characters', () => {
    expect(cleanNodeName('  Hero\n\tshot  ')).toBe('Hero shot');
    expect([...cleanNodeName('🦊'.repeat(200))]).toHaveLength(MAX_NODE_NAME_CHARS);
    expect(cleanNodeName(' \n ')).toBe('');
  });

  it('names a made node, and an empty name brings the normal one back', () => {
    const graph = graphOf({ nodes: [generateNode('draft')] });
    const named = rename(graph, 'draft', 'Hero shot');
    expect(named.nodes[0]).toMatchObject({ title: 'Hero shot' });
    expect(rename(named, 'draft', '')).toEqual(graph);
  });

  it('names an image without turning it into a stored node', () => {
    const named = rename(graphOf(), 'media:photo', 'Sky');
    expect(named.nodes).toEqual([]);
    expect(named.mediaNames).toEqual({ 'media:photo': 'Sky' });
    expect(deriveGraphView(IMAGES, named).nodes.find(({ id }) => id === 'media:photo')).toMatchObject({ title: 'Sky' });
    expect('mediaNames' in rename(named, 'media:photo', '')).toBe(false);
  });

  it('stores a node that came from a result when it is named', () => {
    const view = deriveGraphView(IMAGES, graphOf());
    const derived = view.nodes.find(({ kind }) => kind === 'generate');
    const named = renameNode(graphOf(), view, derived?.id ?? '', 'Fox', () => 'made-id');
    expect(named.nodes).toEqual([expect.objectContaining({ title: 'Fox' })]);
  });

  it('comes back from a saved file, tidied, and drops what is not a name', () => {
    const named = rename(rename(graphOf({ nodes: [generateNode('draft')] }), 'draft', 'Hero shot'), 'media:photo', 'Sky');
    expect(normalizeNodeGraph(JSON.parse(JSON.stringify(named)))).toEqual(named);
    const broken = normalizeNodeGraph({ ...named, mediaNames: { 'media:photo': 7, 'media:fox': '  ', 'media:x': ' Good\n' } });
    expect(broken.mediaNames).toEqual({ 'media:x': 'Good' });
    expect('mediaNames' in normalizeNodeGraph({ ...graphOf() })).toBe(false);
  });

  it('keeps a name given while another change was waiting to be saved', () => {
    const baseline = graphOf({ nodes: [generateNode('draft')] });
    const latest = rename(baseline, 'media:photo', 'Sky');
    const staged = rename(baseline, 'media:tree', 'Tree');
    expect(rebaseNodeGraphDraft({ baseline, graph: staged }, latest).graph.mediaNames).toEqual({ 'media:photo': 'Sky', 'media:tree': 'Tree' });
  });

  it('follows an image that is replaced by another one', () => {
    const named = rename(graphOf(), 'media:photo', 'Sky');
    const replaced = replaceMedia(named, deriveGraphView(IMAGES, named), 'media:photo', item('next'), () => 'made-id');
    expect(replaced?.graph.mediaNames).toEqual({ 'media:next': 'Sky' });
  });
});
