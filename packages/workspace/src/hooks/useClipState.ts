import { useCallback, useSyncExternalStore } from 'react';

const STATE_EVENTS = ['play', 'pause', 'ended', 'seeked', 'loadeddata', 'emptied'] as const;

export type ClipState = 'resting' | 'playing' | 'paused';

const readClipState = (media: HTMLMediaElement | null): ClipState => {
  if (!media) return 'resting';
  if (!media.paused) return 'playing';
  return media.currentTime > 0 && media.readyState > 0 ? 'paused' : 'resting';
};

export const useClipState = (media: HTMLMediaElement | null): ClipState => {
  const subscribe = useCallback((listener: () => void) => {
    STATE_EVENTS.forEach(event => media?.addEventListener(event, listener));
    return () => STATE_EVENTS.forEach(event => media?.removeEventListener(event, listener));
  }, [media]);
  return useSyncExternalStore(subscribe, () => readClipState(media));
};
