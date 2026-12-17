import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, imageRecipe, item, made } from '../../../services/nodeGraph/__tests__/fixtures';
import { nodeThumbnails } from '../../../services/nodeGraph/thumbnailCache';
import type { CanvasMediaDownloadProgress } from '../../../services/canvasMediaDownloadService';
import { withGoogleModel } from '../../../hooks/useNodeModels';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import { NodeToolbar, type NodeSelectionActions } from '../../app/NodeToolbar';

const open = (options: HarnessOptions) => {
  const workspace = openNodeWorkspace(options);
  act(() => workspace.current().changeMode('nodes'));
  const node = (index = 0): HTMLElement => {
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(workspace.current().graph.nodes[index].id)}"]`);
    if (!element) throw new Error('The node is not on screen');
    return element;
  };
  return { ...workspace, node };
};

const renderToolbar = (selection: NodeSelectionActions, downloadProgress: CanvasMediaDownloadProgress | null = null) => render(
  <NodeToolbar selection={selection} isRecording={false} downloadProgress={downloadProgress} canUndo canRedo={false} onRecordToggle={vi.fn()} onUpload={vi.fn()} onUndo={vi.fn()} onRedo={vi.fn()} />,
);

describe('items in nodes', () => {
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

  it('hands every action on a result to the canvas', async () => {
    const { node, handlers, itemActions, current } = open({ images: [made('fox', imageRecipe(), { addedAt: 1 })] });
    const actions = within(within(node()).getByTestId('node-item-actions'));
    fireEvent.click(actions.getByRole('button', { name: 'Download' }));
    expect(handlers.downloadItems).toHaveBeenCalledWith(['fox']);
    fireEvent.click(actions.getByRole('button', { name: /favou?rite/i }));
    expect(itemActions.onToggleFavorite).toHaveBeenCalledWith('fox');
    fireEvent.click(actions.getByRole('button', { name: /duplicate/i }));
    expect(itemActions.onImageDuplicate).toHaveBeenCalledWith('fox');
    const choose = async (name: RegExp) => {
      fireEvent.click(actions.getByRole('button', { name: 'More actions' }));
      fireEvent.click((await screen.findAllByRole('menuitem', { name }))[0]);
    };
    await choose(/copy generation prompt/i);
    expect(itemActions.onImagePromptCopy).toHaveBeenCalledWith('fox');
    await choose(/^resize$/i);
    expect(handlers.resizeItems).toHaveBeenCalledWith(['fox']);
    await choose(/remove background/i);
    expect(handlers.removeBackground).toHaveBeenCalledWith('fox');
    await choose(/delete item/i);
    expect(handlers.deleteItems).toHaveBeenCalledWith(['fox']);
    await choose(/send to prompt bar/i);
    expect(itemActions.onMetadataToPromptBar).toHaveBeenCalledWith('fox');
    expect(current().view.activePane).toBe('canvas');
  });

  it('says why an item cannot be sent to the prompt bar', async () => {
    const { node } = open({ images: [made('fox', imageRecipe(), { addedAt: 1 })], itemActions: { getMetadataTransferBlockReason: () => 'This model is gone' } });
    fireEvent.click(within(node()).getByRole('button', { name: 'More actions' }));
    const option = await screen.findByRole('menuitem', { name: 'Send to prompt bar' });
    expect([option.hasAttribute('disabled'), option.getAttribute('title')]).toEqual([true, 'This model is gone']);
  });

  it('offers picture tools only for pictures', async () => {
    const { node } = open({ images: [item('clip', { mediaType: 'video', addedAt: 1 })] });
    fireEvent.click(within(node()).getByRole('button', { name: 'More actions' }));
    await screen.findByRole('menuitem', { name: 'Delete item' });
    expect(screen.queryByRole('menuitem', { name: 'Resize' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /background/i })).toBeNull();
  });

  it('works on everything selected from the toolbar', () => {
    const { current, handlers, itemActions } = open({ images: [item('a', { addedAt: 1 }), item('b', { addedAt: 2 })] });
    expect(current().selection).toMatchObject({ itemCount: 0, deletes: null });
    act(() => current().graph.selectNodes(current().graph.nodes.map(({ id }) => id)));
    const { container } = renderToolbar(current().selection);
    const toolbar = within(container);
    fireEvent.click(toolbar.getByRole('button', { name: 'Download 2 Selected Items as ZIP' }));
    expect(handlers.downloadItems.mock.calls[0][0].slice().sort()).toEqual(['a', 'b']);
    fireEvent.click(toolbar.getByRole('button', { name: /favou?rite/i }));
    expect(itemActions.onSetFavorites).toHaveBeenCalledWith(expect.arrayContaining(['a', 'b']), true);
    fireEvent.click(toolbar.getByRole('button', { name: 'Delete selected items' }));
    expect(handlers.deleteItems.mock.calls[0][0].slice().sort()).toEqual(['a', 'b']);
  });

  it('works on every result of a selected node from the toolbar', () => {
    const images = ['a', 'b', 'c'].map((id, index) => ({ ...item(id, { addedAt: index + 1 }), isFavorite: id === 'c' }));
    const nodeGraph = graphOf({ nodes: [generateNode('n')], runs: { n: [{ runId: 'r', itemIds: ['a', 'b'], signature: 's', at: 1 }, { runId: 'q', itemIds: ['c'], signature: 's', at: 2 }] } });
    const { current, handlers, itemActions } = open({ images, nodeGraph });
    act(() => current().graph.selectNodes(['n']));
    expect([...current().graph.outlinedItemIds].sort()).toEqual(['a', 'b', 'c']);
    const { container } = renderToolbar(current().selection);
    const toolbar = within(container);
    fireEvent.click(toolbar.getByRole('button', { name: 'Download 3 Selected Items as ZIP' }));
    expect(handlers.downloadItems).toHaveBeenCalledWith(['a', 'b', 'c']);
    fireEvent.click(toolbar.getByRole('button', { name: /favou?rite/i }));
    expect(itemActions.onSetFavorites).toHaveBeenCalledWith(['a', 'b', 'c'], true);
  });

  it('shows how far a download from the toolbar is', () => {
    const { current } = open({ images: [item('a', { addedAt: 1 }), item('b', { addedAt: 2 })] });
    act(() => current().graph.selectNodes(current().graph.nodes.map(({ id }) => id)));
    const { container } = renderToolbar(current().selection, { phase: 'archiving', completedItems: 1, totalItems: 2 });
    const button = within(container).getByRole('button', { name: 'Download 2 Selected Items as ZIP • 1/2' });
    expect([button.hasAttribute('disabled'), button.querySelector('.animate-spin') !== null]).toEqual([true, true]);
    expect(within(container).getByRole('status').textContent).toBe('Archiving selected media, 1 of 2');
  });

  it('deletes a stored node from the toolbar and keeps its results on the canvas', () => {
    const { current, graph, handlers, history } = open({
      images: [item('a', { addedAt: 1 })], nodeGraph: graphOf({ nodes: [generateNode('n')], runs: { n: [{ runId: 'r', itemIds: ['a'], signature: 's', at: 1 }] } }),
    });
    act(() => current().graph.selectNodes(['n']));
    const { container } = renderToolbar(current().selection);
    fireEvent.click(within(container).getByRole('button', { name: 'Delete selected nodes' }));
    expect(handlers.deleteItems).not.toHaveBeenCalled();
    expect([graph().nodes, history().images.map(({ id }) => id)]).toEqual([[], ['a']]);
  });

  it('draws the map only while it is open, with no button of its own, and remembers the choice', async () => {
    const { current } = open({ images: [item('a', { addedAt: 1 })] });
    const map = () => screen.queryByRole('img', { name: 'Map of the nodes' });
    await waitFor(() => expect(map()).not.toBeNull());
    expect(within(screen.getByTestId('workspace-map')).queryByRole('button')).toBeNull();
    act(() => current().view.setMap('off'));
    expect(screen.queryByTestId('workspace-map')).toBeNull();
    cleanup();
    const reopened = open({ images: [item('a', { addedAt: 1 })] });
    expect(reopened.current().view.map).toBe('off');
    expect(map()).toBeNull();
    act(() => reopened.current().view.setMap('open'));
    await waitFor(() => expect(map()).not.toBeNull());
    act(() => reopened.current().view.setMap('off'));
    expect(screen.queryByTestId('workspace-map')).toBeNull();
    cleanup();
    expect(open({ images: [item('a', { addedAt: 1 })] }).current().view.map).toBe('off');
  });

  it('starts without the map on the canvas and in a narrow pane', () => {
    vi.stubGlobal('innerWidth', 880);
    const { current } = open({ images: [item('a', { addedAt: 1 })] });
    expect(current().view.map).toBe('off');
    vi.stubGlobal('innerWidth', 1440);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(current().view.map).toBe('open');
    act(() => current().changeMode('canvas'));
    expect(current().view.map).toBe('off');
    act(() => current().view.setMap('open'));
    expect(current().view.map).toBe('open');
  });

  it('moves the node view from the map without counting it as fitted', async () => {
    const { current } = open({ images: [item('a', { addedAt: 1 })] });
    const map = await screen.findByRole('img', { name: 'Map of the nodes' });
    const getCenter = () => current().nodeViewApiRef.current?.getViewport();
    const before = getCenter();
    fireEvent.pointerDown(map, { pointerId: 1, button: 0, clientX: 90, clientY: 50 });
    fireEvent.pointerMove(map, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(map, { pointerId: 1, clientX: 110, clientY: 50 });
    await waitFor(() => expect(getCenter()?.x).toBeLessThan(before?.x ?? 0));
    expect(getCenter()?.y).toBeCloseTo(before?.y ?? 0);
  });

  it('marks favourite results with a star, also while nothing points at the node', () => {
    const images = ['a', 'b', 'c'].map((id, index) => ({ ...item(id, { addedAt: index + 1 }), isFavorite: id !== 'b' }));
    const { node, current } = open({ images, nodeGraph: graphOf({ nodes: [generateNode('n')], runs: { n: [{ runId: 'r', itemIds: ['a', 'b', 'c'], signature: 's', at: 1 }] } }) });
    const badges = () => within(within(node()).getByTestId('node-preview')).queryAllByRole('img', { name: 'Favorite' });
    const strip = within(within(node()).getByRole('group', { name: 'Results' }));
    expect(strip.getAllByRole('button').map(button => [button.getAttribute('aria-label'), button.querySelector('[data-testid="node-favorite"]') !== null])).toEqual([
      ['Show result 1 of 3, a favorite', true], ['Show result 2 of 3', false], ['Show result 3 of 3, a favorite', true],
    ]);
    act(() => { current().nodeViewProps.edits.pickResult('n', 'a'); });
    expect(badges()).toHaveLength(1);
    act(() => { current().nodeViewProps.edits.pickResult('n', 'b'); });
    expect(badges()).toHaveLength(0);
    act(() => { current().nodeViewProps.edits.pickResult('n', 'a'); });
    act(() => current().nodeViewProps.toggleFold('n'));
    expect(within(node()).getAllByRole('img', { name: 'Favorite' })).toHaveLength(1);
  });

  it('releases its thumbnails when the node view closes or another project opens', () => {
    const release = vi.spyOn(nodeThumbnails, 'release');
    const { current, history } = open({ images: [item('a', { addedAt: 1 })] });
    expect(release).not.toHaveBeenCalled();
    act(() => current().changeMode('canvas'));
    expect(release).toHaveBeenCalledTimes(1);
    act(() => current().changeMode('nodes'));
    act(() => history().resetHistory({ images: [], paths: [], notes: [], nodeGraph: graphOf({}) }));
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('blocks a node whose model has no key', () => {
    const nodeGraph = graphOf({ nodes: [{ ...generateNode('n'), recipe: withGoogleModel(generateNode('n').recipe) }] });
    const { node } = open({ nodeGraph, hasGoogle: false });
    expect(within(node()).getByRole('button', { name: /^run/i }).hasAttribute('disabled')).toBe(true);
    expect(node().textContent).toContain('The API key for this model is not set up');
  });

  it('lets the assistant fold nodes and close the map', () => {
    const { current } = open({ nodeGraph: graphOf({ nodes: [generateNode('n')], folded: { n: true } }) });
    expect(current().agentWorkspace.getView()).toMatchObject({ showSettings: true, map: 'open' });
    act(() => { current().agentWorkspace.setView({ showSettings: false, map: 'off' }); });
    expect(current().agentWorkspace.getView()).toMatchObject({ showSettings: false, map: 'off' });
    expect(current().graph.view?.openNodeIds.size).toBe(0);
    act(() => { current().agentWorkspace.setView({ showSettings: true }); });
    expect(current().graph.view?.openNodeIds.has('n')).toBe(true);
    expect(current().agentWorkspace.getView()).toMatchObject({ map: 'off' });
  });

  it('lets the assistant fold and unfold one node, with settings shown or hidden for the rest', () => {
    const { current } = open({ nodeGraph: graphOf({ nodes: [generateNode('n'), generateNode('m')] }) });
    const set = (nodeId: string | undefined, showSettings: boolean) => act(() => { current().agentWorkspace.setView({ nodeId, showSettings }); });
    const openIds = () => [...current().graph.view?.openNodeIds ?? []].sort();
    set('n', false);
    set('n', false);
    expect([openIds(), current().view.showSettings]).toEqual([['m'], true]);
    set('n', true);
    expect(openIds()).toEqual(['m', 'n']);
    set(undefined, false);
    set('n', true);
    set('n', true);
    expect([openIds(), current().view.showSettings]).toEqual([['n'], false]);
    set('n', false);
    expect(openIds()).toEqual([]);
  });

  it('lets the assistant bring a node without items into view', async () => {
    const { current } = open({ nodeGraph: graphOf({ nodes: [generateNode('near'), generateNode('far')], positions: { near: { x: 0, y: 0 }, far: { x: 9000, y: 9000 } } }) });
    const visible = () => current().agentWorkspace.getNodeView()?.nodes.map(({ id }) => id);
    act(() => { expect(current().agentWorkspace.setNodeView({ kind: 'items', ids: ['far'] })).toBe(true); });
    await waitFor(() => expect(visible()).toEqual(['far']));
    act(() => { expect(current().agentWorkspace.setNodeView({ kind: 'items', ids: ['ghost'] })).toBe(false); });
  });
});
