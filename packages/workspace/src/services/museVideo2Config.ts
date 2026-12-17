import type {
  GenerationFalOptions,
  MuseVideo2AspectRatio,
  MuseVideo2Duration,
  MuseVideo2Resolution,
  MuseVideo2Variant,
} from '../types';
import { normalizeSeedanceReferencePromptMentions } from '../utils/seedancePromptMentions';

export const MUSE_VIDEO_2_MODEL_ID = 'meta/muse-video-2' as const;
export const MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID = 'meta/muse-video-2/text-to-video' as const;
export const MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID = 'meta/muse-video-2/image-to-video' as const;
export const MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID = 'meta/muse-video-2/reference-to-video' as const;
export const MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID = 'meta/muse-video-2/video-to-video' as const;
export const MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID = 'meta/muse-video-2/continue-video' as const;

export type MuseVideo2Endpoint =
  | typeof MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID
  | typeof MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID
  | typeof MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID
  | typeof MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID
  | typeof MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID;

export const isMuseVideo2Model = (modelId: string | undefined): boolean =>
  modelId === MUSE_VIDEO_2_MODEL_ID
  || modelId === MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID
  || modelId === MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID
  || modelId === MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID
  || modelId === MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID
  || modelId === MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID;

export const MUSE_VIDEO_2_DEFAULTS = {
  museVideo2Variant: 'generate',
  museVideo2Resolution: '720p',
  museVideo2AspectRatio: 'auto',
  museVideo2Duration: '5',
} as const satisfies GenerationFalOptions;

export const MUSE_VIDEO_2_REFERENCE_IMAGE_LIMIT = 20;
export const MUSE_VIDEO_2_REFERENCE_VIDEO_LIMIT = 5;
export const MUSE_VIDEO_2_REFERENCE_AUDIO_LIMIT = 5;
export const MUSE_VIDEO_2_MIN_DURATION_SECONDS = 4;
export const MUSE_VIDEO_2_MAX_DURATION_SECONDS = 30;
export const MUSE_VIDEO_2_MIN_INPUT_VIDEO_SECONDS = 4;
export const MUSE_VIDEO_2_MAX_COMBINED_INPUT_VIDEO_SECONDS = 30;
export const MUSE_VIDEO_2_PROMPT_MAX_LENGTH = 10000;
export const MUSE_VIDEO_2_I2V_PROMPT_MAX_LENGTH = 9964;

export const MUSE_VIDEO_2_VARIANT_OPTIONS = [
  { value: 'generate', label: 'Generate' },
  { value: 'continue', label: 'Continue' },
] as const satisfies ReadonlyArray<{ value: MuseVideo2Variant; label: string }>;

export const MUSE_VIDEO_2_RESOLUTION_OPTIONS = [
  { value: '720p', label: '720p' },
] as const satisfies ReadonlyArray<{ value: MuseVideo2Resolution; label: string }>;

export const MUSE_VIDEO_2_ASPECT_RATIO_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '21:9', label: '21:9' },
] as const satisfies ReadonlyArray<{ value: MuseVideo2AspectRatio; label: string }>;

export const isMuseVideo2Variant = (value: unknown): value is MuseVideo2Variant =>
  MUSE_VIDEO_2_VARIANT_OPTIONS.some(option => option.value === value);

export const isMuseVideo2Resolution = (value: unknown): value is MuseVideo2Resolution =>
  MUSE_VIDEO_2_RESOLUTION_OPTIONS.some(option => option.value === value);

export const isMuseVideo2AspectRatio = (value: unknown): value is MuseVideo2AspectRatio =>
  MUSE_VIDEO_2_ASPECT_RATIO_OPTIONS.some(option => option.value === value);

export const isMuseVideo2Duration = (value: unknown): value is MuseVideo2Duration =>
  typeof value === 'string' && /^(?:[4-9]|[12]\d|30)$/.test(value);

export const MUSE_VIDEO_2_DURATION_OPTIONS: ReadonlyArray<{ value: MuseVideo2Duration; label: string }> =
  Array.from(
    { length: MUSE_VIDEO_2_MAX_DURATION_SECONDS - MUSE_VIDEO_2_MIN_DURATION_SECONDS + 1 },
    (_, index) => ({
      value: String(index + MUSE_VIDEO_2_MIN_DURATION_SECONDS),
      label: `${index + MUSE_VIDEO_2_MIN_DURATION_SECONDS}s`,
    }),
  ).filter((option): option is { value: MuseVideo2Duration; label: string } => isMuseVideo2Duration(option.value));

export const hasMuseVideo2PromptMentions = (prompt: string): boolean =>
  /(?<![A-Za-z0-9_@])@(Image|Video|Audio)\d+(?![A-Za-z0-9_])/.test(normalizeSeedanceReferencePromptMentions(prompt));

export const resolveMuseVideo2Endpoint = (input: {
  variant: MuseVideo2Variant;
  hasStartImage: boolean;
  referenceImageCount: number;
  referenceVideoCount: number;
  referenceAudioCount: number;
  hasPromptMentions: boolean;
}): MuseVideo2Endpoint => {
  if (input.variant === 'continue') {
    return MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID;
  }
  if (input.referenceVideoCount > 0) {
    return MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID;
  }
  const hasExplicitReferences = input.referenceImageCount > 0
    || input.referenceAudioCount > 0
    || input.hasPromptMentions;
  if (input.hasStartImage && !hasExplicitReferences) {
    return MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID;
  }
  if (input.hasStartImage || input.referenceImageCount > 0 || input.referenceAudioCount > 0) {
    return MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID;
  }
  return MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID;
};

export const getMuseVideo2PromptMaxLength = (endpoint: MuseVideo2Endpoint): number =>
  endpoint === MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID
    ? MUSE_VIDEO_2_I2V_PROMPT_MAX_LENGTH
    : MUSE_VIDEO_2_PROMPT_MAX_LENGTH;
