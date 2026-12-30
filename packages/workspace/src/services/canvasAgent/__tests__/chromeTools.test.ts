import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, fakeNode } from '../../../test/fakeAgentHost';
import { appChromeTool, storageTool } from '../tools/chromeTools';

const run = (fake: ReturnType<typeof createFakeAgentHost>, args: Parameters<typeof appChromeTool.run>[0]) => appChromeTool.run(args, createToolContext(fake.host).context);

describe('app_chrome', () => {
  it('opens Storage and uses the host for every storage action without approvals', async () => {
    const fake = createFakeAgentHost();
    expect((await run(fake, { action: 'open_panel', panel: 'storage' })).result).toMatchObject({ hidesChat: true });
    expect(fake.state.chrome.panels.storage).toBe(true);
    const calls: string[] = [];
    const manage = fake.host.manageStorage;
    fake.host.manageStorage = action => {
      calls.push(action);
      return manage(action);
    };
    for (const action of ['inspect', 'clear_cache', 'clean_temporary'] as const) {
      const { result } = await storageTool.run({ action }, createToolContext(fake.host).context);
      expect(result).toMatchObject({ action, cacheType: 'preview_memory', failed: false });
    }
    expect(calls).toEqual(['inspect', 'clear_cache', 'clean_temporary']);
  });

  it('reports panels, presentation, language and drawing without key details', async () => {
    const fake = createFakeAgentHost();
    fake.state.chrome = { ...fake.state.chrome, availablePanels: [...fake.state.chrome.availablePanels, 'manage_keys'] };
    const { result } = await run(fake, { action: 'status' });
    expect(result).toMatchObject({
      panels: { notes: false, backups: false, manage_keys: false },
      presentation: false,
      presentationShortcut: 'Cmd/Ctrl+Shift+P',
      language: 'en',
      drawing: { appMode: 'CANVAS', tool: 'PAN' },
    });
    expect(Object.keys((result as { panels: object }).panels)).not.toContain('app_icon');

    const opened = await run(fake, { action: 'open_panel', panel: 'manage_keys' });
    expect(Object.keys(opened.result as object).sort()).toEqual(['about', 'changed', 'hidesChat', 'message', 'open', 'panel']);
    expect(JSON.stringify(opened.result)).not.toMatch(/API_KEY|present|missing/i);
  });

  it('opens and closes panels and says when one covers the chat', async () => {
    const fake = createFakeAgentHost();
    const notes = await run(fake, { action: 'open_panel', panel: 'notes' });
    expect(notes.result).toMatchObject({ panel: 'notes', open: true, changed: true });
    expect(notes.result).not.toHaveProperty('hidesChat');
    expect(fake.state.chrome.panels.notes).toBe(true);

    const backups = await run(fake, { action: 'open_panel', panel: 'backups' });
    expect(backups.result).toMatchObject({ hidesChat: true });
    await run(fake, { action: 'close_panel', panel: 'backups' });
    expect(fake.state.chrome.panels.backups).toBe(false);

    await expect(run(fake, { action: 'open_panel', panel: 'app_icon' })).rejects.toMatchObject({ code: 'panel_unavailable' });
    await expect(run(fake, { action: 'open_panel' })).rejects.toMatchObject({ code: 'missing_panel' });
  });

  it('opens the About window, which covers the chat', async () => {
    const fake = createFakeAgentHost();
    const { result } = await run(fake, { action: 'open_panel', panel: 'about' });
    expect(result).toMatchObject({ panel: 'about', open: true, hidesChat: true });
    expect(fake.state.chrome.panels.about).toBe(true);
  });

  it('enters presentation mode and gives the exit shortcut', async () => {
    const fake = createFakeAgentHost();
    const { result } = await run(fake, { action: 'set_presentation', enabled: true });
    expect(result).toMatchObject({ presentation: true, changed: true, exitShortcut: 'Cmd/Ctrl+Shift+P' });
    expect(fake.state.chrome.presentation).toBe(true);
    await expect(run(fake, { action: 'set_presentation' })).rejects.toMatchObject({ code: 'missing_enabled' });
  });

  it('changes the language only to an offered one, where the app allows it', async () => {
    const fake = createFakeAgentHost();
    await expect(run(fake, { action: 'set_language', language: 'fr' })).rejects.toMatchObject({ code: 'unknown_language' });
    expect((await run(fake, { action: 'set_language', language: 'ja' })).result).toEqual({ language: 'ja', changed: true });
    fake.state.chrome = { ...fake.state.chrome, canSetLanguage: false };
    await expect(run(fake, { action: 'set_language', language: 'en' })).rejects.toMatchObject({ code: 'language_unavailable' });
  });

  it('sets up a brush for the user and guards mode switches', async () => {
    const fake = createFakeAgentHost();
    await expect(run(fake, { action: 'set_drawing', appMode: 'CANVAS', tool: 'BRUSH' })).rejects.toMatchObject({ code: 'tool_unavailable' });
    expect((await run(createFakeAgentHost(), { action: 'set_drawing', tool: 'BRUSH' })).result).toMatchObject({ drawing: { appMode: 'ANNOTATE', tool: 'BRUSH' } });
    await expect(run(fake, { action: 'set_drawing', brushColor: 'red' })).rejects.toMatchObject({ code: 'invalid_color' });

    const { result } = await run(fake, { action: 'set_drawing', appMode: 'ANNOTATE', tool: 'BRUSH', brushColor: '#ff0000', brushSize: 40 });
    expect(result).toMatchObject({ drawing: { appMode: 'ANNOTATE', tool: 'BRUSH', brushColor: '#ff0000', brushSize: 40 } });

    fake.state.strokeCount = 2;
    await expect(run(fake, { action: 'set_drawing', appMode: 'CANVAS' })).rejects.toMatchObject({ code: 'strokes_would_be_cleared' });
    expect(fake.state.chrome.drawing.appMode).toBe('ANNOTATE');

    fake.state.chrome = { ...fake.state.chrome, drawing: { ...fake.state.chrome.drawing, appMode: 'CANVAS', canAnnotate: false } };
    fake.state.strokeCount = 0;
    await expect(run(fake, { action: 'set_drawing', appMode: 'ANNOTATE' })).rejects.toMatchObject({ code: 'annotate_unavailable' });
    await expect(run(fake, { action: 'set_drawing', tool: 'ERASE' })).rejects.toMatchObject({ code: 'annotate_unavailable' });

    fake.state.chrome = { ...fake.state.chrome, drawing: { ...fake.state.chrome.drawing, canAnnotate: true } };
    fake.state.strokeCount = 2;
    await expect(run(fake, { action: 'set_drawing', tool: 'ERASE' })).rejects.toMatchObject({ code: 'strokes_would_be_cleared' });
    fake.state.strokeCount = 0;
    expect((await run(fake, { action: 'set_drawing', tool: 'ERASE' })).result).toMatchObject({ drawing: { appMode: 'ANNOTATE', tool: 'ERASE' } });
  });

  it('switches the view and says what the user sees', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('fox')] });
    expect((await run(fake, { action: 'status' })).result).toMatchObject({ view: { viewMode: 'canvas', visiblePanes: ['canvas'] } });
    expect((await run(fake, { action: 'set_view_mode', viewMode: 'nodes' })).result).toEqual({ viewMode: 'nodes', activePane: 'nodes', visiblePanes: ['nodes'], focusItemId: null, nodeView: { showSettings: true }, map: 'off' });
    await run(fake, { action: 'set_view_mode', viewMode: 'canvas' });
    expect((await run(fake, { action: 'set_view_mode', focusItemId: 'fox' })).result).toMatchObject({ viewMode: 'split', activePane: 'nodes', focusItemId: 'fox' });
    expect((await run(fake, { action: 'set_view_mode', focusItemId: '' })).result).toMatchObject({ viewMode: 'split', focusItemId: null });
  });

  it('opens or folds node settings and the map, and reports both', async () => {
    const fake = createFakeAgentHost({ items: [] });
    expect((await run(fake, { action: 'set_node_view', showSettings: false })).result).toMatchObject({ nodeView: { showSettings: false } });
    expect((await run(fake, { action: 'set_map', map: 'open' })).result).toMatchObject({ viewMode: 'canvas', map: 'open', note: expect.stringContaining('active pane') });
    expect((await run(fake, { action: 'set_map', map: 'off' })).result).toMatchObject({ map: 'off' });
    expect((await run(fake, { action: 'status' })).result).toMatchObject({ view: { map: 'off', nodeView: { showSettings: false } } });
    await expect(run(fake, { action: 'set_map' })).rejects.toMatchObject({ code: 'missing_map' });
    await expect(run(fake, { action: 'set_node_view' })).rejects.toMatchObject({ code: 'missing_node_view' });
    fake.state.viewLocked = true;
    await expect(run(fake, { action: 'set_map', map: 'open' })).rejects.toMatchObject({ code: 'view_locked' });
    expect(fake.state.workspaceView.map).toBe('off');
  });

  it('folds one node only through edit_nodes, and says so', async () => {
    const fake = createFakeAgentHost({ items: [] });
    fake.state.nodes = [fakeNode('draft', { resultIds: ['fox'] })];
    await expect(run(fake, { action: 'set_node_view', nodeId: 'draft', showSettings: false })).rejects.toMatchObject({ code: 'one_node_only', message: expect.stringContaining('"fold"') });
    expect(fake.state.nodeFolds).toEqual({});
  });

  it('explains why the view is not the requested one', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('fox')] });
    fake.state.workspaceView = { ...fake.state.workspaceView, mode: 'nodes', requestedMode: 'split', differsBecause: 'no_room' };
    expect((await run(fake, { action: 'status' })).result).toMatchObject({ view: { viewMode: 'nodes', requestedViewMode: 'split', why: expect.stringMatching(/room/) } });
  });

  it('refuses view changes that cannot work', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('fox')] });
    await expect(run(fake, { action: 'set_view_mode' })).rejects.toMatchObject({ code: 'missing_view_mode' });
    await expect(run(fake, { action: 'set_view_mode', focusItemId: 'ghost' })).rejects.toMatchObject({ code: 'unknown_item' });
    await expect(run(fake, { action: 'set_view_mode', viewMode: 'canvas', focusItemId: 'fox' })).rejects.toMatchObject({ code: 'focus_needs_nodes' });
    fake.state.viewLocked = true;
    await expect(run(fake, { action: 'set_view_mode', viewMode: 'nodes' })).rejects.toMatchObject({ code: 'view_locked' });
    expect(fake.state.workspaceView.mode).toBe('canvas');
  });

  const openMask = () => {
    const fake = createFakeAgentHost();
    fake.state.nodes = [fakeNode('draft')];
    return fake;
  };

  it('opens a drawing tool for a node, and says when that hides the chat', async () => {
    const fake = openMask();
    expect((await run(fake, { action: 'start_node_edit', nodeId: 'draft', nodeTool: 'mask' })).result).toMatchObject({ editing: { nodeId: 'draft', tool: 'mask' }, message: expect.stringContaining('beside the node') });
    fake.state.nodeEditHidesChat = true;
    const { result } = await run(fake, { action: 'start_node_edit', nodeId: 'draft', nodeTool: 'mask', drawAgain: true });
    expect(result).toMatchObject({ editing: { hidesChat: true }, message: expect.stringContaining('approval') });
    expect(fake.state.nodeEditRequests).toEqual([{ nodeId: 'draft', tool: 'mask' }, { nodeId: 'draft', tool: 'mask', clears: ['strokes'] }]);
    expect((await run(fake, { action: 'finish_node_edit' })).result).toMatchObject({ changed: true, editing: null });
  });

  it('leaves the user alone while they change the canvas, and explains a refusal', async () => {
    const fake = openMask();
    fake.state.canvasBusy = true;
    await expect(run(fake, { action: 'start_node_edit', nodeId: 'draft', nodeTool: 'mask' })).rejects.toMatchObject({ code: 'canvas_busy' });
    fake.state.canvasBusy = false;
    fake.state.nodeEditStart = 'presentation';
    await expect(run(fake, { action: 'start_node_edit', nodeId: 'draft', nodeTool: 'mask' })).rejects.toMatchObject({ code: 'presentation', message: expect.stringContaining('set_presentation') });
    expect(fake.state.nodeEditing).toBeNull();
  });
});
