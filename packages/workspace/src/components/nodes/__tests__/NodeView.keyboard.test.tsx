import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, imageRecipe, item, made, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import type { NodeGraphState } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const mocks = vi.hoisted(() => ({ runMediaTool: vi.fn() }));
vi.mock('../../../services/mediaToolOperations', async () => ({
  ...await vi.importActual<typeof import('../../../services/mediaToolOperations')>('../../../services/mediaToolOperations'), runMediaTool: mocks.runMediaTool,
}));

const TEXT = { id: 'words', kind: 'text', text: 'A red fox' } as const;
const POSITIONS = { words: { x: 0, y: 0 }, draft: { x: 500, y: 0 } };
const GRAPH = graphOf({ nodes: [TEXT, generateNode('draft')], positions: POSITIONS });
const nodeOf = (id: string) => {
  const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!node) throw new Error(`${id} is not on screen`);
  return node;
};
const open = (nodeGraph: NodeGraphState = GRAPH) => {
  const workspace = openNodeWorkspace({ nodeGraph });
  act(() => workspace.current().changeMode('nodes'));
  return workspace;
};
const press = async (key: string, options: Parameters<typeof fireEvent.keyDown>[1] = {}) => {
  await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key, ...options }); });
};
const pressLikeABrowser = async (key: string) => {
  await act(async () => {
    const isAllowed = fireEvent.keyDown(document.activeElement ?? document.body, { key });
    const focused = document.activeElement;
    if (!isAllowed) return;
    if (focused instanceof HTMLButtonElement) focused.click();
    if (focused instanceof HTMLTextAreaElement) {
      focused.setRangeText(key === 'Enter' ? '\n' : key);
      fireEvent.input(focused, { target: { value: focused.value } });
      fireEvent.blur(focused);
    }
  });
};
const readLive = () => [...document.querySelectorAll('[data-node-view-root] > [role="status"]')].map(element => element.textContent).join(' ');

describe('the node view with the keyboard only', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    Element.prototype.scrollIntoView ??= () => undefined;
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('adds a node from the menu by typing its name', async () => {
    const { graph } = open();
    nodeOf('words').focus();
    await press('a');
    const menu = await screen.findByRole('menu', { name: 'Add node' });
    await press('v');
    expect(menu.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toContain('Generate video');
    await act(async () => { fireEvent.click(document.activeElement ?? document.body); });
    expect(graph().nodes).toHaveLength(3);
  });

  it('connects and disconnects, says so once, and gives the focus back', async () => {
    const { graph } = open();
    nodeOf('words').focus();
    await press('c');
    const menu = await screen.findByRole('menu', { name: 'Connect to' });
    await act(async () => { fireEvent.click(within(menu).getAllByRole('menuitem')[0]); });
    expect(graph().edges).toEqual([expect.objectContaining({ from: { nodeId: 'words' }, to: expect.objectContaining({ nodeId: 'draft', port: 'prompt' }) })]);
    expect(readLive()).toMatch(/^Connected Text to GPT Image 2\.6 Sunburst: Text$/);
    await waitFor(() => expect(document.activeElement).toBe(nodeOf('words')));
    await press('C', { shiftKey: true });
    const wires = await screen.findByRole('menu', { name: 'Remove a wire' });
    await act(async () => { fireEvent.click(within(wires).getAllByRole('menuitem')[0]); });
    expect(graph().edges).toEqual([]);
    await waitFor(() => expect(document.activeElement).toBe(nodeOf('words')));
  });

  it('builds a graph of three nodes and runs it without a mouse', async () => {
    const { graph, handlers } = open(graphOf());
    const add = async (letters: string) => {
      document.querySelector<HTMLElement>('[data-node-view-root]')?.focus();
      await press('a');
      for (const letter of letters) await press(letter);
      await act(async () => { fireEvent.click(document.activeElement ?? document.body, { detail: 0 }); });
      const { id } = graph().nodes[graph().nodes.length - 1];
      await waitFor(() => expect(nodeOf(id).contains(document.activeElement)).toBe(true));
      return id;
    };
    const connect = async (from: string, name: RegExp) => {
      nodeOf(from).focus();
      await press('c');
      const menu = await screen.findByRole('menu', { name: 'Connect to' });
      await act(async () => { fireEvent.click(within(menu).getAllByRole('menuitem').find(({ textContent }) => name.test(textContent ?? '')) ?? menu, { detail: 0 }); });
    };
    const words = await add('tex');
    fireEvent.change(within(nodeOf(words)).getByRole('textbox'), { target: { value: 'A red fox' } });
    fireEvent.blur(within(nodeOf(words)).getByRole('textbox'));
    const image = await add('generate i');
    const video = await add('generate v');
    await connect(words, /Text$/);
    await connect(image, /Start frame|References/);
    expect(graph().edges.map(({ from, to }) => [from.nodeId, to.nodeId])).toEqual([[words, image], [image, video]]);
    nodeOf(image).focus();
    await act(async () => { within(nodeOf(image)).getByRole('button', { name: 'Run' }).click(); });
    expect(handlers.handleGenerate).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'A red fox' }), expect.anything());
  });

  it('adds, wires, sets and runs a crop without a mouse', async () => {
    mocks.runMediaTool.mockImplementation(async () => item('cropped', { addedAt: 2 }));
    const workspace = openNodeWorkspace({ images: [item('photo', { addedAt: 1 })] });
    act(() => workspace.current().changeMode('nodes'));
    nodeOf('media:photo').focus();
    await press('a');
    for (const letter of 'crop') await press(letter);
    await act(async () => { fireEvent.click(document.activeElement ?? document.body, { detail: 0 }); });
    const [{ id }] = workspace.graph().nodes;
    await waitFor(() => expect(nodeOf(id).contains(document.activeElement)).toBe(true));
    nodeOf('media:photo').focus();
    await press('c');
    const menu = await screen.findByRole('menu', { name: 'Connect to' });
    await act(async () => { fireEvent.click(within(menu).getAllByRole('menuitem')[0], { detail: 0 }); });
    const box = within(nodeOf(id)).getByRole('slider', { name: 'Crop box' });
    box.focus();
    await press('ArrowLeft', { altKey: true, shiftKey: true });
    fireEvent.keyUp(box, { key: 'ArrowLeft', altKey: true, shiftKey: true });
    act(() => { void workspace.current().nodeViewProps.runNode(id); });
    await vi.waitFor(async () => {
      await act(async () => { await new Promise(resolve => { setTimeout(resolve, 5); }); });
      expect(workspace.history().images.map(image => image.id)).toContain('cropped');
    });
    expect(mocks.runMediaTool.mock.calls[0][0]).toEqual({ tool: 'crop', aspect: 'free', rect: { x: 0, y: 0, width: 0.9, height: 1 } });
    expect(mocks.runMediaTool.mock.calls[0][1]).toMatchObject({ id: 'photo' });
  });

  it.each([
    { name: 'a prompt', itemId: 'made', wanted: HTMLTextAreaElement },
    { name: 'a media item', itemId: 'upload', wanted: HTMLButtonElement },
    { name: 'a text', itemId: undefined, wanted: HTMLTextAreaElement },
  ])('goes into $name with Enter, and the same key press changes nothing there', async ({ itemId, wanted }) => {
    const workspace = openNodeWorkspace({ nodeGraph: GRAPH, images: [item('upload'), made('made', imageRecipe({ prompt: 'A red fox' }))] });
    act(() => workspace.current().changeMode('nodes'));
    const before = workspace.history().getCanvasDocument().state;
    const { view, ids } = workspace.current().graph;
    const node = nodeOf(itemId === undefined ? 'words' : ids.toFlowId(view?.nodeIdByItemId.get(itemId) ?? ''));
    node.focus();
    await pressLikeABrowser('Enter');
    await waitFor(() => expect(document.activeElement).toBeInstanceOf(wanted));
    expect(node.contains(document.activeElement)).toBe(true);
    expect(workspace.history().getCanvasDocument().state).toBe(before);
    expect(workspace.history().canUndo).toBe(false);
    expect(workspace.itemActions.onToggleFavorite).not.toHaveBeenCalled();
  });

  it.each(['F2', ' ', 'a', 'c', 'C'])('leaves the graph alone when %s moves the focus', async key => {
    const { graph, history } = open(graphOf({ ...GRAPH, edges: [wire('w', { nodeId: 'words' }, 'draft', 'prompt')] }));
    const before = graph();
    nodeOf('words').focus();
    await pressLikeABrowser(key);
    expect(graph()).toBe(before);
    expect(history().canUndo).toBe(false);
  });

  it('leaves Cmd+Enter to the prompt bar only in split view with no node selected', async () => {
    const { current, handlers } = open();
    expect(current().runSelected()).toBe(true);
    act(() => current().changeMode('split'));
    expect(current().runSelected()).toBe(false);
    act(() => current().graph.selectNodes(['draft']));
    await act(async () => { expect(current().runSelected()).toBe(true); });
    expect(handlers.handleGenerate).toHaveBeenCalledOnce();
  });

  it('lists the selected nodes before running them, from the keys and from the bar', async () => {
    const { current, handlers } = open();
    const button = (name: string) => within(screen.getByTestId('node-bar')).queryByRole('button', { name });
    expect(button('Run selected')).toBeNull();
    const ids = current().graph.nodes.map(({ id }) => id);
    act(() => current().graph.selectNodes(ids));
    expect(button('Run all')).toBeNull();
    await act(async () => { current().runSelected(); });
    expect(screen.getByRole('dialog', { name: 'Run the selected nodes?' })).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => { fireEvent.click(button('Run selected')!); });
    expect(screen.getByRole('dialog', { name: 'Run the selected nodes?' })).not.toBeNull();
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('moves from node to node with Tab', async () => {
    open();
    const [first, second] = [...document.querySelectorAll<HTMLElement>('.react-flow__node')];
    first.focus();
    await press('Tab');
    expect(document.activeElement).toBe(second);
    await press('Tab', { shiftKey: true });
    expect(document.activeElement).toBe(first);
  });

  it('brings a node that is mostly off screen into view with Tab, and leaves a visible one where it is', async () => {
    const { current } = open();
    const readViewport = () => {
      const [x = 0, y = 0, zoom = 1] = document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform.match(/-?[\d.]+/g)?.map(Number) ?? [];
      return { x, y, zoom };
    };
    const before = readViewport();
    nodeOf('words').focus();
    await press('Tab');
    expect([document.activeElement, readViewport()]).toEqual([nodeOf('draft'), before]);
    act(() => { current().nodeViewProps.edits.move(new Map([['draft', { x: (2400 - 30 - before.x) / before.zoom, y: 0 }]])); });
    const moved = readViewport();
    nodeOf('words').focus();
    await press('Tab');
    expect(document.activeElement).toBe(nodeOf('draft'));
    await waitFor(() => expect(readViewport().x).toBeLessThan(moved.x - 100));
    expect(readViewport().zoom).toBe(moved.zoom);
  });

  it('selects every node, groups them, and opens the group options', async () => {
    const { graph } = open();
    nodeOf('words').focus();
    await press('a', { metaKey: true });
    expect(document.querySelectorAll('.react-flow__node.selected')).toHaveLength(2);
    await press('g', { metaKey: true });
    expect(graph().groups?.[0].nodeIds).toHaveLength(2);
    const field = await screen.findByRole('textbox', { name: 'Group name' });
    fireEvent.change(field, { target: { value: 'Opening' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    const handle = screen.getByRole('button', { name: /^Group Opening/ });
    await waitFor(() => expect(document.activeElement).toBe(handle));
    await act(async () => { fireEvent.click(handle, { detail: 0 }); });
    expect(screen.getAllByRole('menuitem')[0].textContent).toBe('Run group');
  });

  it('keeps its letters to itself while a person types', async () => {
    const { graph } = open();
    within(nodeOf('words')).getByRole('textbox').focus();
    for (const key of ['a', 'c', 'C', 'F2', 'Delete']) await press(key);
    await press('a', { metaKey: true });
    await press('g', { metaKey: true });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Node name' })).toBeNull();
    expect(document.querySelectorAll('.react-flow__node.selected').length).toBeLessThan(2);
    expect(graph()).toEqual(GRAPH);
  });

  it('keeps the focus on the node after Escape from a button inside it', async () => {
    open();
    within(nodeOf('draft')).getByRole('button', { name: 'Run' }).focus();
    await press('Escape');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(document.activeElement).toBe(nodeOf('draft'));
  });

  it('names every node with its kind, inputs and state', () => {
    open({ ...GRAPH, edges: [wire('w', { nodeId: 'words' }, 'draft', 'prompt')] });
    expect(nodeOf('words').getAttribute('aria-label')).toBe('Text node. Inputs: 0. Results: 0.');
    expect(nodeOf('draft').getAttribute('aria-label')).toBe('Generate image node, GPT Image 2.6 Sunburst. Inputs: 1. Results: 0.');
  });

  it('counts the drafts of a writing node as its results', () => {
    open({ ...GRAPH, nodes: [...GRAPH.nodes, { id: 'writer', kind: 'aiText', instruction: 'Write', llmModelId: '', drafts: ['One', 'Two'], pickedDraft: 0 }], positions: { ...GRAPH.positions, writer: { x: 0, y: 900 } } });
    expect(nodeOf('writer').getAttribute('aria-label')).toBe('Write with AI node. Inputs: 0. Results: 2.');
  });

  it('opens the add menu from a port, with Enter', async () => {
    open();
    const port = within(nodeOf('words')).getByRole('button', { name: /Output/ });
    port.focus();
    await press('Enter');
    expect(await screen.findByRole('menu')).toBeTruthy();
  });

  it('speaks the start and the failure of a run once each', async () => {
    const { handlers } = open();
    const said: string[] = [];
    const observer = new MutationObserver(() => {
      const text = readLive();
      if (text && said.at(-1) !== text) said.push(text);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    handlers.handleGenerate.mockImplementation(async (_inputs, { runObserver }) => {
      await new Promise(resolve => setTimeout(resolve, 30));
      runObserver?.onError?.('No credit left.');
    });
    await act(async () => { fireEvent.click(within(nodeOf('draft')).getByRole('button', { name: 'Run' })); });
    await waitFor(() => expect(said.at(-1)).toContain('failed'));
    observer.disconnect();
    expect(said).toEqual(['GPT Image 2.6 Sunburst: started', 'GPT Image 2.6 Sunburst: failed. No credit left.']);
  });
});
