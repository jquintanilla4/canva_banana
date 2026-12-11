import { worldToImageLocal } from '../components/canvas/geometry';
import type { CanvasImage, Path } from '../types';

export const toPicturePaths = (paths: readonly Path[], image: CanvasImage): Path[] => {
  const scaleX = (image.naturalWidth || image.width) / (image.width || 1);
  const scaleY = (image.naturalHeight || image.height) / (image.height || 1);
  return paths.map(path => ({
    ...path,
    size: path.size * Math.sqrt(scaleX * scaleY),
    points: path.points.map(point => {
      const local = worldToImageLocal(point, image);
      return { x: local.x * scaleX, y: local.y * scaleY };
    }),
  }));
};
