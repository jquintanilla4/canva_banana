import type { CanvasImage } from '../types';
import { findNonOverlappingPlacement, getImageBounds } from '../utils/canvasGeometry';
import { getNaturalSize, loadImageFromBlob } from './mediaService';
import { seekClip } from './mediaPosition';

export type FramePosition = 'current' | 'first' | 'last' | number;

const FRAME_GAP = 20;

const openFrameSource = (video: HTMLVideoElement): HTMLVideoElement => {
  const source = document.createElement('video');
  source.crossOrigin = video.crossOrigin;
  source.muted = true;
  source.playsInline = true;
  source.preload = 'auto';
  source.src = video.currentSrc || video.src;
  return source;
};

const closeFrameSource = (source: HTMLVideoElement) => {
  source.removeAttribute('src');
  source.load();
};

const toSeconds = (position: FramePosition, video: HTMLVideoElement) => {
  if (position === 'current') return video.currentTime;
  if (position === 'first') return 0;
  return position === 'last' ? Infinity : position;
};

const drawFrame = async (video: HTMLVideoElement): Promise<File> => {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');
  if (!context || canvas.width === 0 || canvas.height === 0) throw new Error('Failed to capture frame.');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to capture frame.');
  return new File([blob], `video-frame-${Date.now()}.png`, { type: 'image/png' });
};

const hasShownFrame = (video: HTMLVideoElement) => (
  !video.seeking
  && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
  && (video.currentTime > 0 || video.played.length > 0)
);

const readFrame = async (video: HTMLVideoElement, position: FramePosition) => {
  if (position === 'current' && hasShownFrame(video)) {
    return { atSeconds: video.currentTime, file: await drawFrame(video) };
  }
  const source = openFrameSource(video);
  try {
    const atSeconds = await seekClip(source, toSeconds(position, video));
    return { atSeconds, file: await drawFrame(source) };
  } finally {
    closeFrameSource(source);
  }
};

export const placeFrameBeside = (frame: CanvasImage, video: CanvasImage, images: readonly CanvasImage[]): CanvasImage => {
  const { maxX, minY } = getImageBounds(video);
  return { ...frame, ...findNonOverlappingPlacement(images, frame.width, frame.height, maxX + FRAME_GAP, minY) };
};

export const captureVideoFrame = async (video: CanvasImage, position: FramePosition): Promise<{ frame: CanvasImage; atSeconds: number }> => {
  if (!(video.element instanceof HTMLVideoElement)) throw new Error('Only a video has frames to capture.');
  const { atSeconds, file } = await readFrame(video.element, position);
  const element = await loadImageFromBlob(file);
  return {
    atSeconds,
    frame: {
      id: crypto.randomUUID(),
      element,
      mediaType: 'image',
      x: video.x,
      y: video.y,
      width: video.width,
      height: video.height,
      rotation: 0,
      ...getNaturalSize(element),
      file,
      isPlaying: false,
      hasAudio: false,
      metadata: {
        source: 'derived',
        videoFrame: { sourceVideoId: video.id, time: atSeconds },
        prompt: video.metadata?.prompt,
        generation: video.metadata?.generation,
      },
    },
  };
};
