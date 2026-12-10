import type { CanvasImage } from '../types';

const MEDIA_WAIT_MS = 15_000;
const END_MARGIN_SECONDS = 0.01;
const SAME_TIME_SECONDS = 0.001;

export const getClipElement = (item: CanvasImage): HTMLMediaElement | null => {
  if (item.mediaType === 'audio') return item.audioElement ?? null;
  return item.mediaType === 'video' && item.element instanceof HTMLVideoElement ? item.element : null;
};

export const getClipDuration = (item: CanvasImage): number | undefined => {
  const played = getClipElement(item)?.duration;
  return [played, item.audioDuration, item.videoDuration].find((duration): duration is number => (
    duration !== undefined && Number.isFinite(duration) && duration > 0
  ));
};

const waitForMediaEvent = (media: HTMLMediaElement, event: 'loadeddata' | 'seeked') => new Promise<void>((resolve, reject) => {
  const finish = (settle: () => void) => {
    clearTimeout(timer);
    media.removeEventListener(event, handleEvent);
    media.removeEventListener('error', handleError);
    settle();
  };
  const handleEvent = () => finish(resolve);
  const handleError = () => finish(() => reject(new Error('This clip could not be loaded.')));
  const timer = setTimeout(() => finish(() => reject(new Error('This clip took too long to load.'))), MEDIA_WAIT_MS);
  media.addEventListener(event, handleEvent);
  media.addEventListener('error', handleError);
});

export const loadClipData = async (media: HTMLMediaElement): Promise<void> => {
  if (media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const loaded = waitForMediaEvent(media, 'loadeddata');
  media.preload = 'auto';
  if (media.readyState === HTMLMediaElement.HAVE_NOTHING && media.paused) media.load();
  await loaded;
};

export const seekClip = async (media: HTMLMediaElement, seconds: number): Promise<number> => {
  await loadClipData(media);
  const end = Number.isFinite(media.duration) ? Math.max(0, media.duration - END_MARGIN_SECONDS) : Infinity;
  const target = Math.min(Math.max(0, seconds), end);
  if (!Number.isFinite(target)) throw new Error('The length of this clip is unknown, so it has no known last frame. Use a time instead.');
  if (!media.seeking && Math.abs(media.currentTime - target) < SAME_TIME_SECONDS) return media.currentTime;
  const settled = waitForMediaEvent(media, 'seeked');
  media.currentTime = target;
  await settled;
  return media.currentTime;
};
