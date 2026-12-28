import { englishMessage, renderUiMessage } from '../../localization/uiMessage';
import { Tool, type ImageDimensions, type Path } from '../../types';
import {
  NANO_BANANA_3_MAX_INPUT_IMAGES,
  NANO_BANANA_3_MAX_VIDEO_BYTES,
  validateNanoBanana3Svg,
  validateNanoBanana3Upsample,
  type NanoBanana3AnnotationMode,
} from '../nanoBanana3Config';
import type { NanoBanana3RunSettings } from '../nanoBanana3RunSettings';
import { SVG_MIME_TYPE } from '../svgMedia';
import { getWorkspaceSignal } from '../workspaceSession';
import { ensureFalClientConfigured } from './client';
import {
  buildAnnotationCanvas,
  buildBinaryMaskCanvas,
  collectReferenceUploadUrls,
  hasAnnotationPaths,
  mapUploadsWithConcurrency,
  uploadCanvasToFal,
  uploadImageElementToFal,
  uploadVideoToFal,
} from './media';
import { emitFalPhase } from './phase';
import { subscribeFalImage } from './queue';
import { extractInlineData, normalizeFalImageMetadata, runFalDownloadStep, type FalImageFile } from './responses';
import type { FalImageGenerationResult, FalPhaseOptions, FalQueueUpdate } from './types';

export interface RunNanoBanana3Params {
  prompt: string;
  settings: NanoBanana3RunSettings;
  primaryImage?: HTMLImageElement;
  imageDimensions?: ImageDimensions;
  tool?: Tool;
  paths?: readonly Path[];
  referenceImages?: HTMLImageElement[];
  upsampleImages?: HTMLImageElement[];
  sourceVideoFile?: File;
}

export interface RunNanoBanana3Options extends FalPhaseOptions {
  onQueueUpdate?: (update: FalQueueUpdate) => void;
}

export const hasNanoBanana3MaskPaths = (
  tool: Tool,
  paths: readonly Path[],
  annotationMode: NanoBanana3AnnotationMode,
): boolean => annotationMode === 'mask' && hasAnnotationPaths(tool, paths);

export const buildNanoBanana3MaskCanvas = (
  baseImage: HTMLImageElement,
  paths: readonly Path[],
  dimensions: ImageDimensions,
): HTMLCanvasElement => buildBinaryMaskCanvas(baseImage, paths, dimensions, { polarity: 'white-edit' });

export interface NanoBanana3UploadedMedia {
  baseImageUrl?: string;
  imageUrls?: string[];
  maskUrl?: string;
  markedImageUrl?: string;
  videoUrl?: string;
}

export const serializeNanoBanana3Request = (
  prompt: string,
  settings: NanoBanana3RunSettings,
  media: NanoBanana3UploadedMedia = {},
): Record<string, unknown> => {
  const seedField = settings.seed !== undefined ? { seed: settings.seed } : {};

  switch (settings.route) {
    case 'text':
      return {
        prompt,
        aspect_ratio: settings.aspectRatio,
        resolution: settings.resolution,
        thinking_level: settings.thinkingLevel,
        background: settings.background,
        output_format: settings.outputFormat,
        enable_web_search: settings.webSearch,
        enable_image_search: settings.imageSearch,
        ...(settings.systemPrompt ? { system_prompt: settings.systemPrompt } : {}),
        ...(settings.numImages !== undefined ? { num_images: settings.numImages } : {}),
        ...seedField,
        sync_mode: false,
      };
    case 'edit':
      if (!media.imageUrls || media.imageUrls.length === 0) {
        throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
      }
      return {
        prompt,
        image_urls: media.imageUrls,
        ...(media.maskUrl ? { mask_url: media.maskUrl } : {}),
        aspect_ratio: settings.aspectRatio,
        resolution: settings.resolution,
        thinking_level: settings.thinkingLevel,
        background: settings.background,
        output_format: settings.outputFormat,
        enable_web_search: settings.webSearch,
        enable_image_search: settings.imageSearch,
        ...(settings.systemPrompt ? { system_prompt: settings.systemPrompt } : {}),
        ...(settings.numImages !== undefined ? { num_images: settings.numImages } : {}),
        ...seedField,
        sync_mode: false,
      };
    case 'videoToImage': {
      const videoUrl = media.videoUrl ?? settings.videoUrl;
      if (!videoUrl) {
        throw new Error(englishMessage('model.status.nb3InvalidVideoUrl'));
      }
      return {
        prompt,
        video_url: videoUrl,
        ...(media.imageUrls && media.imageUrls.length > 0 ? { image_urls: media.imageUrls } : {}),
        aspect_ratio: settings.aspectRatio,
        resolution: settings.resolution,
        thinking_level: settings.thinkingLevel,
        output_format: settings.outputFormat,
        enable_web_search: settings.webSearch,
        ...(settings.systemPrompt ? { system_prompt: settings.systemPrompt } : {}),
        ...(settings.numImages !== undefined ? { num_images: settings.numImages } : {}),
        ...seedField,
        sync_mode: false,
      };
    }
    case 'svgLayering':
      return {
        prompt,
        ...(media.imageUrls?.length ? { image_urls: media.imageUrls } : {}),
        ...(settings.systemPrompt ? { system_prompt: settings.systemPrompt } : {}),
        aspect_ratio: settings.aspectRatio,
        resolution: settings.resolution,
        thinking_level: settings.thinkingLevel,
        ...seedField,
        sync_mode: false,
      };
    case 'upsample':
      if (!media.imageUrls || media.imageUrls.length === 0) {
        throw new Error(englishMessage('model.status.nb3UpsampleImageLimit', { max: NANO_BANANA_3_MAX_INPUT_IMAGES }));
      }
      return {
        image_urls: media.imageUrls,
        resolution: settings.resolution,
        output_format: settings.outputFormat,
        sync_mode: false,
      };
    case 'segment':
      if (!media.baseImageUrl) {
        throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
      }
      return {
        image_url: media.baseImageUrl,
        ...(settings.objects.length > 0 ? { objects: [...settings.objects] } : {}),
        ...(media.markedImageUrl ? { marked_image_url: media.markedImageUrl } : {}),
        ...(settings.instructions ? { prompt: settings.instructions } : {}),
        placement: settings.placement,
        aspect_ratio: settings.aspectRatio,
        resolution: settings.resolution,
        thinking_level: settings.thinkingLevel,
        ...seedField,
        sync_mode: false,
      };
    case 'layerDecomposition':
      if (!media.baseImageUrl) {
        throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
      }
      return {
        image_url: media.baseImageUrl,
        ...(settings.layerDescriptions.length > 0
          ? { layers: [...settings.layerDescriptions] }
          : { num_layers: settings.numLayers }),
        ...(settings.instructions ? { prompt: settings.instructions } : {}),
        aspect_ratio: settings.aspectRatio,
        resolution: settings.resolution,
        thinking_level: settings.thinkingLevel,
        ...seedField,
        sync_mode: false,
      };
    case 'densePerception':
      if (!media.baseImageUrl) {
        throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
      }
      return {
        image_url: media.baseImageUrl,
        task: settings.task,
        ...(settings.task === 'instance_segmentation' && settings.target ? { target: settings.target } : {}),
        ...(settings.instructions ? { prompt: settings.instructions } : {}),
        aspect_ratio: settings.aspectRatio,
        resolution: settings.resolution,
        thinking_level: settings.thinkingLevel,
        ...seedField,
        sync_mode: false,
      };
  }
};

const extractNanoBanana3OutputFiles = (
  data: unknown,
  fallbackImages: FalImageFile[] | undefined,
  route: NanoBanana3RunSettings['route'],
): FalImageFile[] => {
  if (route === 'svgLayering') {
    const svg = data && typeof data === 'object' && 'svg' in data ? data.svg : null;
    if (!svg || typeof svg !== 'object' || !('url' in svg) || typeof svg.url !== 'string' || !svg.url) return [];
    return [{ ...svg, url: svg.url, content_type: SVG_MIME_TYPE }];
  }
  if (Array.isArray(fallbackImages) && fallbackImages.length > 0) {
    return fallbackImages;
  }
  if (!data || typeof data !== 'object') return [];
  const record = data as { images?: FalImageFile[]; layers?: FalImageFile[]; image?: FalImageFile };
  if (Array.isArray(record.images) && record.images.length > 0) return record.images;
  if (Array.isArray(record.layers) && record.layers.length > 0) return record.layers;
  if (record.image && typeof record.image.url === 'string') return [record.image];
  return [];
};

export const runNanoBanana3 = async (
  params: RunNanoBanana3Params,
  rawOptions: RunNanoBanana3Options = {},
): Promise<FalImageGenerationResult> => {
  const options: RunNanoBanana3Options = {
    ...rawOptions,
    abortSignal: rawOptions.abortSignal ?? getWorkspaceSignal(),
  };
  options.abortSignal?.throwIfAborted();
  ensureFalClientConfigured();

  const { settings, primaryImage, imageDimensions, tool = Tool.SELECTION, paths = [], referenceImages = [], upsampleImages = [], sourceVideoFile } = params;
  const prompt = params.prompt.trim();
  const uploadOptions = {
    jobId: options.jobId,
    onPhaseUpdate: options.onPhaseUpdate,
    abortSignal: options.abortSignal,
  };
  const uploaded: NanoBanana3UploadedMedia = {};

  if (settings.route === 'edit') {
    if (!primaryImage) {
      throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
    }
    const usesMask = hasNanoBanana3MaskPaths(tool, paths, settings.annotationMode);
    const usesAnnotationRef = !usesMask && hasAnnotationPaths(tool, paths);
    const totalInputs = 1 + (usesAnnotationRef ? 1 : 0) + referenceImages.length;
    if (totalInputs > NANO_BANANA_3_MAX_INPUT_IMAGES) {
      throw new Error(englishMessage('model.status.nb3ImageInputLimit', { max: NANO_BANANA_3_MAX_INPUT_IMAGES }));
    }
    const dimensions = imageDimensions ?? {
      width: primaryImage.naturalWidth || primaryImage.width || 1,
      height: primaryImage.naturalHeight || primaryImage.height || 1,
    };
    const maskCanvas = usesMask ? buildNanoBanana3MaskCanvas(primaryImage, paths, dimensions) : undefined;
    const annotationCanvas = usesAnnotationRef ? buildAnnotationCanvas(primaryImage, [...paths], dimensions, 'composite') : undefined;
    const tasks: Array<(signal: AbortSignal) => Promise<string | undefined>> = [
      signal => uploadImageElementToFal(primaryImage, { ...uploadOptions, abortSignal: signal, label: 'source image' }),
      signal => maskCanvas
        ? uploadCanvasToFal(maskCanvas, { ...uploadOptions, abortSignal: signal, label: 'mask image' })
        : Promise.resolve(undefined),
      signal => annotationCanvas
        ? uploadCanvasToFal(annotationCanvas, { ...uploadOptions, abortSignal: signal, label: 'annotation image' })
        : Promise.resolve(undefined),
      ...referenceImages.map((img, index) => (
        (signal: AbortSignal) => uploadImageElementToFal(img, {
          ...uploadOptions,
          abortSignal: signal,
          label: `reference image ${index + 1}`,
        })
      )),
    ];
    const [baseImageUrl, maskUrl, annotationUrl, ...referenceUrls] = await mapUploadsWithConcurrency(
      tasks,
      uploadOptions,
      (task, _index, signal) => task(signal),
    );
    uploaded.imageUrls = [
      baseImageUrl as string,
      ...(annotationUrl ? [annotationUrl] : []),
      ...referenceUrls.filter((url): url is string => Boolean(url)),
    ];
    if (maskUrl) uploaded.maskUrl = maskUrl;
  } else if (settings.route === 'videoToImage') {
    if (referenceImages.length > NANO_BANANA_3_MAX_INPUT_IMAGES) {
      throw new Error(englishMessage('model.status.nb3ImageInputLimit', { max: NANO_BANANA_3_MAX_INPUT_IMAGES }));
    }
    if (!sourceVideoFile && !settings.videoUrl) {
      throw new Error(englishMessage('model.status.nb3InvalidVideoUrl'));
    }
    const tasks: Array<(signal: AbortSignal) => Promise<string | undefined>> = [
      signal => sourceVideoFile
        ? uploadVideoToFal(sourceVideoFile, {
            ...uploadOptions,
            abortSignal: signal,
            label: 'source video',
            maxBytes: NANO_BANANA_3_MAX_VIDEO_BYTES,
            maxBytesError: englishMessage('model.status.nb3VideoTooLarge'),
          })
        : Promise.resolve(settings.videoUrl),
      ...referenceImages.map((img, index) => (
        (signal: AbortSignal) => uploadImageElementToFal(img, {
          ...uploadOptions,
          abortSignal: signal,
          label: `reference image ${index + 1}`,
        })
      )),
    ];
    const [videoUrl, ...referenceUrls] = await mapUploadsWithConcurrency(
      tasks,
      uploadOptions,
      (task, _index, signal) => task(signal),
    );
    uploaded.videoUrl = videoUrl;
    const resolvedReferenceUrls = referenceUrls.filter((url): url is string => Boolean(url));
    if (resolvedReferenceUrls.length > 0) uploaded.imageUrls = resolvedReferenceUrls;
  } else if (settings.route === 'svgLayering') {
    const inputs = primaryImage ? [primaryImage, ...referenceImages] : referenceImages;
    const error = validateNanoBanana3Svg(prompt, settings.systemPrompt, inputs.length);
    if (error) throw new Error(renderUiMessage(error, englishMessage));
    if (inputs.length) uploaded.imageUrls = await collectReferenceUploadUrls(inputs, uploadOptions);
  } else if (settings.route === 'upsample') {
    const inputs = upsampleImages.length > 0 ? upsampleImages : primaryImage ? [primaryImage, ...referenceImages] : [];
    const error = validateNanoBanana3Upsample(settings.resolution, inputs);
    if (error) throw new Error(renderUiMessage(error, englishMessage));
    uploaded.imageUrls = await collectReferenceUploadUrls(inputs, uploadOptions);
  } else if (settings.route === 'segment' || settings.route === 'layerDecomposition' || settings.route === 'densePerception') {
    if (!primaryImage) {
      throw new Error(englishMessage('model.status.nb3SingleImageRequired'));
    }
    const markedCanvas = settings.route === 'segment' && hasAnnotationPaths(tool, paths)
      ? buildAnnotationCanvas(primaryImage, [...paths], imageDimensions ?? {
          width: primaryImage.naturalWidth || primaryImage.width || 1,
          height: primaryImage.naturalHeight || primaryImage.height || 1,
        }, 'composite')
      : undefined;
    const tasks: Array<(signal: AbortSignal) => Promise<string | undefined>> = [
      signal => uploadImageElementToFal(primaryImage, { ...uploadOptions, abortSignal: signal, label: 'source image' }),
      signal => markedCanvas
        ? uploadCanvasToFal(markedCanvas, { ...uploadOptions, abortSignal: signal, label: 'marked image' })
        : Promise.resolve(undefined),
    ];
    const [baseImageUrl, markedImageUrl] = await mapUploadsWithConcurrency(
      tasks,
      uploadOptions,
      (task, _index, signal) => task(signal),
    );
    uploaded.baseImageUrl = baseImageUrl;
    if (markedImageUrl) uploaded.markedImageUrl = markedImageUrl;
  }

  const requestBody = serializeNanoBanana3Request(prompt, settings, uploaded);
  const result = await subscribeFalImage(settings.endpoint, requestBody, options);
  const files = extractNanoBanana3OutputFiles(result?.data, result?.images, settings.route);
  if (files.length === 0) {
    throw new Error('Fal.ai API did not return an image.');
  }

  emitFalPhase(options, settings.endpoint, {
    phase: 'downloading',
    message: 'Downloading generated image...',
    requestId: result?.requestId,
  });
  const downloadRequestId = result?.requestId;
  const inlineDataList = await runFalDownloadStep(downloadRequestId, async () => (
    Promise.all(files.map(file => extractInlineData(
      file.url,
      options.abortSignal,
      settings.route === 'svgLayering'
        ? { fallbackContentType: SVG_MIME_TYPE, allowedContentTypes: [SVG_MIME_TYPE] }
        : file.content_type ? { fallbackContentType: file.content_type } : undefined,
    )))
  ));
  const base64List = await runFalDownloadStep(downloadRequestId, async () => (
    inlineDataList.map(dataUrl => {
      const base64 = dataUrl.split(',')[1];
      if (!base64) {
        throw new Error('Failed to extract image data from Fal.ai response.');
      }
      return base64;
    })
  ));
  const [primaryBase64] = base64List;
  if (!primaryBase64) {
    throw new Error('Failed to extract image data from Fal.ai response.');
  }

  const data = result?.data as { description?: string } | undefined;
  const description = typeof data?.description === 'string' ? data.description : '';
  const imagesMetadata = files.map(normalizeFalImageMetadata);

  return {
    imageBase64: primaryBase64,
    imagesBase64: base64List,
    imageDataUrls: inlineDataList,
    imagesMetadata,
    text: description,
    requestId: result?.requestId,
  };
};
