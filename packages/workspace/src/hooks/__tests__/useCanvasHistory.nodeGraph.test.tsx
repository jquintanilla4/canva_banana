import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { moveNodes, recordRun } from '../../services/nodeGraph/graphEdits';
import { EMPTY_NODE_GRAPH, type NodeGraphState, type TextNode } from '../../services/nodeGraph/types';
import { generateNode, graphOf, item } from '../../services/nodeGraph/__tests__/fixtures';
import { useCanvasHistory, type AppState } from '../useCanvasHistory';

const textGraph = (value: string): NodeGraphState => {
  const node: TextNode = { id: 'text', kind: 'text', text: value };
  return graphOf({ nodes: [node] });
};
const withGraph = (nodeGraph: NodeGraphState, images: AppState['images'] = []): AppState => ({
  images, paths: [], notes: [], nodeGraph,
});
const setup = (initial = withGraph(EMPTY_NODE_GRAPH)) => renderHook(() => useCanvasHistory(initial));
const run = { runId: 'run', itemIds: ['result'], signature: 's', at: 1 };

describe('useCanvasHistory node graph', () => {
  it('starts with an empty graph', () => {
    const { result } = renderHook(() => useCanvasHistory());
    expect(result.current.nodeGraph).toEqual(EMPTY_NODE_GRAPH);
  });

  it('records a graph-only edit as one entry and restores it with undo and redo', () => {
    const { result } = setup();
    act(() => result.current.setState(state => ({ ...state, nodeGraph: textGraph('one') })));
    expect(result.current.historyStatesRef.current).toHaveLength(2);
    expect(result.current.getCanvasDocument().state.nodeGraph).toEqual(textGraph('one'));
    act(() => result.current.undo());
    expect(result.current.nodeGraph).toEqual(EMPTY_NODE_GRAPH);
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.redo());
    expect(result.current.nodeGraph).toEqual(textGraph('one'));
  });

  it('ignores an identical graph, even as a new object', () => {
    const { result } = setup(withGraph(textGraph('one')));
    const before = result.current.nodeGraph;
    act(() => result.current.setState(state => ({ ...state, nodeGraph: structuredClone(state.nodeGraph) })));
    act(() => result.current.replaceState(state => ({ ...state, nodeGraph: structuredClone(state.nodeGraph) })));
    expect(result.current.canUndo).toBe(false);
    expect(result.current.nodeGraph).toBe(before);
  });

  it('records a position change', () => {
    const { result } = setup(withGraph(textGraph('one')));
    act(() => result.current.setState(state => ({ ...state, nodeGraph: moveNodes(state.nodeGraph, { text: { x: 4, y: 8 } }) })));
    expect(result.current.canUndo).toBe(true);
    expect(result.current.nodeGraph.positions).toEqual({ text: { x: 4, y: 8 } });
  });

  it('keeps a run record written with replaceState in the same undo step as its item', () => {
    const { result } = setup(withGraph(graphOf({ nodes: [generateNode('image')] })));
    act(() => result.current.setState(state => ({ ...state, images: [item('result')] })));
    act(() => result.current.replaceState(state => ({ ...state, nodeGraph: recordRun(state.nodeGraph, 'image', run) })));
    expect(result.current.nodeGraph.runs).toEqual({ image: [run] });
    expect(result.current.historyStatesRef.current).toHaveLength(2);
    act(() => result.current.undo());
    expect(result.current.images).toEqual([]);
    expect(result.current.nodeGraph.runs).toEqual({});
    act(() => result.current.redo());
    expect(result.current.nodeGraph.runs).toEqual({ image: [run] });
  });

  it('keeps the graph when another slice is committed', () => {
    const { result } = setup(withGraph(textGraph('one')));
    act(() => result.current.commit({ notes: [{ id: 'note', text: 'Hi' }] }));
    expect(result.current.notes).toHaveLength(1);
    expect(result.current.nodeGraph).toEqual(textGraph('one'));
  });

  it('replaces the graph and clears the history on reset', () => {
    const { result } = setup(withGraph(textGraph('old')));
    act(() => result.current.setState(state => ({ ...state, nodeGraph: textGraph('edited') })));
    act(() => result.current.resetHistory(withGraph(textGraph('opened'))));
    expect(result.current.nodeGraph).toEqual(textGraph('opened'));
    expect(result.current.canUndo).toBe(false);
  });
});
