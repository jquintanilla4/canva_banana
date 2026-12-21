import type { CanvasImage, CanvasMediaType, CanvasRect } from '../../types';
import { getImportedFileName } from '../nodeGraph/nodePresentation';
import { isSvgImage } from '../svgMedia';
import { radiansToDegrees } from './canvasEdits';
import { getClipDuration } from '../mediaPosition';
import { hasVolcengineLastFrame } from '../volcengineMedia';
import { formatAddedAt } from './itemRecency';
import { describeDraft } from './seedanceDraftState';

export type CanvasItemDescriptor = {
  id: string;
  type: CanvasMediaType;
  svg?: true;
  order: number;
  width: number;
  height: number;
  x: number;
  y: number;
  rotationDegrees?: number;
  added?: string;
  source: string;
  name?: string;
  prompt?: string;
  model?: string;
  sourceItemId?: string;
  selected?: true;
  favorite?: true;
  hasSound?: true;
  playing?: true;
  durationSeconds?: number;
  lastFrameMissing?: true;
  transcriptPreview?: string;
  stem?: { label: string; type?: string; description?: string };
  region: CanvasRegion;
  onScreen?: true;
  draft?: ReturnType<typeof describeDraft>;
};

export type CanvasRegion = 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right';

export type CanvasItemContext = {
  visible?: CanvasRect | null;
  describeModel?: ModelDescriber;
};

export type ModelDescriber = (modelId: string | undefined, label: string | undefined) => string | undefined;

const REGION_GRID: readonly CanvasRegion[][] = [
  ['top-left', 'top', 'top-right'],
  ['left', 'center', 'right'],
  ['bottom-left', 'bottom', 'bottom-right'],
];

export const getContentBounds = (items: readonly CanvasRect[]): CanvasRect | null => {
  if (items.length === 0) return null;
  const edges = items.reduce((bounds, item) => ({
    minX: Math.min(bounds.minX, item.x),
    minY: Math.min(bounds.minY, item.y),
    maxX: Math.max(bounds.maxX, item.x + item.width),
    maxY: Math.max(bounds.maxY, item.y + item.height),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  return { x: edges.minX, y: edges.minY, width: edges.maxX - edges.minX, height: edges.maxY - edges.minY };
};

const gridIndex = (center: number, start: number, size: number) => (size <= 0 ? 1 : Math.min(2, Math.max(0, Math.floor(((center - start) / size) * 3))));

export const regionOf = (item: CanvasRect, bounds: CanvasRect | null): CanvasRegion => {
  if (!bounds) return 'center';
  const column = gridIndex(item.x + item.width / 2, bounds.x, bounds.width);
  const row = gridIndex(item.y + item.height / 2, bounds.y, bounds.height);
  return REGION_GRID[row][column];
};

export const rectsOverlap = (a: CanvasRect, b: CanvasRect) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

export type CanvasItemFilter = {
  mediaType?: CanvasMediaType;
  source?: string;
  promptContains?: string;
  nameContains?: string;
  sourceItemId?: string;
  selectedOnly?: boolean;
  onScreenOnly?: boolean;
  favoritesOnly?: boolean;
};

const PROMPT_PREVIEW_CHARS = 200;
const NAME_CHARS = 120;

export const getItemPrompt = (item: CanvasImage): string => (
  item.metadata?.generation?.prompt ?? item.metadata?.prompt ?? ''
).trim();

export const getItemSourceId = (item: CanvasImage, existingIds: ReadonlySet<string>): string | undefined => {
  const generation = item.metadata?.generation;
  const candidates = [generation?.primaryImageId, generation?.referenceImageIds?.[0], generation?.referenceVideoIds?.[0], generation?.originalSourceImageId];
  return candidates.find((id): id is string => typeof id === 'string' && id !== item.id && existingIds.has(id));
};

export const isLastFrameMissing = (item: CanvasImage, items: readonly CanvasImage[]) => {
  const taskId = item.mediaType === 'video' ? item.metadata?.volcengineLastFrameTaskId : undefined;
  return Boolean(taskId) && !hasVolcengineLastFrame(items, taskId as string);
};

export const describeCanvasItem = (
  item: CanvasImage,
  order: number,
  existingIds: ReadonlySet<string>,
  selectedIds: ReadonlySet<string>,
  layout: { bounds: CanvasRect | null; visible?: CanvasRect | null; describeModel?: ModelDescriber; items?: readonly CanvasImage[] } = { bounds: null },
): CanvasItemDescriptor => {
  const prompt = getItemPrompt(item);
  const name = item.file ? getImportedFileName(item) : undefined;
  const label = item.metadata?.generation?.modelLabel ?? item.metadata?.modelLabel;
  const model = layout.describeModel ? layout.describeModel(item.metadata?.generation?.modelId, label) : label;
  const sourceItemId = getItemSourceId(item, existingIds);
  const transcript = item.metadata?.transcript?.text.trim();
  const hasSound = item.mediaType === 'audio' || (item.mediaType === 'video' && item.hasAudio === true);
  const duration = item.mediaType === 'image' ? undefined : getClipDuration(item);
  const draft = describeDraft(layout.items ?? [item], item);
  return {
    id: item.id,
    type: item.mediaType,
    ...(item.file && isSvgImage(item) ? { svg: true as const } : {}),
    order,
    width: Math.round(item.width),
    height: Math.round(item.height),
    x: Math.round(item.x),
    y: Math.round(item.y),
    ...(Math.abs(item.rotation) > 0.001 ? { rotationDegrees: radiansToDegrees(item.rotation) } : {}),
    ...(item.addedAt !== undefined ? { added: formatAddedAt(item.addedAt) } : {}),
    source: item.metadata?.source ?? 'imported',
    ...(name ? { name: name.slice(0, NAME_CHARS) } : {}),
    ...(prompt ? { prompt: prompt.slice(0, PROMPT_PREVIEW_CHARS) } : {}),
    ...(model ? { model } : {}),
    ...(sourceItemId ? { sourceItemId } : {}),
    ...(selectedIds.has(item.id) ? { selected: true as const } : {}),
    ...(item.isFavorite ? { favorite: true as const } : {}),
    ...(hasSound ? { hasSound: true as const } : {}),
    ...(item.isPlaying && item.mediaType !== 'image' ? { playing: true as const } : {}),
    ...(duration === undefined ? {} : { durationSeconds: Math.round(duration * 100) / 100 }),
    ...(isLastFrameMissing(item, layout.items ?? [item]) ? { lastFrameMissing: true as const } : {}),
    ...(transcript ? { transcriptPreview: transcript.slice(0, PROMPT_PREVIEW_CHARS) } : {}),
    ...(item.metadata?.audioStem ? { stem: item.metadata.audioStem } : {}),
    region: regionOf(item, layout.bounds),
    ...(layout.visible && rectsOverlap(item, layout.visible) ? { onScreen: true as const } : {}),
    ...(draft ? { draft } : {}),
  };
};

export const describeCanvasItems = (items: readonly CanvasImage[], selectedIds: readonly string[], context: CanvasItemContext = {}): CanvasItemDescriptor[] => {
  const existingIds = new Set(items.map(item => item.id));
  const selected = new Set(selectedIds);
  const layout = { bounds: getContentBounds(items), visible: context.visible, describeModel: context.describeModel, items };
  return items.map((item, order) => describeCanvasItem(item, order, existingIds, selected, layout));
};

export const filterCanvasItems = (items: readonly CanvasItemDescriptor[], filter: CanvasItemFilter = {}): CanvasItemDescriptor[] => {
  const needle = filter.promptContains?.trim().toLowerCase();
  const nameNeedle = filter.nameContains?.trim().toLowerCase();
  return items.filter(item => (
    (!filter.mediaType || item.type === filter.mediaType)
    && (!filter.source || item.source === filter.source)
    && (!needle || (item.prompt ?? '').toLowerCase().includes(needle))
    && (!nameNeedle || (item.name ?? '').toLowerCase().includes(nameNeedle))
    && (!filter.sourceItemId || item.sourceItemId === filter.sourceItemId)
    && (!filter.selectedOnly || item.selected === true)
    && (!filter.favoritesOnly || item.favorite === true)
    && (!filter.onScreenOnly || item.onScreen === true)
  ));
};

export const findUnknownIds = (items: readonly CanvasImage[], ids: readonly string[]): string[] => {
  const existing = new Set(items.map(item => item.id));
  return ids.filter(id => !existing.has(id));
};
