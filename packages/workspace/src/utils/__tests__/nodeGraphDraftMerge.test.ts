import { describe, expect, it } from 'vitest';
import { recordRun } from '../../services/nodeGraph/graphEdits';
import { EMPTY_NODE_GRAPH, type GraphEdge, type NodeGraphState, type TextNode } from '../../services/nodeGraph/types';
import { generateNode, graphOf, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { rebaseNodeGraphDraft } from '../nodeGraphDraftMerge';

const text = (id: string, value = ''): TextNode => ({ id, kind: 'text', text: value });
const merge = (baseline: NodeGraphState, graph: NodeGraphState, latest: NodeGraphState) => (
  rebaseNodeGraphDraft({ baseline, graph }, latest)
);
const run = { runId: 'run', itemIds: ['item'], signature: 's', at: 1 };
const toImage = (id: string): GraphEdge => wire(id, { nodeId: 'text' }, 'image', 'prompt');

describe('rebaseNodeGraphDraft', () => {
  const baseline = graphOf({ nodes: [text('text', 'old'), generateNode('image')], edges: [toImage('old-wire')], positions: { text: { x: 0, y: 0 } } });

  it('returns the same draft while the committed graph has not changed', () => {
    const draft = { baseline, graph: graphOf({ nodes: [text('text', 'new')] }) };
    expect(rebaseNodeGraphDraft(draft, baseline)).toBe(draft);
  });

  it('keeps a run that landed on the node being edited, with its picked result', () => {
    const typed = { ...baseline, nodes: [baseline.nodes[0], generateNode('image', { title: 'Typed' })] };
    const { graph, baseline: nextBaseline } = merge(baseline, typed, recordRun(baseline, 'image', run));
    expect(graph.runs).toEqual({ image: [run] });
    expect(graph.nodes[1]).toMatchObject({ title: 'Typed', pickedItemId: 'item' });
    expect(nextBaseline.runs).toEqual({ image: [run] });
  });

  it('applies staged additions, changes and deletions on top of committed ones', () => {
    const staged = { ...baseline, nodes: [text('text', 'typed'), baseline.nodes[1], text('staged')], edges: [], positions: { staged: { x: 5, y: 5 } } };
    const latest = { ...baseline, nodes: [...baseline.nodes, text('landed')], edges: [...baseline.edges, toImage('landed-wire')], positions: { ...baseline.positions, landed: { x: 9, y: 9 } } };
    const { graph } = merge(baseline, staged, latest);
    expect(graph.nodes.map(node => node.id)).toEqual(['text', 'image', 'landed', 'staged']);
    expect(graph.nodes[0]).toMatchObject({ text: 'typed' });
    expect(graph.edges.map(edge => edge.id)).toEqual(['landed-wire']);
    expect(graph.positions).toEqual({ landed: { x: 9, y: 9 }, staged: { x: 5, y: 5 } });
  });

  it('does not revive a node that was removed, and leaves no run or wire behind for it', () => {
    const removed = { ...baseline, nodes: [baseline.nodes[0]], edges: [] };
    const latest = recordRun({ ...baseline, edges: [...baseline.edges, toImage('landed-wire')] }, 'image', run);
    const { graph } = merge(baseline, removed, latest);
    expect(graph.nodes.map(node => node.id)).toEqual(['text']);
    expect(graph.edges).toEqual([]);
    expect(graph.runs).toEqual({});
  });

  it('carries a draft that changed nothing onto the newest graph', () => {
    expect(merge(baseline, baseline, EMPTY_NODE_GRAPH).graph).toEqual(EMPTY_NODE_GRAPH);
  });
});
