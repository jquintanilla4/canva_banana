import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, toolNode, videoNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import type { NodeGraphState } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasImage } from '../../../types';

const mocks = vi.hoisted(() => ({ runMediaTool: vi.fn() }));
vi.mock('../../../services/mediaToolOperations', async () => ({
  ...await vi.importActual<typeof import('../../../services/mediaToolOperations')>('../../../services/mediaToolOperations'), runMediaTool: mocks.runMediaTool,
}));

const photo: CanvasImage = { ...item('photo'), file: new File(['photo'], 'photo.png', { type: 'image/png' }) };
const film = videoNode('film', { recipe: { ...videoNode('film').recipe, prompt: 'Runs' } });
const CROP_TO_FILM = graphOf({
  nodes: [toolNode('crop', 'crop'), film],
  edges: [wire('w1', { nodeId: 'media:photo' }, 'crop', 'source'), wire('w2', { nodeId: 'crop' }, 'film', 'start')],
  positions: { 'media:photo': { x: 0, y: 0 }, crop: { x: 400, y: 0 }, film: { x: 800, y: 0 } },
});
const TWO_CROPS = graphOf({
  nodes: [toolNode('crop', 'crop'), toolNode('resize', 'resize'), toolNode('loose', 'rotate')],
  edges: [wire('w1', { nodeId: 'media:photo' }, 'crop', 'source'), wire('w2', { nodeId: 'crop' }, 'resize', 'source')],
  positions: { crop: { x: 400, y: 0 }, resize: { x: 800, y: 0 }, loose: { x: 400, y: 800 } },
});
const DRAWN_FIRST = graphOf({
  nodes: [generateNode('draw'), toolNode('crop', 'crop'), film],
  edges: [wire('w1', { nodeId: 'draw' }, 'crop', 'source'), wire('w2', { nodeId: 'crop' }, 'film', 'start')],
  positions: { draw: { x: 0, y: 0 }, crop: { x: 400, y: 0 }, film: { x: 800, y: 0 } },
});

const open = (nodeGraph: NodeGraphState, images: CanvasImage[] = [photo]) => {
  const workspace = openNodeWorkspace({ nodeGraph, images });
  act(() => workspace.current().changeMode('nodes'));
  workspace.handlers.handleGenerate.mockImplementation(() => new Promise(() => {}));
  let count = 0;
  mocks.runMediaTool.mockImplementation(async () => {
    count += 1;
    return { ...item(`tool-${count}`, { metadata: { source: 'derived', revision: `rev-${count}` } }), file: new File(['x'], 'x.png') };
  });
  const runButton = (id: string) => {
    const node = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    if (!node) throw new Error(`The node ${id} is not on screen`);
    return within(node).getByRole<HTMLButtonElement>('button', { name: /^Run(?! with)/ });
  };
  const runAll = () => fireEvent.click(within(screen.getByTestId('node-bar')).getByRole('button', { name: 'Run all' }));
  return { ...workspace, runButton, runAll };
};

describe('free steps in the node view', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 4000, height: 3000 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('runs a crop before the paid node that needs it, without asking', async () => {
    const { runButton, handlers } = open(CROP_TO_FILM);
    expect(runButton('film').disabled).toBe(false);
    fireEvent.click(runButton('film'));
    await waitFor(() => expect(handlers.handleGenerate).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('node-chain-dialog')).toBeNull();
    expect(mocks.runMediaTool).toHaveBeenCalledTimes(1);
    expect(handlers.handleGenerate.mock.calls[0][0]).toMatchObject({ primaryImageId: 'tool-1', modelMode: 'video' });
  });

  it('runs a stale crop again before the paid node', async () => {
    const { runButton, handlers, current, history } = open(CROP_TO_FILM);
    fireEvent.click(runButton('crop'));
    await waitFor(() => expect(current().graph.nodes.find(({ id }) => id === 'crop')?.data.run).toMatchObject({ status: 'done' }));
    act(() => current().nodeViewProps.edits.updateTool('crop', settings => (settings.tool === 'crop' ? { ...settings, rect: { x: 0, y: 0, width: 0.5, height: 1 } } : settings)));
    fireEvent.click(runButton('film'));
    await waitFor(() => expect(handlers.handleGenerate).toHaveBeenCalledTimes(1));
    expect(mocks.runMediaTool).toHaveBeenCalledTimes(2);
    expect(history().images.find(({ id }) => id === 'tool-1')?.metadata?.revision).toBe('rev-2');
    expect(screen.queryByTestId('node-chain-dialog')).toBeNull();
  });

  it('does not run a paid step that a node waits for', () => {
    const { runButton } = open(DRAWN_FIRST, []);
    expect(runButton('film').disabled).toBe(true);
    expect(runButton('crop').disabled).toBe(true);
  });

  it('runs all without a dialog when every step is free, and says how many nodes are blocked', async () => {
    const { runAll, history, handlers } = open(TWO_CROPS);
    runAll();
    expect(screen.queryByTestId('node-chain-dialog')).toBeNull();
    await waitFor(() => expect(history().images).toHaveLength(3));
    expect(screen.getByText('Some nodes could not run: 1')).toBeTruthy();
    expect(handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('shows the dialog for a mixed run, marks the free steps and says so', () => {
    const { runAll } = open(DRAWN_FIRST, []);
    runAll();
    const dialog = screen.getByTestId('node-chain-dialog');
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows.map(row => within(row).queryByText('Free') !== null)).toEqual([false, true, false]);
    expect(dialog.textContent).toMatch(/Steps marked Free cost nothing/);
    expect(dialog.textContent).not.toMatch(/Every step uses a paid service/);
    expect(mocks.runMediaTool).not.toHaveBeenCalled();
  });

  it('says what the ticked steps cost, not what every listed step costs', () => {
    const { runAll } = open({ ...CROP_TO_FILM, nodes: [...CROP_TO_FILM.nodes, generateNode('draw')], positions: { ...CROP_TO_FILM.positions, draw: { x: 400, y: 900 } } });
    runAll();
    const dialog = screen.getByTestId('node-chain-dialog');
    const note = () => dialog.querySelector('header p')?.textContent;
    const boxIn = (text: string) => within(within(dialog).getAllByRole('listitem').find(row => row.textContent?.includes(text)) ?? dialog).getByRole('checkbox');
    expect(note()).toMatch(/^Steps marked Free cost nothing/);
    fireEvent.click(boxIn('Crop'));
    expect(note()).toBe('Every step uses a paid service. They run one at a time, in this order.');
    fireEvent.click(boxIn('Crop'));
    within(dialog).getAllByRole('listitem').filter(row => !within(row).queryByText('Free')).forEach(row => {
      const box = within(row).getByRole<HTMLInputElement>('checkbox');
      if (box.checked) fireEvent.click(box);
    });
    expect(note()).toBe('These steps cost nothing. They run one at a time, in this order.');
    expect(mocks.runMediaTool).not.toHaveBeenCalled();
  });
});
