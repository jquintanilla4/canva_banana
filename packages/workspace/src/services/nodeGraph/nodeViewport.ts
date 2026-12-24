import type { CanvasRect, Point } from '../../types';

export const MIN_NODE_ZOOM = 0.01;
export const MAX_NODE_ZOOM = 2;
const COMPACT_ZOOM = 0.45;
const FAR_ZOOM = 0.3;

const FIT_MAX_ZOOM = 1;
const FIT_ALL_MIN_ZOOM = 0.6;
const READABLE_ZOOM = 0.7;
const FIT_PADDING = { top: 84, right: 56, bottom: 72, left: 56 };
const FLOATING_PANELS = { width: 352, minPaneWidth: 900 };
const RUN_BUTTON = { right: 10, width: 110, height: 45 };
const TOP_CHIP_PADDING = 112;
const OBSTACLE_GAP = 8;

export type NodeLod = 'full' | 'compact' | 'far';
export type NodeViewport = { x: number; y: number; zoom: number };
export type NodeBox = { id: string; position: Point; width: number; height: number };
export type PaneSize = { width: number; height: number; hasTopChip?: boolean; topInset?: number };
export type NodeViewMemory = {
  viewport: NodeViewport;
  pane: PaneSize;
  documentVersion: number;
  focusToken: number;
  fittedIds: readonly string[] | null | undefined;
  isFromFile?: true;
};

export const getNodeLod = (zoom: number): NodeLod => {
  if (zoom >= COMPACT_ZOOM) return 'full';
  return zoom >= FAR_ZOOM ? 'compact' : 'far';
};

export const clampNodeZoom = (zoom: number): number => Math.min(MAX_NODE_ZOOM, Math.max(MIN_NODE_ZOOM, zoom));

const getBounds = (boxes: readonly NodeBox[]): CanvasRect | null => {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map(box => box.position.x));
  const top = Math.min(...boxes.map(box => box.position.y));
  const right = Math.max(...boxes.map(box => box.position.x + box.width));
  const bottom = Math.max(...boxes.map(box => box.position.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
};

const getTopPadding = ({ hasTopChip, topInset = 0 }: PaneSize): number => (hasTopChip ? TOP_CHIP_PADDING : FIT_PADDING.top) + topInset;

export const fitNodes = (boxes: readonly NodeBox[], pane: PaneSize): NodeViewport | null => {
  const bounds = getBounds(boxes);
  if (!bounds || pane.width <= 0 || pane.height <= 0) return null;
  const width = Math.max(1, pane.width - FIT_PADDING.left - FIT_PADDING.right);
  const height = Math.max(1, pane.height - getTopPadding(pane) - FIT_PADDING.bottom);
  const zoom = clampNodeZoom(Math.min(width / bounds.width, height / bounds.height, FIT_MAX_ZOOM));
  return {
    x: FIT_PADDING.left + (width - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: getTopPadding(pane) + (height - bounds.height * zoom) / 2 - bounds.y * zoom,
    zoom,
  };
};

export type NodeSubject = { nodeIds: ReadonlySet<string>; anchorId: string };

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export const getReadableViewport = (boxes: readonly NodeBox[], { nodeIds, anchorId }: NodeSubject, pane: PaneSize): NodeViewport | null => {
  const fitted = fitNodes(boxes.filter(({ id }) => nodeIds.has(id)), pane);
  const anchor = boxes.find(({ id }) => id === anchorId);
  if (!fitted || !anchor || fitted.zoom >= READABLE_ZOOM) return fitted;
  const zoom = READABLE_ZOOM;
  const freeWidth = pane.width - FIT_PADDING.left - FIT_PADDING.right;
  const freeHeight = pane.height - getTopPadding(pane) - FIT_PADDING.bottom;
  const width = anchor.width * zoom;
  const height = anchor.height * zoom;
  return {
    x: FIT_PADDING.left + clamp(freeWidth - width, 0, freeWidth * 0.62) - anchor.position.x * zoom,
    y: getTopPadding(pane) + Math.max(0, (freeHeight - height) / 2) - anchor.position.y * zoom,
    zoom,
  };
};

export const getOpeningViewport = (boxes: readonly NodeBox[], subject: NodeSubject | null, pane: PaneSize): NodeViewport | null => {
  const everything = fitNodes(boxes, pane);
  return !everything || !subject || everything.zoom >= FIT_ALL_MIN_ZOOM ? everything : getReadableViewport(boxes, subject, pane);
};

const getShift = (start: number, size: number, low: number, high: number): number => {
  if (size >= high - low || start < low) return low - start;
  return start + size > high ? high - start - size : 0;
};

const getRightPadding = (pane: PaneSize): number => (
  pane.width < FLOATING_PANELS.minPaneWidth ? FIT_PADDING.right : FLOATING_PANELS.width
);

export const keepRunClear = ({ position, width, height }: NodeBox, viewport: NodeViewport, obstacles: readonly CanvasRect[]): NodeViewport => (
  obstacles.reduce((shown, obstacle) => {
    const { x, y, zoom } = shown;
    const right = (position.x + width - RUN_BUTTON.right) * zoom + x;
    const bottom = (position.y + height) * zoom + y;
    const isCovered = right > obstacle.x && right - RUN_BUTTON.width * zoom < obstacle.x + obstacle.width
      && bottom > obstacle.y && bottom - RUN_BUTTON.height * zoom < obstacle.y + obstacle.height;
    if (!isCovered) return shown;
    const shiftX = obstacle.x - OBSTACLE_GAP - right;
    return position.x * zoom + x + shiftX >= FIT_PADDING.left
      ? { x: x + shiftX, y, zoom }
      : { x, y: y + obstacle.y - OBSTACLE_GAP - bottom, zoom };
  }, viewport)
);

const isSameViewport = (left: NodeViewport, right: NodeViewport): boolean => (
  left.x === right.x && left.y === right.y && left.zoom === right.zoom
);

type EditedNode = { box: NodeBox; workTop: number };

export const getEditingViewport = ({ box, workTop }: EditedNode, viewport: NodeViewport, pane: PaneSize, obstacles: readonly CanvasRect[] = []): NodeViewport => {
  const preferred = viewport.zoom < COMPACT_ZOOM ? READABLE_ZOOM : viewport.zoom;
  const right = pane.width - getRightPadding(pane);
  const limit = pane.height - FIT_PADDING.bottom;
  const getZoom = (height: number): number => Math.min(preferred, (right - FIT_PADDING.left) / box.width, (limit - getTopPadding(pane)) / height);
  const wholeZoom = getZoom(box.height);
  const isWhole = wholeZoom >= Math.min(preferred, READABLE_ZOOM);
  const zoom = isWhole ? wholeZoom : Math.max(Math.min(preferred, FIT_ALL_MIN_ZOOM), getZoom(box.height - workTop));
  const change = viewport.zoom - zoom;
  const x = viewport.x + (box.position.x + box.width / 2) * change;
  const y = viewport.y + (box.position.y + box.height / 2) * change;
  const shiftX = getShift(box.position.x * zoom + x, box.width * zoom, FIT_PADDING.left, right);
  const top = box.position.y * zoom + y;
  const shiftY = isWhole ? getShift(top, box.height * zoom, getTopPadding(pane), limit) : limit - box.height * zoom - top;
  return keepRunClear(box, { x: x + shiftX, y: y + shiftY, zoom }, obstacles);
};

export const restoreViewport = ({ viewport: { x, y, zoom }, pane: before }: NodeViewMemory, pane: PaneSize): NodeViewport => (
  { x: x + (pane.width - before.width) / 2, y, zoom }
);

export const revealBox = (box: NodeBox, viewport: NodeViewport, pane: PaneSize): NodeViewport | null => {
  if (viewport.zoom < COMPACT_ZOOM) return getReadableViewport([box], { nodeIds: new Set([box.id]), anchorId: box.id }, pane);
  const { x, y, zoom } = viewport;
  const shiftX = getShift(box.position.x * zoom + x, box.width * zoom, FIT_PADDING.left, pane.width - getRightPadding(pane));
  const shiftY = getShift(box.position.y * zoom + y, box.height * zoom, getTopPadding(pane), pane.height - FIT_PADDING.bottom);
  return shiftX === 0 && shiftY === 0 ? null : { x: x + shiftX, y: y + shiftY, zoom };
};

export const keepBottomClear = (
  before: NodeBox, after: NodeBox, viewport: NodeViewport, pane: PaneSize, obstacles: readonly CanvasRect[] = [],
): NodeViewport | null => {
  const { x, y, zoom } = viewport;
  const limit = pane.height - FIT_PADDING.bottom;
  const getBottom = ({ position, height }: NodeBox): number => (position.y + height) * zoom + y;
  if (after.height <= before.height || getBottom(before) > pane.height || zoom < COMPACT_ZOOM) return null;
  const shown = keepRunClear(after, { x, y: y - Math.max(0, getBottom(after) - limit), zoom }, obstacles);
  return isSameViewport(shown, viewport) ? null : shown;
};

const getFill = (start: number, size: number, low: number, high: number): number => {
  const end = start + size;
  if (end < high) return Math.min(high - end, Math.max(0, low - start));
  return start > low ? Math.max(low - start, high - end) : 0;
};

const getDistance = ({ position, width, height }: NodeBox, { x, y }: Point): number => (
  Math.hypot(Math.max(position.x - x, 0, x - position.x - width), Math.max(position.y - y, 0, y - position.y - height))
);

export const holdPlace = (before: readonly NodeBox[], after: readonly NodeBox[], viewport: NodeViewport, pane: PaneSize): NodeViewport => {
  const { x, y, zoom } = viewport;
  const center = { x: (pane.width / 2 - x) / zoom, y: (pane.height / 2 - y) / zoom };
  const afterById = new Map(after.map(box => [box.id, box]));
  const nearest = before
    .filter(({ id }) => afterById.has(id))
    .reduce<NodeBox | null>((best, box) => (best && getDistance(best, center) <= getDistance(box, center) ? best : box), null);
  const moved = nearest && afterById.get(nearest.id);
  if (!moved) return viewport;
  const bounds = getBounds(after);
  const held = { x: x + (nearest.position.x - moved.position.x) * zoom, y: y + (nearest.position.y - moved.position.y) * zoom, zoom };
  const shiftX = getShift(moved.position.x * zoom + held.x, moved.width * zoom, FIT_PADDING.left, pane.width - FIT_PADDING.right);
  const shiftY = getShift(moved.position.y * zoom + held.y, moved.height * zoom, getTopPadding(pane), pane.height - FIT_PADDING.bottom);
  const shown = { x: held.x + shiftX, y: held.y + shiftY };
  const fillX = bounds ? getFill(bounds.x * zoom + shown.x, bounds.width * zoom, FIT_PADDING.left, pane.width - FIT_PADDING.right) : 0;
  const fillY = bounds ? getFill(bounds.y * zoom + shown.y, bounds.height * zoom, getTopPadding(pane), pane.height - FIT_PADDING.bottom) : 0;
  return { x: shown.x + fillX, y: shown.y + fillY, zoom };
};

const getShownShare = (start: number, size: number, paneSize: number): number => (
  Math.max(0, Math.min(start + size, paneSize) - Math.max(start, 0)) / Math.max(1, Math.min(size, paneSize))
);

export const isMostlyOffScreen = ({ position, width, height }: NodeBox, { x, y, zoom }: NodeViewport, pane: PaneSize): boolean => (
  getShownShare(position.x * zoom + x, width * zoom, pane.width) * getShownShare(position.y * zoom + y, height * zoom, pane.height) < 0.5
);

export const isFullyOnScreen = ({ position, width, height }: NodeBox, { x, y, zoom }: NodeViewport, pane: PaneSize): boolean => (
  getShift(position.x * zoom + x, width * zoom, FIT_PADDING.left, pane.width - getRightPadding(pane)) === 0
  && getShift(position.y * zoom + y, height * zoom, getTopPadding(pane), pane.height - FIT_PADDING.bottom) === 0
);

export const getNodesOnScreen = (boxes: readonly NodeBox[], { x, y, zoom }: NodeViewport, pane: PaneSize): string[] => (
  boxes.filter(box => {
    const left = box.position.x * zoom + x;
    const top = box.position.y * zoom + y;
    return left < pane.width && top < pane.height && left + box.width * zoom > 0 && top + box.height * zoom > 0;
  }).map(box => box.id)
);
