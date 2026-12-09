import type { CanvasImage, CanvasMediaType } from '../../types';

export type CanvasItemDescriptor = {
  id: string;
  type: CanvasMediaType;
  order: number;
  width: number;
  height: number;
  x: number;
  y: number;
  source: string;
  prompt?: string;
  model?: string;
  sourceItemId?: string;
  selected?: true;
  favorite?: true;
  hasSound?: true;
  transcriptPreview?: string;
};

export type CanvasItemFilter = {
  mediaType?: CanvasMediaType;
  source?: string;
  promptContains?: string;
  sourceItemId?: string;
  selectedOnly?: boolean;
};

const PROMPT_PREVIEW_CHARS = 200;

export const getItemPrompt = (item: CanvasImage): string => (
  item.metadata?.generation?.prompt ?? item.metadata?.prompt ?? ''
).trim();

export const getItemSourceId = (item: CanvasImage, existingIds: ReadonlySet<string>): string | undefined => {
  const generation = item.metadata?.generation;
  const candidates = [generation?.primaryImageId, generation?.originalSourceImageId];
  return candidates.find((id): id is string => typeof id === 'string' && id !== item.id && existingIds.has(id));
};

export const describeCanvasItem = (
  item: CanvasImage,
  order: number,
  existingIds: ReadonlySet<string>,
  selectedIds: ReadonlySet<string>,
): CanvasItemDescriptor => {
  const prompt = getItemPrompt(item);
  const model = item.metadata?.generation?.modelLabel ?? item.metadata?.modelLabel;
  const sourceItemId = getItemSourceId(item, existingIds);
  const transcript = item.metadata?.transcript?.text.trim();
  const hasSound = item.mediaType === 'audio' || (item.mediaType === 'video' && item.hasAudio === true);
  return {
    id: item.id,
    type: item.mediaType,
    order,
    width: Math.round(item.width),
    height: Math.round(item.height),
    x: Math.round(item.x),
    y: Math.round(item.y),
    source: item.metadata?.source ?? 'imported',
    ...(prompt ? { prompt: prompt.slice(0, PROMPT_PREVIEW_CHARS) } : {}),
    ...(model ? { model } : {}),
    ...(sourceItemId ? { sourceItemId } : {}),
    ...(selectedIds.has(item.id) ? { selected: true as const } : {}),
    ...(item.isFavorite ? { favorite: true as const } : {}),
    ...(hasSound ? { hasSound: true as const } : {}),
    ...(transcript ? { transcriptPreview: transcript.slice(0, PROMPT_PREVIEW_CHARS) } : {}),
  };
};

export const describeCanvasItems = (items: readonly CanvasImage[], selectedIds: readonly string[]): CanvasItemDescriptor[] => {
  const existingIds = new Set(items.map(item => item.id));
  const selected = new Set(selectedIds);
  return items.map((item, order) => describeCanvasItem(item, order, existingIds, selected));
};

export const filterCanvasItems = (items: readonly CanvasItemDescriptor[], filter: CanvasItemFilter = {}): CanvasItemDescriptor[] => {
  const needle = filter.promptContains?.trim().toLowerCase();
  return items.filter(item => (
    (!filter.mediaType || item.type === filter.mediaType)
    && (!filter.source || item.source === filter.source)
    && (!needle || (item.prompt ?? '').toLowerCase().includes(needle))
    && (!filter.sourceItemId || item.sourceItemId === filter.sourceItemId)
    && (!filter.selectedOnly || item.selected === true)
  ));
};

export const findUnknownIds = (items: readonly CanvasImage[], ids: readonly string[]): string[] => {
  const existing = new Set(items.map(item => item.id));
  return ids.filter(id => !existing.has(id));
};
