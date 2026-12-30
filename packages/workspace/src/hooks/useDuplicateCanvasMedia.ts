import { useCallback, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { CanvasImage } from '../types';
import { loadAudioFromBlob, loadAudioFromUrl, revokeAudioObjectUrl } from '../services/audioService';
import { createLazyVideoFromUrl, isVideoPlaybackUnavailable, loadMediaFromBlob, loadMediaFromUrl, markVideoPlaybackUnavailable, revokeVideoObjectUrl } from '../services/mediaService';
import { ensureRealSnapshotFile, getSnapshotMediaObjectUrl } from '../services/snapshotService';
import { registerImageElementSourceFile } from '../services/imageSourceRegistry';
import { recordCopies } from '../services/nodeGraph/graphEdits';
import type { AppState } from './useCanvasHistory';

const DUPLICATE_GAP = 20;

type DuplicateArgs = {
  displayedImages: CanvasImage[];
  setState: Dispatch<SetStateAction<AppState>>;
  setSelectedImageIds: (ids: string[]) => void;
  setReferenceImageIds: (ids: string[]) => void;
  setVideoLastFrameImageId: (id: string | null) => void;
};

export function useDuplicateCanvasMedia({
  displayedImages,
  setState,
  setSelectedImageIds,
  setReferenceImageIds,
  setVideoLastFrameImageId,
}: DuplicateArgs) {
  const lifetimeRef = useRef<AbortController | null>(null);
  const pendingMediaRef = useRef(new Set<HTMLVideoElement | HTMLAudioElement>());
  useLayoutEffect(() => {
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    const pendingMedia = pendingMediaRef.current;
    return () => {
      lifetime.abort();
      pendingMedia.forEach(element => {
        element.pause();
        if (element instanceof HTMLVideoElement) revokeVideoObjectUrl(element);
        else revokeAudioObjectUrl(element);
      });
      pendingMedia.clear();
    };
  }, []);
  useLayoutEffect(() => {
    displayedImages.forEach(image => {
      if (image.element instanceof HTMLVideoElement) pendingMediaRef.current.delete(image.element);
      if (image.audioElement) pendingMediaRef.current.delete(image.audioElement);
    });
  }, [displayedImages]);

  const focusSelection = useCallback((next: { imageId?: string | null }) => {
    const { imageId = null } = next;
    setSelectedImageIds(imageId ? [imageId] : []);
    setReferenceImageIds([]);
    setVideoLastFrameImageId(null);
  }, [setReferenceImageIds, setSelectedImageIds, setVideoLastFrameImageId]);

  const buildDuplicate = useCallback(async (sourceImage: CanvasImage, signal: AbortSignal): Promise<Partial<CanvasImage> | null> => {
    const snapshotObjectUrl = getSnapshotMediaObjectUrl(sourceImage.file);
    if (sourceImage.mediaType === 'audio') {
      let waveformElement = sourceImage.element;
      if (sourceImage.waveformImageData) {
        const waveformImg = new Image();
        await new Promise<void>((resolve, reject) => {
          waveformImg.onload = () => resolve();
          waveformImg.onerror = () => reject(new Error('Failed to load waveform image.'));
          waveformImg.src = sourceImage.waveformImageData;
        });
        waveformElement = waveformImg;
      }

      if (signal.aborted) return null;
      const duplicateFile = snapshotObjectUrl ? sourceImage.file : await ensureRealSnapshotFile(sourceImage.file);
      if (signal.aborted) return null;
      const audioElement = snapshotObjectUrl
        ? await loadAudioFromUrl(snapshotObjectUrl)
        : await loadAudioFromBlob(duplicateFile);
      if (signal.aborted) {
        audioElement.pause();
        if (!snapshotObjectUrl) revokeAudioObjectUrl(audioElement);
        return null;
      }
      if (!snapshotObjectUrl) pendingMediaRef.current.add(audioElement);
      return { element: waveformElement, audioElement, isPlaying: false, currentPlaybackTime: 0, file: duplicateFile };
    }

    const mediaType = sourceImage.mediaType === 'video' ? 'video' : 'image';
    const realFile = snapshotObjectUrl ? sourceImage.file : await ensureRealSnapshotFile(sourceImage.file);
    if (signal.aborted) return null;
    if (mediaType === 'video' && sourceImage.element instanceof HTMLVideoElement && isVideoPlaybackUnavailable(sourceImage.element)) {
      const element = createLazyVideoFromUrl(snapshotObjectUrl ?? URL.createObjectURL(realFile), sourceImage.naturalWidth, sourceImage.naturalHeight);
      markVideoPlaybackUnavailable(element);
      if (!snapshotObjectUrl) pendingMediaRef.current.add(element);
      return { element, isPlaying: false, currentPlaybackTime: 0, file: realFile };
    }
    const element = snapshotObjectUrl
      ? await loadMediaFromUrl(snapshotObjectUrl, mediaType)
      : await loadMediaFromBlob(realFile, mediaType);
    if (mediaType === 'image') {
      registerImageElementSourceFile(element, realFile);
    }
    if (element instanceof HTMLVideoElement) {
      element.currentTime = 0;
      element.pause();
      if (signal.aborted) {
        if (!snapshotObjectUrl) revokeVideoObjectUrl(element);
        return null;
      }
      if (!snapshotObjectUrl) pendingMediaRef.current.add(element);
      element.loop = true;
      element.muted = true;
      element.playsInline = true;
    }
    return { element, isPlaying: false, file: realFile };
  }, []);

  const duplicateImage = useCallback((imageId: string) => {
    const lifetime = lifetimeRef.current;
    if (!lifetime || lifetime.signal.aborted) return;
    const sourceImage = displayedImages.find(img => img.id === imageId);
    if (!sourceImage) {
      return;
    }
    void (async () => {
      try {
        const overrides = await buildDuplicate(sourceImage, lifetime.signal);
        if (!overrides || lifetime.signal.aborted) return;
        const duplicatedImage: CanvasImage = { ...sourceImage, ...overrides, id: crypto.randomUUID(), isCopy: true, y: sourceImage.y + sourceImage.height + DUPLICATE_GAP };
        setState(prev => ({
          ...prev,
          images: [...prev.images, duplicatedImage],
          nodeGraph: recordCopies(prev.nodeGraph, new Map([[imageId, [duplicatedImage.id]]])),
        }));
        focusSelection({ imageId: duplicatedImage.id });
      } catch (err) {
        console.error('Failed to duplicate media:', err);
      }
    })();
  }, [buildDuplicate, displayedImages, focusSelection, setState]);

  const duplicateImages = useCallback(async (imageIds: readonly string[]): Promise<Array<CanvasImage | null>> => {
    const lifetime = lifetimeRef.current;
    if (!lifetime || lifetime.signal.aborted) return imageIds.map(() => null);
    return Promise.all(imageIds.map(async id => {
      const sourceImage = displayedImages.find(image => image.id === id);
      if (!sourceImage) return null;
      try {
        const overrides = await buildDuplicate(sourceImage, lifetime.signal);
        return overrides ? { ...sourceImage, ...overrides, id: crypto.randomUUID(), isCopy: true, y: sourceImage.y + sourceImage.height + DUPLICATE_GAP } : null;
      } catch {
        return null;
      }
    }));
  }, [buildDuplicate, displayedImages]);

  return { duplicateImage, duplicateImages };
}
