import { resolveFlux3ImageSettingsForRequest, serializeFlux3ImageInput } from './flux3Image';
import { isSeedream55Model, SEEDREAM_55_ENDPOINTS } from '../seedream55Config';
import { resolveSeedream55SettingsForRequest, serializeSeedream55Input } from './seedream55';
import { GPT_IMAGE_26_OUTPUT_MIME_TYPES, isGptImage26Model, type GptImage26OutputFormat } from '../gptImage26Config';
import { getWorkspaceSignal } from '../workspaceSession';
import { isKrea3Model } from '../krea3Config';
import { resolveKrea3SettingsForRequest, serializeKrea3Input } from './krea3';
import { getNanoBananaSelectorModelId } from '../nanoBananaConfig';
import { resolveNanoBananaSettingsForRequest, serializeNanoBananaInput } from './nanoBanana';
import { FLUX3_IMAGE_MAX_INPUTS } from '../flux3ImageConfig';
import { englishMessage } from '../../localization/uiMessage';
import { IDEOGRAM_46_DEFAULTS, isIdeogram46AnnotationMode, isIdeogram46Model } from '../ideogram46Config';
import {
  buildIdeogram46MaskCanvas,
  hasIdeogram46MaskPaths,
  resolveIdeogram46SettingsForRequest,
  serializeIdeogram46EditInput,
  type Ideogram46EditRequest,
} from './ideogram46';
import {
  resolveGptImage25SettingsForRequest, resolveGptImage26SettingsForRequest,
  serializeGptImage25Input, serializeGptImage26Input,
} from './gptImage';
import { resolveGrokImageSettingsForRequest, serializeGrokImageInput } from './grokImage';
import { getModelReferenceCapabilities } from '../modelReferenceCapabilities';
import { Tool, type FalResolutionOption, type GptImage25Quality, type GptImage25Background } from '../../types';
import type { FalImageGenerationResult, GenerateImageEditOptions, GenerateImageEditParams } from './types'; // Fal request types.
import { ensureFalClientConfigured } from './client'; // Client configuration helper.
import { subscribeFalImage } from './queue';
import { emitFalPhase } from './phase'; // Phase update helper.
import {
  buildAnnotationCanvas,
  collectReferenceUploadUrls,
  uploadCanvasToFal,
  uploadImageElementToFal,
} from './media'; // Media upload helpers.
import { extractInlineData, normalizeFalImageMetadata, runFalDownloadStep } from './responses'; // Response parsing helpers.
import {
  assertSupportedImageModelId,
  getDefaultFalModelId,
  normalizeModelId,
} from './models'; // Model helpers.
import {
  isGptImage25Model,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  GROK_IMAGINE_IMAGE_EDIT_MODEL_ID,
  GROK_IMAGINE_IMAGE_MODEL_ID,
  getFalNumImageMaxForModel,
  isNanoBananaEditModelId,
} from '../modelConfig'; // Canonical model IDs.

export const generateImageEdit = async (
  {
    prompt,
    image,
    tool,
    paths,
    imageDimensions,
    referenceImages,
  }: GenerateImageEditParams,
  options: GenerateImageEditOptions = {},
): Promise<FalImageGenerationResult> => { // Edit an image with Fal.
  const selectedModelId = normalizeModelId(options.modelId) || getDefaultFalModelId();
  assertSupportedImageModelId(selectedModelId); // Include retired runtime defaults before any provider side effects.
  options = { ...options, abortSignal: options.abortSignal ?? getWorkspaceSignal() };
  options.abortSignal?.throwIfAborted();
  ensureFalClientConfigured();

  const seedream55Settings = isSeedream55Model(selectedModelId)
    ? resolveSeedream55SettingsForRequest('image_edit', options) : undefined;
  const gptImage26Settings = isGptImage26Model(selectedModelId)
    ? resolveGptImage26SettingsForRequest('image_edit', options) : undefined;
  const gptImage25Settings = isGptImage25Model(selectedModelId)
    ? resolveGptImage25SettingsForRequest('image_edit', options) : undefined;
  const nanoBananaSettings = getNanoBananaSelectorModelId(selectedModelId)
    ? resolveNanoBananaSettingsForRequest('image_edit', { ...options, modelId: selectedModelId }) : undefined;
  const krea3Settings = isKrea3Model(selectedModelId) ? resolveKrea3SettingsForRequest('image_edit', options) : undefined;
  const flux3Settings = selectedModelId === FLUX_3_TEXT_TO_IMAGE_MODEL_ID
    ? resolveFlux3ImageSettingsForRequest('image_edit', options) : undefined;
  const isIdeogram46 = isIdeogram46Model(selectedModelId);
  const ideogram46AnnotationMode = options.ideogram46RunSettings?.annotationMode
    ?? (isIdeogram46AnnotationMode(options.ideogram46AnnotationMode)
      ? options.ideogram46AnnotationMode
      : IDEOGRAM_46_DEFAULTS.ideogram46AnnotationMode);
  const ideogram46UsesMask = isIdeogram46 && hasIdeogram46MaskPaths(tool, paths, ideogram46AnnotationMode);
  const ideogram46SourceDimensions = {
    width: image.naturalWidth || image.width || imageDimensions.width,
    height: image.naturalHeight || image.height || imageDimensions.height,
  };
  const ideogram46Settings = isIdeogram46
    ? resolveIdeogram46SettingsForRequest('image_edit', options, {
        hasMask: ideogram46UsesMask,
        sourceDimensions: ideogram46SourceDimensions,
      })
    : undefined;
  const modelId = (seedream55Settings && SEEDREAM_55_ENDPOINTS[seedream55Settings.kind]) ?? krea3Settings?.endpoint ?? nanoBananaSettings?.endpoint ?? gptImage25Settings?.endpoint ?? gptImage26Settings?.endpoint
    ?? flux3Settings?.endpoint ?? ideogram46Settings?.endpoint ?? selectedModelId;
  const gptImageInput = gptImage25Settings ? serializeGptImage25Input(gptImage25Settings)
    : gptImage26Settings ? serializeGptImage26Input(gptImage26Settings) : undefined;
  const ideogram46Input = ideogram46Settings ? serializeIdeogram46EditInput(ideogram46Settings) : undefined;
  const isGptImage25 = isGptImage25Model(modelId);
  const grokSettings = modelId === GROK_IMAGINE_IMAGE_MODEL_ID ? resolveGrokImageSettingsForRequest('image_edit', options) : undefined;
  if (seedream55Settings || krea3Settings || isIdeogram46 || isGptImage25 || gptImage26Settings || grokSettings) {
    const { referenceCapacity, availableReferenceSlots } = getModelReferenceCapabilities(modelId, tool);
    if ((referenceImages?.length ?? 0) > availableReferenceSlots) {
      throw new Error(isIdeogram46
        ? englishMessage(
            ideogram46Settings?.annotationMode === 'mask'
              ? 'model.status.ideogramReferenceLimitMask'
              : 'model.status.ideogramReferenceLimitAnnotation',
            { max: referenceCapacity },
          )
        : `${seedream55Settings ? 'Seedream 5.5' : krea3Settings ? 'Krea 3' : grokSettings ? 'Grok Imagine 2.0' : gptImage26Settings ? 'GPT Image 2.6' : 'GPT Image 2.5'} supports up to ${referenceCapacity + 1} total input images. Please reduce the number of selected images.`);
    }
  }
  const ideogram46MaskCanvas = ideogram46UsesMask
    ? buildIdeogram46MaskCanvas(
        image,
        paths,
        imageDimensions,
        ideogram46Settings?.editPrecision === 'high' && ideogram46Settings.contextWindow === 'box'
          ? ideogram46Settings.contextWindowBox
          : undefined,
      )
    : undefined;
  if (flux3Settings && (referenceImages?.length ?? 0) + 1 > FLUX3_IMAGE_MAX_INPUTS) {
    throw new Error(englishMessage('model.status.flux31ImageInputLimit', { max: FLUX3_IMAGE_MAX_INPUTS }));
  }
  const imageUrls: string[] = [];
  let annotationImageUrl: string | undefined;
  let ideogram46MaskUrl: string | undefined;

  const baseImageUrl = await uploadImageElementToFal(image, {
    jobId: options.jobId,
    onPhaseUpdate: options.onPhaseUpdate,
    abortSignal: options.abortSignal,
    label: 'source image',
  });

  imageUrls.push(baseImageUrl);

  if (ideogram46MaskCanvas) {
    ideogram46MaskUrl = await uploadCanvasToFal(ideogram46MaskCanvas, {
      jobId: options.jobId,
      onPhaseUpdate: options.onPhaseUpdate,
      abortSignal: options.abortSignal,
      label: 'mask image',
    });
  } else if (tool === Tool.ANNOTATE && !(isIdeogram46 && ideogram46Settings?.annotationMode === 'mask')) {
    const annotationCanvas = buildAnnotationCanvas(image, paths, imageDimensions, gptImage26Settings ? 'transparent' : 'composite');
    annotationImageUrl = await uploadCanvasToFal(annotationCanvas, {
      jobId: options.jobId,
      onPhaseUpdate: options.onPhaseUpdate,
      abortSignal: options.abortSignal,
      label: 'annotation image',
    });
    if (!gptImage26Settings) imageUrls.push(annotationImageUrl);
  }

  if (!flux3Settings && referenceImages && referenceImages.length > 0) {
    const referenceUrls = await collectReferenceUploadUrls(referenceImages, {
      jobId: options.jobId,
      onPhaseUpdate: options.onPhaseUpdate,
      abortSignal: options.abortSignal,
    });
    imageUrls.push(...referenceUrls);
  }

  if (grokSettings) {
    const grokBody = {
      prompt,
      image_urls: imageUrls,
      ...serializeGrokImageInput(grokSettings),
    };

    const result = await subscribeFalImage(GROK_IMAGINE_IMAGE_EDIT_MODEL_ID, grokBody, options);

    const data = result?.data as { revised_prompt?: string } | undefined;
    const images = result.images;
    if (!images || images.length === 0) {
      throw new Error('Fal.ai Grok Imagine edit API did not return an image.');
    }

    emitFalPhase(options, GROK_IMAGINE_IMAGE_EDIT_MODEL_ID, {
      phase: 'downloading',
      message: 'Downloading generated image...',
      requestId: result?.requestId,
    });
    const downloadRequestId = result?.requestId; // Keep request id on download failures.
    const inlineDataList = await runFalDownloadStep(downloadRequestId, async () => (
      Promise.all(images.map(img => extractInlineData(img.url, options.abortSignal)))
    ));
    const base64List = await runFalDownloadStep(downloadRequestId, async () => (
      inlineDataList.map(dataUrl => {
        const base64 = dataUrl.split(',')[1];
        if (!base64) {
          throw new Error('Failed to extract image data from Fal.ai Grok Imagine edit response.');
        }
        return base64;
      })
    ));

    const [primaryBase64] = base64List;
    if (!primaryBase64) {
      throw new Error('Failed to extract image data from Fal.ai Grok Imagine edit response.');
    }

    const revisedPrompt = typeof data?.revised_prompt === 'string' ? data.revised_prompt : ''; // Optional prompt rewrite.
    const requestId = result?.requestId;
    return { imageBase64: primaryBase64, imagesBase64: base64List, imageDataUrls: inlineDataList, text: revisedPrompt, requestId };
  }

  if (flux3Settings) {
    const hasReferenceImages = referenceImages && referenceImages.length > 0;
    const primaryImageUrl = tool === Tool.ANNOTATE && annotationImageUrl // Base or annotation image first.
      ? annotationImageUrl
      : baseImageUrl;
    const allImageUrls = [primaryImageUrl];
    if (hasReferenceImages) {
      const referenceUrls = await collectReferenceUploadUrls(referenceImages, {
        jobId: options.jobId,
        onPhaseUpdate: options.onPhaseUpdate,
      abortSignal: options.abortSignal,
      });
      allImageUrls.push(...referenceUrls);
    }

    const flux3Body = {
      ...serializeFlux3ImageInput(prompt, flux3Settings),
      image_urls: allImageUrls,
    };

    const result = await subscribeFalImage(modelId, flux3Body, options);

    const images = result.images;
    if (!images || images.length === 0) {
      throw new Error(englishMessage('model.status.flux31EditNoImage'));
    }

    emitFalPhase(options, modelId, {
      phase: 'downloading',
      message: 'Downloading generated image...',
      requestId: result?.requestId,
    });
    const downloadRequestId = result?.requestId; // Keep request id on download failures.
    let inlineDataList: string[] = []; // Preserve provider MIME types for canvas hydration.
    const base64List = await runFalDownloadStep(downloadRequestId, async () => {
      inlineDataList = await Promise.all(images.map(img => extractInlineData(img.url, options.abortSignal)));
      return inlineDataList.map(dataUrl => {
        const base64 = dataUrl.split(',')[1];
        if (!base64) {
          throw new Error(englishMessage('model.status.flux31EditInvalidImage'));
        }
        return base64;
      });
    });

    const [primaryBase64] = base64List;
    if (!primaryBase64) {
      throw new Error(englishMessage('model.status.flux31EditInvalidImage'));
    }

    const requestId = result?.requestId;
    return { imageBase64: primaryBase64, imagesBase64: base64List, imageDataUrls: inlineDataList, text: '', requestId };
  }

  const numImagesOption = options.numImages;
  const isNanoBananaModel = isNanoBananaEditModelId(modelId);

  const orderedImageUrls = isNanoBananaModel ? [...imageUrls].reverse() : imageUrls; // Nano labels inputs from the end of the array.

  const body: {
    prompt: string;
    image_urls: string[];
    output_format?: GptImage26OutputFormat;
    markup_image_url?: string;
    sync_mode: boolean;
    image_size?: { width: number; height: number } | string;
    quality?: GptImage25Quality;
    background?: GptImage25Background;
    num_images?: number;
    aspect_ratio?: string;
    resolution?: FalResolutionOption;
    enable_safety_checker?: boolean;
  } = {
    prompt,
    image_urls: orderedImageUrls,
    output_format: 'png',
    ...(gptImage26Settings && annotationImageUrl ? { markup_image_url: annotationImageUrl } : {}),
    sync_mode: !isNanoBananaModel && !isGptImage25 && !gptImage26Settings, // Keep queue history visible for async models.
  };

  if (nanoBananaSettings) Object.assign(body, serializeNanoBananaInput(nanoBananaSettings));
  if (gptImageInput) Object.assign(body, gptImageInput);
  if (krea3Settings) Object.assign(body, serializeKrea3Input(krea3Settings));
  if (seedream55Settings) Object.assign(body, serializeSeedream55Input(seedream55Settings));
  if (!seedream55Settings && !krea3Settings && !nanoBananaSettings && !ideogram46Input && !gptImageInput && typeof numImagesOption === 'number' && Number.isFinite(numImagesOption)) {
    const maxNumImages = getFalNumImageMaxForModel(modelId); // Read max outputs from model capability.
    const normalized = Math.min(maxNumImages, Math.max(1, Math.floor(numImagesOption))); // Clamp request into supported range.
    if (normalized >= 1) {
      body.num_images = normalized;
    }
  }

  const requestBody = ideogram46Input ? {
    prompt,
    ...ideogram46Input,
    image_url: baseImageUrl,
    ...(ideogram46MaskUrl ? { mask_url: ideogram46MaskUrl } : {}),
    ...(imageUrls.length > 1 ? { reference_image_urls: imageUrls.slice(1) } : {}),
  } satisfies Ideogram46EditRequest : body;
  const result = await subscribeFalImage(modelId, requestBody, options);

  const data = result?.data as { description?: string } | undefined;
  const images = result.images;
  if (!images || images.length === 0) {
    throw new Error('Fal.ai API did not return an image.');
  }

  emitFalPhase(options, modelId, {
    phase: 'downloading',
    message: 'Downloading generated image...',
    requestId: result?.requestId,
  });
  const downloadRequestId = result?.requestId; // Keep request id on download failures.
  let inlineDataList: string[] = []; // Preserve provider MIME types for canvas hydration.
  const base64List = await runFalDownloadStep(downloadRequestId, async () => {
    inlineDataList = await Promise.all(images.map(image => extractInlineData(image.url, options.abortSignal, gptImage26Settings
      ? { fallbackContentType: image.content_type, allowedContentTypes: GPT_IMAGE_26_OUTPUT_MIME_TYPES } : undefined)));
    return inlineDataList.map(dataUrl => {
      const base64 = dataUrl.split(',')[1];
      if (!base64) {
        throw new Error('Failed to extract image data from Fal.ai response.');
      }
      return base64;
    });
  });

  const [primaryBase64] = base64List;
  if (!primaryBase64) {
    throw new Error('Failed to extract image data from Fal.ai response.');
  }

  const description: string = typeof data?.description === 'string' ? data.description : '';

  const requestId = result?.requestId;
  const imagesMetadata = images.map(normalizeFalImageMetadata); // Preserve provider dimensions.

  return { imageBase64: primaryBase64, imagesBase64: base64List, imageDataUrls: inlineDataList, imagesMetadata, text: description, requestId };
};
