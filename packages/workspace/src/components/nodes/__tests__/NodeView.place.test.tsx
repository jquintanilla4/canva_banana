import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { mediaNodeId } from '../../../services/nodeGraph/nodeIds';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { WorkspaceMode } from '../../../utils/workspaceLayout';

const IMAGES = Array.from({ length: 24 }, (_, index) => item(`photo-${index}`, { addedAt: index }));
const SAVED = { x: -340, y: 25, zoom: 0.8 };

const settle = () => act(async () => { await new Promise(resolve => { setTimeout(resolve, 80); }); });

const open = async () => {
  const graph = graphOf({
    nodes: [generateNode('draft')],
    edges: [wire('w', { nodeId: mediaNodeId('photo-0') }, 'draft', 'source')],
    positions: { draft: { x: 3000, y: 2400 } },
  });
  const workspace = openNodeWorkspace({ images: IMAGES, nodeGraph: graph });
  const show = async (mode: WorkspaceMode) => {
    act(() => workspace.current().changeMode(mode));
    await settle();
  };
  const place = () => workspace.current().nodeViewApiRef.current?.getViewport();
  const moveTo = async () => {
    act(() => workspace.current().nodeViewApiRef.current?.showViewport(SAVED));
    await settle();
  };
  const isOnScreen = (nodeId: string) => workspace.current().nodeViewApiRef.current?.getView()?.visibleNodeIds.includes(nodeId);
  await show('nodes');
  return { ...workspace, show, place, moveTo, isOnScreen };
};

describe('the place of the node view', () => {
  beforeEach(() => {
    installReactFlowDom();
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each<WorkspaceMode>(['nodes', 'split'])('keeps zoom and position after the canvas view when %s opens again', async mode => {
    const view = await open();
    await view.moveTo();
    await view.show('canvas');
    await view.show(mode);
    expect(view.place()).toEqual(SAVED);
  });

  it('keeps its place when items arrive while the canvas is open', async () => {
    const view = await open();
    await view.moveTo();
    await view.show('canvas');
    view.setImages([...IMAGES, item('new', { addedAt: 99 })]);
    await view.show('nodes');
    expect(view.place()).toEqual(SAVED);
  });

  it('reports where a move ends while the view is still moving', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.matches('[data-node-view-root], .react-flow__renderer') ? new DOMRect(0, 0, 800, 600) : new DOMRect();
    });
    const view = await open();
    await view.moveTo();
    await act(async () => { await new Promise(resolve => { setTimeout(resolve, 500); }); });
    act(() => { view.current().nodeViewApiRef.current?.fit(); });
    const moving = view.current().nodeViewApiRef.current?.getView();
    expect(view.place()).toEqual(SAVED);
    expect(moving?.visibleNodeIds).toHaveLength(IMAGES.length + 1);
    await act(async () => { await new Promise(resolve => { setTimeout(resolve, 500); }); });
    expect(view.place()?.zoom).toBeCloseTo(moving?.scale ?? 0);
    expect(view.current().nodeViewApiRef.current?.getView()).toEqual(moving);
  });

  it('moves for a new focus request', async () => {
    const view = await open();
    await view.moveTo();
    await view.show('canvas');
    act(() => view.current().view.focusItem('photo-20'));
    await settle();
    expect(view.place()).not.toEqual(SAVED);
    expect(view.isOnScreen(mediaNodeId('photo-20'))).toBe(true);
  });

  it('opens a new project in its own place', async () => {
    const view = await open();
    await view.moveTo();
    await view.show('canvas');
    act(() => view.history().resetHistory(view.history().getCanvasDocument().state));
    await view.show('nodes');
    expect(view.place()).not.toEqual(SAVED);
  });

  const reopen = (view: Awaited<ReturnType<typeof open>>, saved: unknown) => act(() => {
    view.history().resetHistory(view.history().getCanvasDocument().state);
    view.viewPlace().restore(saved);
  });

  it.each<WorkspaceMode>(['nodes', 'canvas'])('comes back from a saved project opened from %s', async mode => {
    const view = await open();
    await view.moveTo();
    if (mode === 'canvas') await view.show('canvas');
    const saved: unknown = JSON.parse(JSON.stringify(view.viewPlace().save()));
    expect(saved).toEqual({ ...SAVED, width: expect.any(Number), height: expect.any(Number) });
    act(() => { view.current().nodeViewApiRef.current?.fit(); });
    await settle();
    reopen(view, saved);
    await settle();
    expect(view.viewPlace().save()).toEqual(saved);
    await view.show('nodes');
    expect(view.place()).toEqual(SAVED);
    expect(view.viewPlace().save()).toEqual(saved);
  });

  it('shows everything again when everything was shown, at any window size', async () => {
    const view = await open();
    act(() => { view.current().nodeViewApiRef.current?.fit(); });
    await settle();
    const fitted = view.place();
    const saved = view.viewPlace().save();
    expect(saved).toMatchObject({ fitsAll: true });
    await view.moveTo();
    reopen(view, { ...saved, x: 5000, width: 3000 });
    await settle();
    expect(view.place()).toEqual(fitted);
  });

  it('opens as usual when the saved place is missing, damaged or shows no node', async () => {
    const view = await open();
    const usual = view.place();
    await view.moveTo();
    for (const saved of [undefined, 'left', { ...SAVED, zoom: 0, width: 800, height: 600 }, { ...SAVED, width: 800 }, { x: 90_000, y: 90_000, zoom: 1, width: 800, height: 600 }]) {
      reopen(view, saved);
      await settle();
      expect(view.place()).toEqual(usual);
    }
  });

  it('gives way to the node button', async () => {
    const view = await open();
    await view.moveTo();
    const saved = view.viewPlace().save();
    await view.show('canvas');
    reopen(view, saved);
    act(() => view.current().view.focusItem('photo-20'));
    await settle();
    expect(view.isOnScreen(mediaNodeId('photo-20'))).toBe(true);
    expect(view.place()).not.toEqual(SAVED);
  });

  it('is not part of the project history', async () => {
    const view = await open();
    const before = view.history().getCanvasDocument().state;
    await view.moveTo();
    expect(view.history().getCanvasDocument().state).toBe(before);
  });

  it.each<WorkspaceMode>(['nodes', 'split'])('frames and selects the node of an open edit session when %s opens', async mode => {
    const view = await open();
    act(() => view.session().start({ flowId: 'draft', purpose: 'mask' }));
    await settle();
    expect(view.current().view.layout.effectiveMode).toBe('split');
    expect(view.isOnScreen('draft')).toBe(true);
    await view.moveTo();
    act(() => view.current().graph.selectNodes([mediaNodeId('photo-3')]));
    await view.show('canvas');
    await view.show(mode);
    expect(view.isOnScreen('draft')).toBe(true);
    expect(view.current().graph.selectedFlowIds).toEqual(['draft']);
  });
});
