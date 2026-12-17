import type { CanvasRect, Point } from '../types';

export type MapBox = CanvasRect & { id: string; color: string; rotation?: number };
export type MapPin = Point & { id: string };
export type MapSize = { width: number; height: number };

const MAP_PADDING = 6;
const MIN_WORLD_SIZE = 1;

const joinRects = (rects: readonly CanvasRect[]): CanvasRect | null => {
  if (rects.length === 0) return null;
  const edges = rects.reduce((joined, { x, y, width, height }) => ({
    minX: Math.min(joined.minX, x),
    minY: Math.min(joined.minY, y),
    maxX: Math.max(joined.maxX, x + width),
    maxY: Math.max(joined.maxY, y + height),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  return { x: edges.minX, y: edges.minY, width: edges.maxX - edges.minX, height: edges.maxY - edges.minY };
};

const getTurnedBounds = ({ x, y, width, height, rotation = 0 }: MapBox): CanvasRect => {
  const cos = Math.abs(Math.cos(rotation));
  const sin = Math.abs(Math.sin(rotation));
  const turnedWidth = width * cos + height * sin;
  const turnedHeight = width * sin + height * cos;
  return { x: x + (width - turnedWidth) / 2, y: y + (height - turnedHeight) / 2, width: turnedWidth, height: turnedHeight };
};

export const getMapContent = (boxes: readonly MapBox[], pins: readonly MapPin[]): CanvasRect | null => (
  joinRects([...boxes.map(getTurnedBounds), ...pins.map(({ x, y }) => ({ x, y, width: 0, height: 0 }))])
);

export const getMapFrame = (content: CanvasRect | null, visible: CanvasRect, size: MapSize): CanvasRect => {
  const shown = joinRects(content ? [content, visible] : [visible]) ?? visible;
  const worldPerPixel = Math.max(
    Math.max(shown.width, MIN_WORLD_SIZE) / (size.width - MAP_PADDING * 2),
    Math.max(shown.height, MIN_WORLD_SIZE) / (size.height - MAP_PADDING * 2),
  );
  const width = size.width * worldPerPixel;
  const height = size.height * worldPerPixel;
  return { x: shown.x + (shown.width - width) / 2, y: shown.y + (shown.height - height) / 2, width, height };
};

export const getVisibleRect = ({ scale, pan, width, height }: { scale: number; pan: Point; width: number; height: number }): CanvasRect => ({
  x: -pan.x / scale, y: -pan.y / scale, width: width / scale, height: height / scale,
});

export const getRectCenter = ({ x, y, width, height }: CanvasRect): Point => ({ x: x + width / 2, y: y + height / 2 });
