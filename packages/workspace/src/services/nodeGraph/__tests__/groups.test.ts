import { describe, expect, it } from 'vitest';
import { rebaseNodeGraphDraft } from '../../../utils/nodeGraphDraftMerge';
import { deriveGraphView } from '../deriveGraph';
import { duplicateNode, fillSlot, keepPlaces, materializeNode, removeNodes, replaceMedia, tidy } from '../graphEdits';
import { createGroup, getGroupFrame, MAX_GROUP_TITLE_CHARS, removeGroup, updateGroup } from '../groups';
import { normalizeNodeGraph } from '../guards';
import type { GraphEdge, NodeGroup } from '../types';
import { generateNode, graphOf, imageRecipe, item, made, nodeOf, sequentialIds } from './fixtures';

const group = (id: string, nodeIds: string[], overrides: Partial<NodeGroup> = {}): NodeGroup => ({ id, title: id, color: 'image', nodeIds, ...overrides });
const wire = (id: string, from: string, to: string): GraphEdge => ({ id, from: { nodeId: from }, to: { nodeId: to, port: 'source', order: 0 } });
const reload = (graph: unknown) => normalizeNodeGraph(JSON.parse(JSON.stringify(graph)));

describe('group edits', () => {
  const graph = graphOf({ nodes: [generateNode('a'), generateNode('b'), generateNode('c')] });

  it('keeps each node in one group and drops a group that loses its last node', () => {
    const first = createGroup(createGroup(graph, group('one', ['a', 'b'])), group('two', ['b', 'c', 'c']));
    expect(first.groups).toEqual([group('one', ['a']), group('two', ['b', 'c'])]);
    expect(createGroup(first, group('three', ['a'])).groups?.map(({ id }) => id)).toEqual(['two', 'three']);
    expect(createGroup(graph, group('none', []))).toBe(graph);
  });

  it('renames, recolours and ungroups without touching the nodes', () => {
    const grouped = createGroup(graph, group('one', ['a']));
    const changed = updateGroup(grouped, 'one', { title: `  ${'x'.repeat(200)}`, color: 'video' });
    expect(changed.groups).toEqual([group('one', ['a'], { title: 'x'.repeat(MAX_GROUP_TITLE_CHARS), color: 'video' })]);
    expect(updateGroup(grouped, 'one', { title: '   ' })).toBe(grouped);
    expect(updateGroup(grouped, 'missing', { color: 'text' })).toBe(grouped);
    const ungrouped = removeGroup(changed, 'one');
    expect(ungrouped).toEqual(graph);
    expect('groups' in ungrouped).toBe(false);
  });

  it('forgets deleted nodes and the group that only held them', () => {
    const grouped = createGroup(createGroup(graph, group('one', ['a', 'b'])), group('two', ['c']));
    expect(removeNodes(grouped, [], ['b', 'c']).graph.groups).toEqual([group('one', ['a'])]);
  });

  it('puts a duplicate in the group of its original', () => {
    const grouped = createGroup(graph, group('one', ['a']));
    const copy = duplicateNode(grouped, deriveGraphView([], grouped), 'a', { at: 1, position: { x: 0, y: 0 } }, () => 'copy');
    expect(copy?.graph.groups).toEqual([group('one', ['a', 'copy'])]);
  });
});

describe('group members that change id', () => {
  it('follows a canvas node that becomes a stored node', () => {
    const images = [made('fox', imageRecipe())];
    const nodeId = nodeOf(deriveGraphView(images, graphOf()), 'fox');
    const grouped = createGroup(graphOf(), group('one', [nodeId]));
    const stored = materializeNode(grouped, deriveGraphView(images, grouped), nodeId, sequentialIds());
    expect(stored?.graph.groups?.[0].nodeIds).toEqual([stored?.nodeId]);
  });

  it('follows a slot that gets a file and an item that is replaced', () => {
    const photo = item('photo');
    const slots = createGroup(graphOf({ nodes: [{ id: 'slot', kind: 'media', itemId: null }] }), group('one', ['slot']));
    const filled = fillSlot(slots, deriveGraphView([photo], slots), 'slot', photo);
    expect(filled.ok && filled.graph.groups?.[0].nodeIds).toEqual(['media:photo']);

    const media = createGroup(graphOf(), group('one', ['media:photo']));
    const other = item('other');
    expect(replaceMedia(media, deriveGraphView([photo], media), 'media:photo', other, sequentialIds())?.graph.groups?.[0].nodeIds).toEqual(['media:other']);
  });

  it('shows only the members that still exist', () => {
    const grouped = createGroup(createGroup(graphOf(), group('one', ['media:photo', 'media:gone'])), group('two', ['media:lost']));
    expect(deriveGraphView([item('photo')], grouped).groups).toEqual([group('one', ['media:photo'])]);
  });
});

describe('groups in files', () => {
  it('round-trips a group and leaves a file without groups as it was', () => {
    const graph = createGroup(graphOf({ nodes: [generateNode('a')] }), group('one', ['a', 'media:photo'], { title: 'Intro shots', color: 'audio' }));
    expect(reload(graph)).toEqual(graph);
    expect('groups' in reload(graphOf({ nodes: [generateNode('a')] }))).toBe(false);
  });

  it('repairs broken groups', () => {
    const { groups } = reload({
      ...graphOf({ nodes: [generateNode('a'), generateNode('b')] }),
      groups: [
        { id: 'one', title: 5, color: 'pink', nodeIds: ['a', 'a', 'missing', 7] }, { id: 'one', title: 'again', color: 'text', nodeIds: ['b'] },
        { id: 'empty', title: 'x', color: 'text', nodeIds: ['missing'] }, { id: 'late', title: 'x', color: 'text', nodeIds: ['a'] }, null, { title: 'no id', nodeIds: ['b'] },
      ],
    });
    expect(groups).toEqual([group('one', ['a'], { title: '', color: 'image' })]);
  });

  it('merges a group made while another change landed', () => {
    const baseline = graphOf({ nodes: [generateNode('a'), generateNode('b')] });
    const latest = { ...baseline, nodes: [baseline.nodes[0]] };
    const staged = createGroup(baseline, group('one', ['a', 'b']));
    expect(rebaseNodeGraphDraft({ graph: staged, baseline }, latest).graph.groups).toEqual([group('one', ['a'])]);
  });
});

describe('group layout', () => {
  const nodes = ['a', 'b', 'c', 'd'].map(id => generateNode(id));
  const graph = createGroup(graphOf({ nodes, edges: [wire('1', 'a', 'b'), wire('2', 'b', 'c'), wire('3', 'a', 'd'), wire('4', 'd', 'c')] }), group('one', ['b', 'd']));

  it('keeps other nodes out of the frame after tidying', () => {
    const view = deriveGraphView([], tidy(graph));
    const frame = getGroupFrame(['b', 'd'].map(id => ({ ...view.positions[id], ...view.sizes[id] })));
    ['a', 'c'].forEach(id => {
      const { x, y } = view.positions[id];
      const { width, height } = view.sizes[id];
      const isInside = frame !== null && x < frame.x + frame.width && frame.x < x + width && y < frame.y + frame.height && frame.y < y + height;
      expect(isInside).toBe(false);
    });
  });

  it('pins every member when one of them is placed', () => {
    const loose = createGroup(graphOf({ nodes }), group('one', ['a', 'b']));
    expect(Object.keys(keepPlaces(loose, deriveGraphView([], loose), ['a']).positions).sort()).toEqual(['a', 'b']);
  });
});
