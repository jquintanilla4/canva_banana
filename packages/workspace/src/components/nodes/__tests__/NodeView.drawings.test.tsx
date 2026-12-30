import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureStrokes } from '../../../services/nodeGraph/drawings';
import { generateNode, graphOf, imageRecipe, item, made, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { mediaNodeId } from '../../../services/nodeGraph/nodeIds';
import type { NodeRecipe } from '../../../services/nodeGraph/types';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import { Tool, type CanvasImage, type Path } from '../../../types';

const BOTTOM_BAR = 72;
const PHOTO = item('photo', { addedAt: 1 });
const OTHER = item('other', { addedAt: 2 });
const STROKE: Path = { points: [{ x: 10, y: 10 }, { x: 40, y: 40 }], color: '#f00', size: 4, tool: Tool.BRUSH };
const DRAWN: NodeRecipe = captureStrokes(generateNode('draft').recipe as NodeRecipe, [STROKE], PHOTO);

const graphWith = (sourceId: string) => graphOf({
  nodes: [generateNode('draft', { recipe: DRAWN })], edges: [wire('w', { nodeId: mediaNodeId(sourceId) }, 'draft', 'source')],
  positions: { draft: { x: 500, y: 0 } },
});

const open = (options: HarnessOptions) => {
  const workspace = openNodeWorkspace(options);
  act(() => workspace.current().changeMode('nodes'));
  const node = (id = 'draft') => {
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
    if (!element) throw new Error('The node is not on screen');
    return within(element);
  };
  const recipe = (): NodeRecipe | undefined => {
    const [stored] = workspace.graph().nodes;
    return stored.kind === 'generate' ? stored.recipe : undefined;
  };
  return { ...workspace, node, recipe };
};

describe('drawings on a node', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 1400, height: 800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the drawing as a chip, runs with it and clears it with one undo step', async () => {
    const { node, handlers, recipe, history } = open({ images: [PHOTO, OTHER], nodeGraph: graphWith('photo') });
    expect(node().getByRole('button', { name: '1 stroke' })).not.toBeNull();
    expect(node().queryByTestId('node-drawing-notice')).toBeNull();
    await act(async () => { fireEvent.click(node().getByRole('button', { name: 'Run' })); });
    expect(handlers.handleGenerate.mock.calls[0][0].editPaths).toHaveLength(1);
    fireEvent.click(node().getByRole('button', { name: 'Clear: 1 stroke' }));
    expect(recipe()?.extras?.editPaths).toBeUndefined();
    act(() => history().undo());
    expect(recipe()?.extras?.editPaths).toHaveLength(1);
  });

  it('refuses to run on another image and says why', async () => {
    const { node, current, handlers } = open({ images: [PHOTO, OTHER], nodeGraph: graphWith('other') });
    expect(within(node().getByTestId('node-drawing-notice')).getByText(/made on another image/)).not.toBeNull();
    expect(node().getByRole('button', { name: /^Run/ }).hasAttribute('disabled')).toBe(true);
    await act(async () => { await current().nodeViewProps.runNode('draft'); });
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('uses the drawing on the new image', async () => {
    const { node, handlers } = open({ images: [PHOTO, OTHER], nodeGraph: graphWith('other') });
    fireEvent.click(node().getByRole('button', { name: 'Use on this image' }));
    expect(node().queryByTestId('node-drawing-notice')).toBeNull();
    await act(async () => { fireEvent.click(node().getByRole('button', { name: 'Run' })); });
    expect(handlers.handleGenerate.mock.calls[0][0]).toMatchObject({ primaryImageId: 'other', editPaths: [{ points: STROKE.points }] });
  });

  it('starts a clean drawing on the new image', () => {
    const { node, session, recipe, current } = open({ images: [PHOTO, OTHER], nodeGraph: graphWith('other') });
    fireEvent.click(node().getByRole('button', { name: 'Draw again' }));
    expect(recipe()?.extras?.editPaths).toBeUndefined();
    expect(session().activeFlowId).toBe('draft');
    expect(session().canvasProps.paths).toEqual([]);
    expect(current().view.layout.effectiveMode).toBe('split');
  });

  it('clears the drawing and runs without it', async () => {
    const { node, handlers } = open({ images: [PHOTO, OTHER], nodeGraph: graphWith('other') });
    fireEvent.click(node().getByRole('button', { name: 'Clear drawing' }));
    await act(async () => { fireEvent.click(node().getByRole('button', { name: 'Run' })); });
    expect(handlers.handleGenerate.mock.calls[0][0].editPaths).toEqual([]);
  });

  it('keeps the drawing but blocks the run when its image is gone', () => {
    const { node, recipe, setImages } = open({ images: [PHOTO, OTHER], nodeGraph: graphWith('photo') });
    setImages([OTHER]);
    expect(recipe()?.extras?.editPaths).toHaveLength(1);
    expect(node().getByText(/needs its image/)).not.toBeNull();
    expect(node().getByRole('button', { name: 'Clear drawing' })).not.toBeNull();
  });
});

describe('room around nodes', () => {
  const selected = (id: string) => ({ nodes: [generateNode(id), generateNode('next')], positions: { [id]: { x: 0, y: 0 }, next: { x: 0, y: 150 } } });

  beforeEach(() => {
    installReactFlowDom({ width: 1400, height: 800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('separates nodes when Show settings is turned on, in one undo step', () => {
    const workspace = open({ nodeGraph: graphOf({ ...selected('first'), folded: { first: true, next: true } }) });
    const before = workspace.graph();
    act(() => workspace.current().nodeViewProps.onShowSettingsChange(true));
    const { positions, folded } = workspace.graph();
    expect(folded).toBeUndefined();
    expect(positions.first).toEqual({ x: 0, y: 0 });
    expect(positions.next.y).toBeGreaterThan(300);
    act(() => workspace.history().undo());
    expect(workspace.graph()).toEqual(before);
  });

  it('writes nothing when every node is open and apart', () => {
    const workspace = open({ nodeGraph: graphOf({ nodes: [generateNode('a'), generateNode('b')], positions: { a: { x: 0, y: 0 }, b: { x: 900, y: 0 } } }) });
    const before = workspace.graph();
    act(() => workspace.current().nodeViewProps.onShowSettingsChange(true));
    expect(workspace.graph()).toBe(before);
    expect(workspace.history().canUndo).toBe(false);
  });

  const growing = (beforeResult: 'stays' | 'deselects' = 'stays') => {
    const workspace = open({ images: [PHOTO], nodeGraph: graphOf({ nodes: [generateNode('draft')], positions: { draft: { x: 0, y: 0 } } }) });
    const api = () => workspace.current().nodeViewApiRef.current;
    const height = () => workspace.current().graph.nodes.find(({ id }) => id === 'draft')?.height ?? 0;
    const place = () => act(() => {
      workspace.current().graph.selectNodes(['draft']);
      api()?.showViewport({ x: 100, y: 800 - BOTTOM_BAR - height(), zoom: 1 });
    });
    const y = () => api()?.getViewport().y ?? 0;
    workspace.handlers.handleGenerate.mockImplementation(async (_inputs, { runObserver }) => {
      if (beforeResult === 'deselects') act(() => workspace.current().graph.selectNodes([]));
      workspace.place(made('result', imageRecipe(), { addedAt: 9 }));
      act(() => runObserver?.onPlaced?.({ mediaIds: ['result'], mediaType: 'image' }));
    });
    const run = () => act(async () => { fireEvent.click(workspace.node().getByRole('button', { name: 'Run' })); });
    return { ...workspace, place, run, y, height };
  };

  it('keeps Run clear of the bottom bar when a run makes the selected node taller', async () => {
    const { place, run, y, height } = growing();
    place();
    await waitFor(() => expect(y()).toBe(800 - BOTTOM_BAR - height()));
    await run();
    await waitFor(() => expect(y()).toBe(800 - BOTTOM_BAR - height()));
  });

  it('keeps still when the node is no longer selected', async () => {
    const { place, run, y, height } = growing('deselects');
    const before = height();
    place();
    const start = y();
    await run();
    expect(height()).toBeGreaterThan(before);
    expect(y()).toBe(start);
  });

  it('keeps the notice of a drawing the assistant added clear of the bottom bar', async () => {
    const { place, current, y, height } = growing();
    const before = height();
    place();
    act(() => { current().nodeViewProps.edits.updateRecipe('draft', recipe => captureStrokes(recipe, [STROKE], PHOTO)); });
    expect(height()).toBeGreaterThan(before);
    await waitFor(() => expect(y()).toBe(800 - BOTTOM_BAR - height()));
  });

  it('keeps still when the node is opened, which has its own way of holding its place', () => {
    const { place, current, y } = growing();
    act(() => current().nodeViewProps.toggleFold('draft'));
    place();
    const start = y();
    act(() => current().nodeViewProps.toggleFold('draft'));
    expect(y()).toBe(start);
  });
});

describe('places opened from outside the nodes', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 1400, height: 800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const images: CanvasImage[] = [made('fox', imageRecipe(), { addedAt: 1 }), { ...OTHER, x: 500 }];

  it('a note pin selects the node of its item, and goes to the canvas when it points at nothing', () => {
    const { current, handlers } = open({ images });
    act(() => current().showAnchor({ x: 510, y: 10 }));
    expect([...current().graph.outlinedItemIds]).toEqual(['other']);
    expect(current().view.layout.effectiveMode).toBe('nodes');
    expect(handlers.panCanvasTo).not.toHaveBeenCalled();
    act(() => current().showAnchor({ x: 5000, y: 10 }));
    expect(current().view.layout.effectiveMode).not.toBe('nodes');
    expect(handlers.panCanvasTo).toHaveBeenCalledWith({ x: 5000, y: 10 });
  });

  it('a finished image is shown as its node in nodes view and as an item on the canvas', () => {
    const { current } = open({ images });
    const [select, dismiss] = [vi.fn(), vi.fn()];
    act(() => current().showGenerated(['fox'], select, dismiss));
    expect([...current().graph.outlinedItemIds]).toEqual(['fox']);
    expect([select.mock.calls.length, dismiss.mock.calls.length]).toEqual([0, 1]);
    act(() => current().changeMode('canvas'));
    act(() => current().showGenerated(['fox'], select, dismiss));
    expect(select).toHaveBeenCalledTimes(1);
  });
});
