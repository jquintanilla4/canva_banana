import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext } from '../../../test/fakeAgentHost';
import { appChromeTool } from '../tools/chromeTools';

const run = (fake: ReturnType<typeof createFakeAgentHost>, args: Parameters<typeof appChromeTool.run>[0]) => appChromeTool.run(args, createToolContext(fake.host).context);

describe('app_chrome', () => {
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
});
