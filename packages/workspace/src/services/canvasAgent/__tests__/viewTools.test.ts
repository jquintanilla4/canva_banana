import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, fakeNode, type FakeAgentHostState } from '../../../test/fakeAgentHost';
import { getViewTool, setViewOptionsTool, setViewTool } from '../tools/viewTools';
import { setNegativePromptTool } from '../tools/promptTools';
import { getGenerationSettingsTool } from '../tools/settingsTools';
import { listItemsTool } from '../tools/inspectTools';
import { AgentToolError } from '../tools/defineTool';

const items = () => [
  fakeCanvasItem('near', { x: 0, y: 0, width: 200, height: 200 }),
  fakeCanvasItem('far', { x: 3000, y: 3000, width: 200, height: 200 }),
];

const setup = (overrides: Partial<FakeAgentHostState> = {}) => {
  const fake = createFakeAgentHost({ items: items(), ...overrides });
  return { ...fake, ...createToolContext(fake.host) };
};

const expectToolError = async (run: () => unknown, code: string) => {
  await expect(Promise.resolve().then(run)).rejects.toSatisfy(error => error instanceof AgentToolError && error.code === code);
};

describe('view tools', () => {
  it('reports zoom, the visible area, visible items, and options', async () => {
    const { context } = setup();
    expect((await getViewTool.run({}, context)).result).toEqual({
      zoomPercent: 100,
      visibleRegion: { x: 0, y: 0, width: 1000, height: 800 },
      visibleCount: 1,
      visibleItemIds: ['near'],
      totalItems: 2,
      options: { metadataOverlay: false, fileNames: true, trackpadMode: false, zoomBadge: true },
    });
  });

  it('marks on-screen items in list_items', async () => {
    const { context } = setup();
    const { result } = await listItemsTool.run({ onScreenOnly: true }, context);
    expect(result).toMatchObject({ total: 1, items: [{ id: 'near', onScreen: true }] });
  });

  it('focuses items without touching the selection', async () => {
    const { context, state } = setup();
    const selectionBefore = state.selection;
    const { result } = await setViewTool.run({ action: 'focus_items', ids: ['far'] }, context);
    expect(state.viewRequests).toEqual([{ kind: 'items', ids: ['far'] }]);
    expect(result).toMatchObject({ visibleCount: 1 });
    expect(state.selection).toBe(selectionBefore);
    expect((await getViewTool.run({}, context)).result).toMatchObject({ visibleItemIds: ['far'] });
  });

  it('focuses the selection when no ids are given, and needs something to focus', async () => {
    const selected = setup({ selection: { selectedIds: ['near'], primaryId: 'near', referenceIds: [], tailFrameId: null, elementIds: [], sourceVideoId: null, sourceAudioId: null } });
    await setViewTool.run({ action: 'focus_items' }, selected.context);
    expect(selected.state.viewRequests).toEqual([{ kind: 'items', ids: ['near'] }]);
    await expectToolError(() => setViewTool.run({ action: 'focus_items' }, setup().context), 'nothing_to_focus');
    await expectToolError(() => setViewTool.run({ action: 'focus_items', ids: ['ghost'] }, setup().context), 'unknown_item');
  });

  it('zooms by steps and to a percentage, reporting clamping', async () => {
    const { context, state } = setup();
    expect((await setViewTool.run({ action: 'zoom_in' }, context)).result).toMatchObject({ zoomPercent: 125 });
    expect((await setViewTool.run({ action: 'set_zoom', zoomPercent: 50 }, context)).result).toEqual({ zoomPercent: 50, visibleCount: 1 });
    expect((await setViewTool.run({ action: 'set_zoom', zoomPercent: 900 }, context)).result).toMatchObject({ zoomPercent: 500, clamped: true });
    await expectToolError(() => setViewTool.run({ action: 'set_zoom' }, context), 'missing_zoom');
    expect(state.viewRequests.map(request => request.kind)).toEqual(['step', 'scale', 'scale']);
  });

  it('fits everything and refuses an empty canvas or a missing view', async () => {
    const { context, state } = setup();
    await setViewTool.run({ action: 'fit_all' }, context);
    expect(state.viewRequests).toEqual([{ kind: 'fit' }]);
    await expectToolError(() => setViewTool.run({ action: 'fit_all' }, setup({ items: [] }).context), 'empty_canvas');
    await expectToolError(() => getViewTool.run({}, setup({ view: null }).context), 'view_unavailable');
    await expectToolError(() => setViewTool.run({ action: 'zoom_in' }, setup({ view: null }).context), 'view_unavailable');
  });

  it('changes only the view options it is given', async () => {
    const { context, state } = setup();
    expect((await setViewOptionsTool.run({ metadataOverlay: true, zoomBadge: false }, context)).result).toEqual({
      options: { metadataOverlay: true, fileNames: true, trackpadMode: false, zoomBadge: false },
    });
    expect(state.viewOptions.fileNames).toBe(true);
    await expectToolError(() => setViewOptionsTool.run({}, context), 'no_change_requested');
  });
});

describe('set_negative_prompt', () => {
  it('writes and clears the negative prompt and shows it in the settings', async () => {
    const { context, state, host } = setup({ negativePrompt: { available: true, value: '' } });
    const signatureBefore = host.getRunInputsSignature();
    expect((await setNegativePromptTool.run({ text: '  blurry, text  ' }, context)).result).toMatchObject({ negativePrompt: 'blurry, text' });
    expect(host.getRunInputsSignature()).not.toBe(signatureBefore);
    expect((await getGenerationSettingsTool.run({}, context)).result).toMatchObject({ negativePrompt: 'blurry, text' });
    await setNegativePromptTool.run({ text: '' }, context);
    expect(state.negativePrompt.value).toBe('');
  });

  it('refuses when the active model has no negative prompt', async () => {
    const { context } = setup();
    await expectToolError(() => setNegativePromptTool.run({ text: 'blurry' }, context), 'negative_prompt_unavailable');
    expect((await getGenerationSettingsTool.run({}, context)).result).not.toHaveProperty('negativePrompt');
  });

  describe('in the node view', () => {
    const nodeView = {
      scale: 0.5, totalNodes: 3, nodes: [{ id: 'n-near', kind: 'generate', itemIds: ['near'] }, { id: 'n-far', kind: 'media', itemIds: ['far'] }],
    };
    const inNodes = () => {
      const result = setup({ nodeView });
      result.state.workspaceView = { ...result.state.workspaceView, mode: 'split', activePane: 'nodes', visiblePanes: ['canvas', 'nodes'] };
      return result;
    };

    it('describes the view in use, and the other one on request', async () => {
      const { context } = inNodes();
      expect((await getViewTool.run({}, context)).result).toMatchObject({ target: 'nodes', zoomPercent: 50, visibleCount: 2, visibleNodes: nodeView.nodes, totalNodes: 3 });
      expect((await getViewTool.run({ target: 'canvas' }, context)).result).toMatchObject({ zoomPercent: 100, visibleItemIds: ['near'] });
    });

    it('brings a node without an item into view by its node id, in the node view only', async () => {
      const { state, context } = inNodes();
      state.nodes = [fakeNode('draft')];
      await setViewTool.run({ action: 'focus_items', ids: ['draft', 'near'] }, context);
      state.workspaceView = { ...state.workspaceView, selectedNodeIds: ['draft'] };
      state.selection = { ...state.selection, selectedIds: [] };
      await setViewTool.run({ action: 'focus_items' }, context);
      expect(state.nodeViewRequests).toEqual([{ kind: 'items', ids: ['draft', 'near'] }, { kind: 'items', ids: ['draft'] }]);
      await expectToolError(() => setViewTool.run({ action: 'focus_items', ids: ['ghost'] }, context), 'unknown_item');
      await expectToolError(() => setViewTool.run({ action: 'focus_items', ids: ['draft'], target: 'canvas' }, context), 'not_on_canvas');
      expect(state.viewRequests).toEqual([]);
    });

    it('fits a node view that holds only nodes without items', async () => {
      const { state, context } = setup({ items: [], nodeView: { scale: 1, totalNodes: 1, nodes: [] } });
      await expectToolError(() => setViewTool.run({ action: 'fit_all', target: 'nodes' }, context), 'empty_canvas');
      state.nodes = [fakeNode('draft')];
      await setViewTool.run({ action: 'fit_all', target: 'nodes' }, context);
      expect(state.nodeViewRequests).toEqual([{ kind: 'fit' }]);
    });

    it('moves only the view it targets', async () => {
      const { state, context } = inNodes();
      const { result } = await setViewTool.run({ action: 'focus_items', ids: ['near'] }, context);
      expect(result).toMatchObject({ target: 'nodes', zoomPercent: 50 });
      await setViewTool.run({ action: 'fit_all' }, context);
      await setViewTool.run({ action: 'zoom_in' }, context);
      const zoomed = await setViewTool.run({ action: 'set_zoom', zoomPercent: 1000 }, context);
      expect(zoomed.result).toMatchObject({ zoomPercent: 200, clamped: true });
      expect(state.nodeViewRequests).toEqual([{ kind: 'items', ids: ['near'] }, { kind: 'fit' }, { kind: 'step', direction: 'in' }, { kind: 'scale', scale: 10 }]);
      expect(state.viewRequests).toEqual([]);
      await setViewTool.run({ action: 'zoom_in', target: 'canvas' }, context);
      expect(state.viewRequests).toEqual([{ kind: 'step', direction: 'in' }]);
      expect(state.nodeViewRequests).toHaveLength(4);
    });

    it('says when the overlay is on but the zoom is too small to draw it', async () => {
      const { context } = setup({ nodeView: { ...nodeView, scale: 0.2 } });
      const hidden = { overlayHiddenInNodeView: expect.stringContaining('30 percent') };
      expect((await getViewTool.run({ target: 'nodes' }, context)).result).not.toMatchObject(hidden);
      expect((await setViewOptionsTool.run({ metadataOverlay: true }, context)).result).toMatchObject(hidden);
      expect((await getViewTool.run({ target: 'nodes' }, context)).result).toMatchObject(hidden);
      const { result } = await setViewTool.run({ action: 'set_zoom', zoomPercent: 100, target: 'nodes' }, context);
      expect(result).not.toHaveProperty('overlayHiddenInNodeView');
    });

    it('says how to open the node view when it is closed', async () => {
      const { context } = setup();
      await expectToolError(() => getViewTool.run({ target: 'nodes' }, context), 'node_view_closed');
      await expectToolError(() => setViewTool.run({ action: 'fit_all', target: 'nodes' }, context), 'node_view_closed');
    });
  });
});
