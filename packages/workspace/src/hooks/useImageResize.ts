import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CanvasImage } from '../types';
import type { AppState, CommitOverrides } from './useCanvasHistory';
import { resizeCanvasImage } from '../services/imageOperations';
import { preservesOriginalImage } from '../services/stillImagePolicy';
import type { UiMessage } from '../localization/uiMessage';

type UseImageResizeArgs = {
  images: CanvasImage[];
  selectedImageIds: string[];
  setState: (updater: (prevState: AppState) => AppState) => void;
  // handleCommit may accept overrides from callers that already mutated slices.
  handleCommit: (overrides?: CommitOverrides) => void;
  setToastMessage: (message: UiMessage | null) => void;
  setError: (message: UiMessage | null) => void;
};

type UseImageResizeResult = {
  isOpen: boolean;
  width: string;
  height: string;
  keepAspect: boolean;
  isProcessing: boolean;
  canResize: boolean;
  sourceSizeHint?: UiMessage;
  open: (itemIds?: readonly string[]) => void;
  cancel: () => void;
  setWidth: (value: string) => void;
  setHeight: (value: string) => void;
  setKeepAspect: (value: boolean) => void;
  confirm: () => Promise<void>;
};

export function useImageResize({
  images,
  selectedImageIds,
  setState,
  handleCommit,
  setToastMessage,
  setError,
}: UseImageResizeArgs): UseImageResizeResult {
  const [isOpen, setIsOpen] = useState(false);
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [keepAspect, setKeepAspect] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  const [targetIds, setTargetIds] = useState<readonly string[] | null>(null);
  const imageIds = targetIds ?? selectedImageIds;

  const selectedImages = useMemo(
    () => images.filter(img => imageIds.includes(img.id)),
    [images, imageIds],
  );
  const resizableImages = useMemo(
    () => selectedImages.filter(img => img.mediaType === 'image'),
    [selectedImages],
  );
  const canResize = resizableImages.length > 0 && resizableImages.length === selectedImages.length;
  const aspectRatio = useMemo(() => {
    const reference = resizableImages[0];
    if (!reference || reference.height === 0) {
      return 1;
    }
    return reference.width / reference.height;
  }, [resizableImages]);

  useEffect(() => {
    if (isOpen && !canResize) {
      setIsOpen(false);
      setTargetIds(null);
    }
  }, [canResize, isOpen]);

  useEffect(() => {
    if (!keepAspect || !isOpen) return;
    const parsed = Number.parseInt(width, 10);
    if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isFinite(aspectRatio) || aspectRatio === 0) {
      return;
    }
    const nextHeight = Math.max(1, Math.round(parsed / aspectRatio));
    setHeight(nextHeight.toString());
  }, [aspectRatio, isOpen, keepAspect, width]);

  const showToast = useCallback((message: UiMessage) => {
    setToastMessage(message);
    window.setTimeout(() => setToastMessage(null), 2000);
  }, [setToastMessage]);

  const open = useCallback((itemIds?: readonly string[]) => {
    const wanted = itemIds ?? selectedImageIds;
    const targets = images.filter(img => wanted.includes(img.id));
    const [referenceImage] = targets.filter(img => img.mediaType === 'image');
    if (!referenceImage) {
      setError({ key: 'resize.selectImage' });
      return;
    }
    if (targets.some(img => img.mediaType !== 'image')) {
      setError({ key: 'resize.imagesOnly' });
      return;
    }
    setTargetIds(itemIds ?? null);
    setWidth(Math.round(referenceImage.width).toString());
    setHeight(Math.round(referenceImage.height).toString());
    setIsOpen(true);
  }, [images, selectedImageIds, setError]);

  const close = useCallback(() => {
    setIsOpen(false);
    setTargetIds(null);
  }, []);

  const updateWidth = useCallback((value: string) => {
    setWidth(value);
    if (!keepAspect) return;
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isFinite(aspectRatio) || aspectRatio === 0) {
      return;
    }
    const nextHeight = Math.max(1, Math.round(parsed / aspectRatio));
    setHeight(nextHeight.toString());
  }, [aspectRatio, keepAspect]);

  const updateHeight = useCallback((value: string) => {
    setHeight(value);
    if (!keepAspect) return;
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed <= 0 || !Number.isFinite(aspectRatio) || aspectRatio === 0) {
      return;
    }
    const nextWidth = Math.max(1, Math.round(parsed * aspectRatio));
    setWidth(nextWidth.toString());
  }, [aspectRatio, keepAspect]);

  const confirm = useCallback(async () => {
    const nextWidth = Number.parseInt(width, 10);
    const nextHeight = Number.parseInt(height, 10);
    const hasValidWidth = Number.isFinite(nextWidth) && nextWidth > 0;
    const hasValidHeight = Number.isFinite(nextHeight) && nextHeight > 0;
    if (!hasValidWidth || !hasValidHeight) {
      setError({ key: 'resize.invalidSize' });
      return;
    }
    if (!resizableImages.length) {
      close();
      setError({ key: 'resize.selectImage' });
      return;
    }

    setIsProcessing(true);
    try {
      handleCommit();
      const resized = await Promise.all(resizableImages.map(img => resizeCanvasImage(img, nextWidth, nextHeight)));

      setState(prevState => ({
        ...prevState,
        images: prevState.images.map(img => {
          const updated = resized.find(r => r.id === img.id);
          return updated ?? img;
        }),
      }));

      close();
      showToast({ key: resized.length > 1 ? 'resize.doneMany' : 'resize.doneOne' });
    } catch (err) {
      setError(err instanceof Error ? err.message : { key: 'resize.failed' });
    } finally {
      setIsProcessing(false);
    }
  }, [close, handleCommit, height, resizableImages, setError, setState, showToast, width]);

  return {
    isOpen,
    width,
    height,
    keepAspect,
    isProcessing,
    canResize,
    sourceSizeHint: resizableImages.some(preservesOriginalImage) ? { key: 'resize.originalHint' } : undefined,
    open,
    cancel: close,
    setWidth: updateWidth,
    setHeight: updateHeight,
    setKeepAspect,
    confirm,
  };
}
