import { seekClip } from '../../../services/mediaPosition';

type MediaScrub = {
  source: string;
  target: number | undefined;
  controller: AbortController;
  frame?: HTMLCanvasElement;
  onDraw: () => void;
  onSettled?: (time: number) => void;
  onError?: () => void;
};

type MediaScrubOptions = {
  retainFrame?: boolean;
  sameTimeToleranceSeconds?: number;
  onSettled?: (time: number) => void;
  onError?: () => void;
};

const MAX_PREVIEW_DIMENSION = 960;
const scrubs = new WeakMap<HTMLMediaElement, MediaScrub>();

const getSource = (media: HTMLMediaElement) => media.currentSrc || media.src;

const getScrub = (media: HTMLMediaElement) => {
  const scrub = scrubs.get(media);
  return scrub?.source === getSource(media) ? scrub : undefined;
};

export const getMediaScrubTime = (media: HTMLMediaElement) => getScrub(media)?.target;

export const getVideoScrubTime = (video: HTMLMediaElement) => getMediaScrubTime(video);

export const getVideoScrubFrame = (video: HTMLVideoElement) => {
  const scrub = getScrub(video);
  return scrub?.target === undefined ? undefined : scrub.frame;
};

const keepDecodedFrame = (video: HTMLVideoElement, scrub: MediaScrub) => {
  if (video.seeking || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) return;
  const frame = scrub.frame ?? document.createElement('canvas');
  const scale = Math.min(1, MAX_PREVIEW_DIMENSION / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  if (frame.width !== width || frame.height !== height) {
    frame.width = width;
    frame.height = height;
  }
  const context = frame.getContext('2d');
  if (!context) return;
  context.drawImage(video, 0, 0, width, height);
  scrub.frame = frame;
};

const seekToLatestTarget = async (media: HTMLMediaElement, scrub: MediaScrub, options: MediaScrubOptions) => {
  let failed = false;
  let settledTime: number | undefined;
  try {
    while (scrub.target !== undefined && getScrub(media) === scrub) {
      const target = scrub.target;
      if (media instanceof HTMLVideoElement && options.retainFrame !== false) keepDecodedFrame(media, scrub);
      settledTime = await seekClip(media, target, {
        endMarginSeconds: 0.000001,
        sameTimeToleranceSeconds: options.sameTimeToleranceSeconds,
        signal: scrub.controller.signal,
      });
      scrub.controller.signal.throwIfAborted();
      if (scrub.target === target) break;
      scrub.onDraw();
    }
  } catch {
    failed = true;
  } finally {
    scrub.target = undefined;
    if (getScrub(media) === scrub && !scrub.controller.signal.aborted) {
      if (!failed && settledTime !== undefined) scrub.onSettled?.(settledTime);
      scrub.onDraw();
      if (failed) scrub.onError?.();
    }
  }
};

export const requestMediaScrub = (media: HTMLMediaElement, target: number, onDraw: () => void, options: MediaScrubOptions = {}) => {
  const scrub = getScrub(media) ?? { source: getSource(media), target: undefined, controller: new AbortController(), onDraw };
  const isSeeking = scrub.target !== undefined;
  scrub.target = target;
  scrub.onDraw = onDraw;
  scrub.onSettled = options.onSettled;
  scrub.onError = options.onError;
  scrubs.set(media, scrub);
  if (!isSeeking) void seekToLatestTarget(media, scrub, options);
};

export const requestVideoScrub = (video: HTMLMediaElement, target: number, onDraw: () => void, options: MediaScrubOptions = {}) => {
  requestMediaScrub(video, target, onDraw, options);
};

export const cancelMediaScrub = (media: HTMLMediaElement) => {
  const scrub = scrubs.get(media);
  if (!scrub) return;
  scrub.controller.abort();
  scrubs.delete(media);
};

export const cancelVideoScrub = (video: HTMLMediaElement) => {
  cancelMediaScrub(video);
};
