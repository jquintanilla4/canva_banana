import type { FalVideoResult, GenerateVideoOptions } from './types';
import { englishMessage, type UiMessage } from '../../localization/uiMessage';
import { collectReferenceUploadUrls, REFERENCE_UPLOAD_CONCURRENCY, uploadBlobToFal } from './media';
import { mapWithConcurrency } from '../../utils/mapWithConcurrency';
import { convertReferencePromptMentionsToOrderedLabels, getSeedanceReferencePromptMentionError } from '../../utils/seedancePromptMentions';
import { ensureRealSnapshotFile } from '../snapshotService';
import { isSeedance25AudioReferenceFormatSupported } from '../../utils/seedance25References';
import { HAPPY_WAN_ENDPOINTS, HAPPY_WAN_OUTPUT_OPTIONS, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID, getHappyWanAction, getHappyWanReferenceLimits, getHappyWanRoute, resolveHappyWanSettings } from '../happyWanConfig';

export class HappyWanInputError extends Error {
  constructor(readonly uiMessage: Extract<UiMessage, { key: string }>) {
    super(englishMessage(uiMessage.key, uiMessage.values));
    this.name = 'HappyWanInputError';
  }
}

type SubscribeForVideoUrl = (
  modelId: string,
  input: Record<string, unknown>,
  options: Pick<GenerateVideoOptions, 'onQueueUpdate' | 'onPhaseUpdate' | 'jobId' | 'abortSignal'>,
) => Promise<FalVideoResult>;

type ReferenceFile = { kind: 'video' | 'audio'; file: File; index: number };

const isSupportedReferenceVideo = (file: File): boolean => {
  const mimeType = file.type.split(';', 1)[0].trim().toLowerCase();
  return ['', 'application/octet-stream', 'binary/octet-stream'].includes(mimeType)
    ? /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(file.name)
    : mimeType.startsWith('video/');
};

export const generateHappyWanVideo = async (
  prompt: string,
  image: HTMLImageElement | null,
  options: GenerateVideoOptions,
  subscribeForVideoUrl: SubscribeForVideoUrl,
): Promise<FalVideoResult> => {
  options.abortSignal?.throwIfAborted();
  if (options.modelId === QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID) throw new Error('Qianwen HappyWan requires the Qianwen video service.');
  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) throw new Error('HappyWan requires a prompt.');
  if (trimmedPrompt.length > 25000) throw new Error('HappyWan prompts support up to 25,000 characters.');
  const sourceVideoUrl = options.sourceVideoUrl?.trim();
  const settings = resolveHappyWanSettings(options.happyWan, options.modelId, getHappyWanAction(trimmedPrompt, Boolean(sourceVideoUrl)));
  const images = options.referenceImages ?? [];
  const videos = options.referenceVideos ?? [];
  const audios = options.referenceAudios ?? [];
  const hasReferences = images.length + videos.length + audios.length > 0;
  const hasFrames = Boolean(image || options.tailImage);
  const limits = getHappyWanReferenceLimits(settings.action);

  if (options.elementImages?.length) throw new Error('HappyWan does not support element image inputs. Use reference images instead.');
  if (options.sourceAudioUrl) throw new Error('HappyWan requires audio references instead of a source audio input.');
  if (settings.action === 'generate') {
    if (sourceVideoUrl) throw new Error('HappyWan Generate does not accept a source video. Use Edit, Extend, or video references.');
    if (hasReferences && hasFrames) throw new Error('HappyWan cannot combine start or end frames with references.');
  } else {
    if (!sourceVideoUrl) throw new Error(`HappyWan ${settings.action === 'edit' ? 'Edit' : 'Extend'} requires a source video.`);
    if (hasFrames) throw new Error('HappyWan Edit and Extend do not support start or end frames.');
  }
  if (images.length > limits.images) throw new Error(`HappyWan ${settings.action} supports up to ${limits.images} reference images.`);
  if (videos.length > limits.videos) throw new Error(`HappyWan ${settings.action} supports up to ${limits.videos} reference videos.`);
  if (audios.length > limits.audios) throw new Error(`HappyWan ${settings.action} supports up to ${limits.audios} reference audios.`);
  if (videos.some(file => !isSupportedReferenceVideo(file))) {
    throw new Error('HappyWan video references must be video files.');
  }
  if (audios.some(file => !isSeedance25AudioReferenceFormatSupported(file))) {
    throw new HappyWanInputError({ key: 'model.happyWan.audioReferenceFormat' });
  }
  const mentionError = getSeedanceReferencePromptMentionError(trimmedPrompt, {
    imageCount: images.length,
    videoCount: videos.length + (settings.action === 'generate' ? 0 : 1),
    audioCount: audios.length,
  }, 'HappyWan');
  if (mentionError) throw new Error(mentionError);

  const endpoint = HAPPY_WAN_ENDPOINTS[getHappyWanRoute(settings.action, hasFrames, hasReferences)];
  const outputOptions = HAPPY_WAN_OUTPUT_OPTIONS[settings.action];
  const input: Record<string, unknown> = {
    prompt: convertReferencePromptMentionsToOrderedLabels(trimmedPrompt),
    resolution: settings.resolution,
    audio: settings.audio,
    ...(outputOptions.duration !== 'source' ? { duration: settings.duration } : {}),
    ...(outputOptions.aspectRatio !== 'source' ? { aspect_ratio: settings.aspectRatio } : {}),
    ...(settings.action !== 'generate' ? { video_url: sourceVideoUrl } : {}),
  };
  if (images.length) input.reference_image_urls = await collectReferenceUploadUrls(images, options);
  const files: ReferenceFile[] = [
    ...videos.map((file, index): ReferenceFile => ({ kind: 'video', file, index })),
    ...audios.map((file, index): ReferenceFile => ({ kind: 'audio', file, index })),
  ];
  const uploadedFiles = await mapWithConcurrency(files, REFERENCE_UPLOAD_CONCURRENCY, async reference => {
    options.abortSignal?.throwIfAborted();
    const file = await ensureRealSnapshotFile(reference.file);
    options.abortSignal?.throwIfAborted();
    const url = await uploadBlobToFal(file, { ...options, label: `HappyWan reference ${reference.kind} ${reference.index + 1}` });
    return { kind: reference.kind, url };
  });
  if (videos.length) input.reference_video_urls = uploadedFiles.filter(file => file.kind === 'video').map(file => file.url);
  if (audios.length) input.reference_audio_urls = uploadedFiles.filter(file => file.kind === 'audio').map(file => file.url);
  if (hasFrames) {
    const frames = [image, options.tailImage].filter((frame): frame is HTMLImageElement => Boolean(frame));
    const urls = await collectReferenceUploadUrls(frames, options);
    if (image) input.start_image_url = urls[0];
    if (options.tailImage) input.end_image_url = urls[image ? 1 : 0];
  }
  options.abortSignal?.throwIfAborted();
  return subscribeForVideoUrl(endpoint, input, options);
};
