import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CRYSTAL_UPSCALER_MODEL_ID } from '../../../services/modelConfig';
import { generateNode, graphOf, item, videoNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import type { NodeGraphState, ProducingNode } from '../../../services/nodeGraph/types';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import { PRESS_SHIELD_MS } from '../../../utils/repeatClicks';

const upscaler = (id: string): ProducingNode => ({
  id, kind: 'imageTool', tool: 'upscale', recipe: { provider: 'fal', modelId: CRYSTAL_UPSCALER_MODEL_ID, modelMode: 'image', prompt: '', options: { scaleFactor: 2 } },
});
const CHAIN = graphOf({
  nodes: [generateNode('draw'), upscaler('sharpen'), videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } }), { id: 'cut', kind: 'imageTool', tool: 'removeBackground' }],
  edges: [wire('w1', { nodeId: 'draw' }, 'sharpen', 'source'), wire('w2', { nodeId: 'sharpen' }, 'film', 'start')],
  positions: { draw: { x: 0, y: 0 }, sharpen: { x: 360, y: 0 }, film: { x: 720, y: 0 }, cut: { x: 0, y: 600 } },
});
const GROUPED: NodeGraphState = { ...CHAIN, groups: [{ id: 'g', title: 'Opening', color: 'image', nodeIds: ['draw', 'cut'] }] };

const open = (nodeGraph: NodeGraphState = CHAIN, options: HarnessOptions = {}) => {
  const workspace = openNodeWorkspace({ nodeGraph, ...options });
  act(() => workspace.current().changeMode('nodes'));
  workspace.handlers.handleGenerate.mockImplementation(() => new Promise(() => {}));
  const node = (id: string) => {
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    if (!element) throw new Error(`The node ${id} is not on screen`);
    return element;
  };
  const dialog = () => screen.getByTestId('node-chain-dialog');
  const runAll = () => fireEvent.click(within(screen.getByTestId('node-bar')).getByRole('button', { name: 'Run all' }));
  const confirm = (init?: MouseEventInit) => fireEvent.click(within(dialog()).getByRole('button', { name: /^Run/ }), init);
  const settle = () => act(async () => { await new Promise(resolve => { setTimeout(resolve, 60); }); });
  const boxes = () => within(dialog()).queryAllByRole<HTMLInputElement>('checkbox');
  return { ...workspace, node, dialog, runAll, confirm, settle, boxes };
};

describe('running several nodes from the node view', () => {
  beforeEach(() => {
    installReactFlowDom();
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    screen.queryAllByTestId('press-shield').forEach(shield => shield.remove());
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lists every step and every blocked node, says they are paid, and starts nothing by itself', async () => {
    const { dialog, runAll, settle, boxes, handlers } = open();
    runAll();
    await settle();
    expect(boxes()).toHaveLength(3);
    expect(dialog().textContent).toMatch(/Every step uses a paid service/);
    expect(dialog().textContent).toMatch(/Scale: 2×/);
    expect(dialog().textContent).toMatch(/Cannot run: 1.*Remove background.*connect an input/);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(screen.queryByTestId('node-chain-dialog')).toBeNull();
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('drops the steps that need an unticked one, brings them back, and runs only what is ticked', async () => {
    const { runAll, confirm, settle, boxes, handlers, current } = open();
    runAll();
    fireEvent.click(boxes()[1]);
    expect(boxes().map(({ checked }) => checked)).toEqual([true, false, false]);
    fireEvent.click(boxes()[2]);
    expect(boxes().map(({ checked }) => checked)).toEqual([true, true, true]);
    fireEvent.click(boxes()[1]);
    confirm();
    await settle();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
    expect(current().nodeViewProps.chains.store.get()?.steps.map(({ nodeId }) => nodeId)).toEqual(['draw']);
  });

  it('cannot be confirmed with nothing ticked', () => {
    const { dialog, runAll, boxes } = open();
    runAll();
    fireEvent.click(boxes()[0]);
    expect(within(dialog()).getByRole<HTMLButtonElement>('button', { name: /^Run/ }).disabled).toBe(true);
  });

  it('ignores the second click of a double click, and Enter held down, on the confirm button', async () => {
    const { dialog, runAll, confirm, settle, handlers } = open();
    runAll();
    confirm({ detail: 2 });
    const button = within(dialog()).getByRole('button', { name: /^Run/ });
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
    fireEvent.click(screen.getByTestId('node-chain-backdrop'), { detail: 2 });
    await settle();
    expect(dialog()).toBeTruthy();
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
    confirm({ detail: 1 });
    await settle();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('keeps a second press away from what is under the dialog', () => {
    vi.useFakeTimers();
    try {
      const { runAll, confirm } = open();
      runAll();
      expect(screen.getAllByTestId('press-shield')).toHaveLength(1);
      act(() => { vi.advanceTimersByTime(PRESS_SHIELD_MS); });
      expect(screen.queryByTestId('press-shield')).toBeNull();
      confirm();
      expect(fireEvent.pointerDown(screen.getByTestId('press-shield'))).toBe(false);
      act(() => { vi.advanceTimersByTime(PRESS_SHIELD_MS); });
      expect(screen.queryByTestId('press-shield')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('turns every run button off for nodes that are part of the run, and shows where it is', async () => {
    const { node, runAll, confirm, settle, handlers } = open();
    runAll();
    confirm();
    await settle();
    expect(screen.getByTestId('node-chain-status').textContent).toContain('Finished 0 of 3. Running now: 1');
    expect(within(screen.getByTestId('node-bar')).getByRole<HTMLButtonElement>('button', { name: 'Run all' }).disabled).toBe(true);
    ['draw', 'sharpen', 'film'].forEach(id => {
      within(node(id)).getAllByRole<HTMLButtonElement>('button', { name: /^(Run|Running)\b/ }).forEach(button => {
        expect(button.disabled).toBe(true);
        fireEvent.click(button);
      });
    });
    await settle();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });

  it('asks before it runs a node with its inputs', () => {
    const { dialog, node, handlers } = open();
    fireEvent.click(within(node('film')).getByRole('button', { name: 'Run with inputs' }));
    expect(within(dialog()).getAllByRole('checkbox')).toHaveLength(3);
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('runs a node with its inputs at once when the node is the only step', async () => {
    const second = open();
    second.handlers.handleGenerate.mockImplementationOnce(async (_inputs, { runObserver }) => {
      second.place(item('drawn', { addedAt: 1 }));
      act(() => runObserver?.onPlaced?.({ mediaIds: ['drawn'], mediaType: 'image' }));
    });
    fireEvent.click(within(second.node('draw')).getByRole('button', { name: 'Run' }));
    await second.settle();
    fireEvent.click(within(second.node('sharpen')).getByRole('button', { name: 'Run with inputs' }));
    await second.settle();
    expect(screen.queryByTestId('node-chain-dialog')).toBeNull();
    expect(second.handlers.handleGenerate).toHaveBeenCalledTimes(2);
  });

  it('runs a group without the nodes outside it', async () => {
    const { confirm, settle, boxes, handlers } = open(GROUPED);
    fireEvent.click(screen.getByRole('button', { name: 'Run group' }));
    expect(boxes()).toHaveLength(1);
    confirm();
    await settle();
    expect(handlers.handleGenerate).toHaveBeenCalledTimes(1);
  });
});

describe('tool nodes and groups in the node view', () => {
  beforeEach(() => {
    installReactFlowDom();
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    screen.queryAllByTestId('press-shield').forEach(shield => shield.remove());
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([['Upscale', 'upscale'], ['Remove background', 'removeBackground'], ['Split into layers', 'layerize']] as const)('adds %s from the Tools menu', (label, tool) => {
    const { graph } = open(graphOf({}));
    fireEvent.click(within(screen.getByTestId('node-bar')).getByRole('button', { name: 'Tools' }));
    fireEvent.click(screen.getByRole('menuitem', { name: label }));
    expect(graph().nodes).toEqual([expect.objectContaining({ kind: 'imageTool', tool })]);
  });

  it('removes a background through the operation that keeps the source', async () => {
    const graph = graphOf({ nodes: [{ id: 'cut', kind: 'imageTool', tool: 'removeBackground' }], edges: [wire('w', { nodeId: 'media:photo', itemId: 'photo' }, 'cut', 'source')], positions: { cut: { x: 400, y: 0 } } });
    const { node, settle, handlers } = open(graph, { images: [item('photo')] });
    const run = within(node('cut')).getByRole('button', { name: 'Run' });
    fireEvent.click(run);
    fireEvent.click(run);
    await settle();
    expect(handlers.addWithoutBackground).toHaveBeenCalledTimes(1);
    expect(handlers.addWithoutBackground).toHaveBeenCalledWith('photo', expect.anything());
    expect(handlers.removeBackground).not.toHaveBeenCalled();
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('flushes a pending group name before a native save', () => {
    const { current, graph } = open(GROUPED);
    fireEvent.doubleClick(screen.getByTestId('node-group-handle'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Group name' }), { target: { value: 'Closing' } });
    act(() => current().nodeViewProps.editors.flush());
    expect(graph().groups?.[0].title).toBe('Closing');
  });

  it('renames, recolours, moves and removes a group, each as one undo step, and keeps its nodes', async () => {
    const { graph, history } = open(GROUPED);
    const handle = () => screen.getByTestId('node-group-handle');
    const group = () => graph().groups?.[0];
    fireEvent.doubleClick(handle());
    const field = screen.getByRole('textbox', { name: 'Group name' });
    fireEvent.change(field, { target: { value: 'Closing' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(group()?.title).toBe('Closing');
    fireEvent.click(screen.getByRole('button', { name: 'Group options' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Purple' }));
    expect(group()).toMatchObject({ title: 'Closing', color: 'video' });
    const before = graph().positions;
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    fireEvent.keyDown(handle(), { key: 'ArrowRight' });
    await act(async () => { await new Promise(resolve => { setTimeout(resolve, 450); }); });
    expect(graph().positions).toMatchObject({ draw: { x: before.draw.x + 20, y: before.draw.y }, cut: { x: before.cut.x + 20, y: before.cut.y }, film: before.film });
    act(() => history().undo());
    expect(graph().positions).toEqual(before);
    expect(group()).toMatchObject({ title: 'Closing', color: 'video' });
    fireEvent.keyDown(handle(), { key: 'Delete' });
    expect(graph().groups).toBeUndefined();
    expect(graph().nodes).toHaveLength(4);
    act(() => history().undo());
    expect(group()).toMatchObject({ title: 'Closing' });
  });
});
