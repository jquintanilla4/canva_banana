import type { CanvasImage } from '../../types';

export const MIN_ITEM_SIZE = 20;
export const MAX_ITEM_SIZE = 20_000;

export type ItemTransformRequest = {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotationDegrees?: number;
};

export type ItemGeometry = { x: number; y: number; width: number; height: number; rotation: number };

export type LayerMove = 'front' | 'back' | 'forward' | 'backward';

const GEOMETRY_TOLERANCE = 0.01;
const ROTATION_TOLERANCE = 0.0005;

const clampSize = (value: number) => Math.min(MAX_ITEM_SIZE, Math.max(MIN_ITEM_SIZE, value));

const degreesToRadians = (degrees: number) => (degrees * Math.PI) / 180;

export const radiansToDegrees = (radians: number) => Math.round(((radians * 180) / Math.PI) * 10) / 10;

const resolveSize = (item: CanvasImage, request: ItemTransformRequest) => {
  const aspect = item.width > 0 && item.height > 0 ? item.width / item.height : 1;
  if (request.width !== undefined && request.height !== undefined) return { width: clampSize(request.width), height: clampSize(request.height) };
  if (request.width !== undefined) return { width: clampSize(request.width), height: clampSize(request.width / aspect) };
  if (request.height !== undefined) return { width: clampSize(request.height * aspect), height: clampSize(request.height) };
  return { width: item.width, height: item.height };
};

export const resolveTransform = (item: CanvasImage, request: ItemTransformRequest): ItemGeometry => {
  const { width, height } = resolveSize(item, request);
  const centerX = item.x + item.width / 2;
  const centerY = item.y + item.height / 2;
  return {
    x: request.x ?? centerX - width / 2,
    y: request.y ?? centerY - height / 2,
    width,
    height,
    rotation: request.rotationDegrees === undefined ? item.rotation : degreesToRadians(request.rotationDegrees),
  };
};

const differs = (a: number, b: number, tolerance = GEOMETRY_TOLERANCE) => Math.abs(a - b) > tolerance;

export const geometryChanged = (item: CanvasImage, geometry: ItemGeometry) => (
  differs(item.x, geometry.x)
  || differs(item.y, geometry.y)
  || differs(item.width, geometry.width)
  || differs(item.height, geometry.height)
  || differs(item.rotation, geometry.rotation, ROTATION_TOLERANCE)
);

export const applyGeometry = (images: readonly CanvasImage[], changes: ReadonlyMap<string, ItemGeometry>): CanvasImage[] => images.map(image => {
  const geometry = changes.get(image.id);
  return geometry ? { ...image, ...geometry } : image;
});

const swapWhere = (images: CanvasImage[], ids: ReadonlySet<string>, direction: 1 | -1) => {
  const order = direction === 1 ? images.map((_, index) => images.length - 1 - index) : images.map((_, index) => index);
  for (const index of order) {
    const neighbor = index + direction;
    if (neighbor < 0 || neighbor >= images.length) continue;
    if (ids.has(images[index].id) && !ids.has(images[neighbor].id)) {
      [images[index], images[neighbor]] = [images[neighbor], images[index]];
    }
  }
  return images;
};

export const reorderImages = (images: readonly CanvasImage[], ids: ReadonlySet<string>, to: LayerMove): CanvasImage[] => {
  if (to === 'front') return [...images.filter(image => !ids.has(image.id)), ...images.filter(image => ids.has(image.id))];
  if (to === 'back') return [...images.filter(image => ids.has(image.id)), ...images.filter(image => !ids.has(image.id))];
  return swapWhere([...images], ids, to === 'forward' ? 1 : -1);
};

export const sameOrder = (a: readonly CanvasImage[], b: readonly CanvasImage[]) => (
  a.length === b.length && a.every((image, index) => image.id === b[index].id)
);
