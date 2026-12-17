import { act, cleanup, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, klingNode } from '../../../services/nodeGraph/__tests__/fixtures';
import type { GraphNode } from '../../../services/nodeGraph/types';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const pictures = ['a', 'b', 'c'].map((id, index) => item(id, { addedAt: index + 1 }));
const mediaIds = pictures.map(({ id }) => `media:${id}`);
const google = generateNode('n', { recipe: { provider: 'google', modelId: 'gemini', modelMode: 'image', prompt: '', options: {} } });

const open = (options: HarnessOptions) => {
  const workspace = openNodeWorkspace(options);
  act(() => workspace.current().changeMode('nodes'));
  const { handlers, history } = workspace;
  handlers.onFilesDrop.mockImplementation(async (files, _point, place) => {
    const added = Array.from(files).map(({ name }) => item(name));
    act(() => history().setState(state => (place ? place(state, added) : state)));
    return added.map(({ id }) => id);
  });
  const root = workspace.container.querySelector<HTMLElement>('[data-node-view-root]');
  if (!root) throw new Error('The node view is not on screen');
  const nodeElement = (id: string) => document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`) ?? root;
  const send = (kind: 'dragOver' | 'drop', target: Element, names: string[], types = ['Files']) => {
    const event = createEvent[kind](target);
    Object.defineProperty(event, 'dataTransfer', { value: { files: names.map(name => new File(['x'], name)), types } });
    fireEvent(target, event);
  };
  const drop = (target: Element, names: string[], types?: string[]) => act(async () => send('drop', target, names, types));
  const add = (name: string) => fireEvent.click(within(screen.getByRole('toolbar', { name: 'Add to the workflow' })).getByRole('button', { name }));
  const wires = () => workspace.graph().edges.map(({ from, to }) => `${from.nodeId} > ${to.port}`);
  const select = (ids: string[]) => act(() => workspace.current().graph.selectNodes(ids));
  return { ...workspace, root, nodeElement, send, drop, add, wires, select, selected: () => workspace.current().graph.selectedNodeIds };
};

describe('bringing pictures into nodes', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('connects the selected pictures to a node added from the bar, in one undo step', () => {
    const { add, select, wires, graph, history } = open({ images: pictures });
    select(mediaIds);
    add('Generate image');
    expect(wires()).toEqual(['media:a > source', 'media:b > references', 'media:c > references']);
    act(() => history().undo());
    expect([graph().nodes, graph().edges]).toEqual([[], []]);
  });

  it('leaves a new text node and a node that was never run unconnected', () => {
    const { add, select, wires, graph } = open({ images: pictures });
    select([mediaIds[0]]);
    add('Text');
    add('Generate image');
    add('Generate video');
    expect(graph().nodes).toHaveLength(3);
    expect(wires()).toEqual([]);
  });

  it('adds a node without a word when the selection does not fit it, and names what was left out when some did', async () => {
    const { add, select, wires } = open({ images: [...pictures, item('voice', { mediaType: 'audio', addedAt: 9 })] });
    select(['media:voice']);
    add('Generate image');
    expect(wires()).toEqual([]);
    expect(screen.queryByText(/Not connected/)).toBeNull();
    select([mediaIds[0], 'media:voice']);
    add('Generate image');
    expect(wires()).toEqual(['media:a > source']);
    expect((await screen.findAllByText(/Not connected: .*voice.*another kind of media/)).length).toBeGreaterThan(0);
  });

  it('connects files dropped on a node, selects it and says what did not fit', async () => {
    const { drop, nodeElement, wires, selected, history } = open({ nodeGraph: graphOf({ nodes: [google], positions: { n: { x: 800, y: 100 } } }) });
    await drop(nodeElement('n'), ['one.png', 'two.png']);
    expect(wires()).toEqual(['media:one.png > source']);
    await waitFor(() => expect(selected()).toEqual(['n']));
    expect((await screen.findAllByText(/Not connected: .*Limit: 1/)).length).toBeGreaterThan(0);
    act(() => history().undo());
    expect([history().images, wires()]).toEqual([[], []]);
  });

  it('shows where files will go while they are dragged over a node', () => {
    const { send, nodeElement, root } = open({ images: pictures, nodeGraph: graphOf({ nodes: [klingNode('n')], positions: { n: { x: 800, y: 100 } } }) });
    send('dragOver', nodeElement('n'), []);
    expect(screen.getByText(/^Drop to connect to Kling/)).toBeTruthy();
    send('dragOver', nodeElement('media:a'), []);
    expect(screen.queryByText(/^Drop to connect/)).toBeNull();
    send('dragOver', nodeElement('n'), []);
    fireEvent.dragLeave(root, { relatedTarget: null });
    expect(screen.queryByText(/^Drop to connect/)).toBeNull();
  });

  it('keeps files dropped on a picture apart from it and selects them', async () => {
    const { drop, nodeElement, wires, selected } = open({ images: pictures });
    await drop(nodeElement('media:a'), ['one.png', 'two.png']);
    expect(wires()).toEqual([]);
    await waitFor(() => expect(selected()).toEqual(['media:one.png', 'media:two.png']));
  });

  it('explains that a link cannot be added, and ignores dragged text', async () => {
    const { drop, root, handlers } = open({ images: pictures });
    await drop(root, [], ['text/plain']);
    expect(handlers.refuseLink).not.toHaveBeenCalled();
    await drop(root, [], ['text/uri-list', 'text/html']);
    expect(handlers.refuseLink).toHaveBeenCalledTimes(1);
    expect(handlers.onFilesDrop).not.toHaveBeenCalled();
  });

  it('pastes into a selected empty slot, and beside the selection otherwise', async () => {
    const slot: GraphNode = { id: 'slot', kind: 'media', itemId: null };
    const { current, select, graph, history } = open({ nodeGraph: graphOf({ nodes: [slot], positions: { slot: { x: 40, y: 50 } } }) });
    const paste = (name: string) => act(async () => current().pasteFiles([new File(['x'], name)]));
    select(['slot']);
    await paste('one.png');
    expect([graph().nodes, graph().positions['media:one.png']]).toEqual([[], { x: 40, y: 50 }]);
    select(['media:one.png']);
    await paste('two.png');
    expect(graph().positions['media:two.png'].x).toBeGreaterThan(200);
    expect(history().images).toHaveLength(2);
  });
});
