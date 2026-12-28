import { getWorkspaceSignal } from '../workspaceSession';
import { Tool, type Path, type ImageDimensions } from '../../types';
import { englishMessage } from '../../localization/uiMessage';
import { ensureFalClientConfigured } from './client';
import { FalPhaseError } from './errors';
import { getImageElementSourceFile, resolveDirectImageUploadFile } from './imageSourceFile';
import { logFalEvent } from './logging';
import { emitFalPhase } from './phase';
import type { FalPhaseOptions } from './types';
import {
  computeFileUploadFingerprint,
  getFalUploadCache,
  getImageElementCacheKey,
  type UploadProgressSnapshot,
  type UploadStatusSnapshot,
} from './uploadCache';
import { getFalUploadScheduler } from './uploadScheduler';
import { uploadBlobWithFalTransfer } from './uploadTransfer';
import { mapWithConcurrency } from '../../utils/mapWithConcurrency';

export const REFERENCE_UPLOAD_CONCURRENCY = 3;
const COMPRESSED_IMAGE_MIME_TYPES = ['image/webp', 'image/jpeg'] as const;
const MIN_COMPRESSED_IMAGE_QUALITY = 0.02;
const MAX_COMPRESSED_IMAGE_QUALITY = 0.92;
const COMPRESSED_IMAGE_QUALITY_SEARCH_STEPS = 6;
const batchFailureHandlers = new WeakMap<AbortSignal, (error: unknown) => void>();

export interface FalUploadOptions extends FalPhaseOptions {
  label?: string;
  maxBytes?: number;
  maxBytesError?: string;
  cacheObjects?: ReadonlyArray<object | null | undefined>;
  cacheKey?: string | null;
  representation?: string;
}

const formatUploadProgressPercent = (progress?: UploadProgressSnapshot): number | undefined => {
  if (!progress || !Number.isFinite(progress.total) || progress.total <= 0) {
    return undefined;
  }
  const ratio = Math.min(1, Math.max(0, progress.loaded / progress.total));
  return Math.min(99, Math.max(0, Math.round(ratio * 100)));
};

const formatUploadStatusMessage = (label: string, status: UploadStatusSnapshot): string => {
  if (status.kind === 'waiting') {
    return englishMessage('model.status.waitingToUploadMedia', { label });
  }
  if (status.kind === 'retrying') {
    return englishMessage('model.status.retryingUploadMedia', {
      label,
      count: status.attempt,
      total: status.maxAttempts,
    });
  }
  if (status.progress?.partNumber && status.progress.totalParts && status.progress.totalParts > 1) {
    return englishMessage('model.status.uploadingMediaPart', {
      label,
      count: status.progress.partNumber,
      total: status.progress.totalParts,
    });
  }
  return englishMessage('model.status.uploadingMedia', { label });
};

const createPhaseStatusEmitter = (options: FalUploadOptions, label: string) => {
  let lastMessage: string | undefined;
  let lastProgress: number | null | undefined;
  return (status: UploadStatusSnapshot) => {
    const message = formatUploadStatusMessage(label, status);
    const percent = status.kind === 'waiting' ? undefined : formatUploadProgressPercent(status.progress);
    const progress: number | null = percent !== undefined ? percent : null;
    if (message === lastMessage && progress === lastProgress) {
      return;
    }
    lastMessage = message;
    lastProgress = progress;
    emitFalPhase(options, 'fal-storage', {
      phase: 'uploading',
      message,
      progress,
    });
  };
};

const safeNotifyStatus = (
  notifyStatus: (status: UploadStatusSnapshot) => void,
  status: UploadStatusSnapshot,
): void => {
  try {
    notifyStatus(status);
  } catch {
  }
};

export const uploadBlobToFal = async (blob: Blob, options: FalUploadOptions = {}): Promise<string> => {
  options.abortSignal?.throwIfAborted();
  ensureFalClientConfigured();
  if (options.maxBytes !== undefined && blob.size > options.maxBytes) {
    throw new Error(options.maxBytesError ?? `${options.label ?? 'Fal media'} is too large.`);
  }
  const label = options.label ?? 'Fal media';
  const emitStatus = createPhaseStatusEmitter(options, label);
  const scheduler = getFalUploadScheduler();
  const cache = getFalUploadCache();
  const representation = options.representation ?? 'original';
  const sourceObjects: Array<object | null | undefined> = [
    ...(options.cacheObjects ?? []),
    ...(blob instanceof File ? [blob] : []),
  ];
  let fingerprintKey: string | null = options.cacheKey ?? null;
  let deferredFingerprint: Promise<string | null> | undefined;
  if (!fingerprintKey && blob instanceof File) {
    if (cache.hasKeyedEntries()) {
      fingerprintKey = await computeFileUploadFingerprint(blob);
      options.abortSignal?.throwIfAborted();
    } else {
      deferredFingerprint = computeFileUploadFingerprint(blob);
    }
  }

  const onBatchFailure = options.abortSignal ? batchFailureHandlers.get(options.abortSignal) : undefined;

  const executeUpload = async (
    transferSignal: AbortSignal | undefined,
    notifyStatus: (status: UploadStatusSnapshot) => void,
    notifyFailure: (error: unknown) => void,
  ): Promise<string> => {
    const immediateRelease = scheduler.tryAcquireSync(blob.size, transferSignal);
    const release = immediateRelease ?? await scheduler.acquire(blob.size, {
      signal: transferSignal,
      onWait: () => safeNotifyStatus(notifyStatus, { kind: 'waiting' }),
    });
    const startedAt = Date.now();
    try {
      transferSignal?.throwIfAborted();
      safeNotifyStatus(notifyStatus, { kind: 'uploading' });
      logFalEvent('outbound', 'fal-storage', 'Upload started', {
        jobId: options.jobId,
        label,
        bytes: blob.size,
        type: blob.type || undefined,
      });
      const url = await uploadBlobWithFalTransfer(blob, {
        signal: transferSignal,
        onProgress: progress => safeNotifyStatus(notifyStatus, { kind: 'uploading', progress }),
        onRetry: (attempt, maxAttempts, progress) => {
          scheduler.recordTransientFailure();
          logFalEvent('info', 'fal-storage', 'Upload retry scheduled', {
            jobId: options.jobId,
            label,
            bytes: blob.size,
            attempt,
            maxAttempts,
          });
          safeNotifyStatus(notifyStatus, { kind: 'retrying', attempt, maxAttempts, progress });
        },
      });
      transferSignal?.throwIfAborted();
      const durationMs = Date.now() - startedAt;
      scheduler.recordSuccess(blob.size, durationMs);
      logFalEvent('inbound', 'fal-storage', 'Upload finished', {
        jobId: options.jobId,
        label,
        bytes: blob.size,
        durationMs,
      });
      return url;
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      transferSignal?.throwIfAborted();
      logFalEvent('error', 'fal-storage', 'Upload failed', {
        jobId: options.jobId,
        label,
        bytes: blob.size,
        durationMs,
        error: error instanceof Error ? error.message : String(error),
      });
      notifyFailure(new FalPhaseError('uploading', error));
      throw error;
    } finally {
      release();
    }
  };

  try {
    const canDeduplicate = sourceObjects.some(Boolean) || Boolean(fingerprintKey);
    const uploadPromise = canDeduplicate
      ? cache.runDeduplicated(
          {
            signal: options.abortSignal,
            maxBytes: options.maxBytes,
            representation,
            sourceObjects,
            fingerprintKey,
            size: blob.size,
            onStatus: emitStatus,
            onFailure: onBatchFailure,
          },
          ({ signal, emitStatus: broadcastStatus, notifyFailure }) => executeUpload(signal, broadcastStatus, notifyFailure),
        )
      : executeUpload(options.abortSignal, emitStatus, failure => onBatchFailure?.(failure));
    if (deferredFingerprint && blob instanceof File) {
      cache.registerDeferredFingerprint(blob, deferredFingerprint, blob.size, representation);
    }
    const url = await uploadPromise;
    options.abortSignal?.throwIfAborted();
    return url;
  } catch (error) {
    options.abortSignal?.throwIfAborted();
    throw new FalPhaseError('uploading', error);
  }
};

const imageToCanvas = (image: HTMLImageElement): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  const width = image.naturalWidth || image.width || 1;
  const height = image.naturalHeight || image.height || 1;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to create canvas context');
  }
  ctx.drawImage(image, 0, 0, width, height);
  return canvas;
};

const canvasToBlob = (canvas: HTMLCanvasElement, mimeType: string = 'image/png', quality?: number): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error('Failed to convert canvas to Blob.'));
        return;
      }
      resolve(blob);
    }, mimeType, quality);
  });
};

export const canvasToBlobWithinMaxBytes = async (
  canvas: HTMLCanvasElement, maxBytes: number, compressedFormats: readonly string[] = COMPRESSED_IMAGE_MIME_TYPES,
): Promise<Blob> => {
  const pngBlob = await canvasToBlob(canvas);
  if (pngBlob.size <= maxBytes) {
    return pngBlob;
  }

  for (const mimeType of compressedFormats) {
    const highestQualityBlob = await canvasToBlob(canvas, mimeType, MAX_COMPRESSED_IMAGE_QUALITY);
    if (highestQualityBlob.type === mimeType && highestQualityBlob.size <= maxBytes) {
      return highestQualityBlob;
    }
    const lowestQualityBlob = await canvasToBlob(canvas, mimeType, MIN_COMPRESSED_IMAGE_QUALITY);
    if (lowestQualityBlob.type !== mimeType || lowestQualityBlob.size > maxBytes) {
      continue;
    }

    let bestBlob = lowestQualityBlob;
    let lowerQuality = MIN_COMPRESSED_IMAGE_QUALITY;
    let upperQuality = MAX_COMPRESSED_IMAGE_QUALITY;
    for (let step = 0; step < COMPRESSED_IMAGE_QUALITY_SEARCH_STEPS; step += 1) {
      const candidateQuality = (lowerQuality + upperQuality) / 2;
      const candidateBlob = await canvasToBlob(canvas, mimeType, candidateQuality);
      if (candidateBlob.type !== mimeType) {
        break;
      }
      if (candidateBlob.size <= maxBytes) {
        bestBlob = candidateBlob;
        lowerQuality = candidateQuality;
      } else {
        upperQuality = candidateQuality;
      }
    }
    return bestBlob;
  }

  return pngBlob;
};

const uploadCanvasToFal = async (canvas: HTMLCanvasElement, options?: FalUploadOptions): Promise<string> => {
  options = { ...options, abortSignal: options?.abortSignal ?? getWorkspaceSignal() };
  const blob = options?.maxBytes === undefined
    ? await canvasToBlob(canvas)
    : await canvasToBlobWithinMaxBytes(canvas, options.maxBytes);
  return uploadBlobToFal(blob, { ...options, label: options?.label ?? 'image' });
};

const createTransparentPlaceholderUrl = async (options?: FalUploadOptions): Promise<string> => {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to create placeholder image.');
  }
  ctx.clearRect(0, 0, size, size);
  return uploadCanvasToFal(canvas, { ...options, label: options?.label ?? 'placeholder image' });
};

const uploadImageElementToFal = async (image: HTMLImageElement, options?: FalUploadOptions): Promise<string> => {
  const resolvedOptions: FalUploadOptions = { ...options, abortSignal: options?.abortSignal ?? getWorkspaceSignal() };
  resolvedOptions.abortSignal?.throwIfAborted();

  const sourceFile = getImageElementSourceFile(image);
  const imageCacheKey = getImageElementCacheKey(image);
  const cache = getFalUploadCache();
  const rasterRepresentation = resolvedOptions.maxBytes !== undefined
    ? `bounded:${resolvedOptions.maxBytes}`
    : 'raster';

  if (sourceFile) {
    const resolution = await resolveDirectImageUploadFile(image, resolvedOptions.maxBytes);
    resolvedOptions.abortSignal?.throwIfAborted();
    if (resolution.kind === 'direct') {
      const cachedOriginal = cache.lookup([image, resolution.file], imageCacheKey, resolvedOptions.maxBytes, 'original');
      if (cachedOriginal) {
        return cachedOriginal;
      }
      return uploadBlobToFal(resolution.file, {
        ...resolvedOptions,
        label: resolvedOptions.label ?? 'image',
        representation: 'original',
        cacheObjects: [image, resolution.file],
      });
    }
    if (resolution.preferredMimeType && resolvedOptions.maxBytes === undefined) {
      const cachedBaked = cache.lookup([image, sourceFile], imageCacheKey, undefined, 'exif-baked');
      if (cachedBaked) {
        return cachedBaked;
      }
      const canvas = imageToCanvas(image);
      const blob = await canvasToBlob(canvas, resolution.preferredMimeType, resolution.quality);
      return uploadBlobToFal(blob, {
        ...resolvedOptions,
        label: resolvedOptions.label ?? 'image',
        representation: 'exif-baked',
        cacheObjects: [image, sourceFile],
        cacheKey: imageCacheKey ?? undefined,
      });
    }
    const cachedRaster = cache.lookup([image, sourceFile], imageCacheKey, resolvedOptions.maxBytes, rasterRepresentation);
    if (cachedRaster) {
      return cachedRaster;
    }
    const canvas = imageToCanvas(image);
    return uploadCanvasToFal(canvas, {
      ...resolvedOptions,
      label: resolvedOptions.label ?? 'image',
      representation: rasterRepresentation,
      cacheObjects: [image, sourceFile],
      cacheKey: imageCacheKey ?? undefined,
    });
  }

  if (imageCacheKey) {
    const cachedBySrc = cache.lookup([image], imageCacheKey, resolvedOptions.maxBytes, rasterRepresentation);
    if (cachedBySrc) {
      return cachedBySrc;
    }
  }

  const canvas = imageToCanvas(image);
  const cacheObjects = imageCacheKey ? [image] : undefined;
  return uploadCanvasToFal(canvas, {
    ...resolvedOptions,
    label: resolvedOptions.label ?? 'image',
    representation: rasterRepresentation,
    cacheObjects,
    cacheKey: imageCacheKey ?? undefined,
  });
};

export const uploadVideoToFal = async (videoFile: File, options?: FalUploadOptions): Promise<string> => {
  options = { ...options, abortSignal: options?.abortSignal ?? getWorkspaceSignal() };
  return uploadBlobToFal(videoFile, { ...options, label: options?.label ?? 'video' });
};

const drawStrokes = (ctx: CanvasRenderingContext2D, paths: readonly Path[]) => {
  paths.forEach(path => {
    if (path.points.length === 0) return;

    ctx.lineWidth = path.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (path.tool === Tool.ERASE) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = path.color;
    }

    ctx.beginPath();
    path.points.forEach((point, index) => {
      if (index === 0) {
        ctx.moveTo(point.x, point.y);
      } else {
        ctx.lineTo(point.x, point.y);
      }
    });
    ctx.stroke();
  });
};

const buildAnnotationCanvas = (baseImage: HTMLImageElement, paths: Path[], dimensions: ImageDimensions, rendering: 'composite' | 'transparent' = 'composite') => {
  const canvas = document.createElement('canvas');
  const width = rendering === 'transparent' ? baseImage.naturalWidth || baseImage.width || dimensions.width || 1 : dimensions.width || baseImage.naturalWidth || baseImage.width || 1;
  const height = rendering === 'transparent' ? baseImage.naturalHeight || baseImage.height || dimensions.height || 1 : dimensions.height || baseImage.naturalHeight || baseImage.height || 1;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to create annotation canvas context');
  }

  const baseWidth = baseImage.naturalWidth || baseImage.width || width;
  const baseHeight = baseImage.naturalHeight || baseImage.height || height;
  if (rendering === 'transparent') ctx.scale(width / (dimensions.width || width), height / (dimensions.height || height));

  drawStrokes(ctx, paths);

  if (rendering === 'composite') {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(baseImage, 0, 0, baseWidth, baseHeight);
  }
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
};

export const mapUploadsWithConcurrency = async <T, R>(
  items: readonly T[],
  options: FalUploadOptions | undefined,
  mapper: (item: T, index: number, signal: AbortSignal) => Promise<R>,
): Promise<R[]> => {
  const siblingController = new AbortController();
  const baseSignal = options?.abortSignal ?? getWorkspaceSignal();
  const signal = baseSignal
    ? AbortSignal.any([baseSignal, siblingController.signal])
    : siblingController.signal;
  let batchFailure: unknown;
  let hasBatchFailure = false;
  batchFailureHandlers.set(signal, error => {
    if (!hasBatchFailure && !baseSignal?.aborted) {
      hasBatchFailure = true;
      batchFailure = error;
    }
    siblingController.abort();
  });
  try {
    return await mapWithConcurrency(items, REFERENCE_UPLOAD_CONCURRENCY, async (item, index) => {
      signal.throwIfAborted();
      try {
        return await mapper(item, index, signal);
      } catch (error) {
        if (!hasBatchFailure && !baseSignal?.aborted) {
          hasBatchFailure = true;
          batchFailure = error;
        }
        siblingController.abort();
        throw error;
      }
    });
  } catch (error) {
    if (hasBatchFailure && !baseSignal?.aborted) {
      throw batchFailure;
    }
    throw error;
  } finally {
    siblingController.abort();
  }
};

const collectReferenceUploadUrls = async (
  referenceImages: HTMLImageElement[] = [],
  options?: FalUploadOptions,
) => mapUploadsWithConcurrency(referenceImages, options, (img, index, signal) => (
  uploadImageElementToFal(img, {
    ...options,
    abortSignal: signal,
    label: `reference image ${index + 1}`,
  })
));

const hasAnnotationPaths = (tool: Tool, paths: readonly Path[]): boolean =>
  tool === Tool.ANNOTATE && paths.some(path => path.tool !== Tool.ERASE && path.points.length > 0);

interface BinaryMaskOptions {
  polarity: 'white-edit' | 'black-edit';
  clipBox?: { xMin: number; yMin: number; xMax: number; yMax: number };
}

const buildBinaryMaskCanvas = (
  baseImage: HTMLImageElement,
  paths: readonly Path[],
  dimensions: ImageDimensions,
  options: BinaryMaskOptions,
): HTMLCanvasElement => {
  const width = Math.max(1, Math.floor(baseImage.naturalWidth || baseImage.width || dimensions.width || 1));
  const height = Math.max(1, Math.floor(baseImage.naturalHeight || baseImage.height || dimensions.height || 1));
  const strokeCanvas = document.createElement('canvas');
  strokeCanvas.width = width;
  strokeCanvas.height = height;
  const strokeCtx = strokeCanvas.getContext('2d');
  if (!strokeCtx) {
    throw new Error('Unable to create mask canvas context');
  }
  const sourceWidth = dimensions.width || width;
  const sourceHeight = dimensions.height || height;
  const editedHex = options.polarity === 'white-edit' ? '#ffffff' : '#000000';
  const preservedHex = options.polarity === 'white-edit' ? '#000000' : '#ffffff';
  const editedChannel = options.polarity === 'white-edit' ? 255 : 0;
  const preservedChannel = options.polarity === 'white-edit' ? 0 : 255;
  const maskPaths = paths.map(path => (path.tool === Tool.ERASE ? path : { ...path, color: editedHex }));
  strokeCtx.save();
  if (options.clipBox) {
    strokeCtx.beginPath();
    strokeCtx.rect(
      options.clipBox.xMin,
      options.clipBox.yMin,
      options.clipBox.xMax - options.clipBox.xMin,
      options.clipBox.yMax - options.clipBox.yMin,
    );
    strokeCtx.clip();
  }
  strokeCtx.scale(width / sourceWidth, height / sourceHeight);
  drawStrokes(strokeCtx, maskPaths);
  strokeCtx.restore();

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) {
    throw new Error('Unable to create mask canvas context');
  }

  if (
    typeof strokeCtx.getImageData === 'function'
    && typeof maskCtx.createImageData === 'function'
    && typeof maskCtx.putImageData === 'function'
  ) {
    const strokeImageData = strokeCtx.getImageData(0, 0, width, height);
    const maskImageData = maskCtx.createImageData(width, height);
    const sourcePixels = strokeImageData.data;
    const targetPixels = maskImageData.data;
    let editedPixels = 0;
    let preservedPixels = 0;
    for (let index = 0; index < sourcePixels.length; index += 4) {
      const isEdited = sourcePixels[index + 3] > 0;
      const channel = isEdited ? editedChannel : preservedChannel;
      targetPixels[index] = channel;
      targetPixels[index + 1] = channel;
      targetPixels[index + 2] = channel;
      targetPixels[index + 3] = 255;
      if (isEdited) editedPixels += 1;
      else preservedPixels += 1;
    }
    if (editedPixels === 0) {
      throw new Error(englishMessage(
        options.clipBox ? 'model.status.ideogramMaskOutsideBox' : 'model.status.ideogramMaskEmpty',
      ));
    }
    if (preservedPixels === 0) {
      throw new Error(englishMessage('model.status.ideogramMaskFull'));
    }
    maskCtx.putImageData(maskImageData, 0, 0);
    return maskCanvas;
  }

  maskCtx.fillStyle = preservedHex;
  maskCtx.fillRect(0, 0, width, height);
  maskCtx.drawImage(strokeCanvas, 0, 0, width, height);
  return maskCanvas;
};

export {
  imageToCanvas,
  canvasToBlob,
  uploadCanvasToFal,
  createTransparentPlaceholderUrl,
  uploadImageElementToFal,
  buildAnnotationCanvas,
  buildBinaryMaskCanvas,
  hasAnnotationPaths,
  drawStrokes,
  collectReferenceUploadUrls,
};
