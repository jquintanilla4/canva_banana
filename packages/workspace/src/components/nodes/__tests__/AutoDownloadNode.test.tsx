import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, toolNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import type { GraphNode, NodeGraphState } from '../../../services/nodeGraph/types';
import { installFakeSaveFolders } from '../../../test/fakeSaveFolders';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasImage } from '../../../types';

const file = (id: string, name = `${id}.png`): CanvasImage => ({ ...item(id), file: new File([id], name) });
const FOLDER = { id: 'folder-1', name: 'Campaign' };
const saver = (folder?: typeof FOLDER): GraphNode => ({ id: 'saver', kind: 'autoDownload', ...(folder ? { folder } : {}) });
const WIRE = wire('w', { nodeId: 'still' }, 'saver', 'files');
const withRun = (graph: NodeGraphState, runId: string, itemIds: string[], at: number): NodeGraphState => ({
  ...graph, runs: { ...graph.runs, still: [...(graph.runs.still ?? []), { runId, itemIds, signature: 's', at }] },
});
const base = (folder?: typeof FOLDER, isWired = true): NodeGraphState => graphOf({
  nodes: [generateNode('still'), saver(folder)],
  edges: isWired ? [WIRE] : [],
  positions: { still: { x: 0, y: 0 }, saver: { x: 500, y: 0 } },
});

const open = (nodeGraph: NodeGraphState, images: CanvasImage[] = []) => {
  const workspace = openNodeWorkspace({ nodeGraph, images });
  act(() => workspace.current().changeMode('nodes'));
  const node = () => {
    const element = document.querySelector<HTMLElement>('.react-flow__node[data-id="saver"]');
    if (!element) throw new Error('No Auto download node');
    return within(element);
  };
  const setGraph = (change: (graph: NodeGraphState) => NodeGraphState, added: CanvasImage[] = []) => act(() => workspace.history().setState(state => ({
    ...state, images: [...state.images, ...added], nodeGraph: change(state.nodeGraph),
  })));
  const finishRun = (runId: string, results: CanvasImage[], at = 10) => setGraph(graph => withRun(graph, runId, results.map(({ id }) => id), at), results);
  const settle = () => act(async () => { await new Promise(resolve => { setTimeout(resolve, 30); }); });
  return { ...workspace, node, setGraph, finishRun, settle };
};

describe('the Auto download node', () => {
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

  it('saves every image of a new run once, without a click', async () => {
    const folders = installFakeSaveFolders();
    const { node, finishRun, settle, handlers } = open(base(FOLDER));
    expect(node().getByText('New results save here')).toBeTruthy();
    expect(document.querySelector('[aria-label="Auto download node. Inputs: 1. Folder: Campaign."]')).not.toBeNull();
    finishRun('r1', [file('a1'), file('a2')]);
    await waitFor(() => expect(folders.names()).toEqual(['a1.png', 'a2.png']));
    await waitFor(() => expect(node().getByText('Saved a2.png')).toBeTruthy());
    finishRun('r2', [file('b1')], 20);
    await waitFor(() => expect(folders.names()).toEqual(['a1.png', 'a2.png', 'b1.png']));
    await settle();
    expect(folders.saved).toHaveLength(3);
    expect(handlers.showMessage).not.toHaveBeenCalled();
  });

  it('saves nothing when a project opens, and nothing again after undo and redo', async () => {
    const folders = installFakeSaveFolders();
    const { finishRun, history, settle } = open(withRun(base(FOLDER), 'r0', ['old'], 1), [file('old')]);
    await settle();
    expect(folders.saved).toEqual([]);
    finishRun('r1', [file('a1')]);
    await waitFor(() => expect(folders.names()).toEqual(['a1.png']));
    act(() => history().undo());
    act(() => history().redo());
    await settle();
    expect(folders.names()).toEqual(['a1.png']);
  });

  it('keeps saving while the canvas view is open', async () => {
    const folders = installFakeSaveFolders();
    const { current, finishRun } = open(base(FOLDER));
    act(() => current().changeMode('canvas'));
    finishRun('r1', [file('a1', 'logo.svg')]);
    await waitFor(() => expect(folders.names()).toEqual(['logo.svg']));
  });

  it('holds new files until a folder is chosen', async () => {
    const folders = installFakeSaveFolders();
    const { node, finishRun, handlers, graph } = open(base());
    finishRun('r1', [file('a1')]);
    await waitFor(() => expect(node().getByText('Files waiting for a folder: 1')).toBeTruthy());
    expect(handlers.showMessage).toHaveBeenCalledWith({ key: 'nodes.autoDownload.toast.chooseFolder' });
    const [, button] = node().getAllByRole('button', { name: 'Choose folder' });
    fireEvent.click(button);
    await waitFor(() => expect(folders.names()).toEqual(['a1.png']));
    expect(graph().nodes.find(({ id }) => id === 'saver')).toMatchObject({ folder: FOLDER });
    expect(node().getByRole('button', { name: 'Change folder. Now: Campaign' })).toBeTruthy();
  });

  it('drops a waiting file that was disconnected before a folder was chosen', async () => {
    const folders = installFakeSaveFolders();
    const { node, finishRun, setGraph, settle } = open(base());
    finishRun('r1', [file('a1')]);
    await waitFor(() => expect(node().getByText('Files waiting for a folder: 1')).toBeTruthy());
    setGraph(graph => ({ ...graph, edges: [] }));
    await waitFor(() => expect(node().getByText('Choose a folder to start saving')).toBeTruthy());
    fireEvent.click(node().getAllByRole('button', { name: 'Choose folder' })[1]);
    await settle();
    expect(folders.saved).toEqual([]);
  });

  it('saves what a result shows when the wire is drawn', async () => {
    const folders = installFakeSaveFolders();
    const { setGraph, settle } = open(withRun(withRun(base(FOLDER, false), 'r0', ['old'], 1), 'r1', ['a1', 'a2'], 2), [file('old'), file('a1'), file('a2')]);
    setGraph(graph => ({ ...graph, edges: [WIRE] }));
    await waitFor(() => expect(folders.names()).toEqual(['a1.png']));
    await settle();
    expect(folders.names()).toEqual(['a1.png']);
  });

  it('says when a folder is gone, keeps the file, and saves it on the next try', async () => {
    const folders = installFakeSaveFolders();
    const { node, finishRun, handlers } = open(base(FOLDER));
    folders.state.status = 'missing';
    finishRun('r1', [file('a1')]);
    await waitFor(() => expect(node().getByText('Folder not found')).toBeTruthy());
    expect(handlers.showMessage).toHaveBeenCalledWith({ key: 'nodes.autoDownload.toast.missing' });
    folders.state.status = 'ready';
    fireEvent.click(node().getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(folders.names()).toEqual(['a1.png']));
    await waitFor(() => expect(node().getByText('Saved a1.png')).toBeTruthy());
  });

  it('saves the other files when one cannot be saved', async () => {
    const folders = installFakeSaveFolders();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    folders.state.failing.add('a1.png');
    const { node, finishRun } = open(base(FOLDER));
    finishRun('r1', [file('a1'), file('a2')]);
    await waitFor(() => expect(folders.names()).toEqual(['a2.png']));
    await waitFor(() => expect(node().getByText('The file was not saved')).toBeTruthy());
  });

  it('saves the shown result again only when asked', async () => {
    const folders = installFakeSaveFolders();
    const { node, finishRun } = open(base(FOLDER));
    finishRun('r1', [file('a1'), file('a2')]);
    await waitFor(() => expect(folders.saved).toHaveLength(2));
    await waitFor(() => expect(node().getByRole('button', { name: 'Save now' })).toHaveProperty('disabled', false));
    fireEvent.click(node().getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(folders.names()).toEqual(['a1.png', 'a2.png', 'a1.png']));
  });

  it('changes nothing when the folder picker is closed', async () => {
    const folders = installFakeSaveFolders();
    folders.state.choice = null;
    const { node, graph, settle } = open(base(FOLDER));
    const before = graph();
    fireEvent.click(node().getByRole('button', { name: 'Change folder. Now: Campaign' }));
    await settle();
    expect(graph()).toEqual(before);
  });

  describe('behind a free tool', () => {
    const behindCrop = (folder?: typeof FOLDER): NodeGraphState => graphOf({
      nodes: [toolNode('crop', 'crop'), saver(folder)], edges: [wire('w', { nodeId: 'crop' }, 'saver', 'files')], positions: { crop: { x: 0, y: 0 }, saver: { x: 500, y: 0 } },
    });
    const replaceResult = ({ history }: ReturnType<typeof open>, runId: string, result: CanvasImage) => act(() => history().setState(state => ({
      ...state,
      images: [...state.images.filter(({ id }) => id !== result.id), result],
      nodeGraph: { ...state.nodeGraph, runs: { crop: [{ runId, itemIds: [result.id], signature: 's', at: 1 }] } },
    })));

    it('saves the result of every run, although it keeps its id', async () => {
      const folders = installFakeSaveFolders();
      const workspace = open(behindCrop(FOLDER));
      replaceResult(workspace, 'r1', file('a', 'first.png'));
      await waitFor(() => expect(folders.names()).toEqual(['first.png']));
      replaceResult(workspace, 'r2', file('a', 'second.png'));
      await waitFor(() => expect(folders.names()).toEqual(['first.png', 'second.png']));
      await workspace.settle();
      expect(folders.saved).toHaveLength(2);
    });

    it('saves the newest file when the result was replaced while it waited for a folder', async () => {
      const folders = installFakeSaveFolders();
      const workspace = open(behindCrop());
      replaceResult(workspace, 'r1', file('a', 'first.png'));
      replaceResult(workspace, 'r2', file('a', 'second.png'));
      await waitFor(() => expect(workspace.node().getByText('Files waiting for a folder: 1')).toBeTruthy());
      fireEvent.click(workspace.node().getAllByRole('button', { name: 'Choose folder' })[1]);
      await waitFor(() => expect(folders.names()).toEqual(['second.png']));
      await workspace.settle();
      expect(folders.saved).toHaveLength(1);
    });
  });
});
