import type { FalVideoResult, GenerateVideoOptions } from './types';
import { mapUploadsWithConcurrency, uploadImageElementToFal } from './media';
import { resolveKlingV45RunSettings, type KlingV45RunSettings } from '../klingV45RunSettings';
import {
  KLING_V45_IMAGE_MAX_BYTES,
  KLING_V45_IMAGE_TO_VIDEO_MODEL_ID,
  KLING_V45_TEXT_TO_VIDEO_MODEL_ID,
  getKlingV45ImageDimensionsError,
  isKlingV45PromptWithinLimit,
  normalizeKlingV45PromptMentions,
  type KlingV45Endpoint,
} from '../klingV45Config';

type SubscribeForVideoUrl = (
  modelId: string,
  input: Record<string, unknown>,
  options: Pick<GenerateVideoOptions, 'onQueueUpdate' | 'onPhaseUpdate' | 'jobId' | 'abortSignal' | 'modelLabel'>,
) => Promise<FalVideoResult>;

export const serializeKlingV45Input = (
  settings: KlingV45RunSettings,
  endpoint: Exclude<KlingV45Endpoint, 'kling/v4.5-preview/draft-to-video'>,
) => ({
  resolution: settings.resolution,
  duration: settings.duration === 'auto' ? null : Number(settings.duration),
  enable_safety_checker: true,
  ...(endpoint === KLING_V45_TEXT_TO_VIDEO_MODEL_ID ? { aspect_ratio: settings.aspectRatio } : {}),
});

const validateFrameImage = (image: HTMLImageElement, label: string) => {
  const error = getKlingV45ImageDimensionsError(image.naturalWidth || image.width, image.naturalHeight || image.height, label);
  if (error) throw new Error(error);
};

export const generateKlingV45Video = async (
  prompt: string,
  image: HTMLImageElement | null,
  options: GenerateVideoOptions,
  subscribeForVideoUrl: SubscribeForVideoUrl,
): Promise<FalVideoResult> => {
  options.abortSignal?.throwIfAborted();
  if (options.referenceImages?.length || options.referenceVideos?.length) {
    throw new Error('Kling 4.5 Preview supports optional start and end frame images only, not reference media.');
  }
  if (options.referenceAudios?.length || options.sourceAudioUrl) {
    throw new Error('Kling 4.5 Preview does not support audio inputs.');
  }
  if (options.elementImages?.length) {
    throw new Error('Kling 4.5 Preview does not support element image inputs.');
  }
  if (options.sourceVideoUrl) {
    throw new Error('Kling 4.5 Preview does not accept a source video.');
  }

  const trimmedPrompt = prompt.trim();
  const usesImageEndpoint = Boolean(image || options.tailImage);
  if (!usesImageEndpoint && !trimmedPrompt) {
    throw new Error('Kling 4.5 Preview requires a prompt.');
  }
  if (trimmedPrompt && !isKlingV45PromptWithinLimit(trimmedPrompt)) {
    throw new Error('Kling 4.5 Preview prompt exceeds the maximum character limit.');
  }

  const settings = resolveKlingV45RunSettings({
    resolution: options.klingV45Resolution,
    aspectRatio: options.klingV45AspectRatio,
    duration: options.klingV45Duration,
  });

  if (usesImageEndpoint) {
    if (image) validateFrameImage(image, 'Start frame');
    if (options.tailImage) validateFrameImage(options.tailImage, 'End frame');

    const uploadOptions = {
      ...options,
      maxBytes: KLING_V45_IMAGE_MAX_BYTES,
      maxBytesError: 'Kling 4.5 Preview input images must be 30 MB or smaller.',
    };
    const frameTasks: Array<(signal: AbortSignal) => Promise<string | undefined>> = [
      signal => image
        ? uploadImageElementToFal(image, { ...uploadOptions, abortSignal: signal, label: 'Kling 4.5 Preview start frame' })
        : Promise.resolve(undefined),
      signal => options.tailImage
        ? uploadImageElementToFal(options.tailImage, { ...uploadOptions, abortSignal: signal, label: 'Kling 4.5 Preview end frame' })
        : Promise.resolve(undefined),
    ];
    const [startImageUrl, endImageUrl] = await mapUploadsWithConcurrency(
      frameTasks,
      uploadOptions,
      (task, _index, signal) => task(signal),
    );

    const normalizedPrompt = trimmedPrompt ? normalizeKlingV45PromptMentions(trimmedPrompt) : '';
    const input: Record<string, unknown> = {
      ...(normalizedPrompt ? { prompt: normalizedPrompt } : {}),
      ...(startImageUrl ? { start_image_url: startImageUrl } : {}),
      ...(endImageUrl ? { end_image_url: endImageUrl } : {}),
      ...serializeKlingV45Input(settings, KLING_V45_IMAGE_TO_VIDEO_MODEL_ID),
    };
    options.abortSignal?.throwIfAborted();
    return subscribeForVideoUrl(KLING_V45_IMAGE_TO_VIDEO_MODEL_ID, input, options);
  }

  const input: Record<string, unknown> = {
    prompt: trimmedPrompt,
    ...serializeKlingV45Input(settings, KLING_V45_TEXT_TO_VIDEO_MODEL_ID),
  };
  options.abortSignal?.throwIfAborted();
  return subscribeForVideoUrl(KLING_V45_TEXT_TO_VIDEO_MODEL_ID, input, options);
};
