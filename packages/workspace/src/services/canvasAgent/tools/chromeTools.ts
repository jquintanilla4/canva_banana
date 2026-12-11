import { Type } from 'typebox';
import { type AgentDrawingChange, type AgentPanel, type CanvasAgentHost } from '../types';
import { KEYBOARD_SHORTCUT_LABELS } from '../../../utils/keyboardShortcutLabels';
import { AgentToolError, defineTool } from './defineTool';

const CHROME_ACTIONS = ['status', 'open_panel', 'close_panel', 'set_presentation', 'set_language', 'set_drawing'] as const;
type ChromeAction = typeof CHROME_ACTIONS[number];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const PANEL_NOTES: Record<AgentPanel, string> = {
  notes: 'the notes side panel',
  queue: 'the generation queue list',
  backups: 'the Backups window, where the user can restore a saved session',
  debug_log: 'the generation debug log',
  manage_keys: 'the Manage Keys window, where the user enters API keys. You never see or set keys.',
  app_icon: 'the app icon picker',
  jimeng_setup: 'the Jimeng Canvas sign-in and setup window',
};

const describeStatus = (host: CanvasAgentHost) => {
  const state = host.getChromeState();
  return {
    panels: Object.fromEntries(state.availablePanels.map(panel => [panel, state.panels[panel]])),
    presentation: state.presentation,
    presentationShortcut: KEYBOARD_SHORTCUT_LABELS.presentationMode,
    language: state.language,
    languages: state.languages,
    canSetLanguage: state.canSetLanguage,
    drawing: state.drawing,
  };
};

const requirePanel = (host: CanvasAgentHost, panel: AgentPanel | undefined) => {
  if (!panel) throw new AgentToolError('missing_panel', 'This action needs panel.');
  if (!host.getChromeState().availablePanels.includes(panel)) {
    throw new AgentToolError('panel_unavailable', 'That panel is not available here.', { availablePanels: host.getChromeState().availablePanels });
  }
  return panel;
};

const setPanel = (host: CanvasAgentHost, panel: AgentPanel | undefined, open: boolean) => {
  const target = requirePanel(host, panel);
  const before = host.getChromeState().panels[target];
  if (host.setPanelOpen(target, open) === 'unavailable') throw new AgentToolError('panel_unavailable', 'That panel is not available here.');
  const hidesChat = open && host.getChromeState().blockingPanels.includes(target);
  const waitsForPresentation = open && host.getChromeState().presentation;
  return {
    panel: target,
    open,
    changed: before !== open,
    about: PANEL_NOTES[target],
    ...(hidesChat ? { hidesChat: true, message: 'This window covers the chat until the user closes it. Any approval you ask for waits until then.' } : {}),
    ...(waitsForPresentation ? { hiddenUntilPresentationEnds: true } : {}),
  };
};

const setPresentation = (host: CanvasAgentHost, enabled: boolean | undefined) => {
  if (enabled === undefined) throw new AgentToolError('missing_enabled', 'set_presentation needs enabled: true or false.');
  const before = host.getChromeState().presentation;
  if (before !== enabled) host.setPresentationMode(enabled);
  return {
    presentation: enabled,
    changed: before !== enabled,
    exitShortcut: KEYBOARD_SHORTCUT_LABELS.presentationMode,
    ...(enabled ? { message: `The chat is hidden in presentation mode. The user leaves it with ${KEYBOARD_SHORTCUT_LABELS.presentationMode}; any approval you ask for waits until then.` } : {}),
  };
};

const setLanguage = async (host: CanvasAgentHost, language: string | undefined) => {
  const state = host.getChromeState();
  if (!language) throw new AgentToolError('missing_language', 'set_language needs language, one of the ids from status.', { languages: state.languages });
  if (!state.languages.some(option => option.id === language)) throw new AgentToolError('unknown_language', 'That language is not offered.', { languages: state.languages });
  if (state.language === language) return { language, changed: false };
  const outcome = await host.setLanguage(language);
  if (outcome === 'unavailable') throw new AgentToolError('language_unavailable', 'The language cannot be changed from here. The user can change it in the View menu.');
  if (outcome === 'failed') throw new AgentToolError('language_failed', 'The app could not change its language.');
  return { language, changed: true };
};

const isAnnotateTool = (tool: AgentDrawingChange['tool']) => tool === 'BRUSH' || tool === 'ERASE';

const setDrawing = async (host: CanvasAgentHost, request: AgentDrawingChange) => {
  const { drawing } = host.getChromeState();
  const needsAnnotate = request.appMode === undefined && isAnnotateTool(request.tool) && drawing.appMode !== 'ANNOTATE';
  const change: AgentDrawingChange = needsAnnotate ? { ...request, appMode: 'ANNOTATE' } : request;
  const keys = Object.entries(change).filter(([, value]) => value !== undefined);
  if (keys.length === 0) throw new AgentToolError('missing_drawing', 'set_drawing needs at least one of appMode, tool, brushSize, eraserSize, brushColor.');
  if (change.brushColor !== undefined && !HEX_COLOR.test(change.brushColor)) {
    throw new AgentToolError('invalid_color', 'brushColor must be a hex colour like #ff0000.');
  }
  if (change.appMode === 'ANNOTATE' && drawing.appMode !== 'ANNOTATE' && !drawing.canAnnotate) {
    throw new AgentToolError('annotate_unavailable', 'The active model does not support Annotate mode.');
  }
  if (change.appMode && change.appMode !== drawing.appMode && host.getStrokeCount() > 0) {
    throw new AgentToolError('strokes_would_be_cleared', 'Switching mode clears the drawn strokes. Ask the user first, then clear them with clear_strokes and try again.', { strokes: host.getStrokeCount() });
  }
  const modeAfter = change.appMode ?? drawing.appMode;
  if (change.tool) {
    const allowed = modeAfter === drawing.appMode ? drawing.tools : modeAfter === 'ANNOTATE'
      ? [...drawing.tools, 'BRUSH', 'ERASE'] : drawing.tools.filter(tool => tool !== 'BRUSH' && tool !== 'ERASE');
    if (!allowed.includes(change.tool)) {
      throw new AgentToolError('tool_unavailable', isAnnotateTool(change.tool)
        ? 'The brush and eraser work only in Annotate mode.'
        : 'That tool is not available with the current model or mode.', { tools: allowed });
    }
  }
  host.setDrawing(change);
  await host.waitForRender();
  return { drawing: host.getChromeState().drawing };
};

export const appChromeTool = defineTool({
  name: 'app_chrome',
  toolClass: 'free',
  description: 'Control the app around the canvas the way the user would. "status" shows which panels are open, presentation mode, the language and the drawing tool. "open_panel"/"close_panel" open or close a panel (notes, queue, backups, debug_log, manage_keys, app_icon, jimeng_setup); windows like backups and manage_keys cover the chat until the user closes them, and you never see or set API keys. "set_presentation" turns presentation mode on or off; the chat is hidden while it is on. "set_language" changes the app language. "set_drawing" sets up the drawing tool for the user: appMode (CANVAS or ANNOTATE), tool (BRUSH and ERASE switch to ANNOTATE by themselves), brushSize and eraserSize (1-100), brushColor (#rrggbb). To draw strokes yourself, use draw_strokes.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('status'), Type.Literal('open_panel'), Type.Literal('close_panel'), Type.Literal('set_presentation'), Type.Literal('set_language'), Type.Literal('set_drawing')]),
    panel: Type.Optional(Type.Union([Type.Literal('notes'), Type.Literal('queue'), Type.Literal('backups'), Type.Literal('debug_log'), Type.Literal('manage_keys'), Type.Literal('app_icon'), Type.Literal('jimeng_setup')])),
    enabled: Type.Optional(Type.Boolean()),
    language: Type.Optional(Type.String({ maxLength: 16 })),
    appMode: Type.Optional(Type.Union([Type.Literal('CANVAS'), Type.Literal('ANNOTATE')])),
    tool: Type.Optional(Type.Union([Type.Literal('SELECTION'), Type.Literal('FREE_SELECTION'), Type.Literal('PAN'), Type.Literal('NOTE'), Type.Literal('VIDEO_PROMPT_AREA'), Type.Literal('BOUNDING_BOXES'), Type.Literal('BRUSH'), Type.Literal('ERASE')])),
    brushSize: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
    eraserSize: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
    brushColor: Type.Optional(Type.String({ maxLength: 7 })),
  }),
  run: async ({ action, panel, enabled, language, appMode, tool, brushSize, eraserSize, brushColor }, { host }) => {
    const handlers: Record<ChromeAction, () => unknown> = {
      status: () => describeStatus(host),
      open_panel: () => setPanel(host, panel, true),
      close_panel: () => setPanel(host, panel, false),
      set_presentation: () => setPresentation(host, enabled),
      set_language: () => setLanguage(host, language),
      set_drawing: () => setDrawing(host, { appMode, tool, brushSize, eraserSize, brushColor }),
    };
    const handler = handlers[action];
    return { result: await handler() };
  },
});

export const chromeTools = [appChromeTool];
