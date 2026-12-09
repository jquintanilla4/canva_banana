import { Type } from 'typebox';
import type { CanvasImage } from '../../../types';
import { areaAt } from '../arrangeLayout';
import {
  MAX_ITEM_SIZE,
  MIN_ITEM_SIZE,
  applyGeometry,
  geometryChanged,
  radiansToDegrees,
  reorderImages,
  resolveTransform,
  sameOrder,
  type ItemGeometry,
  type ItemTransformRequest,
  type LayerMove,
} from '../canvasEdits';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertKnownIds } from './paidRun';

const MAX_TRANSFORMS = 100;
const MAX_EDIT_IDS = 100;

export const assertCanvasIdle = (host: CanvasAgentHost) => {
  if (host.isCanvasBusy()) {
    throw new AgentToolError('canvas_busy', 'The user is in the middle of changing the canvas (dragging, cropping, transforming or resizing). Wait for them to finish, then try again.');
  }
};

const describeGeometry = (id: string, geometry: ItemGeometry) => ({
  id,
  x: Math.round(geometry.x),
  y: Math.round(geometry.y),
  width: Math.round(geometry.width),
  height: Math.round(geometry.height),
  rotationDegrees: radiansToDegrees(geometry.rotation),
});

const mergeById = (requests: readonly ItemTransformRequest[]) => {
  const merged = new Map<string, ItemTransformRequest>();
  requests.forEach(request => merged.set(request.id, { ...merged.get(request.id), ...request }));
  return [...merged.values()];
};

const planTransforms = (host: CanvasAgentHost, requests: readonly ItemTransformRequest[]) => {
  const items = new Map(host.getSnapshot().items.map(item => [item.id, item]));
  const areas = host.getVideoPromptAreas();
  const changes = new Map<string, ItemGeometry>();
  const skipped: Array<{ id: string; reason: 'prompt_area' }> = [];
  const unchanged: string[] = [];
  for (const request of mergeById(requests)) {
    const item = items.get(request.id) as CanvasImage;
    const geometry = resolveTransform(item, request);
    if (!geometryChanged(item, geometry)) {
      unchanged.push(request.id);
    } else if (areaAt(item, areas) !== areaAt(geometry, areas)) {
      skipped.push({ id: request.id, reason: 'prompt_area' });
    } else {
      changes.set(request.id, geometry);
    }
  }
  return { changes, skipped, unchanged };
};

export const transformItemsTool = defineTool({
  name: 'transform_items',
  toolClass: 'free',
  description: `Move, resize or rotate items. x and y are the top-left corner in canvas units, as list_items reports. Give only width or only height to keep the aspect ratio; a resized item without x and y keeps its centre. Sizes run from ${MIN_ITEM_SIZE} to ${MAX_ITEM_SIZE}. rotationDegrees is absolute and clockwise. This changes how big an item is drawn, not its pixels. Changes that would move an item into or out of a video prompt area are skipped. One undo reverts the whole call.`,
  parameters: Type.Object({
    changes: Type.Array(Type.Object({
      id: Type.String({ maxLength: 128 }),
      x: Type.Optional(Type.Number()),
      y: Type.Optional(Type.Number()),
      width: Type.Optional(Type.Number({ minimum: MIN_ITEM_SIZE, maximum: MAX_ITEM_SIZE })),
      height: Type.Optional(Type.Number({ minimum: MIN_ITEM_SIZE, maximum: MAX_ITEM_SIZE })),
      rotationDegrees: Type.Optional(Type.Number({ minimum: -360, maximum: 360 })),
    }), { minItems: 1, maxItems: MAX_TRANSFORMS }),
  }),
  run: async ({ changes: requests }, { host }) => {
    assertKnownIds(host, requests.map(request => request.id));
    assertCanvasIdle(host);
    const { changes, skipped, unchanged } = planTransforms(host, requests);
    if (changes.size === 0) {
      return { result: { changed: [], skipped, unchanged, message: skipped.length > 0 ? 'Nothing changed.' : 'Everything was already like that.' } };
    }
    const editId = await host.applyCanvasEdit({ kind: 'images', update: images => applyGeometry(images, changes) });
    return {
      result: { changed: [...changes].map(([id, geometry]) => describeGeometry(id, geometry)), skipped, unchanged },
      ...(editId ? { card: { kind: 'canvasEdit' as const, action: 'transform' as const, itemCount: changes.size, editId } } : {}),
    };
  },
});

const LAYER_MOVES: Record<LayerMove, true> = { front: true, back: true, forward: true, backward: true };

const runReorder = async (host: CanvasAgentHost, ids: readonly string[], layer: LayerMove | undefined) => {
  if (!layer || !LAYER_MOVES[layer]) throw new AgentToolError('missing_layer', 'reorder needs layer: front, back, forward or backward.');
  const idSet = new Set(ids);
  const before = host.getSnapshot().items;
  if (sameOrder(before, reorderImages(before, idSet, layer))) {
    return { result: { reordered: 0, message: 'Those items were already there.' } };
  }
  const editId = await host.applyCanvasEdit({ kind: 'images', update: images => reorderImages(images, idSet, layer) });
  const after = host.getSnapshot().items;
  const orders = ids.map(id => ({ id, order: after.findIndex(item => item.id === id) }));
  return {
    result: { reordered: ids.length, layer, orders, totalItems: after.length },
    ...(editId ? { card: { kind: 'canvasEdit' as const, action: 'reorder' as const, itemCount: ids.length, editId } } : {}),
  };
};

export const editItemsTool = defineTool({
  name: 'edit_items',
  toolClass: 'free',
  description: 'Change items in place. reorder moves the items in the drawing order: layer "front" or "back" puts them above or below everything, "forward" or "backward" moves them one step. This changes the "order" list_items reports, so order no longer means newer for those items. One undo reverts the whole call.',
  parameters: Type.Object({
    action: Type.Literal('reorder'),
    ids: Type.Array(Type.String({ maxLength: 128 }), { minItems: 1, maxItems: MAX_EDIT_IDS }),
    layer: Type.Optional(Type.Union([Type.Literal('front'), Type.Literal('back'), Type.Literal('forward'), Type.Literal('backward')])),
  }),
  run: async ({ ids, layer }, { host }) => {
    assertKnownIds(host, ids);
    assertCanvasIdle(host);
    return runReorder(host, ids, layer);
  },
});

export const editTools = [transformItemsTool, editItemsTool];
