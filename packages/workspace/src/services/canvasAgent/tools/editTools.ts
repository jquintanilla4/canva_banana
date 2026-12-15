import { Type } from 'typebox';
import type { CanvasImage } from '../../../types';
import { setImagesFavorite } from '../../../utils/favorites';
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
import { describeStrokesLeftBehind } from '../strokeNotes';
import type { CanvasAgentHost } from '../types';
import type { ResultCard } from '../transcriptTypes';
import { AgentToolError, defineTool } from './defineTool';
import { assertKnownIds } from './paidRun';

const MAX_TRANSFORMS = 100;
const MAX_EDIT_IDS = 100;

export const assertCanvasIdle = (host: CanvasAgentHost) => {
  if (host.isCanvasBusy()) {
    throw new AgentToolError('canvas_busy', 'The user is in the middle of changing the canvas (dragging, cropping, transforming, resizing or using the video timeline). Wait for them to finish, then try again.');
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
  const changes = new Map<string, ItemGeometry>();
  const unchanged: string[] = [];
  for (const request of mergeById(requests)) {
    const item = items.get(request.id) as CanvasImage;
    const geometry = resolveTransform(item, request);
    if (geometryChanged(item, geometry)) changes.set(request.id, geometry);
    else unchanged.push(request.id);
  }
  return { changes, unchanged };
};

const describeAreaChanges = (host: CanvasAgentHost, before: ReadonlyArray<{ id: string; memberIds?: readonly string[] }>, ids: ReadonlySet<string>) => {
  const owner = (areas: ReadonlyArray<{ id: string; memberIds?: readonly string[] }>, id: string) => areas.find(area => area.memberIds?.includes(id))?.id ?? null;
  const after = host.getVideoPromptAreas();
  return [...ids].flatMap(id => {
    const from = owner(before, id);
    const to = owner(after, id);
    return from === to ? [] : [{ id, from, to }];
  });
};

export const transformItemsTool = defineTool({
  name: 'transform_items',
  toolClass: 'free',
  description: `Move, resize or rotate items. x and y are the top-left corner in canvas units, as list_items reports. Give only width or only height to keep the aspect ratio; a resized item without x and y keeps its centre. Sizes run from ${MIN_ITEM_SIZE} to ${MAX_ITEM_SIZE}. rotationDegrees is absolute and clockwise. This changes how big an item is drawn, not its pixels. Moving an item into or out of a video prompt area changes its membership, as dragging does. One undo reverts the whole call.`,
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
    const { changes, unchanged } = planTransforms(host, requests);
    if (changes.size === 0) return { result: { changed: [], unchanged, message: 'Everything was already like that.' } };
    const areasBefore = host.getVideoPromptAreas();
    const editId = await host.applyCanvasEdit({ kind: 'images', update: images => applyGeometry(images, changes) });
    const areaChanges = describeAreaChanges(host, areasBefore, new Set(changes.keys()));
    return {
      result: { changed: [...changes].map(([id, geometry]) => describeGeometry(id, geometry)), unchanged, ...(areaChanges.length > 0 ? { areaChanges } : {}), ...describeStrokesLeftBehind(host) },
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
  const orders = [...idSet].map(id => ({ id, order: after.findIndex(item => item.id === id) }));
  return {
    result: { reordered: idSet.size, layer, orders, totalItems: after.length },
    ...(editId ? { card: { kind: 'canvasEdit' as const, action: 'reorder' as const, itemCount: idSet.size, editId } } : {}),
  };
};

const runFavorite = async (host: CanvasAgentHost, ids: readonly string[], favorite: boolean) => {
  const unique = new Set(ids);
  const changed = host.getSnapshot().items.filter(item => unique.has(item.id) && (item.isFavorite === true) !== favorite).map(item => item.id);
  const unchanged = [...unique].filter(id => !changed.includes(id));
  if (changed.length === 0) return { result: { changed, unchanged, favorite, message: favorite ? 'Those items were already favorites.' : 'Those items were not favorites.' } };
  const editId = await host.applyCanvasEdit({ kind: 'images', update: images => setImagesFavorite(images, new Set(changed), favorite) });
  return {
    result: { changed, unchanged, favorite },
    ...(editId ? { card: { kind: 'canvasEdit' as const, action: 'favorite' as const, itemCount: changed.length, editId } } : {}),
  };
};

export type PreparedEdit = { source: CanvasImage; image: CanvasImage; asCopy: boolean };
type SkippedEdit = { id: string; reason: string; message?: string };

const MAX_FILE_EDIT_IDS = 20;
const MAX_PIXEL_SIZE = 8192;

const isStillCurrent = (edit: PreparedEdit, current: ReadonlyMap<string, CanvasImage>) => {
  const image = current.get(edit.source.id);
  return edit.asCopy ? image?.file === edit.source.file : image === edit.source;
};

const applyPrepared = (prepared: readonly PreparedEdit[]) => (images: readonly CanvasImage[]) => {
  const current = new Map(images.map(image => [image.id, image]));
  const live = prepared.filter(edit => isStillCurrent(edit, current));
  const replacements = new Map(live.filter(edit => !edit.asCopy).map(edit => [edit.source.id, edit.image]));
  const copies = live.filter(edit => edit.asCopy).map(edit => edit.image);
  const replaced = images.map(image => replacements.get(image.id) ?? image);
  return copies.length > 0 ? [...replaced, ...copies] : replaced;
};

const failure = (id: string, error: unknown): SkippedEdit => ({ id, reason: 'failed', message: (error instanceof Error ? error.message : String(error)).slice(0, 200) });

export const commitPrepared = async (host: CanvasAgentHost, prepared: PreparedEdit[], action: 'duplicate' | 'crop' | 'resize' | 'removeBackground' | 'captureFrame' | 'svgLayers') => {
  if (prepared.length === 0) return { applied: [] as PreparedEdit[], changedMeanwhile: [] as string[], card: undefined as ResultCard | undefined };
  assertCanvasIdle(host);
  const editId = await host.applyCanvasEdit({ kind: 'images', update: applyPrepared(prepared) });
  const after = new Map(host.getSnapshot().items.map(item => [item.id, item.file]));
  const landed = (edit: PreparedEdit) => after.get(edit.image.id) === edit.image.file;
  const applied = prepared.filter(landed);
  const changedMeanwhile = prepared.filter(edit => !landed(edit)).map(edit => edit.source.id);
  const card = editId && applied.length > 0 ? { kind: 'canvasEdit' as const, action, itemCount: applied.length, editId } : undefined;
  return { applied, changedMeanwhile, card };
};

const CHANGED_MEANWHILE = 'Some items changed while their files were being prepared, so they were left alone.';

const withCard = <T extends object>(result: T, card: ResultCard | undefined, changedMeanwhile: string[]) => ({
  result: { ...result, ...(changedMeanwhile.length > 0 ? { changedMeanwhile, message: CHANGED_MEANWHILE } : {}) },
  ...(card ? { card } : {}),
});

const itemsById = (host: CanvasAgentHost) => new Map(host.getSnapshot().items.map(item => [item.id, item]));

const runDuplicate = async (host: CanvasAgentHost, ids: readonly string[]) => {
  const items = itemsById(host);
  const unique = [...new Set(ids)];
  const copies = await host.prepareDuplicates(unique);
  const prepared = copies.flatMap((image, index) => {
    const source = items.get(unique[index]);
    return source && image ? [{ source, image, asCopy: true }] : [];
  });
  const { applied, changedMeanwhile, card } = await commitPrepared(host, prepared, 'duplicate');
  const failed = unique.filter(id => !prepared.some(edit => edit.source.id === id));
  return withCard({ duplicated: applied.map(edit => ({ sourceId: edit.source.id, id: edit.image.id })), ...(failed.length > 0 ? { failed } : {}) }, card, changedMeanwhile);
};

type CropFractions = { left: number; top: number; width: number; height: number };

const runCrop = async (host: CanvasAgentHost, ids: readonly string[], crop: CropFractions | undefined) => {
  if (!crop) throw new AgentToolError('missing_crop', 'crop needs crop: { left, top, width, height } as fractions of the item from 0 to 1.');
  if (crop.width <= 0 || crop.height <= 0 || crop.left + crop.width > 1.0001 || crop.top + crop.height > 1.0001) {
    throw new AgentToolError('invalid_crop', 'The crop must fit inside the item: left + width and top + height must each be at most 1.');
  }
  const items = itemsById(host);
  const skipped: SkippedEdit[] = [];
  const prepared: PreparedEdit[] = [];
  for (const id of new Set(ids)) {
    const item = items.get(id) as CanvasImage;
    if (item.mediaType !== 'image') {
      skipped.push({ id, reason: 'not_image' });
      continue;
    }
    const x = crop.left * item.width;
    const y = crop.top * item.height;
    const rect = { x, y, width: Math.min(crop.width * item.width, item.width - x), height: Math.min(crop.height * item.height, item.height - y) };
    try {
      const { image, asCopy } = await host.prepareCrop(id, rect);
      prepared.push({ source: item, image, asCopy });
    } catch (error) {
      skipped.push(failure(id, error));
    }
  }
  const { applied, changedMeanwhile, card } = await commitPrepared(host, prepared, 'crop');
  const cropped = applied.map(edit => ({ id: edit.source.id, ...(edit.asCopy ? { newId: edit.image.id, note: 'GIFs keep the original; the crop is a new still image beside it.' } : {}), width: Math.round(edit.image.width), height: Math.round(edit.image.height) }));
  return withCard({ cropped, skipped, ...describeStrokesLeftBehind(host) }, card, changedMeanwhile);
};

const resolvePixelSize = (item: CanvasImage, width: number | undefined, height: number | undefined) => {
  const aspect = item.naturalWidth > 0 && item.naturalHeight > 0 ? item.naturalWidth / item.naturalHeight : item.width / item.height;
  const nextWidth = width ?? Math.round((height as number) * aspect);
  const nextHeight = height ?? Math.round((width as number) / aspect);
  return { width: Math.max(1, Math.min(MAX_PIXEL_SIZE, nextWidth)), height: Math.max(1, Math.min(MAX_PIXEL_SIZE, nextHeight)) };
};

const runResize = async (host: CanvasAgentHost, ids: readonly string[], pixelWidth: number | undefined, pixelHeight: number | undefined) => {
  if (pixelWidth === undefined && pixelHeight === undefined) throw new AgentToolError('missing_size', 'resize_pixels needs pixelWidth, pixelHeight, or both.');
  const items = itemsById(host);
  const skipped: SkippedEdit[] = [];
  const prepared: PreparedEdit[] = [];
  for (const id of new Set(ids)) {
    const item = items.get(id) as CanvasImage;
    if (item.mediaType !== 'image') {
      skipped.push({ id, reason: 'not_image' });
      continue;
    }
    const size = resolvePixelSize(item, pixelWidth, pixelHeight);
    try {
      const image = await host.prepareResize(id, size.width, size.height);
      if (image) prepared.push({ source: item, image, asCopy: false });
      else skipped.push({ id, reason: 'keeps_original', message: 'SVG and GIF items keep their original file. Use transform_items to change how big they are drawn.' });
    } catch (error) {
      skipped.push(failure(id, error));
    }
  }
  const { applied, changedMeanwhile, card } = await commitPrepared(host, prepared, 'resize');
  const resized = applied.map(edit => ({ id: edit.source.id, pixelWidth: edit.image.naturalWidth, pixelHeight: edit.image.naturalHeight }));
  return withCard({ resized, skipped, ...describeStrokesLeftBehind(host) }, card, changedMeanwhile);
};

export const editItemsTool = defineTool({
  name: 'edit_items',
  toolClass: 'free',
  description: `Change items. duplicate places a copy of each item below it. reorder moves items in the drawing order: layer "front" or "back" puts them above or below everything, "forward" or "backward" moves them one step; this changes the "order" list_items reports, not when items were added. crop cuts each image to crop, given as fractions of the item from its top-left (0 to 1); GIFs keep the original and get a cropped still copy. resize_pixels changes the pixel size of the image file (up to ${MAX_PIXEL_SIZE}) and draws it at that size; give one side to keep the aspect ratio. Crop and resize work on images only, at most ${MAX_FILE_EDIT_IDS} at a time. add_favorite and remove_favorite set or clear the star on items. One undo reverts the whole call.`,
  parameters: Type.Object({
    action: Type.Union([Type.Literal('duplicate'), Type.Literal('reorder'), Type.Literal('crop'), Type.Literal('resize_pixels'), Type.Literal('add_favorite'), Type.Literal('remove_favorite')]),
    ids: Type.Array(Type.String({ maxLength: 128 }), { minItems: 1, maxItems: MAX_EDIT_IDS }),
    layer: Type.Optional(Type.Union([Type.Literal('front'), Type.Literal('back'), Type.Literal('forward'), Type.Literal('backward')])),
    crop: Type.Optional(Type.Object({
      left: Type.Number({ minimum: 0, maximum: 1 }),
      top: Type.Number({ minimum: 0, maximum: 1 }),
      width: Type.Number({ minimum: 0.01, maximum: 1 }),
      height: Type.Number({ minimum: 0.01, maximum: 1 }),
    })),
    pixelWidth: Type.Optional(Type.Integer({ minimum: 1, maximum: MAX_PIXEL_SIZE })),
    pixelHeight: Type.Optional(Type.Integer({ minimum: 1, maximum: MAX_PIXEL_SIZE })),
  }),
  run: async ({ action, ids, layer, crop, pixelWidth, pixelHeight }, { host }) => {
    assertKnownIds(host, ids);
    assertCanvasIdle(host);
    if (action === 'reorder') return runReorder(host, ids, layer);
    if (action === 'add_favorite' || action === 'remove_favorite') return runFavorite(host, ids, action === 'add_favorite');
    if (new Set(ids).size > MAX_FILE_EDIT_IDS) throw new AgentToolError('too_many_items', `${action} works on at most ${MAX_FILE_EDIT_IDS} items at a time.`);
    if (action === 'duplicate') return runDuplicate(host, ids);
    if (action === 'crop') return runCrop(host, ids, crop);
    return runResize(host, ids, pixelWidth, pixelHeight);
  },
});

export const editTools = [transformItemsTool, editItemsTool];
