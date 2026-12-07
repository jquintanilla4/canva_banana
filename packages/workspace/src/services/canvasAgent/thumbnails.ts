import type { CanvasImage } from '../../types';

export const THUMBNAIL_MAX_SIDE = 512;
export const THUMBNAIL_QUALITY = 0.7;
const HAVE_CURRENT_DATA = 2;

export type ItemThumbnail =
  | { ok: true; data: string; mimeType: 'image/jpeg' }
  | { ok: false; reason: 'not_loaded' | 'unreadable' };

export const fitWithin = (width: number, height: number, maxSide = THUMBNAIL_MAX_SIDE) => {
  const scale = Math.min(1, maxSide / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

const sourceSize = (element: CanvasImage['element']) => {
  if (element instanceof HTMLVideoElement) {
    return element.readyState >= HAVE_CURRENT_DATA ? { width: element.videoWidth, height: element.videoHeight } : null;
  }
  if (element instanceof HTMLImageElement) {
    return element.complete && element.naturalWidth > 0 ? { width: element.naturalWidth, height: element.naturalHeight } : null;
  }
  return null;
};

export const createItemThumbnail = (item: CanvasImage): ItemThumbnail => {
  const size = sourceSize(item.element);
  if (!size || size.width === 0 || size.height === 0) return { ok: false, reason: 'not_loaded' };
  const target = fitWithin(size.width, size.height);
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) return { ok: false, reason: 'unreadable' };
  try {
    context.drawImage(item.element, 0, 0, target.width, target.height);
    const url = canvas.toDataURL('image/jpeg', THUMBNAIL_QUALITY);
    const data = url.slice(url.indexOf(',') + 1);
    return url.startsWith('data:image/jpeg') && data ? { ok: true, data, mimeType: 'image/jpeg' } : { ok: false, reason: 'unreadable' };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
};
