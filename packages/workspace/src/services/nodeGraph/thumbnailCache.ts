import type { CanvasImage } from '../../types';
import { fitWithin } from '../canvasAgent/thumbnails';

const MAX_THUMBNAILS = 400;
const MAX_JOBS = 2;
const THUMBNAIL_SIDE = 512;
const THUMBNAIL_QUALITY = 0.82;
const THUMBNAIL_BACKGROUND = '#1f2937';
const HAVE_CURRENT_DATA = 2;
const IDLE_TIMEOUT_MS = 500;

export type ThumbnailSource = Pick<CanvasImage, 'element' | 'file'>;
export type DrawThumbnail = (element: CanvasImage['element']) => Promise<Blob | null>;

type ThumbnailEntry = { bytes?: number; url?: string; state: 'idle' | 'waiting' | 'queued' | 'ready' | 'failed'; listeners: Set<() => void> };

type ThumbnailCache = {
  read: (source: ThumbnailSource) => string | undefined;
  watch: (source: ThumbnailSource, listener: () => void) => () => void;
  unusedBytes: () => number;
  release: () => void;
};

type ThumbnailCacheOptions = {
  limit?: number;
  draw?: DrawThumbnail;
  schedule?: (job: () => void) => void;
};

const readElementSize = (element: CanvasImage['element']): { width: number; height: number } | null => {
  if (element instanceof HTMLVideoElement) {
    return element.readyState >= HAVE_CURRENT_DATA && element.videoWidth > 0 ? { width: element.videoWidth, height: element.videoHeight } : null;
  }
  return element.complete && element.naturalWidth > 0 ? { width: element.naturalWidth, height: element.naturalHeight } : null;
};

const readResizedSource = async (element: CanvasImage['element'], size: { width: number; height: number }): Promise<CanvasImageSource> => {
  if (typeof createImageBitmap !== 'function') return element;
  try {
    return await createImageBitmap(element, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'medium' });
  } catch {
    return element;
  }
};

const drawItemThumbnail: DrawThumbnail = async element => {
  const natural = readElementSize(element);
  if (!natural) return null;
  const size = fitWithin(natural.width, natural.height, THUMBNAIL_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const source = await readResizedSource(element, size);
  context.fillStyle = THUMBNAIL_BACKGROUND;
  context.fillRect(0, 0, size.width, size.height);
  context.drawImage(source, 0, 0, size.width, size.height);
  if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) source.close();
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', THUMBNAIL_QUALITY));
};

const scheduleWhenIdle = (job: () => void): void => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(job, { timeout: IDLE_TIMEOUT_MS });
  else setTimeout(job, 0);
};

export const createThumbnailCache = ({
  limit = MAX_THUMBNAILS,
  draw = drawItemThumbnail,
  schedule = scheduleWhenIdle,
}: ThumbnailCacheOptions = {}): ThumbnailCache => {
  const entries = new WeakMap<File, ThumbnailEntry>();
  const recent = new Set<ThumbnailEntry>();
  const queue: { entry: ThumbnailEntry; element: CanvasImage['element'] }[] = [];
  let activeJobs = 0;
  let kept = limit;

  const entryOf = (file: File): ThumbnailEntry => {
    const known = entries.get(file);
    if (known) return known;
    const entry: ThumbnailEntry = { state: 'idle', listeners: new Set() };
    entries.set(file, entry);
    return entry;
  };

  const evictUnwatched = (): void => {
    for (const entry of recent) {
      if (recent.size <= kept) return;
      if (entry.listeners.size > 0) continue;
      recent.delete(entry);
      if (entry.url) URL.revokeObjectURL(entry.url);
      entry.url = undefined;
      entry.state = 'idle';
    }
  };

  const finish = (entry: ThumbnailEntry, blob: Blob | null): void => {
    entry.state = blob ? 'ready' : 'failed';
    if (blob) {
      entry.bytes = blob.size;
      entry.url = URL.createObjectURL(blob);
      recent.add(entry);
    }
    evictUnwatched();
    entry.listeners.forEach(listener => listener());
  };

  const runNext = (): void => {
    if (activeJobs >= MAX_JOBS) return;
    const job = queue.shift();
    if (!job) return;
    if (job.entry.listeners.size === 0) {
      job.entry.state = 'idle';
      runNext();
      return;
    }
    activeJobs += 1;
    void draw(job.element).catch(() => null).then(blob => {
      activeJobs -= 1;
      finish(job.entry, blob);
      schedule(runNext);
    });
  };

  const enqueue = (entry: ThumbnailEntry, element: CanvasImage['element']): void => {
    entry.state = 'queued';
    queue.push({ entry, element });
    schedule(runNext);
  };

  const request = (entry: ThumbnailEntry, element: CanvasImage['element']): void => {
    if (entry.state !== 'idle' && entry.state !== 'failed') return;
    if (readElementSize(element)) {
      enqueue(entry, element);
      return;
    }
    entry.state = 'waiting';
    element.addEventListener(element instanceof HTMLVideoElement ? 'loadeddata' : 'load', () => enqueue(entry, element), { once: true });
  };

  return {
    read: ({ file }) => entries.get(file)?.url,
    watch: ({ file, element }, listener) => {
      const entry = entryOf(file);
      kept = limit;
      entry.listeners.add(listener);
      if (recent.delete(entry)) recent.add(entry);
      request(entry, element);
      return () => {
        entry.listeners.delete(listener);
        evictUnwatched();
      };
    },
    unusedBytes: () => Array.from(recent).reduce((sum, entry) => sum + (entry.listeners.size ? 0 : entry.bytes ?? 0), 0),
    release: () => {
      kept = 0;
      evictUnwatched();
    },
  };
};

export const nodeThumbnails = createThumbnailCache();
