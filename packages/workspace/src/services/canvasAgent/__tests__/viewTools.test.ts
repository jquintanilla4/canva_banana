import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, type FakeAgentHostState } from '../../../test/fakeAgentHost';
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
});
