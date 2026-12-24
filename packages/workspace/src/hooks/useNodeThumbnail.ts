import { useCallback, useSyncExternalStore } from 'react';
import { nodeThumbnails } from '../services/nodeGraph/thumbnailCache';
import type { CanvasImage } from '../types';

const watchNothing = (): void => {};

export const useNodeThumbnail = (item: CanvasImage | undefined): string | undefined => {
  const subscribe = useCallback((listener: () => void) => (item ? nodeThumbnails.watch(item, listener) : watchNothing), [item]);
  return useSyncExternalStore(subscribe, () => (item ? nodeThumbnails.read(item) : undefined));
};
