import { Type } from 'typebox';
import type { CanvasRect } from '../../../types';
import { describeCanvasItems } from '../canvasItems';
import { AGENT_VIEW_OPTIONS, type AgentViewOption, type AgentViewRequest, type CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertKnownIds } from './paidRun';

const MAX_VISIBLE_IDS = 100;
const MAX_FOCUS_IDS = 200;

const requireView = (host: CanvasAgentHost) => {
  const view = host.getView();
  if (!view) throw new AgentToolError('view_unavailable', 'The canvas view is not available right now.');
  return view;
};

const roundRect = (rect: CanvasRect): CanvasRect => ({ x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) });

const describeView = (host: CanvasAgentHost) => {
  const view = requireView(host);
  const snapshot = host.getSnapshot();
  const visibleIds = describeCanvasItems(snapshot.items, [], { visible: view.visible }).filter(item => item.onScreen).map(item => item.id);
  return {
    zoomPercent: Math.round(view.scale * 100),
    visibleRegion: roundRect(view.visible),
    visibleCount: visibleIds.length,
    visibleItemIds: visibleIds.slice(0, MAX_VISIBLE_IDS),
    totalItems: snapshot.items.length,
  };
};

export const getViewTool = defineTool({
  name: 'get_view',
  toolClass: 'read',
  description: 'Read the current zoom, the canvas area on screen, which items are visible, and the view options.',
  parameters: Type.Object({}),
  run: (_params, { host }) => ({ result: { ...describeView(host), options: host.getViewOptions() } }),
});

const VIEW_ACTIONS = ['focus_items', 'fit_all', 'zoom_in', 'zoom_out', 'set_zoom'] as const;

const toViewRequest = (host: CanvasAgentHost, action: typeof VIEW_ACTIONS[number], ids: readonly string[] | undefined, zoomPercent: number | undefined): AgentViewRequest => {
  switch (action) {
    case 'focus_items': {
      const targets = ids?.length ? ids : host.getSnapshot().selection.selectedIds;
      if (targets.length === 0) throw new AgentToolError('nothing_to_focus', 'Pass ids to focus, or select items first.');
      assertKnownIds(host, targets);
      return { kind: 'items', ids: targets };
    }
    case 'fit_all':
      if (host.getSnapshot().items.length === 0) throw new AgentToolError('empty_canvas', 'The canvas has no items to fit.');
      return { kind: 'fit' };
    case 'zoom_in':
    case 'zoom_out':
      return { kind: 'step', direction: action === 'zoom_in' ? 'in' : 'out' };
    default:
      if (zoomPercent === undefined) throw new AgentToolError('missing_zoom', 'set_zoom needs zoomPercent.');
      return { kind: 'scale', scale: zoomPercent / 100 };
  }
};

export const setViewTool = defineTool({
  name: 'set_view',
  toolClass: 'free',
  description: 'Move the user\'s view: focus on items (by ids, or the selection when ids are left out), fit everything, zoom in or out one step, or set a zoom percentage. Free. It never changes the selection or the canvas.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('focus_items'), Type.Literal('fit_all'), Type.Literal('zoom_in'), Type.Literal('zoom_out'), Type.Literal('set_zoom')]),
    ids: Type.Optional(Type.Array(Type.String({ maxLength: 128 }), { maxItems: MAX_FOCUS_IDS })),
    zoomPercent: Type.Optional(Type.Number({ minimum: 10, maximum: 1000, description: 'Zoom percentage from 10 to 1000.' })),
  }),
  run: async ({ action, ids, zoomPercent }, { host }) => {
    requireView(host);
    const request = toViewRequest(host, action, ids, zoomPercent);
    if (!host.setView(request)) throw new AgentToolError('view_unavailable', 'The view could not be changed right now.');
    await host.waitForRender();
    const view = describeView(host);
    const clamped = request.kind === 'scale' && Math.abs(view.zoomPercent - request.scale * 100) >= 0.5;
    return { result: { zoomPercent: view.zoomPercent, visibleCount: view.visibleCount, ...(clamped ? { clamped: true } : {}) } };
  },
});

const optionSchema = Object.fromEntries(AGENT_VIEW_OPTIONS.map(option => [option, Type.Optional(Type.Boolean())])) as Record<AgentViewOption, ReturnType<typeof Type.Optional<ReturnType<typeof Type.Boolean>>>>;

export const setViewOptionsTool = defineTool({
  name: 'set_view_options',
  toolClass: 'free',
  description: 'Turn view options on or off: metadataOverlay (generation details over items), fileNames (the open file name), trackpadMode (trackpad-style zoom and pan), zoomBadge (the zoom percentage badge). Sound Captions has its own tool in the captions group.',
  parameters: Type.Object(optionSchema),
  run: async (params, { host }) => {
    const changes = AGENT_VIEW_OPTIONS.flatMap(option => (typeof params[option] === 'boolean' ? [[option, params[option] as boolean] as const] : []));
    if (changes.length === 0) throw new AgentToolError('no_change_requested', 'Pass at least one option to change.', { options: AGENT_VIEW_OPTIONS });
    const current = host.getViewOptions();
    changes.forEach(([option, enabled]) => { if (current[option] !== enabled) host.setViewOption(option, enabled); });
    await host.waitForRender();
    return { result: { options: host.getViewOptions() } };
  },
});

export const viewTools = [getViewTool, setViewTool, setViewOptionsTool];
