import { seekClip } from '../../../services/mediaPosition';

type VideoScrub = {
  source: string;
  target: number | undefined;
  controller: AbortController;
  frame?: HTMLCanvasElement;
};

type VideoScrubOptions = {
  retainFrame?: boolean;
  sameTimeToleranceSeconds?: number;
  onError?: () => void;
};

const MAX_PREVIEW_DIMENSION = 960;
const scrubs = new WeakMap<HTMLVideoElement, VideoScrub>();

const getSource = (video: HTMLVideoElement) => video.currentSrc || video.src;

const getScrub = (video: HTMLVideoElement) => {
  const scrub = scrubs.get(video);
  return scrub?.source === getSource(video) ? scrub : undefined;
};

export const getVideoScrubTime = (video: HTMLVideoElement) => getScrub(video)?.target;

export const getVideoScrubFrame = (video: HTMLVideoElement) => {
  const scrub = getScrub(video);
  return scrub?.target === undefined ? undefined : scrub.frame;
};

const keepDecodedFrame = (video: HTMLVideoElement, scrub: VideoScrub) => {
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

const seekToLatestTarget = async (video: HTMLVideoElement, scrub: VideoScrub, onDraw: () => void, options: VideoScrubOptions) => {
  let failed = false;
  try {
    while (scrub.target !== undefined && getScrub(video) === scrub) {
      const target = scrub.target;
      if (options.retainFrame !== false) keepDecodedFrame(video, scrub);
      await seekClip(video, target, { endMarginSeconds: 0.000001, sameTimeToleranceSeconds: options.sameTimeToleranceSeconds, signal: scrub.controller.signal });
      scrub.controller.signal.throwIfAborted();
      if (scrub.target === target) break;
      onDraw();
    }
  } catch {
    failed = true;
  } finally {
    scrub.target = undefined;
    if (!scrub.controller.signal.aborted) {
      onDraw();
      if (failed) options.onError?.();
    }
  }
};

export const requestVideoScrub = (video: HTMLVideoElement, target: number, onDraw: () => void, options: VideoScrubOptions = {}) => {
  const scrub = getScrub(video) ?? { source: getSource(video), target: undefined, controller: new AbortController() };
  const isSeeking = scrub.target !== undefined;
  scrub.target = target;
  scrubs.set(video, scrub);
  if (!isSeeking) void seekToLatestTarget(video, scrub, onDraw, options);
};

export const cancelVideoScrub = (video: HTMLVideoElement) => {
  const scrub = scrubs.get(video);
  if (!scrub) return;
  scrub.controller.abort();
  scrubs.delete(video);
};
