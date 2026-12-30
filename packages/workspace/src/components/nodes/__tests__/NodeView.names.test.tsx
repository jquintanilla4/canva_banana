import { act, cleanup, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSnapshotShortcuts } from '../../../hooks/useSnapshotShortcuts';
import { generateNode, graphOf, item } from '../../../services/nodeGraph/__tests__/fixtures';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const GRAPH = graphOf({ nodes: [generateNode('draft')], positions: { draft: { x: 0, y: 0 }, 'media:photo': { x: 900, y: 0 } } });
const nodeOf = (id: string) => {
  const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!node) throw new Error(`${id} is not on screen`);
  return node;
};
const getField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Node name' });
const finish = (value: string, key = 'Enter') => {
  const field = getField();
  fireEvent.change(field, { target: { value } });
  fireEvent.keyDown(field, { key });
};
const open = () => {
  const workspace = openNodeWorkspace({ images: [item('photo', { addedAt: 1 })], nodeGraph: GRAPH });
  act(() => workspace.current().changeMode('nodes'));
  return workspace;
};
const startWithF2 = (id: string) => {
  nodeOf(id).focus();
  fireEvent.keyDown(nodeOf(id), { key: 'F2' });
};

describe('naming nodes', () => {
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

  it('includes a focused rename when the Save shortcut flushes editors', () => {
    const { current, graph } = open();
    renderHook(() => useSnapshotShortcuts({ isBlocked: false, actions: { save: current().nodeViewProps.editors.flush } }));
    startWithF2('draft');
    fireEvent.change(getField(), { target: { value: 'Saved name' } });
    fireEvent.keyDown(getField(), { key: 's', ctrlKey: true });
    expect(graph().nodes[0]).toMatchObject({ title: 'Saved name' });
  });

  it('names a node with F2, in one undo step, and gives the focus back', async () => {
    const { graph, history } = open();
    startWithF2('draft');
    expect(document.activeElement).toBe(getField());
    finish('Hero shot');
    expect(graph().nodes[0]).toMatchObject({ title: 'Hero shot' });
    expect(nodeOf('draft').getAttribute('aria-label')).toMatch(/^Hero shot, Generate image node/);
    await waitFor(() => expect(document.activeElement).toBe(nodeOf('draft')));
    act(() => history().undo());
    expect(graph()).toEqual(GRAPH);
  });

  it('opens the same field with a double click on the title and from the node menu', async () => {
    open();
    fireEvent.doubleClick(within(nodeOf('draft')).getByText('Generate image'));
    finish('', 'Escape');
    await act(async () => { fireEvent.click(within(nodeOf('draft')).getByRole('button', { name: 'Node options' })); });
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' })); });
    expect(getField()).toBeTruthy();
  });

  it('keeps the old name on Escape and goes back to the normal name when it is emptied', () => {
    const { graph } = open();
    startWithF2('draft');
    finish('Nope', 'Escape');
    expect(graph()).toEqual(GRAPH);
    startWithF2('draft');
    finish('Hero shot');
    startWithF2('draft');
    finish('   ');
    expect(graph()).toEqual(GRAPH);
  });

  it('does not finish on the Enter that only accepts a word while composing', () => {
    const { graph } = open();
    startWithF2('draft');
    fireEvent.change(getField(), { target: { value: 'きつね' } });
    fireEvent.keyDown(getField(), { key: 'Enter', isComposing: true });
    expect(getField().value).toBe('きつね');
    expect(graph()).toEqual(GRAPH);
  });

  it('names an image node and keeps its file name', () => {
    const { graph } = open();
    startWithF2('media:photo');
    finish('Sky');
    expect(graph().mediaNames).toEqual({ 'media:photo': 'Sky' });
    expect(nodeOf('media:photo').textContent).toContain('Sky');
    expect(nodeOf('media:photo').textContent).toContain('photo.bin');
  });

  it('shows the name in the dialog that lists the steps', () => {
    open();
    startWithF2('draft');
    finish('Hero shot');
    fireEvent.click(screen.getByRole('button', { name: 'Run all' }));
    expect(screen.getByTestId('node-chain-dialog').textContent).toContain('Hero shot');
  });
});
