import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { getClipDuration, getClipElement, loadClipData } from '../services/mediaPosition';
import type { CanvasImage } from '../types';

const LENGTH_EVENTS = ['loadedmetadata', 'durationchange'] as const;

export const useClipLength = (item: CanvasImage | undefined): number | undefined => {
  const media = item ? getClipElement(item) : null;
  const subscribe = useCallback((listener: () => void) => {
    LENGTH_EVENTS.forEach(event => media?.addEventListener(event, listener));
    return () => LENGTH_EVENTS.forEach(event => media?.removeEventListener(event, listener));
  }, [media]);
  const length = useSyncExternalStore(subscribe, () => (item ? getClipDuration(item) : undefined));
  const isUnknown = length === undefined;
  useEffect(() => {
    if (isUnknown && media) loadClipData(media).catch(() => undefined);
  }, [isUnknown, media]);
  return length;
};
