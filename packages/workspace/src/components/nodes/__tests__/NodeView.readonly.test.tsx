import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { frameOf, imageRecipe, item, made, videoRecipe } from '../../../services/nodeGraph/__tests__/fixtures';
import { canvasZoom, openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const photo = item('photo', { addedAt: 1, metadata: { source: 'imported' } });
const edit = made('edit', imageRecipe({ kind: 'image_edit', primaryImageId: 'photo' }), { addedAt: 2 });
const clip = made('clip', videoRecipe({ primaryImageId: 'edit' }), { mediaType: 'video', addedAt: 3 });
const frame = frameOf('frame', clip, 4);
const other = made('other', imageRecipe({ prompt: 'A blue whale' }), { addedAt: 5 });
const ITEMS = [photo, edit, clip, frame, other];

const openWorkspace = (options: HarnessOptions = {}) => openNodeWorkspace({ images: ITEMS, ...options });

const nodeNames = () => [...document.querySelectorAll('.react-flow__node')].map(node => node.getAttribute('aria-label'));
const nodeNamed = (name: RegExp) => screen.getByRole('group', { name });
const dimmedNames = () => [...document.querySelectorAll('.react-flow__node')]
  .filter(node => node.querySelector('[data-node-dimmed]')).map(node => node.getAttribute('aria-label'));
const isDimmed = (node: HTMLElement) => node.querySelector('[data-node-dimmed]') !== null;

describe('nodes drawn from canvas items', () => {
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

  it('mounts nothing of the graph while the canvas view is open', () => {
    const { current, container } = openWorkspace();
    expect(current().graph.view).toBeNull();
    expect(container.querySelector('.react-flow')).toBeNull();
    expect(container.querySelector('[data-workspace-pane="nodes"]')).toBeNull();
    expect(current().zoom.zoomIn).toBe(canvasZoom.zoomIn);
  });

  it('shows every item as a node, linked to what it was made from', async () => {
    const { current } = openWorkspace();
    act(() => current().changeMode('nodes'));
    await waitFor(() => expect(nodeNames()).toHaveLength(5));
    expect(nodeNames().filter(name => name?.startsWith('Generate image node, GPT Image 2.6'))).toHaveLength(2);
    expect(nodeNames().filter(name => name?.startsWith('Generate video node, '))).toHaveLength(1);
    expect(nodeNames().filter(name => /^(Image|Video frame)/.test(name ?? '')).sort()).toEqual(['Image node, photo.bin', 'Video frame']);
    await waitFor(() => expect(document.querySelectorAll('.react-flow__edge')).toHaveLength(3));
    expect(screen.getByText('A blue whale')).toBeTruthy();
    expect(document.querySelector('[aria-label="photo.bin goes into GPT Image 2.6 as Source image"]')).not.toBeNull();
    expect(document.querySelector('[data-workspace-pane="canvas"]')?.hasAttribute('inert')).toBe(true);
    expect(screen.queryByRole('link', { name: /react flow/i })).toBeNull();
  });

  it('opens an item in split view, dims what did not lead to it, and clears with Escape', async () => {
    const { current } = openWorkspace();
    const canvas = screen.getByRole('button', { name: 'Canvas' });
    canvas.focus();
    fireEvent.click(canvas);
    await waitFor(() => expect(nodeNames()).toHaveLength(4));
    act(() => { current().zoom.zoomToFit(); });
    await waitFor(() => expect(nodeNames()).toHaveLength(5));
    expect(current().view.layout.effectiveMode).toBe('split');
    expect(current().isNodePaneActive).toBe(true);
    expect(dimmedNames()).toHaveLength(3);
    expect(isDimmed(nodeNamed(/photo\.bin/))).toBe(false);
    expect(isDimmed(nodeNamed(/Video frame/))).toBe(true);
    expect(screen.getAllByText('Showing 2 of 5 nodes').length).toBeGreaterThan(0);

    const root = document.querySelector<HTMLElement>('[data-node-view-root]');
    expect(document.activeElement).toBe(root);
    fireEvent.keyDown(root ?? document.body, { key: 'Escape' });
    expect(dimmedNames()).toEqual([]);
    expect(current().view.focus).toBeNull();
    expect(current().view.layout.effectiveMode).toBe('split');
  });

  it('outlines the items of a selected node without touching the canvas selection', async () => {
    const { current, update } = openWorkspace();
    act(() => current().changeMode('split'));
    await waitFor(() => expect(nodeNames()).toHaveLength(5));
    fireEvent.click(nodeNamed(/Generate video node/));
    await waitFor(() => expect([...current().graph.outlinedItemIds]).toEqual(['clip']));
    expect(current().agentWorkspace.getView()).toMatchObject({ selectedNodeItemIds: ['clip'], activePane: 'canvas' });

    update({ selectedImageIds: ['photo'] });
    expect(current().graph.nodes.filter(node => node.data.canvasSelected).map(node => node.data.items[0]?.id)).toEqual(['photo']);
    expect([...current().graph.outlinedItemIds]).toEqual(['clip']);
  });

  it('drops a selected node when its item leaves the canvas', async () => {
    const { current, setImages } = openWorkspace();
    act(() => current().changeMode('nodes'));
    act(() => current().graph.selectNodes([current().graph.view?.nodeIdByItemId.get('other') ?? '']));
    expect(current().graph.selectedNodeIds).toHaveLength(1);
    setImages(ITEMS.filter(({ id }) => id !== 'other'));
    expect(current().graph.selectedNodeIds).toEqual([]);
  });

  it('keeps the graph while an item only moves', () => {
    const { current, setImages } = openWorkspace();
    act(() => current().changeMode('nodes'));
    const before = current().graph.nodes;
    setImages(ITEMS.map(entry => ({ ...entry, x: entry.x + 40 })));
    expect(current().graph.nodes).toBe(before);
  });

  it('hides model names everywhere while names are mapped', async () => {
    const batchImage = Object.assign({}, item('batch', { addedAt: 6, metadata: { source: 'generated', modelLabel: 'FLUX 3.1', prompt: 'A lamp' } }), { file: new File([], 'FLUX-1-row-3.png') });
    const lastFrame = Object.assign({}, item('last', { addedAt: 7, metadata: { source: 'generated', modelLabel: 'Seedance final frame', volcengineLastFrameTaskId: 'task' } }), { file: new File([], 'seedance-last-frame.jpg') });
    const { current, container } = openWorkspace({ images: [...ITEMS, batchImage, lastFrame], mapModelOptions: options => options.map(option => ({ ...option, label: 'Codename' })), blindTestMapping: new Map() });
    act(() => current().changeMode('nodes'));
    await waitFor(() => expect(nodeNames()).toHaveLength(7));
    expect(nodeNames().filter(name => name?.includes('Codename'))).toHaveLength(4);
    const html = container.innerHTML;
    ['GPT', 'Flux', 'FLUX', 'Seedance', 'seedance', 'fal-ai', 'openai'].forEach(word => expect(html).not.toContain(word));
  });

  it('explains an empty project', () => {
    const { current } = openWorkspace({ images: [] });
    act(() => current().changeMode('nodes'));
    expect(screen.getByRole('heading', { name: 'Build a workflow' })).toBeTruthy();
    expect(nodeNames()).toEqual([]);
  });

  it('says why Delete does nothing on a node that shows canvas items', async () => {
    const { current } = openWorkspace();
    act(() => current().changeMode('nodes'));
    await waitFor(() => expect(nodeNames()).toHaveLength(5));
    fireEvent.click(nodeNamed(/photo\.bin/));
    fireEvent.keyDown(nodeNamed(/photo\.bin/), { key: 'Delete' });
    expect(screen.getAllByText('This node shows canvas items. Delete the items to remove it.').length).toBeGreaterThan(0);
    expect(nodeNames()).toHaveLength(5);
  });

  it('returns to the canvas while presenting and comes back after', () => {
    const { current, update, container } = openWorkspace();
    act(() => current().changeMode('nodes'));
    update({ presentation: true });
    expect(container.querySelector('.react-flow')).toBeNull();
    expect(current().agentWorkspace.getView()).toMatchObject({ mode: 'canvas', requestedMode: 'nodes', differsBecause: 'presentation' });
    update({ presentation: false });
    expect(container.querySelector('.react-flow')).not.toBeNull();
  });

  it('blocks split without room and view changes during an edit', () => {
    const { current, update, handlers } = openWorkspace({ chatOpen: true, notesOpen: true });
    act(() => current().changeMode('split'));
    expect(current().view.layout.effectiveMode).toBe('split');
    act(() => current().changeMode('canvas'));
    vi.stubGlobal('innerWidth', 800);
    act(() => current().changeMode('split'));
    expect(handlers.onSplitUnavailable).toHaveBeenCalledOnce();
    expect(current().view.preferredMode).toBe('canvas');
    act(() => { current().agentWorkspace.setView({ viewMode: 'split' }); });
    expect(current().agentWorkspace.getView()).toMatchObject({ mode: 'canvas', requestedMode: 'split', differsBecause: 'no_room' });
    update({ locked: true });
    act(() => { expect(current().agentWorkspace.setView({ viewMode: 'nodes' })).toBe('locked'); });
    act(() => current().changeMode('nodes'));
    expect(current().view.preferredMode).toBe('split');
  });

  it('lets the assistant select, read and move the node view', async () => {
    const { current } = openWorkspace();
    expect(current().agentWorkspace.getNodeView()).toBeNull();
    expect(current().agentWorkspace.setNodeView({ kind: 'fit' })).toBe(false);
    act(() => { current().agentWorkspace.selectItems(['clip']); });
    expect(current().graph.selectedNodeIds).toEqual([]);

    act(() => { current().agentWorkspace.setView({ viewMode: 'split', focusItemId: 'clip' }); });
    await waitFor(() => expect(nodeNamed(/Generate video node/)).toBeTruthy());
    expect(current().agentWorkspace.getView()).toMatchObject({ mode: 'split', focusItemId: 'clip', activePane: 'nodes' });
    expect(current().agentWorkspace.getNodeView()).toMatchObject({ totalNodes: 5 });
    act(() => current().view.setActivePane('canvas'));
    act(() => { current().agentWorkspace.selectItems(['photo']); });
    expect(current().graph.selectedNodeIds).toEqual([]);
    act(() => current().view.setActivePane('nodes'));
    act(() => { current().agentWorkspace.selectItems(['other']); });
    expect(current().agentWorkspace.getView().selectedNodeItemIds).toEqual(['other']);
    act(() => { expect(current().agentWorkspace.setNodeView({ kind: 'items', ids: ['missing'] })).toBe(false); });
    act(() => { current().agentWorkspace.setView({ focusItemId: null }); });
    expect(current().view.focus).toBeNull();
  });

  it('remembers the view for next time and ignores a broken saved value', () => {
    const first = openWorkspace();
    act(() => first.current().changeMode('nodes'));
    cleanup();
    expect(openWorkspace().current().view.preferredMode).toBe('nodes');
    cleanup();
    const key = Object.keys(window.localStorage).find(name => name.includes('workspace-view')) ?? '';
    window.localStorage.setItem(key, '{"mode":"sideways","splitRatio":9}');
    const { view } = openWorkspace().current();
    expect([view.preferredMode, view.splitRatio]).toEqual(['canvas', 0.5]);
  });

  it('resizes the split from the keyboard and resets on a double click', () => {
    const { current } = openWorkspace();
    act(() => current().changeMode('split'));
    const divider = screen.getByRole('separator', { name: 'Resize the canvas and node view' });
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(current().view.splitRatio).toBeCloseTo(0.52);
    for (let step = 0; step < 30; step += 1) fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(current().view.splitRatio).toBeCloseTo(0.3);
    expect(divider.getAttribute('aria-valuenow')).toBe('30');
    fireEvent.doubleClick(divider);
    expect(current().view.splitRatio).toBe(0.5);
  });
});
