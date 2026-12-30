import { imageLocalToWorld, worldToImageLocal } from '../components/canvas/geometry';
import type { CanvasImage, Path } from '../types';

const getPictureScale = (image: CanvasImage): { scaleX: number; scaleY: number } => ({
  scaleX: (image.naturalWidth || image.width) / (image.width || 1),
  scaleY: (image.naturalHeight || image.height) / (image.height || 1),
});

export const toPicturePaths = (paths: readonly Path[], image: CanvasImage): Path[] => {
  const { scaleX, scaleY } = getPictureScale(image);
  return paths.map(path => ({
    ...path,
    size: path.size * Math.sqrt(scaleX * scaleY),
    points: path.points.map(point => {
      const local = worldToImageLocal(point, image);
      return { x: local.x * scaleX, y: local.y * scaleY };
    }),
  }));
};

export const toCanvasPaths = (paths: readonly Path[], image: CanvasImage): Path[] => {
  const { scaleX, scaleY } = getPictureScale(image);
  return paths.map(path => ({
    ...path,
    size: path.size / Math.sqrt(scaleX * scaleY),
    points: path.points.map(({ x, y }) => imageLocalToWorld({ x: x / scaleX, y: y / scaleY }, image)),
  }));
};
