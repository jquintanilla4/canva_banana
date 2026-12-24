import type { CanvasImage } from '../types';

export const setImagesFavorite = (images: readonly CanvasImage[], ids: ReadonlySet<string>, favorite: boolean): CanvasImage[] => (
  images.map(image => (ids.has(image.id) && (image.isFavorite === true) !== favorite ? { ...image, isFavorite: favorite } : image))
);
