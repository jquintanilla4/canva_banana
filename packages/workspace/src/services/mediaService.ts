import { normalizeImageFile, SVG_MIME_TYPE } from './svgMedia';
import { registerImageElementSourceFile } from './imageSourceRegistry';
import { readMp4VideoDimensions } from './mp4VideoDimensions';
import { CanvasMediaType, CanvasImage } from '../types';
import { getImageBounds, getImageRotation } from '../utils/canvasGeometry';

// Utilities for loading media into elements and rasterizing canvas items for API compatibility.
export const isVideoFileType = (fileType: string): boolean =>
  typeof fileType === 'string' && /video\//.test(fileType);

export const isAudioFileType = (fileType: string): boolean =>
  typeof fileType === 'string' && /audio\//.test(fileType);

export const getVideoFileExtension = (fileType: string): string => {
  const normalizedFileType = fileType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  if (normalizedFileType === 'video/quicktime') return 'mov'; // QuickTime is the registered MIME subtype for MOV files.
  return normalizedFileType.startsWith('video/') ? normalizedFileType.slice('video/'.length) || 'mp4' : 'mp4';
};

export const getMediaTypeFromFileType = (fileType: string): CanvasMediaType =>
  isVideoFileType(fileType) ? 'video' : isAudioFileType(fileType) ? 'audio' : 'image';

const VIDEO_OBJECT_URL_KEY = '__videoObjectUrl' as const;
type VideoWithObjectUrl = HTMLVideoElement & { [key in typeof VIDEO_OBJECT_URL_KEY]?: string };
const pendingVideoMetadataLoads = new WeakMap<HTMLVideoElement, Promise<void>>(); // Share one metadata request per video.

const unavailableVideos = new WeakSet<HTMLVideoElement>();

export const isVideoPlaybackUnavailable = (video: HTMLVideoElement): boolean => unavailableVideos.has(video);

export const markVideoPlaybackUnavailable = (video: HTMLVideoElement): void => {
  unavailableVideos.add(video);
};

const hasVideoCodecError = (video: HTMLVideoElement): boolean => video.error?.code === 3 || video.error?.code === 4;

export const loadVolcengineVideoFromBlob = async (
  blob: Blob,
): Promise<{ element: HTMLVideoElement; canPlay: boolean }> => {
  const objectUrl = URL.createObjectURL(blob);
  const video = createLazyVideoFromUrl(objectUrl, 1, 1);
  video.preload = 'auto';
  try {
    const canPlay = await new Promise<boolean>((resolve, reject) => {
      const cleanup = () => {
        video.onloadeddata = null;
        video.onerror = null;
      };
      video.onloadeddata = () => {
        cleanup();
        resolve(true);
      };
      video.onerror = error => {
        cleanup();
        if (hasVideoCodecError(video)) {
          resolve(false);
        } else {
          reject(error);
        }
      };
      video.load();
    });
    if (!canPlay) {
      markVideoPlaybackUnavailable(video);
      const dimensions = await readMp4VideoDimensions(blob);
      video.width = video.videoWidth || dimensions?.width || 1;
      video.height = video.videoHeight || dimensions?.height || 1;
      video.preload = 'none';
    }
    return { element: video, canPlay };
  } catch (error) {
    revokeVideoObjectUrl(video);
    throw error;
  }
};

export const getVideoObjectUrl = (element: HTMLVideoElement): string | undefined =>
  (element as VideoWithObjectUrl)[VIDEO_OBJECT_URL_KEY];

export const revokeVideoObjectUrl = (element: HTMLVideoElement): void => {
  const url = getVideoObjectUrl(element);
  if (!url) {
    return;
  }
  URL.revokeObjectURL(url);
  delete (element as VideoWithObjectUrl)[VIDEO_OBJECT_URL_KEY];
};

export const createLazyVideoFromUrl = (
  objectUrl: string,
  naturalWidth: number,
  naturalHeight: number,
): HTMLVideoElement => {
  const video = document.createElement('video');
  (video as VideoWithObjectUrl)[VIDEO_OBJECT_URL_KEY] = objectUrl;
  video.crossOrigin = 'anonymous'; // Snapshot URLs are cross-origin to the desktop renderer.
  video.loop = true;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'none'; // Defer every video stream until the user starts playback.
  video.width = Number.isFinite(naturalWidth) && naturalWidth > 0 ? naturalWidth : 1; // Preserve intrinsic width before metadata loads.
  video.height = Number.isFinite(naturalHeight) && naturalHeight > 0 ? naturalHeight : 1; // Preserve intrinsic height before metadata loads.
  video.src = objectUrl;
  return video;
};

export const prepareVideoForPlayback = (video: HTMLVideoElement): void => {
  if (!getVideoObjectUrl(video) || video.readyState !== HTMLMediaElement.HAVE_NOTHING || video.preload !== 'none') {
    return;
  }
  video.preload = 'auto'; // A Play action should wake the dormant snapshot stream immediately.
  video.load(); // Detached canvas videos need an explicit first load in some Chromium builds.
};

export const playVideoFromUserGesture = async (
  video: HTMLVideoElement,
  { keepUnavailablePreview = false }: { keepUnavailablePreview?: boolean } = {},
): Promise<void> => {
  if (video.error && getVideoObjectUrl(video)) {
    video.preload = 'auto';
    video.load();
  } else {
    prepareVideoForPlayback(video);
  }
  try {
    await video.play();
    unavailableVideos.delete(video);
  } catch (error) {
    if (keepUnavailablePreview && (hasVideoCodecError(video) || (error instanceof DOMException && error.name === 'NotSupportedError'))) {
      markVideoPlaybackUnavailable(video);
    }
    throw error;
  }
};

export const ensureVideoMetadataLoaded = (video: HTMLVideoElement): Promise<void> => {
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
    return Promise.resolve(); // Existing metadata needs no extra protocol request.
  }
  const existingLoad = pendingVideoMetadataLoads.get(video);
  if (existingLoad) {
    return existingLoad; // Concurrent duration consumers await the same stream.
  }

  const previousPreload = video.preload;
  const metadataLoad = new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('error', handleError);
      video.preload = previousPreload; // Preserve the caller's long-term loading policy.
    };
    const handleLoadedMetadata = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error('Failed to load video metadata.'));
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('error', handleError);
    video.preload = 'metadata'; // Fetch only metadata for a selected legacy snapshot video.
    try {
      if (video.paused) {
        video.load(); // A dormant video needs an explicit metadata request.
      }
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
  const trackedLoad = metadataLoad.finally(() => pendingVideoMetadataLoads.delete(video));
  pendingVideoMetadataLoads.set(video, trackedLoad);
  return trackedLoad;
};

export const getNaturalSize = (element: HTMLImageElement | HTMLVideoElement) => {
  if (element instanceof HTMLVideoElement) {
    const naturalWidth = element.videoWidth || element.width || 1;
    const naturalHeight = element.videoHeight || element.height || 1;
    return { naturalWidth, naturalHeight };
  }

  const naturalWidth = element.naturalWidth || element.width || 1;
  const naturalHeight = element.naturalHeight || element.height || 1;
  return { naturalWidth, naturalHeight };
};

export const loadMediaFromBlob = (
  blob: Blob,
  mediaType: CanvasMediaType = getMediaTypeFromFileType(blob.type),
): Promise<HTMLImageElement | HTMLVideoElement> => {
  const objectUrl = URL.createObjectURL(blob);
  const revokeOnLoad = mediaType !== 'video';
  return loadMediaFromUrl(objectUrl, mediaType, revokeOnLoad).then(element => {
    if (mediaType === 'image' && blob instanceof File) {
      registerImageElementSourceFile(element, blob);
    }
    return element;
  }).catch(error => {
    if (!revokeOnLoad) {
      URL.revokeObjectURL(objectUrl);
    }
    throw error;
  });
};

export const loadMediaFromUrl = (
  objectUrl: string,
  mediaType: CanvasMediaType,
  revokeOnLoad = false,
  videoPreload: HTMLMediaElement['preload'] = 'auto',
): Promise<HTMLImageElement | HTMLVideoElement> => {
  return new Promise((resolve, reject) => {
    if (mediaType === 'video') {
      const video = document.createElement('video');
      (video as VideoWithObjectUrl)[VIDEO_OBJECT_URL_KEY] = objectUrl;
      video.crossOrigin = 'anonymous'; // Desktop snapshot protocol URLs are cross-origin; without this, drawing taints the canvas.
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.preload = videoPreload;
      const clearLoadHandlers = () => {
        video.onloadedmetadata = null;
        video.onloadeddata = null;
        video.onerror = null;
      }; // Release event closures after the one-shot load completes.
      const resolveVideo = () => {
        clearLoadHandlers();
        resolve(video);
      };
      video.onerror = (err) => {
        clearLoadHandlers();
        if (revokeOnLoad) {
          URL.revokeObjectURL(objectUrl);
        }
        reject(err ?? new Error('Failed to load video.'));
      };
      if (videoPreload === 'metadata') {
        video.onloadedmetadata = resolveVideo; // Dimensions are ready without fetching a video frame from a large snapshot.
      } else {
        video.onloadeddata = resolveVideo; // Normal playback callers still wait until the first frame is ready.
      }
      video.src = objectUrl;
      return;
    }

    const cleanup = () => {
      if (revokeOnLoad) {
        URL.revokeObjectURL(objectUrl);
      }
    };
    const img = new Image();
    img.crossOrigin = 'anonymous'; // Desktop snapshot protocol URLs are cross-origin; without this, drawing taints the canvas.
    img.onload = () => {
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      cleanup();
      reject(new Error('Failed to load image.'));
    };
    img.src = objectUrl;
  });
};

export const loadMediaFromDataUrl = (
  dataUrl: string,
  mediaType: CanvasMediaType = getMediaTypeFromFileType(dataUrl),
): Promise<HTMLImageElement | HTMLVideoElement> => {
  return new Promise((resolve, reject) => {
    if (mediaType === 'video') {
      const video = document.createElement('video');
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = dataUrl;
      video.onloadeddata = () => resolve(video);
      video.onerror = (err) => reject(err ?? new Error('Failed to load video.'));
      return;
    }

    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image.'));
    img.src = dataUrl;
  });
};

export const loadImageFromBlob = (blob: Blob) =>
  loadMediaFromBlob(blob, 'image') as Promise<HTMLImageElement>;

export const loadImageFromDataUrl = (dataUrl: string) =>
  loadMediaFromDataUrl(dataUrl, 'image') as Promise<HTMLImageElement>;

export const prepareGeneratedImage = async (
  src: string,
  formatPolicy: 'preserve-original' | 'png',
): Promise<{ image: HTMLImageElement; file: File }> => {
  const sourceComma = src.indexOf(',');
  const sourceHeader = src.slice(0, sourceComma);
  const sourcePayload = src.slice(sourceComma + 1);
  const sourcePrefix = /^data:/i.test(src) && sourceComma > 0
    ? /;base64$/i.test(sourceHeader) ? atob(sourcePayload.slice(0, 512)) : decodeURIComponent(sourcePayload).slice(0, 128)
    : '';
  const hasSvgBytes = /^\s*</.test(sourcePrefix) || /^(?:\xef\xbb\xbf|\xff\xfe|\xfe\xff|<\0|\0<)/.test(sourcePrefix);
  if (/^data:image\/svg\+xml(?:;[^,]*)?,/i.test(src) || hasSvgBytes) {
    const comma = src.indexOf(',');
    const payload = src.slice(comma + 1);
    const bytes = /;base64$/i.test(src.slice(0, comma))
      ? Uint8Array.from(atob(payload), character => character.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(payload));
    const file = await normalizeImageFile(new File([bytes], 'generated.svg', { type: SVG_MIME_TYPE }));
    const svgImage = await loadImageFromDataUrl(src.replace(/^data:[^;,]*/i, 'data:image/svg+xml'));
    registerImageElementSourceFile(svgImage, file);
    return { image: svgImage, file };
  }
  let image = await loadImageFromDataUrl(src);
  const originalMimeType = formatPolicy === 'preserve-original' || /^data:image\/svg\+xml[;,]/i.test(src)
    ? /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml))(?:;[^,]*)?;base64,/i.exec(src)?.[1].toLowerCase()
    : undefined;
  const commaIndex = src.indexOf(',');
  let base64 = commaIndex === -1 ? '' : src.slice(commaIndex + 1);

  if (!originalMimeType && !(src.startsWith('data:image/png;base64,') && base64)) {
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (width <= 0 || height <= 0) {
      throw new Error('Generated image has invalid dimensions.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Unable to prepare generated image.');
    }

    context.drawImage(image, 0, 0, width, height);
    const pngDataUrl = canvas.toDataURL('image/png');
    const pngCommaIndex = pngDataUrl.indexOf(',');
    base64 = pngCommaIndex === -1 ? '' : pngDataUrl.slice(pngCommaIndex + 1);
    if (!base64) {
      throw new Error('Failed to convert generated image to PNG.');
    }
    image = await loadImageFromDataUrl(pngDataUrl);
  }

  const mimeType = originalMimeType ?? 'image/png';
  const file = new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], `generated.${mimeType === 'image/svg+xml' ? 'svg' : mimeType.split('/')[1]}`, { type: mimeType });
  const normalizedFile = await normalizeImageFile(file);
  registerImageElementSourceFile(image, normalizedFile);
  return { image, file: normalizedFile };
};

export const dataUrlToFile = async (dataUrl: string, fileName: string, fileType: string): Promise<File> => {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const type = fileType || blob.type || 'application/octet-stream';
  return new File([blob], fileName, { type });
};

export const fileToDataUrl = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) {
        reject(new Error('Failed to read file.'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => {
      reject(new Error('Failed to read file.'));
    };
    reader.readAsDataURL(file);
  });
};

export const rasterizeImages = (imagesToCompose: CanvasImage[]): Promise<{
  element: HTMLImageElement;
  mediaType: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  file: File;
  isPlaying: false;
  hasAudio: false;
}> => {
  return new Promise((resolve, reject) => {
    if (imagesToCompose.length === 0) {
      return reject(new Error('No images to rasterize.'));
    }

    const boundsList = imagesToCompose.map(getImageBounds);
    const minX = Math.min(...boundsList.map(b => b.minX));
    const minY = Math.min(...boundsList.map(b => b.minY));
    const maxX = Math.max(...boundsList.map(b => b.maxX));
    const maxY = Math.max(...boundsList.map(b => b.maxY));

    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      return reject(new Error('Could not create canvas context for rasterization.'));
    }

    imagesToCompose.forEach(img => {
      const rotation = getImageRotation(img);
      const centerX = img.x + img.width / 2;
      const centerY = img.y + img.height / 2;
      // Draw each image in its own rotated context so composite respects transforms.
      ctx.save();
      ctx.translate(centerX - minX, centerY - minY);
      ctx.rotate(rotation);
      ctx.drawImage(img.element, -img.width / 2, -img.height / 2, img.width, img.height);
      ctx.restore();
    });

    const newImg = new Image();
    newImg.onload = async () => {
      try {
        const blob = await (await fetch(newImg.src)).blob();
        const newFile = new File([blob], 'composite.png', { type: 'image/png' });
        registerImageElementSourceFile(newImg, newFile);
        const naturalWidth = newImg.naturalWidth || newImg.width || width;
        const naturalHeight = newImg.naturalHeight || newImg.height || height;
        const displayWidth = newImg.width || naturalWidth;
        const displayHeight = newImg.height || naturalHeight;
        resolve({
          element: newImg,
          mediaType: 'image',
          x: minX,
          y: minY,
          width: displayWidth,
          height: displayHeight,
          naturalWidth,
          naturalHeight,
          file: newFile,
          isPlaying: false,
          hasAudio: false,
        });
      } catch (e) {
        reject(e);
      }
    };
    newImg.onerror = (err) => reject(err);
    newImg.src = canvas.toDataURL('image/png');
  });
};
