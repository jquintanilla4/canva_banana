import { StringEnum } from '@earendil-works/pi-ai';
import { bool, int, obj, opt, str } from '@earendil-works/pi-schema';
import type { EditStart } from '../../../hooks/useNodeEditSession';
import { getPurposeDrawing, listItemPurposes, type NodeEditPurpose } from '../../nodeGraph/editTargets';
import type { AgentDrawingChange, AgentNodeEditRequest, AgentPanel, AgentWorkspaceChange, CanvasAgentHost } from '../types';
import { KEYBOARD_SHORTCUT_LABELS } from '../../../utils/keyboardShortcutLabels';
import type { MapState, WorkspaceMode } from '../../../utils/workspaceLayout';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle } from './editTools';
import { describeHighlightedChain } from './nodeTools';
import { assertKnownIds } from './paidRun';

const CHROME_ACTIONS = ['status', 'open_panel', 'close_panel', 'set_presentation', 'set_language', 'set_drawing', 'set_view_mode', 'set_node_view', 'set_map', 'start_node_edit', 'finish_node_edit'] as const;
type ChromeAction = typeof CHROME_ACTIONS[number];
type NodeEditParameters = { nodeId?: string; nodeTool?: NodeEditPurpose; itemId?: string; drawAgain?: boolean };

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const PANEL_NOTES: Record<AgentPanel, string> = {
  notes: 'the notes side panel',
  queue: 'the generation queue list',
  backups: 'the Backups window, where the user can restore a saved session',
  debug_log: 'the generation debug log',
  manage_keys: 'the Manage Keys window, where the user enters API keys or signs in with ChatGPT. Only the user handles credentials.',
  app_icon: 'the app icon picker',
  jimeng_setup: 'the Jimeng Canvas sign-in and setup window',
  storage: 'the Storage window with disk usage, cache and temporary file cleanup, and a link to Backups',
  about: 'the About window, with the app version, who makes it and open-source credits',
};

const VIEW_DIFFERENCES = {
  no_room: 'Split view needs more room. The app shows one view until the window is wider.',
  presentation: 'Presentation mode always shows the canvas alone.',
} as const;
const MAP_NOTE = 'The map shows the active pane: the canvas items or the nodes. It stays hidden while that pane is empty and in presentation mode.';
export const VIEW_LOCKED_MESSAGE = 'The user is cropping or transforming an item, so the view cannot change until they finish.';

const describeWorkspaceView = (host: CanvasAgentHost) => {
  const { mode, requestedMode, differsBecause, activePane, visiblePanes, focusItemId, showSettings, map } = host.getWorkspaceView();
  return {
    viewMode: mode, activePane, visiblePanes, focusItemId, nodeView: { showSettings }, map,
    ...(differsBecause ? { requestedViewMode: requestedMode, why: VIEW_DIFFERENCES[differsBecause] } : {}),
  };
};

const setViewMode = async (host: CanvasAgentHost, viewMode: WorkspaceMode | undefined, focusItemId: string | undefined) => {
  if (viewMode === undefined && focusItemId === undefined) throw new AgentToolError('missing_view_mode', 'set_view_mode needs viewMode, focusItemId or both.');
  if (focusItemId) {
    if (viewMode === 'canvas') throw new AgentToolError('focus_needs_nodes', 'focusItemId works in the split or nodes view.');
    assertKnownIds(host, [focusItemId]);
  }
  if (host.setWorkspaceView({ viewMode, focusItemId: focusItemId === '' ? null : focusItemId }) === 'locked') {
    throw new AgentToolError('view_locked', VIEW_LOCKED_MESSAGE);
  }
  await host.waitForRender();
  return { ...describeWorkspaceView(host), ...(focusItemId ? { highlighted: describeHighlightedChain(host, focusItemId) } : {}) };
};

const setNodeView = async (host: CanvasAgentHost, { showSettings, nodeId }: Pick<AgentWorkspaceChange, 'showSettings' | 'nodeId'>) => {
  if (nodeId !== undefined) throw new AgentToolError('one_node_only', 'set_node_view changes every node, so nothing was changed. For one node, load the nodes group and call edit_nodes with action "fold" or "unfold" and that nodeId.');
  if (showSettings === undefined) throw new AgentToolError('missing_node_view', 'set_node_view needs showSettings.');
  if (host.setWorkspaceView({ showSettings }) === 'locked') throw new AgentToolError('view_locked', VIEW_LOCKED_MESSAGE);
  await host.waitForRender();
  return describeWorkspaceView(host);
};

const setMap = async (host: CanvasAgentHost, map: MapState | undefined) => {
  if (!map) throw new AgentToolError('missing_map', 'set_map needs map: open or off.');
  if (host.setWorkspaceView({ map }) === 'locked') throw new AgentToolError('view_locked', VIEW_LOCKED_MESSAGE);
  await host.waitForRender();
  return { ...describeWorkspaceView(host), note: MAP_NOTE };
};

const NODE_EDIT_TOOLS = ['mask', 'regions', 'contextWindow', 'freeSelect', 'crop', 'transform', 'svg', 'timeline'] as const satisfies readonly NodeEditPurpose[];

const NODE_EDIT_REFUSALS: Record<Exclude<EditStart, 'started'>, string> = {
  unknown_node: 'That node id is not in the node view. Call node_graph list to get current ids.',
  not_available: 'This node cannot use that tool with its current model or item.',
  no_source_image: 'This node has no source image to draw on. Connect one to its source input first.',
  image_too_small: 'The source image is too small for a context area.',
  presentation: 'The app is in presentation mode. Turn it off with set_presentation first.',
};

const describeNodeEdit = (host: CanvasAgentHost) => {
  const { mode, activePane } = host.getWorkspaceView();
  return { editing: host.getNodeEditing(), viewMode: mode, activePane };
};

const planNodeEdit = (host: CanvasAgentHost, { nodeId, nodeTool, itemId, drawAgain }: NodeEditParameters): AgentNodeEditRequest => {
  if (!nodeId || !nodeTool) throw new AgentToolError('missing_node_edit', 'start_node_edit needs nodeId and nodeTool.');
  const node = host.describeNode(nodeId);
  if (!node) throw new AgentToolError('unknown_node', NODE_EDIT_REFUSALS.unknown_node, { nodeId });
  const kind = getPurposeDrawing(nodeTool);
  const request = { nodeId: node.id, tool: nodeTool };
  if (kind) {
    const mismatched = node.drawingMismatch?.drawings ?? [];
    return drawAgain ? { ...request, clears: mismatched.includes(kind) ? mismatched : [kind] } : request;
  }
  const shownId = itemId ?? node.itemId ?? node.pickedItemId;
  const item = host.getSnapshot().items.find(({ id }) => id === shownId);
  if (!item || ![node.itemId, ...(node.resultIds ?? [])].includes(item.id)) {
    throw new AgentToolError('not_an_item_of_this_node', 'This tool edits an item of the node. Pass itemId, one of its results.', { resultIds: node.resultIds ?? [] });
  }
  const tools = listItemPurposes(item);
  if (!tools.includes(nodeTool)) throw new AgentToolError('not_available', NODE_EDIT_REFUSALS.not_available, { availableTools: tools });
  return { ...request, itemId: item.id };
};

const describeOpenedEdit = (host: CanvasAgentHost): string => {
  if (host.getNodeEditing()?.hidesChat) return 'The tool is open on the canvas. The chat is hidden to make room until the user finishes, so any approval you ask for waits until then.';
  return host.getWorkspaceView().mode === 'canvas'
    ? 'There is no room for both panes, so the tool is open on the full canvas. The user presses "Back to node" when finished, or asks you to finish.'
    : 'The tool is open on the canvas beside the node. The user works there and presses Done, or asks you to finish.';
};

const startNodeEdit = async (host: CanvasAgentHost, parameters: NodeEditParameters) => {
  const request = planNodeEdit(host, parameters);
  assertCanvasIdle(host);
  const outcome = host.startNodeEditing(request);
  if (outcome !== 'started') throw new AgentToolError(outcome, NODE_EDIT_REFUSALS[outcome], { canUse: host.describeNode(request.nodeId)?.canUse ?? [] });
  await host.waitForRender();
  return { ...describeNodeEdit(host), message: describeOpenedEdit(host) };
};

const finishNodeEdit = async (host: CanvasAgentHost) => {
  const { nodeId } = host.getNodeEditing() ?? {};
  const changed = host.finishNodeEditing();
  await host.waitForRender();
  const { drawings, state, blockedReason } = (nodeId && host.describeNode(nodeId)) || {};
  return { changed, ...describeNodeEdit(host), ...(nodeId ? { node: { id: nodeId, state, blockedReason, drawings: drawings ?? [] } } : {}) };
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
    view: describeWorkspaceView(host),
    nodeEdit: host.getNodeEditing(),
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
  description: 'Control the app around the canvas the way the user would. "status" shows which panels are open, the open view, presentation mode, the language and the drawing tool. "open_panel"/"close_panel" open or close a panel (notes, queue, backups, debug_log, manage_keys, app_icon, jimeng_setup, storage, about); windows like backups and manage_keys cover the chat until the user closes them, and you never see or set API keys. For ChatGPT sign-in open manage_keys and let the user sign in. "set_presentation" turns presentation mode on or off; the chat is hidden while it is on. "set_language" changes the app language. "set_view_mode" switches between the canvas, the split view and the node view with viewMode, and focusItemId opens the node that made an item and dims everything that did not lead to it (an empty focusItemId clears that); highlighted in the result lists every node that stays bright, sources first. "set_node_view" changes the node view: showSettings true opens every node with its settings and false folds them all (for one node use edit_nodes fold or unfold). "set_map" sets the small overview map in the bottom right corner, in the canvas and the node view: map open or off. Use off when the user asks to minimize, hide or close it; the map button at the bottom right opens it again. "set_drawing" sets up the drawing tool for the user: appMode (CANVAS or ANNOTATE), tool (BRUSH and ERASE switch to ANNOTATE by themselves), brushSize and eraserSize (1-100), brushColor (#rrggbb). To draw strokes yourself, use draw_strokes. "start_node_edit" opens an editing tool for a node beside it, as its buttons do: nodeId with nodeTool mask (draw mask), regions or contextWindow on its source image, or freeSelect, crop, transform, svg or timeline on an item of the node (itemId); drawAgain clears the old drawing first. The user then draws. "finish_node_edit" is the Done button.',
  parameters: obj({
    action: StringEnum(CHROME_ACTIONS),
    panel: opt(StringEnum(['notes', 'queue', 'backups', 'debug_log', 'manage_keys', 'app_icon', 'jimeng_setup', 'storage', 'about'] as const)),
    enabled: opt(bool()),
    language: opt(str({ maxLength: 16 })),
    viewMode: opt(StringEnum(['canvas', 'split', 'nodes'] as const)),
    focusItemId: opt(str({ maxLength: 128 })),
    showSettings: opt(bool()),
    map: opt(StringEnum(['open', 'off'] as const)),
    nodeId: opt(str({ maxLength: 200 })),
    nodeTool: opt(StringEnum(NODE_EDIT_TOOLS)),
    itemId: opt(str({ maxLength: 200 })),
    drawAgain: opt(bool()),
    appMode: opt(StringEnum(['CANVAS', 'ANNOTATE'] as const)),
    tool: opt(StringEnum(['SELECTION', 'FREE_SELECTION', 'PAN', 'NOTE', 'BOUNDING_BOXES', 'BRUSH', 'ERASE'] as const)),
    brushSize: opt(int({ minimum: 1, maximum: 100 })),
    eraserSize: opt(int({ minimum: 1, maximum: 100 })),
    brushColor: opt(str({ maxLength: 7 })),
  }),
  run: async ({ action, panel, enabled, language, appMode, tool, brushSize, eraserSize, brushColor, viewMode, focusItemId, showSettings, map, nodeId, nodeTool, itemId, drawAgain }, { host }) => {
    const handlers: Record<ChromeAction, () => unknown> = {
      status: () => describeStatus(host),
      open_panel: () => setPanel(host, panel, true),
      close_panel: () => setPanel(host, panel, false),
      set_presentation: () => setPresentation(host, enabled),
      set_language: () => setLanguage(host, language),
      set_view_mode: () => setViewMode(host, viewMode, focusItemId),
      set_node_view: () => setNodeView(host, { showSettings, nodeId }),
      set_map: () => setMap(host, map),
      start_node_edit: () => startNodeEdit(host, { nodeId, nodeTool, itemId, drawAgain }),
      finish_node_edit: () => finishNodeEdit(host),
      set_drawing: () => setDrawing(host, { appMode, tool, brushSize, eraserSize, brushColor }),
    };
    const handler = handlers[action];
    return { result: await handler() };
  },
});

export const storageTool = defineTool({
  name: 'app_storage',
  toolClass: 'free',
  description: 'Inspect storage usage in bytes, clear regenerable cache, or clean abandoned temporary files. The web cache is preview memory, separate from disk. Missing sizes are unknown. Backups, settings and projects are preserved. For the Storage or Backups window use app_chrome open_panel.',
  parameters: obj({ action: StringEnum(['inspect', 'clear_cache', 'clean_temporary'] as const) }),
  run: async ({ action }, { host }) => {
    try {
      const report = await host.manageStorage(action);
      const web = report.platform === 'web';
      return {
        result: {
          action, ...report,
          cacheType: web ? 'preview_memory' : 'disk',
          safeToClear: web ? ['preview_memory', 'temporary'] : ['code', 'http', 'gpu', 'temporary'],
          keep: ['backups', 'other'],
          ...(report.failed ? { warning: 'Some files could not be measured or cleared.' } : {}),
        },
      };
    } catch {
      throw new AgentToolError('storage_unavailable', 'Storage could not be checked. Inspect again before reporting changes.');
    }
  },
});

export const chromeTools = [appChromeTool, storageTool];
