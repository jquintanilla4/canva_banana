import type { CanvasImage, Path } from '../../types';
import { toPicturePaths } from '../../utils/annotationPaths';
import { drawStrokes } from '../fal/media';

export const THUMBNAIL_MAX_SIDE = 512;
export const THUMBNAIL_QUALITY = 0.7;
const HAVE_CURRENT_DATA = 2;
const GRID_MAX_SIDE = 1024;
const GRID_STEPS = 10;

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

const buildMarks = (item: CanvasImage, strokes: readonly Path[], target: { width: number; height: number }) => {
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.scale(target.width / (item.naturalWidth || item.width), target.height / (item.naturalHeight || item.height));
  drawStrokes(context, toPicturePaths(strokes, item));
  return canvas;
};

const drawGrid = (context: CanvasRenderingContext2D, { width, height }: { width: number; height: number }) => {
  const fontSize = Math.max(11, Math.round(Math.max(width, height) / 60));
  context.font = `bold ${fontSize}px sans-serif`;
  context.textBaseline = 'top';
  const line = (from: [number, number], to: [number, number], step: number) => {
    (['rgba(0,0,0,0.55)', 'rgba(255,255,255,0.75)'] as const).forEach((color, layer) => {
      context.strokeStyle = color;
      context.lineWidth = (step === GRID_STEPS / 2 ? 4 : 3) - layer * 2;
      context.beginPath();
      context.moveTo(...from);
      context.lineTo(...to);
      context.stroke();
    });
  };
  const label = (text: string, x: number, y: number) => {
    context.fillStyle = 'rgba(0,0,0,0.75)';
    context.fillRect(x, y, fontSize * 1.6, fontSize * 1.2);
    context.fillStyle = '#ffffff';
    context.fillText(text, x + 2, y + 1);
  };
  const steps = Array.from({ length: GRID_STEPS - 1 }, (_, index) => index + 1);
  steps.forEach(step => {
    line([step * width / GRID_STEPS, 0], [step * width / GRID_STEPS, height], step);
    line([0, step * height / GRID_STEPS], [width, step * height / GRID_STEPS], step);
  });
  steps.forEach(step => {
    const text = (step / GRID_STEPS).toFixed(1);
    label(text, step * width / GRID_STEPS + 2, 0);
    label(text, step * width / GRID_STEPS + 2, height / 2 + 2);
    label(text, 0, step * height / GRID_STEPS + 2);
    label(text, width - fontSize * 1.6, step * height / GRID_STEPS + 2);
  });
};

export const createItemThumbnail = (item: CanvasImage, strokes: readonly Path[] = [], { grid = false }: { grid?: boolean } = {}): ItemThumbnail => {
  const size = sourceSize(item.element);
  if (!size || size.width === 0 || size.height === 0) return { ok: false, reason: 'not_loaded' };
  const target = fitWithin(size.width, size.height, grid ? GRID_MAX_SIDE : THUMBNAIL_MAX_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) return { ok: false, reason: 'unreadable' };
  try {
    context.drawImage(item.element, 0, 0, target.width, target.height);
    const marks = strokes.length > 0 && item.mediaType === 'image' ? buildMarks(item, strokes, target) : null;
    if (marks) context.drawImage(marks, 0, 0);
    if (grid) drawGrid(context, target);
    const url = canvas.toDataURL('image/jpeg', THUMBNAIL_QUALITY);
    const data = url.slice(url.indexOf(',') + 1);
    return url.startsWith('data:image/jpeg') && data ? { ok: true, data, mimeType: 'image/jpeg' } : { ok: false, reason: 'unreadable' };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
};
