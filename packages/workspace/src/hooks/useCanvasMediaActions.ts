import { type SvgDownloadFormat, cropCanvasImage, removeImageBackground, type BackgroundPlacement, type BackgroundResult } from '../services/imageOperations';
import { isGifFile, isGifImage } from '../services/gifMedia';
import { confirmRasterCopies, preservesOriginalImage } from '../services/stillImagePolicy';
import { isSvgFile, isSvgImage, normalizeImageFile } from '../services/svgMedia';
import { getWorkspaceSize } from '../services/runtimeConfig';
import { useCallback, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type React from 'react';
import {
  type CanvasImage,
  type CanvasNote,
  type Path,
  type Point,
  Tool,
} from '../types';
import { getItemClipElement, loadCanvasAudio, loadCanvasVideo, releaseClipElement } from '../services/canvasMediaItems';
import { getNaturalSize } from '../services/mediaService';
import {
  CanvasMediaDownloadCancelledError,
  downloadCanvasMediaSelection,
  type CanvasMediaDownloadProgress,
} from '../services/canvasMediaDownloadService';
import { placeImagesAfterCanvasTail } from '../utils/canvasGeometry';
import type { AppState, CommitOverrides } from './useCanvasHistory';
import type { GenerationRunObserver } from './useGeneration';
import type { UiMessage } from '../localization/uiMessage';

type CropModeState = { imageId: string; rect: { x: number; y: number; width: number; height: number; }; };
type TransformModeState = { imageId: string; };

type UseCanvasMediaActionsArgs = {
  requestSvgExportFormat?: () => Promise<SvgDownloadFormat | null>;
  cancelSvgExportFormat?: () => void;
  images: CanvasImage[];
  displayedImages: CanvasImage[];
  hasSingleImageSelected: boolean;
  primaryImageId: string | null;
  selectedImageIds: string[];
  getCanvasDocument: () => { version: number };
  setState: Dispatch<SetStateAction<AppState>>;
  setSelectedImageIds: (ids: string[]) => void;
  setReferenceImageIds: (ids: string[]) => void;
  setTool: (tool: Tool) => void;
  setError: (message: UiMessage | null) => void;
  setToastMessage: Dispatch<SetStateAction<UiMessage | null>>;
  setLiveImages: (images: CanvasImage[] | null) => void;
  // handleCommit can take overrides when a caller already has the next slices computed.
  handleCommit: (overrides?: CommitOverrides) => void;
};

export type PlaceUploads = (state: AppState, added: CanvasImage[]) => AppState;

type UseCanvasMediaActionsResult = {
  cropMode: CropModeState | null;
  transformMode: TransformModeState | null;
  isRemovingBackground: boolean;
  downloadProgress: CanvasMediaDownloadProgress | null;
  handleFilesDrop: (files: ArrayLike<File>, point: Point, place?: PlaceUploads) => Promise<string[]>;
  refuseLink: () => void;
  handleFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleDownload: (itemIds?: readonly string[]) => void;
  downloadItems: (ids: readonly string[]) => Promise<CanvasDownloadOutcome>;
  handleBackgroundRemoval: (imageId?: string) => Promise<void>;
  addWithoutBackground: (imageId: string, observer?: Pick<GenerationRunObserver, 'onPlaced' | 'onError'>) => Promise<void>;
  handleStartCrop: (imageId: string) => void;
  handleCropRectChange: (rect: { x: number; y: number; width: number; height: number; }) => void;
  handleConfirmCrop: () => Promise<void>;
  handleCancelCrop: () => void;
  handleStartTransform: (imageId: string) => void;
  handleExitTransform: () => void;
};

const isImageCanvasMedia = (img: CanvasImage | null | undefined): img is CanvasImage & { element: HTMLImageElement } =>
  !!img && img.mediaType === 'image';

type UploadOutcome = { item: CanvasImage | null; message?: string };

const UPLOAD_OFFSET = 20;
const MAX_LISTED_UPLOADS = 3;

const isSupportedUpload = (file: File): boolean => isSvgFile(file) || isGifFile(file) || /^(image|video|audio)\//.test(file.type);

const readAsDataUrl = (file: File): Promise<string | null> => new Promise(resolve => {
  const reader = new FileReader();
  reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
  reader.onerror = () => resolve(null);
  reader.readAsDataURL(file);
});

const decodeImageFile = async (file: File): Promise<HTMLImageElement | null> => {
  const url = await readAsDataUrl(file);
  if (url === null) return null;
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
};

export type CanvasDownloadOutcome = {
  status: 'done' | 'cancelled' | 'busy';
  downloaded: number;
  skipped: ReadonlyArray<{ id: string; fileName: string; message: string }>;
};

const describeDownload = (requested: number, { downloaded, skipped }: CanvasDownloadOutcome): UiMessage => {
  const values = {
    count: downloaded,
    skipped: skipped.length,
    names: skipped.slice(0, 3).map(item => item.fileName).join(', '),
    more: skipped.length - 3,
  };
  const outcome = requested === 1 ? 'started' : downloaded === 1 ? 'one' : 'many';
  if (skipped.length > 3) return { key: `media.download.${outcome}.skippedMore`, values };
  return skipped.length > 0 ? { key: `media.download.${outcome}.skipped`, values } : { key: `media.download.${outcome}`, values };
};

export function useCanvasMediaActions({
  requestSvgExportFormat, cancelSvgExportFormat,
  images,
  displayedImages,
  hasSingleImageSelected,
  primaryImageId,
  selectedImageIds,
  getCanvasDocument,
  setState,
  setSelectedImageIds,
  setReferenceImageIds,
  setTool,
  setError,
  setToastMessage,
  setLiveImages,
  handleCommit,
}: UseCanvasMediaActionsArgs): UseCanvasMediaActionsResult {
  const [cropMode, setCropMode] = useState<CropModeState | null>(null);
  const [transformMode, setTransformMode] = useState<TransformModeState | null>(null);
  const [isRemovingBackground, setIsRemovingBackground] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<CanvasMediaDownloadProgress | null>(null);
  const backgroundPendingRef = useRef(false);
  const cropPendingRef = useRef(false);
  const isDownloadingRef = useRef(false); // A ref blocks a second click before React commits the busy state.
  const downloadToastIdRef = useRef(0); // Only the latest download may expire its toast.

  const committedImagesRef = useRef(images);
  useLayoutEffect(() => {
    committedImagesRef.current = images;
    cancelSvgExportFormat?.();
  }, [images, cancelSvgExportFormat]);

  const uploadLifetimeRef = useRef<AbortController | null>(null);
  const pendingUploadsRef = useRef(new Set<HTMLVideoElement | HTMLAudioElement>());
  useLayoutEffect(() => {
    const lifetime = new AbortController();
    uploadLifetimeRef.current = lifetime;
    const pendingUploads = pendingUploadsRef.current;
    return () => {
      lifetime.abort();
      pendingUploads.forEach(releaseClipElement);
      pendingUploads.clear();
    };
  }, []);
  useLayoutEffect(() => {
    images.forEach(image => {
      if (image.element instanceof HTMLVideoElement) pendingUploadsRef.current.delete(image.element);
      if (image.audioElement) pendingUploadsRef.current.delete(image.audioElement);
    }); // Canvas history owns URLs only after the upload has reached committed state.
  }, [images]);

  const loadUploadedImage = useCallback(async (source: File): Promise<CanvasImage | null> => {
    const file = await normalizeImageFile(source);
    const element = await decodeImageFile(file);
    if (!element) return null;
    const { naturalWidth, naturalHeight } = getNaturalSize(element);
    const width = element.width || naturalWidth;
    const height = element.height || naturalHeight;
    return {
      id: crypto.randomUUID(), element, mediaType: 'image', x: 0, y: 0, width, height, rotation: 0, naturalWidth, naturalHeight,
      file, isPlaying: false, hasAudio: false, metadata: { source: 'imported' },
    };
  }, []);

  const loadUpload = useCallback(async (file: File, signal: AbortSignal): Promise<UploadOutcome> => {
    const isClip = file.type.startsWith('video/') || file.type.startsWith('audio/');
    try {
      if (!isClip) return { item: await loadUploadedImage(file) };
      const item = await (file.type.startsWith('video/') ? loadCanvasVideo : loadCanvasAudio)(file, signal);
      const element = getItemClipElement(item);
      if (element && signal.aborted) releaseClipElement(element);
      else if (element) pendingUploadsRef.current.add(element);
      return { item };
    } catch (error) {
      if (signal.aborted) return { item: null };
      if (isClip) console.error(`Failed to load ${file.type.startsWith('video/') ? 'video' : 'audio'}:`, error);
      return { item: null, ...(!isClip && error instanceof Error ? { message: error.message } : {}) };
    }
  }, [loadUploadedImage]);

  const reportSkippedUploads = useCallback((files: readonly File[], message?: string) => {
    if (files.length === 0) return;
    if (files.length === 1 && message) {
      setError(message);
      return;
    }
    const names = files.slice(0, MAX_LISTED_UPLOADS).map(({ name }) => name).join(', ');
    const more = files.length - MAX_LISTED_UPLOADS;
    setError(more > 0 ? { key: 'media.upload.skippedMore', values: { names, more } } : { key: 'media.upload.skipped', values: { names } });
  }, [setError]);
  const refuseLink = useCallback(() => setError({ key: 'media.upload.link' }), [setError]);

  const handleFilesDrop = useCallback(async (files: ArrayLike<File>, point: Point, place?: PlaceUploads): Promise<string[]> => {
    const signal = uploadLifetimeRef.current?.signal;
    if (!signal || signal.aborted) return [];
    const { version } = getCanvasDocument();
    const offered = Array.from(files);
    const supported = offered.filter(isSupportedUpload);
    const outcomes = await Promise.all(supported.map(file => loadUpload(file, signal)));
    if (signal.aborted) return [];
    if (getCanvasDocument().version !== version) {
      outcomes.forEach(({ item }) => {
        const element = item && getItemClipElement(item);
        if (!element) return;
        pendingUploadsRef.current.delete(element);
        releaseClipElement(element);
      });
      return [];
    }
    const loaded = new Set(supported.filter((_file, index) => outcomes[index].item));
    reportSkippedUploads(offered.filter(file => !loaded.has(file)), outcomes.find(({ message }) => message)?.message);
    const added = outcomes.flatMap(({ item }, index) => (item ? [{
      ...item, x: point.x - item.width / 2 + index * UPLOAD_OFFSET, y: point.y - item.height / 2 + index * UPLOAD_OFFSET,
    }] : []));
    const last = added.at(-1);
    if (!last) return [];
    setState(previous => (place ? place(previous, added) : { ...previous, images: [...previous.images, ...added], paths: [] }));
    setSelectedImageIds([last.id]);
    setReferenceImageIds([]);
    if (!place) setTool(Tool.SELECTION);
    return added.map(({ id }) => id);
  }, [getCanvasDocument, loadUpload, reportSkippedUploads, setReferenceImageIds, setSelectedImageIds, setState, setTool]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const centerPoint: Point = { x: getWorkspaceSize().width / 2, y: getWorkspaceSize().height / 2 };
      void handleFilesDrop([...files], centerPoint);
    }
    e.target.value = '';
  }, [handleFilesDrop]);

  const downloadItems = useCallback(async (ids: readonly string[]): Promise<CanvasDownloadOutcome> => {
    if (isDownloadingRef.current) return { status: 'busy', downloaded: 0, skipped: [] };
    const imageById = new Map(images.map(image => [image.id, image]));
    const media = ids.flatMap(id => imageById.get(id) ?? []);
    if (media.length === 0) return { status: 'done', downloaded: 0, skipped: [] };
    isDownloadingRef.current = true;
    try {
      const svgFormat = media.some(isSvgImage) && requestSvgExportFormat ? await requestSvgExportFormat() : undefined;
      if (svgFormat === null) return { status: 'cancelled', downloaded: 0, skipped: [] };
      const result = await downloadCanvasMediaSelection(media, setDownloadProgress, { svgFormat });
      return { status: 'done', downloaded: result.downloadedCount, skipped: result.skipped };
    } catch (error) {
      if (error instanceof CanvasMediaDownloadCancelledError) return { status: 'cancelled', downloaded: 0, skipped: [] };
      throw error;
    } finally {
      isDownloadingRef.current = false;
      setDownloadProgress(null);
    }
  }, [images, requestSvgExportFormat]);

  const handleDownload = useCallback(async (itemIds: readonly string[] = selectedImageIds) => {
    const selectedCount = itemIds.filter(id => images.some(image => image.id === id)).length;
    if (selectedCount === 0 || isDownloadingRef.current) return;
    try {
      setError(null);
      const result = await downloadItems(itemIds);
      if (result.status !== 'done') return;
      const toastMessage = describeDownload(selectedCount, result);
      const downloadToastId = ++downloadToastIdRef.current;
      setToastMessage(toastMessage);
      setTimeout(() => {
        if (downloadToastId !== downloadToastIdRef.current) return;
        setToastMessage(currentMessage => currentMessage === toastMessage ? null : currentMessage);
      }, 3000);
    } catch (error) {
      setError(error instanceof Error ? error.message : { key: 'media.downloadNoSource' });
    }
  }, [downloadItems, images, selectedImageIds, setError, setToastMessage]);

  const removeBackgroundOnce = useCallback(async (
    source: CanvasImage, placement: BackgroundPlacement, place: (result: BackgroundResult) => void,
  ): Promise<UiMessage | undefined> => {
    const lifetime = uploadLifetimeRef.current;
    if (backgroundPendingRef.current) return { key: 'media.backgroundBusy' };
    if (!lifetime || lifetime.signal.aborted) return undefined;
    backgroundPendingRef.current = true;
    setIsRemovingBackground(true);
    try {
      const result = await removeImageBackground(source, placement);
      if (!lifetime.signal.aborted) place(result);
      return undefined;
    } catch (error) {
      console.error(error);
      return error instanceof Error ? error.message : { key: 'media.backgroundFailed' };
    } finally {
      backgroundPendingRef.current = false;
      setIsRemovingBackground(false);
    }
  }, []);

  const handleBackgroundRemoval = useCallback(async (imageId?: string) => {
    if (backgroundPendingRef.current) return;
    const targetId = imageId ?? (hasSingleImageSelected ? primaryImageId : null);
    if (!targetId) {
      setError({ key: 'media.backgroundSelect' });
      return;
    }
    const targetImage = displayedImages.find(img => img.id === targetId);
    if (!targetImage || !isImageCanvasMedia(targetImage)) {
      setError({ key: 'media.backgroundImagesOnly' });
      return;
    }
    if (!uploadLifetimeRef.current || uploadLifetimeRef.current.signal.aborted || !confirmRasterCopies([targetImage], 'Remove background')) return;
    handleCommit();
    const isTarget = (image: CanvasImage) => image.id === targetImage.id && image.file === targetImage.file;
    const failure = await removeBackgroundOnce(targetImage, 'replace', ({ image: result, asCopy }) => {
      if (!committedImagesRef.current.some(isTarget)) return;
      if (asCopy) setState(prev => prev.images.some(isTarget) ? { ...prev, images: [...prev.images, result] } : prev);
      else setState(prev => ({ ...prev, images: prev.images.map(image => image.id === targetImage.id ? result : image) }));
      setLiveImages(null);
      setError(null);
      setToastMessage({ key: 'media.backgroundRemoved' });
      setTimeout(() => setToastMessage(null), 2000);
    });
    if (failure) setError(failure);
  }, [displayedImages, handleCommit, hasSingleImageSelected, primaryImageId, removeBackgroundOnce, setError, setLiveImages, setState, setToastMessage]);

  const addWithoutBackground = useCallback(async (imageId: string, observer?: Pick<GenerationRunObserver, 'onPlaced' | 'onError'>) => {
    const source = committedImagesRef.current.find(image => image.id === imageId);
    if (!source) return;
    const failure = await removeBackgroundOnce(source, 'add', ({ image }) => {
      setState(prev => {
        const anchor = prev.images.some(({ id }) => id === source.id) ? { x: image.x, y: image.y } : undefined;
        return { ...prev, images: [...prev.images, ...placeImagesAfterCanvasTail(prev.images, [image], anchor)] };
      });
      observer?.onPlaced?.({ mediaIds: [image.id], mediaType: 'image' });
    });
    if (failure) observer?.onError?.(failure);
  }, [removeBackgroundOnce, setState]);

  const handleStartCrop = useCallback((imageId: string) => {
    const targetImage = displayedImages.find(img => img.id === imageId);
    if (!targetImage) {
      return;
    }
    if (!isImageCanvasMedia(targetImage)) {
      setError('Cropping is only available for images.');
      return;
    }
    if (!isGifImage(targetImage)) handleCommit();
    setTransformMode(null);
    setCropMode({
      imageId,
      rect: { x: 0, y: 0, width: targetImage.width, height: targetImage.height },
    });
    setSelectedImageIds([imageId]);
  }, [displayedImages, handleCommit, setError, setSelectedImageIds]);

  const handleCropRectChange = useCallback((rect: { x: number; y: number; width: number; height: number; }) => {
    setCropMode(prev => (prev ? { ...prev, rect } : prev));
  }, []);

  const handleConfirmCrop = useCallback(async () => {
    if (!cropMode || cropPendingRef.current) return;
    const targetImage = images.find(img => img.id === cropMode.imageId);
    if (!targetImage || !isImageCanvasMedia(targetImage)) {
      setCropMode(null);
      return;
    }

    const lifetime = uploadLifetimeRef.current;
    if (!lifetime || lifetime.signal.aborted) return;
    const retainOriginal = isGifImage(targetImage);
    if (retainOriginal && !confirmRasterCopies([targetImage], 'Crop image')) return;
    if (retainOriginal) handleCommit();
    cropPendingRef.current = true;
    try {
      const cropped = await cropCanvasImage(targetImage, cropMode.rect);
      if (lifetime.signal.aborted || !committedImagesRef.current.some(image => image.id === targetImage.id && image.file === targetImage.file)) return;
      const result = retainOriginal ? { ...cropped, id: crypto.randomUUID(), x: targetImage.x + targetImage.width + 32, y: targetImage.y } : cropped;
      setState(prev => !prev.images.some(image => image.id === targetImage.id && image.file === targetImage.file) ? prev : { ...prev, images: retainOriginal
        ? [...prev.images, result] : prev.images.map(image => image.id === targetImage.id ? result : image) });
      if (!retainOriginal) setSelectedImageIds([targetImage.id]);
      setToastMessage('Cropped image saved');
      setTimeout(() => setToastMessage(null), 2000);
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : 'Failed to crop image.';
      setError(message);
    } finally {
      cropPendingRef.current = false;
      setCropMode(null);
      setLiveImages(null);
    }
  }, [cropMode, images, handleCommit, setError, setLiveImages, setSelectedImageIds, setState, setToastMessage]);

  const handleCancelCrop = useCallback(() => {
    setCropMode(null);
  }, []);

  const handleStartTransform = useCallback((imageId: string) => {
    handleCommit();
    setCropMode(null);
    setTransformMode({ imageId });
    setSelectedImageIds([imageId]);
  }, [handleCommit, setSelectedImageIds]);

  const handleExitTransform = useCallback(() => {
    handleCommit();
    setTransformMode(null);
  }, [handleCommit]);

  return {
    cropMode,
    transformMode,
    isRemovingBackground,
    downloadProgress,
    handleFilesDrop,
    refuseLink,
    handleFileChange,
    handleDownload,
    downloadItems,
    handleBackgroundRemoval,
    addWithoutBackground,
    handleStartCrop,
    handleCropRectChange,
    handleConfirmCrop,
    handleCancelCrop,
    handleStartTransform,
    handleExitTransform,
  };
}
