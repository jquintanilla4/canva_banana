import type { FalVideoResult, GenerateVideoOptions } from './types';
import { collectReferenceUploadUrls, REFERENCE_UPLOAD_CONCURRENCY, uploadBlobToFal, uploadImageElementToFal } from './media';
import { mapWithConcurrency } from '../../utils/mapWithConcurrency';
import { getSeedanceReferencePromptMentionError, normalizeSeedanceReferencePromptMentions } from '../../utils/seedancePromptMentions';
import { ensureRealSnapshotFile } from '../snapshotService';
import { resolveMuseVideo2RunSettings, type MuseVideo2RunSettings } from '../museVideo2RunSettings';
import {
  MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT,
  MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT,
  MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT,
  MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID,
  getMuseVideo2PromptMaxLength,
  hasMuseVideo2PromptMentions,
  resolveMuseVideo2Endpoint,
  type MuseVideo2Endpoint,
} from '../museVideo2Config';

type SubscribeForVideoUrl = (
  modelId: string,
  input: Record<string, unknown>,
  options: Pick<GenerateVideoOptions, 'onQueueUpdate' | 'onPhaseUpdate' | 'jobId' | 'abortSignal' | 'modelLabel'>,
) => Promise<FalVideoResult>;

type ReferenceFile = { kind: 'video' | 'audio'; file: File; index: number };

const requiresExplicitAspectRatio = (endpoint: MuseVideo2Endpoint): boolean =>
  endpoint === MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID || endpoint === MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID;

export const serializeMuseVideo2Input = (
  settings: MuseVideo2RunSettings,
  endpoint: MuseVideo2Endpoint,
): Record<string, unknown> => ({
  duration: Number(settings.duration),
  resolution: settings.resolution,
  ...(requiresExplicitAspectRatio(endpoint)
    ? { aspect_ratio: settings.aspectRatio === 'auto' ? '16:9' : settings.aspectRatio }
    : settings.aspectRatio !== 'auto'
      ? { aspect_ratio: settings.aspectRatio }
      : {}),
});

const prependStartingImage = (image: HTMLImageElement | null, references: HTMLImageElement[]): HTMLImageElement[] =>
  image ? [image, ...references.filter(reference => reference !== image && (!image.src || reference.src !== image.src))] : references;

export const generateMuseVideo2Video = async (
  prompt: string,
  image: HTMLImageElement | null,
  options: GenerateVideoOptions,
  subscribeForVideoUrl: SubscribeForVideoUrl,
): Promise<FalVideoResult> => {
  options.abortSignal?.throwIfAborted();
  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) {
    throw new Error('Muse Video 2 requires a prompt.');
  }
  if (options.elementImages?.length) {
    throw new Error('Muse Video 2 does not support element image inputs. Use reference images instead.');
  }
  if (options.sourceAudioUrl) {
    throw new Error('Muse Video 2 uses audio references rather than a source audio input.');
  }
  if (options.tailImage) {
    throw new Error('Muse Video 2 does not support an end frame.');
  }

  const settings = resolveMuseVideo2RunSettings({
    modelId: options.modelId,
    variant: options.museVideo2Variant,
    resolution: options.museVideo2Resolution,
    aspectRatio: options.museVideo2AspectRatio,
    duration: options.museVideo2Duration,
  });

  const referenceImages = options.referenceImages ?? [];
  const referenceVideos = options.referenceVideos ?? [];
  const referenceAudios = options.referenceAudios ?? [];
  const sourceVideoUrl = options.sourceVideoUrl?.trim();
  const normalizedPrompt = normalizeSeedanceReferencePromptMentions(trimmedPrompt);
  const hasMentions = hasMuseVideo2PromptMentions(normalizedPrompt);

  if (settings.variant === 'continue') {
    if (!sourceVideoUrl) {
      throw new Error('Muse Video 2 Continue requires a source video.');
    }
    if (referenceVideos.length > 0) {
      throw new Error('Muse Video 2 Continue accepts one source video only, not extra reference videos.');
    }
  } else if (sourceVideoUrl) {
    throw new Error('Muse Video 2 Generate uses video references instead of a source video. Switch to Continue to continue a clip.');
  }

  const endpoint = resolveMuseVideo2Endpoint({
    variant: settings.variant,
    hasStartImage: Boolean(image),
    referenceImageCount: referenceImages.length,
    referenceVideoCount: referenceVideos.length,
    referenceAudioCount: referenceAudios.length,
    hasPromptMentions: hasMentions,
  });

  const images = endpoint === MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID
    ? []
    : prependStartingImage(image, referenceImages);

  if (images.length > MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT) {
    throw new Error(`Muse Video 2 supports up to ${MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT} reference images.`);
  }
  if (referenceVideos.length > MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT) {
    throw new Error(`Muse Video 2 supports up to ${MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT} reference videos.`);
  }
  if (referenceAudios.length > MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT) {
    throw new Error(`Muse Video 2 supports up to ${MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT} reference audio clips.`);
  }

  const promptMaxLength = getMuseVideo2PromptMaxLength(endpoint);
  if (normalizedPrompt.length > promptMaxLength) {
    throw new Error(`Muse Video 2 prompts support up to ${promptMaxLength} characters.`);
  }

  const mentionError = getSeedanceReferencePromptMentionError(normalizedPrompt, {
    imageCount: images.length,
    videoCount: endpoint === MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID ? 1 : referenceVideos.length,
    audioCount: referenceAudios.length,
  }, 'Muse Video 2');
  if (mentionError) {
    throw new Error(mentionError);
  }

  const input: Record<string, unknown> = {
    prompt: endpoint === MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID || endpoint === MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID
      ? trimmedPrompt
      : normalizedPrompt,
    ...serializeMuseVideo2Input(settings, endpoint),
  };

  if (endpoint === MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID && image) {
    input.image_url = await uploadImageElementToFal(image, { ...options, label: 'Muse Video 2 starting image' });
    options.abortSignal?.throwIfAborted();
    return subscribeForVideoUrl(endpoint, input, options);
  }

  if (endpoint === MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID && sourceVideoUrl) {
    input.video_url = sourceVideoUrl;
  }

  if (images.length > 0) {
    input.reference_image_urls = await collectReferenceUploadUrls(images, options);
  }

  const referenceFiles: ReferenceFile[] = [
    ...referenceVideos.map((file, index): ReferenceFile => ({ kind: 'video', file, index })),
    ...referenceAudios.map((file, index): ReferenceFile => ({ kind: 'audio', file, index })),
  ];
  if (referenceFiles.length > 0) {
    const uploadedFiles = await mapWithConcurrency(referenceFiles, REFERENCE_UPLOAD_CONCURRENCY, async reference => {
      options.abortSignal?.throwIfAborted();
      const realFile = await ensureRealSnapshotFile(reference.file);
      options.abortSignal?.throwIfAborted();
      const url = await uploadBlobToFal(realFile, {
        ...options,
        label: `Muse Video 2 reference ${reference.kind} ${reference.index + 1}`,
      });
      return { kind: reference.kind, url };
    });
    const uploadedVideos = uploadedFiles.filter(file => file.kind === 'video').map(file => file.url);
    const uploadedAudios = uploadedFiles.filter(file => file.kind === 'audio').map(file => file.url);
    if (uploadedVideos.length > 0) {
      input.video_urls = uploadedVideos;
    }
    if (uploadedAudios.length > 0) {
      input.reference_audio_urls = uploadedAudios;
    }
  }

  options.abortSignal?.throwIfAborted();
  return subscribeForVideoUrl(endpoint, input, options);
};
