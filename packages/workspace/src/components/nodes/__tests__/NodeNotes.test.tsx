import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachItems } from '../../../hooks/useNodeGraphEdits';
import { generateNode, graphOf, item } from '../../../services/nodeGraph/__tests__/fixtures';
import type { NodeGraphState } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasNote } from '../../../types';

const positions = { story: { x: 0, y: 0 } };
const story: Partial<NodeGraphState> = { nodes: [{ id: 'story', kind: 'text', text: 'Once' }], positions };
const noteOn = (id: string, label: number, nodeId = 'story'): CanvasNote => ({ id, text: '', label, nodeId });

const open = (graph: Partial<NodeGraphState>, notes: CanvasNote[] = []) => {
  const workspace = openNodeWorkspace({ nodeGraph: graphOf(graph), notes });
  act(() => workspace.current().changeMode('nodes'));
  return workspace;
};

const pressAddNote = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Node options' }));
  fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: /Add note/ }));
};

describe('notes on a node', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['a text node', story],
    ['a node that never ran', { nodes: [generateNode('story')], positions }],
    ['an empty node', { nodes: [{ id: 'story', kind: 'media', itemId: null }], positions }],
  ] satisfies Array<[string, Partial<NodeGraphState>]>)('can be added to %s', async (_name, graph) => {
    const { handlers } = open(graph);
    await pressAddNote();
    expect(handlers.createNote).toHaveBeenCalledExactlyOnceWith({ nodeId: 'story' });
  });

  it('show as numbers on the node and open in the notes pane', () => {
    const { handlers } = open(story, [noteOn('a', 1), noteOn('b', 2), noteOn('c', 3), noteOn('d', 4), noteOn('other', 5, 'gone')]);
    const badges = within(screen.getByTestId('node-notes'));
    expect(badges.getAllByRole('button')).toHaveLength(3);
    fireEvent.click(badges.getByRole('button', { name: 'Open note 2' }));
    expect(handlers.openNote).toHaveBeenLastCalledWith('b');
    fireEvent.click(badges.getByRole('button', { name: '2 more notes' }));
    expect(handlers.openNote).toHaveBeenLastCalledWith('c');
  });

  it('name their node for the notes pane, also in the canvas view, until it is deleted', () => {
    const workspace = openNodeWorkspace({ nodeGraph: graphOf(story), notes: [noteOn('a', 1)] });
    expect(workspace.current().noteNodeNames).toEqual({ story: 'Text' });
    act(() => workspace.history().setState(state => ({ ...state, nodeGraph: graphOf() })));
    expect(workspace.current().noteNodeNames).toEqual({});
    expect(workspace.history().notes).toHaveLength(1);
    act(() => workspace.history().undo());
    expect(workspace.current().noteNodeNames).toEqual({ story: 'Text' });
  });

  it('lead from the canvas view to their node', async () => {
    const workspace = openNodeWorkspace({ nodeGraph: graphOf(story), notes: [noteOn('a', 1)] });
    act(() => workspace.current().showNode('gone'));
    expect(workspace.current().view.layout.effectiveMode).toBe('canvas');
    act(() => workspace.current().showNode('story'));
    expect(workspace.current().view.layout.effectiveMode).not.toBe('canvas');
    await waitFor(() => expect(workspace.current().graph.selectedNodeIds).toEqual(['story']));
  });

  it('move onto the file that fills an empty node, and back again on undo', () => {
    const workspace = open({ nodes: [{ id: 'story', kind: 'media', itemId: null }], positions }, [noteOn('a', 1)]);
    const photo = item('photo', { addedAt: 1 });
    act(() => workspace.history().setState(state => attachItems({ ...state, images: [photo] }, [photo], { slotId: 'story' })));
    expect(workspace.history().notes).toEqual([{ id: 'a', text: '', label: 1, anchor: expect.any(Object) }]);
    expect(screen.getByRole('button', { name: 'Open note 1' })).not.toBeNull();
    act(() => workspace.history().undo());
    expect(workspace.history().notes).toEqual([noteOn('a', 1)]);
  });

  it('do not leave the canvas while a crop or transform is open there', () => {
    const workspace = openNodeWorkspace({ nodeGraph: graphOf(story), notes: [noteOn('a', 1)], locked: true });
    act(() => workspace.current().showNode('story'));
    expect(workspace.current().view.layout.effectiveMode).toBe('canvas');
  });
});
