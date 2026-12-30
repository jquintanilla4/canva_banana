import { useCallback, useRef, type RefObject } from 'react';
import type { CanvasImage } from '../../../types';
import { getClipElement, seekClip } from '../../../services/mediaPosition';
import { playVideoFromUserGesture } from '../../../services/mediaService';
import { cancelMediaScrub, getMediaScrubTime } from '../render/videoScrub';

type UseMediaPlaybackArgs = {
  images: CanvasImage[];
  onImagesChange: (images: CanvasImage[]) => void;
  onCommit: (overrides: { images: CanvasImage[] }) => void;
  onMediaPlaybackRejected?: (imageId: string) => void;
  onMediaSeek?: (imageId: string, seconds: number) => void;
  audioPlaybackTimesRef: RefObject<Record<string, number>>;
  scheduleDraw: () => void;
};

const nextAttempt = (attempts: RefObject<Record<string, number>>, mediaId: string) => {
  const attempt = (attempts.current[mediaId] ?? 0) + 1;
  attempts.current[mediaId] = attempt;
  return attempt;
};

const startClip = (item: CanvasImage, media: HTMLMediaElement) => (
  media instanceof HTMLVideoElement
    ? playVideoFromUserGesture(media, { keepUnavailablePreview: item.metadata?.generation?.provider === 'volcengine' })
    : media.play()
);

export const useMediaPlayback = ({ images, onImagesChange, onCommit, onMediaPlaybackRejected, onMediaSeek, audioPlaybackTimesRef, scheduleDraw }: UseMediaPlaybackArgs) => {
  const playAttempts = useRef<Record<string, number>>({});
  const seekAttempts = useRef<Record<string, number>>({});

  const setMediaPlaying = useCallback((mediaId: string, playing: boolean): Promise<boolean> => {
    const item = images.find(image => image.id === mediaId);
    const media = item && getClipElement(item);
    if (!item || !media) return Promise.resolve(false);
    if (Boolean(item.isPlaying) === playing) return Promise.resolve(true);
    const attempt = nextAttempt(playAttempts, mediaId);
    media.loop = true;
    if (media instanceof HTMLVideoElement) media.playsInline = true;
    const started = playing ? startClip(item, media).then(() => true, error => {
      console.error(`Failed to play ${item.mediaType}`, error);
      if (playAttempts.current[mediaId] === attempt) onMediaPlaybackRejected?.(mediaId);
      return false;
    }) : Promise.resolve(true);
    if (!playing) media.pause();
    const isAudio = item.mediaType === 'audio';
    const currentAudioTime = isAudio ? getMediaScrubTime(media) ?? media.currentTime : undefined;
    if (isAudio && currentAudioTime !== undefined) audioPlaybackTimesRef.current[mediaId] = currentAudioTime;
    const updated = images.map(image => (
      image.id === mediaId ? { ...image, isPlaying: playing, ...(isAudio ? { currentPlaybackTime: currentAudioTime } : {}) } : image
    ));
    onImagesChange(updated);
    onCommit({ images: updated });
    return started;
  }, [audioPlaybackTimesRef, images, onCommit, onImagesChange, onMediaPlaybackRejected]);

  const commitAudioSeek = useCallback((mediaId: string, seconds: number) => {
    const item = images.find(image => image.id === mediaId);
    if (!item || item.mediaType !== 'audio') return;
    audioPlaybackTimesRef.current[mediaId] = seconds;
    onMediaSeek?.(mediaId, seconds);
    scheduleDraw();
  }, [audioPlaybackTimesRef, images, onMediaSeek, scheduleDraw]);

  const seekMedia = useCallback(async (mediaId: string, seconds: number): Promise<number | null> => {
    const item = images.find(image => image.id === mediaId);
    const media = item && getClipElement(item);
    if (!item || !media) return null;
    cancelMediaScrub(media);
    const attempt = nextAttempt(seekAttempts, mediaId);
    const atSeconds = await seekClip(media, seconds);
    if (seekAttempts.current[mediaId] === attempt && item.mediaType === 'audio') {
      audioPlaybackTimesRef.current[mediaId] = atSeconds;
      onMediaSeek?.(mediaId, atSeconds);
    }
    scheduleDraw();
    return atSeconds;
  }, [audioPlaybackTimesRef, images, onMediaSeek, scheduleDraw]);

  return { setMediaPlaying, seekMedia, commitAudioSeek };
};
