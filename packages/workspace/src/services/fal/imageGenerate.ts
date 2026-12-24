import { isSeedream55Model, SEEDREAM_55_ENDPOINTS } from '../seedream55Config';
import { resolveSeedream55SettingsForRequest, serializeSeedream55Input } from './seedream55';
import { GPT_IMAGE_26_OUTPUT_MIME_TYPES, isGptImage26Model, type GptImage26OutputFormat } from '../gptImage26Config';
import { getWorkspaceSignal } from '../workspaceSession';
import { isKrea3Model } from '../krea3Config';
import { resolveKrea3SettingsForRequest, serializeKrea3Input } from './krea3';
import { getNanoBananaSelectorModelId } from '../nanoBananaConfig';
import { resolveNanoBananaSettingsForRequest, serializeNanoBananaInput } from './nanoBanana';
import { resolveFlux3ImageSettingsForRequest, serializeFlux3ImageInput } from './flux3Image';
import { isIdeogram46Model } from '../ideogram46Config';
import { resolveIdeogram46SettingsForRequest, serializeIdeogram46TextInput, type Ideogram46TextRequest } from './ideogram46';
import {
  resolveGptImage25SettingsForRequest, resolveGptImage26SettingsForRequest,
  serializeGptImage25Input, serializeGptImage26Input,
} from './gptImage';
import { resolveRecraftSettingsForRequest, serializeRecraftInput } from './recraft';
import { resolveGrokImageSettingsForRequest, serializeGrokImageInput } from './grokImage';
import type { GrokImageOutputFormat, GrokImageQuality, GrokImageResolution } from '../grokImageConfig';
import type { FalResolutionOption, GptImage25Quality, GptImage25Background } from '../../types';
import type { FalImageGenerationResult, GenerateImageOptions } from './types'; // Fal request types.
import { ensureFalClientConfigured } from './client'; // Client configuration helper.
import { subscribeFalImage } from './queue';
import { emitFalPhase } from './phase'; // Phase update helper.
import { extractInlineData, normalizeFalImageMetadata, runFalDownloadStep } from './responses'; // Response parsing helpers.
import { assertSupportedImageModelId, normalizeModelId } from './models'; // Model helpers.
import {
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  isGptImage25Model,
  GROK_IMAGINE_IMAGE_MODEL_ID,
  getFalNumImageMaxForModel,
  isNanoBananaTextToImageModelId,
  isRecraftV4ProModel,
  NANO_BANANA_PRO_TEXT_TO_IMAGE_MODEL_ID,
} from '../modelConfig'; // Canonical model IDs.

export const generateImage = async (
  prompt: string,
  options: GenerateImageOptions = {},
): Promise<FalImageGenerationResult> => { // Generate an image from text.
  const selectedModelId = normalizeModelId(options.modelId) || NANO_BANANA_PRO_TEXT_TO_IMAGE_MODEL_ID;
  assertSupportedImageModelId(selectedModelId); // Reject retired saved ids before configuring Fal or uploading media.
  options = { ...options, abortSignal: options.abortSignal ?? getWorkspaceSignal() };
  options.abortSignal?.throwIfAborted();
  ensureFalClientConfigured();

  const seedream55Settings = isSeedream55Model(selectedModelId)
    ? resolveSeedream55SettingsForRequest('text_to_image', options) : undefined;
  const gptImage26Settings = isGptImage26Model(selectedModelId)
    ? resolveGptImage26SettingsForRequest('text_to_image', options) : undefined;
  const gptImage25Settings = isGptImage25Model(selectedModelId)
    ? resolveGptImage25SettingsForRequest('text_to_image', options) : undefined;
  const nanoBananaSettings = getNanoBananaSelectorModelId(selectedModelId)
    ? resolveNanoBananaSettingsForRequest('text_to_image', { ...options, modelId: selectedModelId }) : undefined;
  const krea3Settings = isKrea3Model(selectedModelId) ? resolveKrea3SettingsForRequest('text_to_image', options) : undefined;
  const flux3Settings = selectedModelId === FLUX_3_TEXT_TO_IMAGE_MODEL_ID
    ? resolveFlux3ImageSettingsForRequest('text_to_image', options) : undefined;
  const ideogram46Settings = isIdeogram46Model(selectedModelId)
    ? resolveIdeogram46SettingsForRequest('text_to_image', options) : undefined;
  const modelId = (seedream55Settings && SEEDREAM_55_ENDPOINTS[seedream55Settings.kind]) ?? krea3Settings?.endpoint ?? nanoBananaSettings?.endpoint ?? gptImage25Settings?.endpoint ?? gptImage26Settings?.endpoint
    ?? flux3Settings?.endpoint ?? ideogram46Settings?.endpoint ?? selectedModelId;
  const gptImageInput = gptImage25Settings ? serializeGptImage25Input(gptImage25Settings)
    : gptImage26Settings ? serializeGptImage26Input(gptImage26Settings) : undefined;
  const ideogram46Input = ideogram46Settings ? serializeIdeogram46TextInput(ideogram46Settings) : undefined;
  const isGptImage25 = isGptImage25Model(modelId);
  const isNanoBananaTextToImage = isNanoBananaTextToImageModelId(modelId);
  const isRecraftV4ProTextToImage = isRecraftV4ProModel(modelId);
  const recraftSettings = isRecraftV4ProTextToImage ? resolveRecraftSettingsForRequest(options) : undefined;
  const isGrokImagineModel = modelId === GROK_IMAGINE_IMAGE_MODEL_ID; // Grok text-to-image model.
  const grokSettings = isGrokImagineModel ? resolveGrokImageSettingsForRequest('text_to_image', options) : undefined;
  const numImagesOption = options.numImages;

  const body: {
    prompt: string;
    sync_mode?: boolean;
    output_format?: GrokImageOutputFormat | GptImage26OutputFormat;
    num_images?: number;
    aspect_ratio?: string;
    image_size?: { width: number; height: number } | string;
    quality?: GptImage25Quality | GrokImageQuality;
    background?: GptImage25Background;
    resolution?: FalResolutionOption | GrokImageResolution;
    image_passthrough?: boolean;
    safety_tolerance?: 4;
    colors?: Array<{ r: number; g: number; b: number }>;
    background_color?: { r: number; g: number; b: number };
    enable_safety_checker?: boolean;
  } = {
    prompt,
    sync_mode: !isNanoBananaTextToImage && !isGptImage25 && !gptImage26Settings && !isRecraftV4ProTextToImage, // Keep queue history visible for async models.
  };

  if (recraftSettings) {
    Object.assign(body, serializeRecraftInput(recraftSettings));
    delete body.sync_mode;
  } else {
    body.output_format = 'png';
  }

  if (nanoBananaSettings) Object.assign(body, serializeNanoBananaInput(nanoBananaSettings));
  if (gptImageInput) Object.assign(body, gptImageInput);
  if (krea3Settings) Object.assign(body, serializeKrea3Input(krea3Settings));
  if (seedream55Settings) Object.assign(body, serializeSeedream55Input(seedream55Settings));
  if (grokSettings) Object.assign(body, serializeGrokImageInput(grokSettings));

  if (!seedream55Settings && !krea3Settings && !grokSettings && !nanoBananaSettings && !ideogram46Input && !gptImageInput && !flux3Settings && !isRecraftV4ProTextToImage && typeof numImagesOption === 'number' && Number.isFinite(numImagesOption)) {
    const maxNumImages = getFalNumImageMaxForModel(modelId); // Read max outputs from model capability.
    const normalized = Math.min(maxNumImages, Math.max(1, Math.floor(numImagesOption))); // Clamp request into supported range.
    if (normalized >= 1) {
      body.num_images = normalized;
    }
  }

  const requestBody = flux3Settings ? serializeFlux3ImageInput(prompt, flux3Settings) : ideogram46Input ? {
    prompt,
    ...ideogram46Input,
  } satisfies Ideogram46TextRequest : body;
  const result = await subscribeFalImage(modelId, requestBody, options);

  const data = result?.data as { description?: string; generated_text?: string | null } | undefined;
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
  const inlineDataList = await runFalDownloadStep(downloadRequestId, async () => (
    Promise.all(images.map(image => extractInlineData(image.url, options.abortSignal, gptImage26Settings
      ? { fallbackContentType: image.content_type, allowedContentTypes: GPT_IMAGE_26_OUTPUT_MIME_TYPES } : undefined)))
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

  const description: string = typeof data?.description === 'string'
    ? data.description
    : typeof data?.generated_text === 'string' ? data.generated_text : '';

  const requestId = result?.requestId;
  const imagesMetadata = images.map(normalizeFalImageMetadata); // Preserve provider dimensions.

  return { imageBase64: primaryBase64, imagesBase64: base64List, imageDataUrls: inlineDataList, imagesMetadata, text: description, requestId };
};
