import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, imageRecipe, made } from '../../../services/nodeGraph/__tests__/fixtures';
import { fitNodes, getNodeLod, MIN_NODE_ZOOM } from '../../../services/nodeGraph/nodeViewport';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';

const fox = made('fox', imageRecipe({ prompt: 'A red fox in the snow' }), { addedAt: 1 });
const GRAPH = {
  ...graphOf({ nodes: [generateNode('draft')], positions: { draft: { x: 0, y: 0 } } }),
  groups: [{ id: 'g', title: 'Opening', color: 'image' as const, nodeIds: ['draft'] }],
};
const getLod = () => document.querySelector<HTMLElement>('[data-lod]')?.dataset.lod;
const readDetails = () => screen.getAllByTestId('node-details').map(({ textContent }) => textContent);
const open = (options: HarnessOptions = {}) => {
  const workspace = openNodeWorkspace({ images: [fox], nodeGraph: GRAPH, ...options });
  act(() => workspace.current().changeMode('nodes'));
  const zoomTo = async (scale: number) => {
    await act(async () => { workspace.current().nodeViewApiRef.current?.setScale(scale); });
    await waitFor(() => expect(getLod()).toBe(getNodeLod(scale)));
  };
  return { ...workspace, zoomTo };
};

describe('detail by zoom', () => {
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

  it('draws the controls only when they can be read', async () => {
    const { zoomTo } = open();
    await zoomTo(1);
    expect(screen.getAllByRole('button', { name: 'Run' }).length).toBeGreaterThan(0);
    expect(document.querySelector('[data-node-view-root] [role="combobox"]')).not.toBeNull();
    await zoomTo(0.4);
    expect(screen.queryByRole('button', { name: 'Run' })).toBeNull();
    expect(document.querySelector('[data-node-view-root] [role="combobox"]')).toBeNull();
    await zoomTo(0.1);
    expect(document.querySelectorAll('.react-flow__node').length).toBe(2);
    expect(document.querySelector('[data-node-view-root] video, [data-node-view-root] audio')).toBeNull();
  });

  it.each([0.4, 0.1, 0.02])('still reaches the actions of a group at %s', async scale => {
    const { zoomTo, graph } = open();
    await zoomTo(scale);
    const handle = screen.getByRole('button', { name: /^Group Opening/ });
    await act(async () => { fireEvent.click(handle, { detail: 1 }); });
    expect(screen.getAllByRole('menuitem').map(({ textContent }) => textContent)).toEqual(expect.arrayContaining(['Run group', 'Rename', 'Ungroup']));
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Run group' })); });
    expect(screen.getByTestId('node-chain-dialog').textContent).toContain('Opening');
    expect(graph().groups).toHaveLength(1);
  });

  it('shows the model and prompt over a result when they are switched on', async () => {
    const { zoomTo, update } = open();
    await zoomTo(1);
    expect(screen.queryByTestId('node-details')).toBeNull();
    update({ showsDetails: true });
    expect(readDetails()).toEqual(['GPT Image 2.6A red fox in the snow']);
    await zoomTo(0.4);
    expect(readDetails()).toContain('GPT Image 2.6A red fox in the snow');
    await zoomTo(0.1);
    expect(screen.queryByTestId('node-details')).toBeNull();
  });

  it('fits a project as wide as one hundred columns in a small window', () => {
    const boxes = Array.from({ length: 100 }, (_, index) => ({ id: `${index}`, position: { x: index * 448, y: 0 }, width: 338, height: 700 }));
    const viewport = fitNodes(boxes, { width: 800, height: 800 });
    if (!viewport) throw new Error('Nothing was fitted');
    expect(viewport.zoom).toBeGreaterThan(MIN_NODE_ZOOM);
    expect((99 * 448 + 338) * viewport.zoom + viewport.x).toBeLessThanOrEqual(800);
  });

  it('leaves room for the chip above the nodes while only some are shown', () => {
    const boxes = [{ id: 'tall', position: { x: 0, y: 0 }, width: 338, height: 2000 }];
    const pane = { width: 800, height: 800 };
    expect(fitNodes(boxes, { ...pane, hasTopChip: true })?.y).toBeGreaterThan(fitNodes(boxes, pane)?.y ?? Infinity);
  });
});
