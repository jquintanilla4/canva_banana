import type { CanvasImage } from '../types';
import { generateWaveformImage, loadAudioFromBlob, revokeAudioObjectUrl } from './audioService';
import { getNaturalSize, loadMediaFromBlob, revokeVideoObjectUrl } from './mediaService';

type ClipElement = HTMLVideoElement | HTMLAudioElement;
type AudioHints = { mozHasAudio?: boolean; audioTracks?: { length?: number }; webkitAudioDecodedByteCount?: number };

const FALLBACK_VIDEO_SIZE = { width: 640, height: 360 } as const;
const WAVEFORM_SIZE = { width: 400, height: 80 } as const;

export const releaseClipElement = (element: ClipElement): void => {
  element.pause();
  if (element instanceof HTMLVideoElement) revokeVideoObjectUrl(element);
  else revokeAudioObjectUrl(element);
};

export const getItemClipElement = ({ element, audioElement }: Pick<CanvasImage, 'element' | 'audioElement'>): ClipElement | undefined => (
  element instanceof HTMLVideoElement ? element : audioElement
);

const buildFromClip = async <Element extends ClipElement>(
  loading: Promise<Element>, build: (element: Element) => CanvasImage | Promise<CanvasImage>, signal: AbortSignal | undefined,
): Promise<CanvasImage> => {
  const element = await loading;
  const release = () => releaseClipElement(element);
  if (signal?.aborted) release();
  signal?.throwIfAborted();
  signal?.addEventListener('abort', release, { once: true });
  try {
    const item = await build(element);
    signal?.throwIfAborted();
    return item;
  } catch (error) {
    if (!signal?.aborted) release();
    throw error;
  } finally {
    signal?.removeEventListener('abort', release);
  }
};

const seemsToHaveAudio = (video: HTMLVideoElement): boolean => {
  const { mozHasAudio, audioTracks, webkitAudioDecodedByteCount } = video as AudioHints;
  return Boolean(mozHasAudio) || (audioTracks?.length ?? 0) > 0 || (webkitAudioDecodedByteCount ?? 0) > 0;
};

const loadVideoElement = async (file: File): Promise<HTMLVideoElement> => {
  const element = await loadMediaFromBlob(file, 'video');
  if (!(element instanceof HTMLVideoElement)) throw new Error('Failed to load video.');
  return element;
};

export const loadCanvasVideo = (file: File, signal?: AbortSignal): Promise<CanvasImage> => buildFromClip(loadVideoElement(file), element => {
  element.pause();
  element.currentTime = 0;
  element.loop = true;
  element.muted = true;
  element.playsInline = true;
  const { naturalWidth, naturalHeight } = getNaturalSize(element);
  return {
    id: crypto.randomUUID(),
    element,
    mediaType: 'video',
    x: 0,
    y: 0,
    width: naturalWidth || FALLBACK_VIDEO_SIZE.width,
    height: naturalHeight || FALLBACK_VIDEO_SIZE.height,
    rotation: 0,
    naturalWidth,
    naturalHeight,
    file,
    isPlaying: false,
    hasAudio: seemsToHaveAudio(element),
    metadata: { source: 'imported' },
  };
}, signal);

const loadWaveform = (source: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('Failed to load waveform image'));
  image.src = source;
});

export const loadCanvasAudio = (file: File, signal?: AbortSignal): Promise<CanvasImage> => buildFromClip(loadAudioFromBlob(file), async audioElement => {
  const { width, height } = WAVEFORM_SIZE;
  const { dataUrl: waveformImageData } = await generateWaveformImage(file, width, height);
  signal?.throwIfAborted();
  return {
    id: crypto.randomUUID(),
    element: await loadWaveform(waveformImageData),
    mediaType: 'audio',
    x: 0,
    y: 0,
    width,
    height,
    rotation: 0,
    naturalWidth: width,
    naturalHeight: height,
    file,
    isPlaying: false,
    hasAudio: true,
    audioElement,
    waveformImageData,
    audioDuration: audioElement.duration,
    currentPlaybackTime: 0,
    metadata: { source: 'imported' },
  };
}, signal);
