import type { CanvasImage, CanvasRect } from '../../types';
import { getItemPrompt, getItemSourceId } from './canvasItems';
import { newerFirst } from './itemRecency';

export type ArrangeBy = 'recency' | 'prompt' | 'source';

export type ArrangeGroup = { key: string; ids: string[] };

export type ArrangeSkip = { id: string; reason: 'video_prompt_area' };

export type ArrangePlan = {
  positions: Map<string, { x: number; y: number }>;
  groups: ArrangeGroup[];
  skipped: ArrangeSkip[];
};

export const ITEM_GAP = 32;
export const GROUP_GAP = 120;
export const MAX_COLUMNS = 8;
const UNGROUPED_KEY = 'ungrouped';

type Indexed = { item: CanvasImage; order: number };

const normalizePrompt = (prompt: string) => prompt.replace(/\s+/g, ' ').trim().toLowerCase();

const linkedId = (item: CanvasImage, existingIds: ReadonlySet<string>) => getItemSourceId(item, existingIds)
  ?? item.metadata?.generation?.referenceImageIds?.find(id => id !== item.id && existingIds.has(id));

const findRoot = (item: CanvasImage, byId: ReadonlyMap<string, CanvasImage>, existingIds: ReadonlySet<string>) => {
  const seen = new Set<string>([item.id]);
  let current = item;
  for (let next = linkedId(current, existingIds); next && !seen.has(next); next = linkedId(current, existingIds)) {
    const parent = byId.get(next);
    if (!parent) break;
    seen.add(next);
    current = parent;
  }
  return current.id;
};

const recencyOf = (entry: Indexed) => ({ addedAt: entry.item.addedAt, order: entry.order });
const newestFirst = (left: Indexed, right: Indexed) => newerFirst(recencyOf(left), recencyOf(right));
const oldestFirst = (left: Indexed, right: Indexed) => newerFirst(recencyOf(right), recencyOf(left));

const collectGroups = (entries: Indexed[], keyOf: (entry: Indexed) => string | null): ArrangeGroup[] => {
  const groups = new Map<string, Indexed[]>();
  const ungrouped: Indexed[] = [];
  entries.forEach(entry => {
    const key = keyOf(entry);
    if (key === null) ungrouped.push(entry);
    else groups.set(key, [...(groups.get(key) ?? []), entry]);
  });
  const singles = [...groups.entries()].filter(([, members]) => members.length === 1).flatMap(([, members]) => members);
  const ordered = [...groups.entries()]
    .filter(([, members]) => members.length > 1)
    .map(([key, members]) => ({ key, members: [...members].sort(oldestFirst) }))
    .sort((left, right) => Math.max(...right.members.map(entry => entry.order)) - Math.max(...left.members.map(entry => entry.order)));
  const rest = [...ungrouped, ...singles].sort(newestFirst);
  return [
    ...ordered.map(group => ({ key: group.key, ids: group.members.map(entry => entry.item.id) })),
    ...(rest.length ? [{ key: UNGROUPED_KEY, ids: rest.map(entry => entry.item.id) }] : []),
  ];
};

export const groupItems = (allItems: readonly CanvasImage[], ids: readonly string[], by: ArrangeBy): ArrangeGroup[] => {
  const idSet = new Set(ids);
  const existingIds = new Set(allItems.map(item => item.id));
  const byId = new Map(allItems.map(item => [item.id, item]));
  const entries = allItems.map((item, order) => ({ item, order })).filter(entry => idSet.has(entry.item.id));
  if (by === 'recency') return entries.length ? [{ key: 'recency', ids: [...entries].sort(newestFirst).map(entry => entry.item.id) }] : [];
  if (by === 'prompt') {
    return collectGroups(entries, entry => {
      const prompt = normalizePrompt(getItemPrompt(entry.item));
      return prompt || null;
    });
  }
  return collectGroups(entries, entry => findRoot(entry.item, byId, existingIds));
};

export const areaAt = (item: { x: number; y: number; width: number; height: number }, areas: readonly (CanvasRect & { id: string })[]) => {
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  return areas.find(area => centerX >= area.x && centerX <= area.x + area.width && centerY >= area.y && centerY <= area.y + area.height)?.id ?? null;
};

export const planArrangement = (
  allItems: readonly CanvasImage[],
  ids: readonly string[],
  by: ArrangeBy,
  options: { columns?: number; areas?: readonly (CanvasRect & { id: string })[] } = {},
): ArrangePlan => {
  const groups = groupItems(allItems, ids, by);
  const byId = new Map(allItems.map(item => [item.id, item]));
  const arranged = groups.flatMap(group => group.ids).map(id => byId.get(id)).filter((item): item is CanvasImage => Boolean(item));
  const positions = new Map<string, { x: number; y: number }>();
  const skipped: ArrangeSkip[] = [];
  if (arranged.length === 0) return { positions, groups, skipped };
  const originX = Math.min(...arranged.map(item => item.x));
  let cursorY = Math.min(...arranged.map(item => item.y));
  groups.forEach(group => {
    const members = group.ids.map(id => byId.get(id)).filter((item): item is CanvasImage => Boolean(item));
    const columns = Math.max(1, Math.min(MAX_COLUMNS, options.columns ?? Math.ceil(Math.sqrt(members.length) * (by === 'recency' ? 1.5 : 2))));
    for (let start = 0; start < members.length; start += columns) {
      const row = members.slice(start, start + columns);
      let cursorX = originX;
      row.forEach(item => {
        positions.set(item.id, { x: cursorX, y: cursorY });
        cursorX += item.width + ITEM_GAP;
      });
      cursorY += Math.max(...row.map(item => item.height)) + ITEM_GAP;
    }
    cursorY += GROUP_GAP - ITEM_GAP;
  });
  const areas = options.areas ?? [];
  arranged.forEach(item => {
    const target = positions.get(item.id);
    if (!target) return;
    if (areaAt(item, areas) !== areaAt({ ...item, ...target }, areas)) {
      positions.delete(item.id);
      skipped.push({ id: item.id, reason: 'video_prompt_area' });
      return;
    }
    if (target.x === item.x && target.y === item.y) positions.delete(item.id);
  });
  return { positions, groups, skipped };
};

export const applyPositions = (images: readonly CanvasImage[], positions: ReadonlyMap<string, { x: number; y: number }>): CanvasImage[] => images.map(image => {
  const target = positions.get(image.id);
  return target ? { ...image, x: target.x, y: target.y } : image;
});
