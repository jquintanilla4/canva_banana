import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, toolNode, videoNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import type { NodeGraphState } from '../../../services/nodeGraph/types';
import { installFakeSaveFolders } from '../../../test/fakeSaveFolders';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const PHOTO = { nodeId: 'media:photo', itemId: 'photo' };
const GRAPH = graphOf({
  nodes: [toolNode('crop', 'crop'), generateNode('paint'), videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } })],
  edges: [wire('a', PHOTO, 'crop', 'source'), wire('b', { nodeId: 'crop' }, 'film', 'start')],
  positions: { 'media:photo': { x: 0, y: 0 }, crop: { x: 400, y: 0 }, film: { x: 800, y: 0 }, paint: { x: 0, y: 900 } },
  groups: [{ id: 'g', title: 'Prep', color: 'image', nodeIds: ['media:photo', 'crop', 'paint'] }],
});

const open = (nodeGraph: NodeGraphState = GRAPH, mode: 'nodes' | 'split' = 'nodes') => {
  const workspace = openNodeWorkspace({ nodeGraph, images: [item('photo')] });
  act(() => workspace.current().changeMode(mode));
  const node = (id: string) => {
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    if (!element) throw new Error(`${id} is not on screen`);
    return element;
  };
  const select = (...ids: string[]) => act(() => workspace.current().nodeViewProps.graph.selectNodes(ids));
  const press = (target: HTMLElement, key = 'b', init: KeyboardEventInit = { metaKey: true }) => act(() => { fireEvent.keyDown(target, { key, ...init }); });
  const bypassed = () => workspace.graph().nodes.filter(entry => entry.bypassed).map(({ id }) => id);
  const undo = () => act(() => { workspace.history().undo(); });
  return { ...workspace, node, select, press, bypassed, undo };
};

describe('bypassing nodes in the node view', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    window.canvaBananaDesktop = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(['nodes', 'split'] as const)('turns on and off with the shortcut in %s view, dims the node, and takes one undo', mode => {
    const { node, select, press, bypassed, undo } = open(GRAPH, mode);
    select('crop');
    press(node('crop'));
    expect(bypassed()).toEqual(['crop']);
    expect(node('crop').querySelector('[data-node-bypassed]')).not.toBeNull();
    expect(within(node('crop')).getByText('Bypassed')).toBeTruthy();
    expect(node('crop').getAttribute('aria-label')).toMatch(/Bypassed\.$/);
    press(node('crop'));
    expect(bypassed()).toEqual([]);
    undo();
    expect(bypassed()).toEqual(['crop']);
    undo();
    expect(bypassed()).toEqual([]);
  });

  it('changes every selected step at once, turns the rest on first, and leaves files alone', () => {
    const { node, select, press, bypassed, undo } = open();
    select('crop', 'paint', 'media:photo');
    press(node('crop'), 'b', { ctrlKey: true });
    expect(bypassed().sort()).toEqual(['crop', 'paint']);
    undo();
    expect(bypassed()).toEqual([]);
    select('crop');
    press(node('crop'));
    select('crop', 'paint');
    press(node('crop'));
    expect(bypassed().sort()).toEqual(['crop', 'paint']);
  });

  it('says why a file cannot be bypassed, without an undo step', () => {
    const { node, select, press, graph } = open();
    select('media:photo');
    const before = graph();
    press(node('media:photo'));
    expect(graph()).toBe(before);
    expect(screen.getAllByText('Files and text cannot be bypassed').length).toBeGreaterThan(0);
  });

  it('leaves the shortcut to a text field', () => {
    const { node, select, press, bypassed } = open();
    select('paint');
    const field = node('paint').querySelector('textarea');
    if (!field) throw new Error('No prompt field');
    press(field);
    expect(bypassed()).toEqual([]);
  });

  it('works from the node menu and the toolbar', () => {
    const { node, select, press, bypassed, current } = open();
    select('crop');
    fireEvent.click(within(node('crop')).getByRole('button', { name: 'Node options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Bypass' }));
    expect(bypassed()).toEqual(['crop']);
    expect(current().selection).toMatchObject({ canBypass: true, isBypassed: true });
    act(() => current().selection.toggleBypass());
    expect(bypassed()).toEqual([]);
    const { activeElement } = document;
    expect(activeElement?.matches('[data-node-view-root]')).toBe(true);
    press(activeElement as HTMLElement);
    expect(bypassed()).toEqual(['crop']);
  });

  it('turns a whole group on and off from its frame and with the keyboard', () => {
    const { press, bypassed, undo } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Group options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Bypass group' }));
    expect(bypassed().sort()).toEqual(['crop', 'paint']);
    press(screen.getByTestId('node-group-handle'));
    expect(bypassed()).toEqual([]);
    undo();
    expect(bypassed().sort()).toEqual(['crop', 'paint']);
  });

  it('sends the uncropped picture, and shows the bypassed node in the Run all review', async () => {
    const { node, select, press, handlers } = open({ ...GRAPH, nodes: GRAPH.nodes.filter(({ id }) => id !== 'paint') });
    select('crop');
    press(node('crop'));
    fireEvent.click(within(screen.getByTestId('node-bar')).getByRole('button', { name: /^Run/ }));
    select();
    if (!screen.queryByTestId('node-chain-dialog')) fireEvent.click(within(screen.getByTestId('node-bar')).getByRole('button', { name: 'Run all' }));
    const dialog = screen.getByTestId('node-chain-dialog');
    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByTestId('node-chain-bypassed').textContent).toMatch(/Bypassed, will not run: 1.*Crop/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Run 1 step' }));
    await waitFor(() => expect(handlers.handleGenerate).toHaveBeenCalledTimes(1));
    expect(handlers.handleGenerate.mock.calls[0][0].primaryImageId).toBe('photo');
  });

  it('blocks the next node with a reason when nothing can be passed', () => {
    const { node, select, press } = open(graphOf({
      nodes: [videoNode('film'), toolNode('trim', 'trim')],
      edges: [wire('a', PHOTO, 'film', 'start'), wire('b', { nodeId: 'film' }, 'trim', 'media')],
      positions: { film: { x: 0, y: 0 }, trim: { x: 600, y: 0 } },
    }));
    select('film');
    press(node('film'));
    expect(node('trim').textContent).toMatch(/the connected node is bypassed and has no matching input to pass on/);
    expect(node('film').textContent).toMatch(/This node is bypassed/);
  });

  it('holds waiting files while a saving node is bypassed, and saves them after', async () => {
    const folders = installFakeSaveFolders();
    const saver = graphOf({ nodes: [{ id: 'saver', kind: 'autoDownload' }], positions: { saver: { x: 0, y: 0 } } });
    const { node, select, press, history, current, graph } = open(saver);
    act(() => history().setState(state => ({ ...state, nodeGraph: { ...state.nodeGraph, edges: [wire('w', PHOTO, 'saver', 'files')] } })));
    select('saver');
    press(node('saver'));
    const { autoDownloads } = current().nodeViewProps;
    await act(async () => { await autoDownloads.chooseFolder('saver'); });
    expect(autoDownloads.saveNow('saver')).toBe('bypassed');
    await act(async () => { await new Promise(resolve => { setTimeout(resolve, 30); }); });
    expect(folders.names()).toEqual([]);
    press(node('saver'));
    expect(graph().nodes[0].bypassed).toBeUndefined();
    await waitFor(() => expect(folders.saved).toHaveLength(1));
  });
});
