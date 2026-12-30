import { act, cleanup, createEvent, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { FinalConnectionState } from '@xyflow/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNodeConnections } from '../../../hooks/useNodeConnections';
import type { NodeLink } from '../../../hooks/useNodeGraphEdits';
import { generateNode, graphOf, imageRecipe, item, klingNode, made, videoNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { deriveGraphView } from '../../../services/nodeGraph/deriveGraph';
import type { ConnectResult } from '../../../services/nodeGraph/graphEdits';
import type { GraphNode } from '../../../services/nodeGraph/types';
import { openNodeWorkspace, translate, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { Point } from '../../../types';

const textNode = (id: string, text = 'A fox'): GraphNode => ({ id, kind: 'text', text });
const inARow = (...ids: string[]) => Object.fromEntries(ids.map((id, index) => [id, { x: index * 500, y: 0 }]));

const open = (options: HarnessOptions) => {
  const workspace = openNodeWorkspace(options);
  act(() => workspace.current().changeMode('nodes'));
  const node = (id: string): HTMLElement => {
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
    if (!element) throw new Error(`Node ${id} is not on screen`);
    return element;
  };
  const handle = (id: string, port: string): HTMLElement => {
    const element = node(id).querySelector<HTMLElement>(`[data-handleid="${port}"]`);
    if (!element) throw new Error(`Node ${id} has no ${port}`);
    return element;
  };
  const wires = () => workspace.graph().edges.map(({ from, to }) => `${from.nodeId} > ${to.nodeId}.${to.port}`);
  const choose = async (role: 'menuitem', name: string | RegExp) => fireEvent.click(await screen.findByRole(role, { name }));
  return { ...workspace, node, handle, wires, choose };
};

const connectingIn = (workspace: ReturnType<typeof open>, selectedIds: readonly string[] = []) => {
  const notify = vi.fn<(message: string) => void>();
  const onDropOnPane = vi.fn<(link: NodeLink, point: Point) => void>();
  const { result } = renderHook(() => useNodeConnections({
    edits: workspace.current().nodeViewProps.edits, nodes: workspace.current().graph.nodes, selectedIds, notify, announce: vi.fn(), onDropOnPane, t: translate,
  }));
  const drop = (from: { nodeId: string; id: string; type: 'source' | 'target' }, to?: { nodeId: string; id: string; type: 'source' | 'target' }) => act(() => {
    result.current.onConnectStart(new MouseEvent('mousedown'), { nodeId: from.nodeId, handleId: from.id, handleType: from.type });
    result.current.onConnectEnd(new MouseEvent('mouseup', { clientX: 40, clientY: 50 }), { fromHandle: from, toHandle: to ?? null } as FinalConnectionState);
  });
  return { result, notify, onDropOnPane, drop };
};

describe('wiring nodes', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds text, picture and video nodes from an empty project', async () => {
    const { graph, wires, choose, current } = open({});
    const empty = screen.getByRole('heading', { name: 'Build a workflow' }).parentElement;
    if (!empty) throw new Error('There is no empty state');
    expect(within(empty).getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Text', 'Generate image', 'Generate video']);
    fireEvent.click(within(empty).getByRole('button', { name: 'Text' }));
    const [{ id: textId }] = graph().nodes;
    expect(current().graph.selectedNodeIds).toEqual([textId]);
    const output = await waitFor(() => {
      const element = document.querySelector(`[data-id="${textId}"] [data-handleid="output"]`);
      if (!element) throw new Error('No output yet');
      return element;
    });
    fireEvent.click(output);
    await choose('menuitem', 'Generate image');
    const imageId = graph().nodes[1].id;
    expect(wires()).toEqual([`${textId} > ${imageId}.prompt`]);
    const bar = screen.getByRole('toolbar', { name: 'Add to the workflow' });
    fireEvent.click(within(bar).getByRole('button', { name: 'Generate video' }));
    const places = graph().nodes.map(({ id }) => graph().positions[id].x);
    expect(places[2]).toBeGreaterThan(places[1]);
    expect(new Set(places).size).toBe(3);
  });

  it('adds a wired node in one step and offers only what fits', async () => {
    const { graph, handle, choose, history } = open({ nodeGraph: graphOf({ nodes: [videoNode('clip')], positions: inARow('clip') }) });
    fireEvent.click(handle('clip', 'prompt'));
    const menu = await screen.findByRole('menu', { name: 'Add node' });
    expect(within(menu).getAllByRole('menuitem').map(({ textContent }) => textContent)).toEqual(['Text', 'Write with AI', 'Transcribe']);
    await choose('menuitem', 'Text');
    expect([graph().nodes.length, graph().edges.length]).toEqual([2, 1]);
    act(() => history().undo());
    expect([graph().nodes.length, graph().edges.length]).toEqual([1, 0]);
    expect(history().canUndo).toBe(false);
  });

  it('connects and disconnects with the keyboard', async () => {
    const { node, wires, choose } = open({ nodeGraph: graphOf({ nodes: [textNode('words'), generateNode('picture')], positions: inARow('words', 'picture') }) });
    node('words').focus();
    fireEvent.keyDown(node('words'), { key: 'c' });
    expect(await screen.findByRole('menu', { name: 'Connect to' })).toBeTruthy();
    await choose('menuitem', 'GPT Image 2.6 Sunburst: Text');
    expect(wires()).toEqual(['words > picture.prompt']);
    expect(document.activeElement).toBe(node('words'));
    fireEvent.keyDown(node('picture'), { key: 'C', shiftKey: true });
    await choose('menuitem', 'Text: Text');
    expect(wires()).toEqual([]);
  });

  it('connects by dropping a wire on an input, on a node, or from an input', () => {
    const photo = item('photo', { addedAt: 1 });
    const workspace = open({ images: [photo], nodeGraph: graphOf({ nodes: [textNode('words'), generateNode('picture')], positions: inARow('words', 'media:photo', 'picture') }) });
    const { drop } = connectingIn(workspace);
    drop({ nodeId: 'words', id: 'output', type: 'source' }, { nodeId: 'picture', id: 'prompt', type: 'target' });
    expect(workspace.wires()).toEqual(['words > picture.prompt']);
    drop({ nodeId: 'picture', id: 'source', type: 'target' }, { nodeId: 'media:photo', id: 'output', type: 'source' });
    expect(workspace.wires()).toContain('media:photo > picture.source');
    document.elementFromPoint = () => workspace.node('picture');
    drop({ nodeId: 'media:photo', id: 'output', type: 'source' });
    expect(workspace.wires()).toContain('media:photo > picture.references');
    document.elementFromPoint = () => null;
  });

  it('offers a new node when a wire is dropped on empty space', () => {
    const workspace = open({ nodeGraph: graphOf({ nodes: [textNode('words'), generateNode('picture')], positions: inARow('words', 'picture') }) });
    const { drop, onDropOnPane, notify } = connectingIn(workspace);
    document.elementFromPoint = () => null;
    drop({ nodeId: 'words', id: 'output', type: 'source' });
    expect(onDropOnPane).toHaveBeenLastCalledWith({ from: { nodeId: 'words' } }, { x: 40, y: 50 });
    drop({ nodeId: 'picture', id: 'source', type: 'target' });
    expect(onDropOnPane).toHaveBeenLastCalledWith({ to: { nodeId: 'picture', port: 'source' } }, { x: 40, y: 50 });
    expect(notify).not.toHaveBeenCalled();
    expect(workspace.graph().edges).toEqual([]);
  });

  it('says why a wire was refused and changes nothing', () => {
    const photo = item('photo', { addedAt: 1 });
    const workspace = open({
      images: [photo],
      nodeGraph: graphOf({
        nodes: [textNode('words'), { id: 'slot', kind: 'media', itemId: null }, generateNode('first'), generateNode('second')],
        edges: [wire('a', { nodeId: 'first' }, 'second', 'source')],
        positions: inARow('words', 'slot', 'first', 'second', 'media:photo'),
      }),
    });
    const { drop, notify } = connectingIn(workspace);
    const { edges } = workspace.graph();
    const refuse = (from: string, to: string, port: string) => {
      notify.mockClear();
      drop({ nodeId: from, id: 'output', type: 'source' }, { nodeId: to, id: port, type: 'target' });
      return notify.mock.calls[0]?.[0];
    };
    expect(refuse('words', 'first', 'source')).toBe('This input takes another kind of media');
    expect(refuse('slot', 'first', 'source')).toBe('Add a file to this node first');
    expect(refuse('second', 'first', 'source')).toBe('That would make a loop');
    expect(refuse('first', 'first', 'source')).toBe('That would make a loop');
    expect(refuse('first', 'second', 'source')).toBe('These are already connected');
    expect(workspace.graph().edges).toBe(edges);
    expect(workspace.history().canUndo).toBe(false);
  });

  it('asks for a file when an input needs new media', async () => {
    const { handle, choose } = open({ nodeGraph: graphOf({ nodes: [generateNode('picture')], positions: inARow('picture') }) });
    const input = screen.getByTestId<HTMLInputElement>('node-file-input');
    const ask = vi.spyOn(input, 'click').mockReturnValue();
    fireEvent.click(handle('picture', 'references'));
    await choose('menuitem', 'Add media');
    expect([ask.mock.calls.length, input.multiple]).toEqual([1, false]);
  });

  it('refuses more pictures than the input takes', () => {
    const images = Array.from({ length: 40 }, (_, index) => item(`p${index}`, { addedAt: index + 1 }));
    const { current, graph } = open({ images, nodeGraph: graphOf({ nodes: [generateNode('picture')], positions: inARow('picture') }) });
    const results: ConnectResult[] = [];
    images.forEach(({ id }) => act(() => { results.push(current().nodeViewProps.edits.connect({ nodeId: `media:${id}` }, { nodeId: 'picture', port: 'references' })); }));
    const limit = results.filter(({ ok }) => ok).length;
    expect(limit).toBeGreaterThan(1);
    expect(graph().edges).toHaveLength(limit);
    expect(results.at(-1)).toEqual({ ok: false, reason: 'port_full', limit });
  });

  it('reorders references and removes a wire from its menu', async () => {
    const images = [item('base', { addedAt: 1 }), item('a', { addedAt: 2 }), item('b', { addedAt: 3 })];
    const { node, choose, graph, current, handlers, history } = open({
      images,
      nodeGraph: graphOf({
        nodes: [generateNode('picture')], positions: inARow('media:base', 'media:a', 'media:b', 'picture'),
        edges: [wire('base', { nodeId: 'media:base' }, 'picture', 'source'), wire('one', { nodeId: 'media:a' }, 'picture', 'references', 0), wire('two', { nodeId: 'media:b' }, 'picture', 'references', 1)],
      }),
    });
    const sentReferences = async () => {
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_000);
      await act(async () => { await current().nodeViewProps.runNode('picture'); });
      return handlers.handleGenerate.mock.calls.at(-1)?.[0].referenceImageIds;
    };
    expect(await sentReferences()).toEqual(['a', 'b']);
    fireEvent.click(within(node('picture')).getByRole('button', { name: 'References 2: b.bin' }));
    await choose('menuitem', 'Move earlier');
    expect(await sentReferences()).toEqual(['b', 'a']);
    fireEvent.click(within(node('picture')).getByRole('button', { name: 'References 1: b.bin' }));
    await choose('menuitem', 'Remove wire');
    expect(graph().edges.map(({ id }) => id)).toEqual(['base', 'one']);
    act(() => history().undo());
    expect(graph().edges).toHaveLength(3);
  });

  it('wires a node made from canvas items in one step without moving it or losing results', () => {
    const old = made('old', imageRecipe(), { addedAt: 1 });
    const { current, graph, history } = open({ images: [old], nodeGraph: graphOf({ nodes: [klingNode('clip')], positions: { clip: { x: 900, y: 0 } } }) });
    const derived = current().graph.nodes.find(({ data }) => data.items[0]?.id === 'old');
    if (!derived) throw new Error('The item has no node');
    act(() => { current().nodeViewProps.edits.connect({ nodeId: derived.id }, { nodeId: 'clip', port: 'start' }); });
    const after = current().graph.nodes.find(({ id }) => id === derived.id);
    expect([after?.position, after?.data.items.map(({ id }) => id)]).toEqual([derived.position, ['old']]);
    expect(current().graph.edges.map(({ source, target }) => [source, target])).toEqual([[derived.id, 'clip']]);
    act(() => history().undo());
    expect([graph().nodes.map(({ id }) => id), graph().edges]).toEqual([['clip'], []]);
    expect(history().canUndo).toBe(false);
  });

  it('leaves every other node where it is when two are wired, apart or joined again', () => {
    const images = ['one', 'two', 'three', 'four'].map((id, index) => item(id, { addedAt: index + 1 }));
    const { current } = open({ images, nodeGraph: graphOf({ nodes: [generateNode('draft', { createdAt: 9 })], positions: { draft: { x: 0, y: 900 } } }) });
    const places = () => current().nodeViewProps.edits.read().view.positions;
    const before = places();
    act(() => { current().nodeViewProps.edits.connect({ nodeId: 'media:one' }, { nodeId: 'draft', port: 'references' }); });
    expect(places()).toEqual(before);
    const [edge] = current().nodeViewProps.edits.read().view.edges;
    act(() => { current().nodeViewProps.edits.disconnect(edge.id); });
    expect(places()).toEqual(before);
    act(() => { current().nodeViewProps.edits.remove(['draft']); });
    expect(places()).toEqual({ 'media:one': before['media:one'], 'media:two': before['media:two'], 'media:three': before['media:three'], 'media:four': before['media:four'] });
  });

  it.each([['added from the bar', false], ['wired to the same source', true]])('leaves room for a first result between nodes %s', (_, isWired) => {
    const { current, graph } = open({ nodeGraph: graphOf({ nodes: [textNode('text')], positions: { text: { x: -500, y: 0 } } }) });
    const add = (id: string) => act(() => {
      current().nodeViewProps.edits.add(generateNode(id), { x: 0, y: 0 }, isWired ? { from: { nodeId: 'text' } } : undefined);
    });
    add('first');
    add('second');
    const { positions } = graph();
    const portrait = { ...item('result', { addedAt: 5 }), naturalWidth: 800, naturalHeight: 1600 };
    const view = deriveGraphView([portrait], { ...graph(), runs: { first: [{ runId: 'run', itemIds: ['result'], signature: 'same', at: 5 }] } });
    expect(view.nodes.find(({ id }) => id === 'first')).toMatchObject({ pickedItemId: 'result' });
    const [first, second] = ['first', 'second'].map(id => ({ ...positions[id], ...view.sizes[id] }));
    expect(second.y >= first.y + first.height || second.x >= first.x + first.width).toBe(true);
    expect(second.x === first.x).toBe(isWired);
  });

  it('removes a selected node with Delete and brings it back with its wires', () => {
    const { node, graph, history } = open({
      nodeGraph: graphOf({ nodes: [textNode('words'), generateNode('picture')], edges: [wire('w', { nodeId: 'words' }, 'picture', 'prompt')], positions: inARow('words', 'picture') }),
    });
    fireEvent.click(node('words'));
    fireEvent.keyDown(node('words'), { key: 'Delete' });
    expect([graph().nodes.map(({ id }) => id), graph().edges]).toEqual([['picture'], []]);
    act(() => history().undo());
    expect([graph().nodes.length, graph().edges.length]).toEqual([2, 1]);
  });

  it('keeps shortcut letters typed into a text box', () => {
    const { node, graph } = open({ nodeGraph: graphOf({ nodes: [textNode('words')], positions: inARow('words') }) });
    const field = within(node('words')).getByRole('textbox');
    ['a', 'c', 'Delete', 'Backspace'].forEach(key => fireEvent.keyDown(field, { key }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(graph().nodes).toHaveLength(1);
  });

  it('connects every selected picture with one wire, starting with the one it is dragged from', () => {
    const workspace = open({
      images: ['a', 'b', 'c'].map((id, index) => item(id, { addedAt: index + 1 })), nodeGraph: graphOf({ nodes: [generateNode('picture'), klingNode('shot')], positions: inARow('picture', 'shot') }),
    });
    const { drop, onDropOnPane, notify } = connectingIn(workspace, ['media:a', 'media:b', 'media:c']);
    const output = { nodeId: 'media:b', id: 'output', type: 'source' } as const;
    drop(output, { nodeId: 'picture', id: 'source', type: 'target' });
    expect(workspace.wires()).toEqual(['media:b > picture.source', 'media:a > picture.references', 'media:c > picture.references']);
    act(() => workspace.history().undo());
    expect(workspace.wires()).toEqual([]);
    drop(output);
    expect(onDropOnPane).toHaveBeenLastCalledWith({ from: { nodeId: 'media:b' }, others: [{ nodeId: 'media:a' }, { nodeId: 'media:c' }] }, { x: 40, y: 50 });
    drop(output, { nodeId: 'shot', id: 'start', type: 'target' });
    expect(workspace.wires()).toEqual(['media:b > shot.start', 'media:a > shot.end']);
    expect(notify).toHaveBeenCalledWith('Not connected: c.bin. Use Start frame or References, not both');
  });

  it('passes dropped files on with the place they were dropped', () => {
    const { container, handlers } = open({ nodeGraph: graphOf({ nodes: [{ id: 'slot', kind: 'media', itemId: null }], positions: inARow('slot') }) });
    const root = container.querySelector<HTMLElement>('[data-node-view-root]');
    const slot = container.querySelector<HTMLElement>('[data-slot-id="slot"]');
    if (!root || !slot) throw new Error('The node view is not on screen');
    const files = [new File(['x'], 'new.png')];
    [root, slot].forEach(target => {
      const event = createEvent.drop(target);
      Object.defineProperty(event, 'dataTransfer', { value: { files, types: ['Files'] } });
      fireEvent(target, event);
    });
    const placed = handlers.onFilesDrop.mock.calls.map(([, , place]) => place({
      images: [], paths: [], notes: [], nodeGraph: graphOf({ nodes: [{ id: 'slot', kind: 'media', itemId: null }], positions: inARow('slot') }),
    }, [item('new')]).nodeGraph);
    expect(Object.keys(placed[0].positions)).toContain('media:new');
    expect(placed[1].nodes).toEqual([]);
    expect(Object.keys(placed[1].positions)).toEqual(['media:new']);
  });
});
