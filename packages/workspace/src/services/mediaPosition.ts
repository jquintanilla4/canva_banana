import type { CanvasImage } from '../types';

const MEDIA_WAIT_MS = 15_000;
const END_MARGIN_SECONDS = 0.01;
const SAME_TIME_SECONDS = 0.001;

export type ClipItem = Pick<CanvasImage, 'mediaType'> & Partial<Pick<CanvasImage, 'element' | 'audioElement' | 'audioDuration' | 'videoDuration'>>;

export const getClipElement = (item: ClipItem): HTMLMediaElement | null => {
  if (item.mediaType === 'audio') return item.audioElement ?? null;
  return item.mediaType === 'video' && item.element instanceof HTMLVideoElement ? item.element : null;
};

export const getClipDuration = (item: ClipItem): number | undefined => {
  const played = getClipElement(item)?.duration;
  return [played, item.audioDuration, item.videoDuration].find((duration): duration is number => (
    duration !== undefined && Number.isFinite(duration) && duration > 0
  ));
};

const waitForMediaEvent = (media: HTMLMediaElement, event: 'loadeddata' | 'seeked', start: () => void, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const finish = (settle: () => void) => {
    clearTimeout(timer);
    media.removeEventListener(event, handleEvent);
    media.removeEventListener('error', handleError);
    signal?.removeEventListener('abort', handleAbort);
    settle();
  };
  const handleEvent = () => finish(resolve);
  const handleError = () => finish(() => reject(new Error('This clip could not be loaded.')));
  const handleAbort = () => finish(() => reject(signal?.reason));
  const timer = setTimeout(() => finish(() => reject(new Error('This clip took too long to load.'))), MEDIA_WAIT_MS);
  media.addEventListener(event, handleEvent);
  media.addEventListener('error', handleError);
  signal?.addEventListener('abort', handleAbort, { once: true });
  if (signal?.aborted) {
    handleAbort();
    return;
  }
  try {
    start();
  } catch (error) {
    finish(() => reject(error));
  }
});

export const loadClipData = async (media: HTMLMediaElement, signal?: AbortSignal): Promise<void> => {
  signal?.throwIfAborted();
  if (media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return;
  await waitForMediaEvent(media, 'loadeddata', () => {
    media.preload = 'auto';
    if (media.readyState === HTMLMediaElement.HAVE_NOTHING && media.paused) media.load();
  }, signal);
};

export const seekClip = async (
  media: HTMLMediaElement,
  seconds: number,
  { endMarginSeconds = END_MARGIN_SECONDS, sameTimeToleranceSeconds = SAME_TIME_SECONDS, signal }: { endMarginSeconds?: number; sameTimeToleranceSeconds?: number; signal?: AbortSignal } = {},
): Promise<number> => {
  await loadClipData(media, signal);
  signal?.throwIfAborted();
  const end = Number.isFinite(media.duration) ? Math.max(0, media.duration - endMarginSeconds) : Infinity;
  const target = Math.min(Math.max(0, seconds), end);
  if (!Number.isFinite(target)) throw new Error('The length of this clip is unknown, so it has no known last frame. Use a time instead.');
  if (!media.seeking && Math.abs(media.currentTime - target) < sameTimeToleranceSeconds) return media.currentTime;
  await waitForMediaEvent(media, 'seeked', () => { media.currentTime = target; }, signal);
  return media.currentTime;
};
