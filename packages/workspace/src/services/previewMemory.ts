import { nodeThumbnails } from './nodeGraph/thumbnailCache';

type PreviewCache = { bytes: () => number; clear: () => void };
const caches = new Set<PreviewCache>();

export const registerPreviewCache = (cache: PreviewCache) => {
  caches.add(cache);
  return () => caches.delete(cache);
};

export const previewBytes = () => Array.from(caches).reduce((total, cache) => total + cache.bytes(), nodeThumbnails.unusedBytes());

export const clearPreviews = () => {
  nodeThumbnails.release();
  caches.forEach(cache => cache.clear());
};
