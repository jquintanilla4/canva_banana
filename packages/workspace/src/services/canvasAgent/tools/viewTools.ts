import { Type } from 'typebox';
import type { CanvasRect } from '../../../types';
import { getNodeLod } from '../../nodeGraph/nodeViewport';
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

const requireNodeView = (host: CanvasAgentHost) => {
  const view = host.getNodeView();
  if (!view) throw new AgentToolError('node_view_closed', 'The node view is not open. Open it with app_chrome set_view_mode, or use target "canvas".');
  return view;
};

const describeHiddenOverlay = (host: CanvasAgentHost) => {
  const view = host.getNodeView();
  return view && host.getViewOptions().metadataOverlay && getNodeLod(view.scale) === 'far'
    ? { overlayHiddenInNodeView: 'The prompt and model are not drawn on nodes below 30 percent zoom. Zoom in to see them.' }
    : {};
};

const describeNodeView = (host: CanvasAgentHost) => {
  const view = requireNodeView(host);
  return {
    target: 'nodes' as const,
    zoomPercent: Math.round(view.scale * 100),
    visibleCount: view.nodes.length,
    visibleNodes: view.nodes.slice(0, MAX_VISIBLE_IDS),
    totalNodes: view.totalNodes,
    ...describeHiddenOverlay(host),
  };
};

const targetSchema = Type.Optional(Type.Union([Type.Literal('canvas'), Type.Literal('nodes')], {
  description: 'Which view to use. Left out, the view the user is working in.',
}));

export const getViewTool = defineTool({
  name: 'get_view',
  toolClass: 'read',
  description: 'Read the current zoom, the canvas area on screen, which items are visible, and the view options. In the node view, read the zoom and the nodes on screen with the items they show.',
  parameters: Type.Object({ target: targetSchema }),
  run: ({ target }, { host }) => {
    const view = (target ?? host.getWorkspaceView().activePane) === 'nodes' ? describeNodeView(host) : describeView(host);
    return { result: { ...view, options: host.getViewOptions() } };
  },
});

const VIEW_ACTIONS = ['focus_items', 'fit_all', 'zoom_in', 'zoom_out', 'set_zoom'] as const;

const assertKnownTargets = (host: CanvasAgentHost, ids: readonly string[], isNodeTarget: boolean) => {
  if (!isNodeTarget) {
    const nodeIds = ids.filter(id => host.summarizeNode(id) && !host.getSnapshot().items.some(item => item.id === id));
    if (nodeIds.length > 0) throw new AgentToolError('not_on_canvas', 'Some ids are nodes, which only the node view shows. Pass target "nodes", or the ids of canvas items.', { nodeIds });
  }
  assertKnownIds(host, isNodeTarget ? ids.filter(id => !host.summarizeNode(id)) : ids);
};

type ViewTarget = { ids?: readonly string[]; zoomPercent?: number; isNodeTarget: boolean };

const toViewRequest = (host: CanvasAgentHost, action: typeof VIEW_ACTIONS[number], { ids, zoomPercent, isNodeTarget }: ViewTarget): AgentViewRequest => {
  switch (action) {
    case 'focus_items': {
      const { selectedIds } = host.getSnapshot().selection;
      const selected = isNodeTarget && selectedIds.length === 0 ? host.getWorkspaceView().selectedNodeIds : selectedIds;
      const targets = ids?.length ? ids : selected;
      if (targets.length === 0) throw new AgentToolError('nothing_to_focus', 'Pass ids to focus, or select items first.');
      assertKnownTargets(host, targets, isNodeTarget);
      return { kind: 'items', ids: targets };
    }
    case 'fit_all':
      if (host.getSnapshot().items.length === 0 && !(isNodeTarget && host.getNodeGraph().nodeIds.length > 0)) throw new AgentToolError('empty_canvas', 'The canvas has no items to fit.');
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
  description: 'Move the user\'s view: focus on items (by ids, or the selection when ids are left out; in the node view ids can also be node ids, for a node that shows no item yet), fit everything, zoom in or out one step, or set a zoom percentage. Works on the canvas or the node view. Free. It never changes the selection or the canvas. The position and zoom of the node view are stored in the project each time it is saved and come back when it opens; moving the view alone does not save the project.',
  parameters: Type.Object({
    action: Type.Union([Type.Literal('focus_items'), Type.Literal('fit_all'), Type.Literal('zoom_in'), Type.Literal('zoom_out'), Type.Literal('set_zoom')]),
    ids: Type.Optional(Type.Array(Type.String({ maxLength: 200 }), { maxItems: MAX_FOCUS_IDS })),
    zoomPercent: Type.Optional(Type.Number({ minimum: 1, maximum: 1000, description: 'Zoom percentage from 10 to 1000 on the canvas, 1 to 200 in the node view.' })),
    target: targetSchema,
  }),
  run: async ({ action, ids, zoomPercent, target }, { host }) => {
    const isNodeTarget = (target ?? host.getWorkspaceView().activePane) === 'nodes';
    if (isNodeTarget) requireNodeView(host);
    else requireView(host);
    const request = toViewRequest(host, action, { ids, zoomPercent, isNodeTarget });
    if (!(isNodeTarget ? host.setNodeView(request) : host.setView(request))) throw new AgentToolError('view_unavailable', 'The view could not be changed right now.');
    await host.waitForRender();
    const view = isNodeTarget ? describeNodeView(host) : describeView(host);
    const clamped = request.kind === 'scale' && Math.abs(view.zoomPercent - request.scale * 100) >= 0.5;
    return { result: { ...(isNodeTarget ? { target: 'nodes' } : {}), zoomPercent: view.zoomPercent, visibleCount: view.visibleCount, ...(clamped ? { clamped: true } : {}), ...(isNodeTarget ? describeHiddenOverlay(host) : {}) } };
  },
});

const optionSchema = Object.fromEntries(AGENT_VIEW_OPTIONS.map(option => [option, Type.Optional(Type.Boolean())])) as Record<AgentViewOption, ReturnType<typeof Type.Optional<ReturnType<typeof Type.Boolean>>>>;

export const setViewOptionsTool = defineTool({
  name: 'set_view_options',
  toolClass: 'free',
  description: 'Turn view options on or off: metadataOverlay (the prompt and model over items, on the canvas and in the node view), fileNames (the open file name), trackpadMode (trackpad-style zoom and pan), zoomBadge (the zoom percentage badge). Sound Captions has its own tool in the captions group.',
  parameters: Type.Object(optionSchema),
  run: async (params, { host }) => {
    const changes = AGENT_VIEW_OPTIONS.flatMap(option => (typeof params[option] === 'boolean' ? [[option, params[option] as boolean] as const] : []));
    if (changes.length === 0) throw new AgentToolError('no_change_requested', 'Pass at least one option to change.', { options: AGENT_VIEW_OPTIONS });
    const current = host.getViewOptions();
    changes.forEach(([option, enabled]) => { if (current[option] !== enabled) host.setViewOption(option, enabled); });
    await host.waitForRender();
    return { result: { options: host.getViewOptions(), ...describeHiddenOverlay(host) } };
  },
});

export const viewTools = [getViewTool, setViewTool, setViewOptionsTool];
