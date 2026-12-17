import type { GenerationFalOptions, KlingV45AspectRatio, KlingV45Duration, KlingV45Resolution } from '../types';

export const KLING_V45_VIDEO_MODEL_ID = 'kling/v4.5-preview' as const;
export const KLING_V45_TEXT_TO_VIDEO_MODEL_ID = 'kling/v4.5-preview/text-to-video' as const;
export const KLING_V45_IMAGE_TO_VIDEO_MODEL_ID = 'kling/v4.5-preview/image-to-video' as const;
export const KLING_V45_DRAFT_TO_VIDEO_MODEL_ID = 'kling/v4.5-preview/draft-to-video' as const;

export type KlingV45Endpoint =
  | typeof KLING_V45_TEXT_TO_VIDEO_MODEL_ID
  | typeof KLING_V45_IMAGE_TO_VIDEO_MODEL_ID
  | typeof KLING_V45_DRAFT_TO_VIDEO_MODEL_ID;

export const isKlingV45VideoModel = (modelId: string | undefined): boolean =>
  modelId === KLING_V45_VIDEO_MODEL_ID
  || modelId === KLING_V45_TEXT_TO_VIDEO_MODEL_ID
  || modelId === KLING_V45_IMAGE_TO_VIDEO_MODEL_ID
  || modelId === KLING_V45_DRAFT_TO_VIDEO_MODEL_ID;

export const KLING_V45_DEFAULTS = {
  klingV45Resolution: '1080p',
  klingV45AspectRatio: '16:9',
  klingV45Duration: '10',
} as const satisfies GenerationFalOptions;

export const KLING_V45_IMAGE_MAX_BYTES = 30 * 1024 * 1024;
export const KLING_V45_IMAGE_MIN_SIDE_PX = 300;
export const KLING_V45_IMAGE_MIN_ASPECT_RATIO = 0.4;
export const KLING_V45_IMAGE_MAX_ASPECT_RATIO = 2.5;
export const KLING_V45_MAX_ENGLISH_PROMPT_CHARS = 52000;
export const KLING_V45_MAX_OTHER_PROMPT_CHARS = 22000;

export const KLING_V45_RESOLUTION_OPTIONS = [
  { value: '1080p', label: '1080p' },
  { value: '480p', label: '480p (Draft)' },
] as const satisfies ReadonlyArray<{ value: KlingV45Resolution; label: string }>;

export const KLING_V45_ASPECT_RATIO_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
  { value: '4:3', label: '4:3' },
  { value: '3:4', label: '3:4' },
  { value: '21:9', label: '21:9' },
] as const satisfies ReadonlyArray<{ value: KlingV45AspectRatio; label: string }>;

export const isKlingV45Resolution = (value: unknown): value is KlingV45Resolution =>
  KLING_V45_RESOLUTION_OPTIONS.some(option => option.value === value);

export const isKlingV45AspectRatio = (value: unknown): value is KlingV45AspectRatio =>
  KLING_V45_ASPECT_RATIO_OPTIONS.some(option => option.value === value);

export const isKlingV45Duration = (value: unknown): value is KlingV45Duration =>
  value === 'auto' || (typeof value === 'string' && /^(?:[3-9]|[1-3]\d|4[0-5])$/.test(value));

export const KLING_V45_DURATION_OPTIONS: ReadonlyArray<{ value: KlingV45Duration; label: string }> = [
  { value: 'auto', label: 'Auto' },
  ...Array.from({ length: 43 }, (_, index) => ({ value: String(index + 3), label: `${index + 3}s` }))
    .filter((option): option is { value: KlingV45Duration; label: string } => isKlingV45Duration(option.value)),
];

export const isKlingV45PromptWithinLimit = (prompt: string): boolean => {
  let englishCount = 0;
  let otherCount = 0;
  for (const char of prompt) {
    const code = char.charCodeAt(0);
    if (code <= 0x7f) {
      englishCount += 1;
    } else {
      otherCount += 1;
    }
  }
  return englishCount / KLING_V45_MAX_ENGLISH_PROMPT_CHARS + otherCount / KLING_V45_MAX_OTHER_PROMPT_CHARS <= 1;
};

export type KlingV45ImageDimensionsErrorCode = 'min_size' | 'aspect_ratio';

export const getKlingV45ImageDimensionsErrorCode = (width: number, height: number): KlingV45ImageDimensionsErrorCode | null => {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  if (width < KLING_V45_IMAGE_MIN_SIDE_PX || height < KLING_V45_IMAGE_MIN_SIDE_PX) {
    return 'min_size';
  }
  const ratio = width / height;
  if (ratio < KLING_V45_IMAGE_MIN_ASPECT_RATIO || ratio > KLING_V45_IMAGE_MAX_ASPECT_RATIO) {
    return 'aspect_ratio';
  }
  return null;
};

export const getKlingV45ImageDimensionsError = (width: number, height: number, label = 'Image'): string | null => {
  const code = getKlingV45ImageDimensionsErrorCode(width, height);
  if (code === 'min_size') {
    return `${label} must be at least ${KLING_V45_IMAGE_MIN_SIDE_PX}x${KLING_V45_IMAGE_MIN_SIDE_PX} pixels for Kling 4.5 Preview.`;
  }
  if (code === 'aspect_ratio') {
    return `${label} aspect ratio must be between 2:5 and 5:2 for Kling 4.5 Preview.`;
  }
  return null;
};

const KLING_V45_IMAGE_MENTION_ALIAS_REGEX = /(?<![A-Za-z0-9_@])@\s*image[_\s]*([12])(?![A-Za-z0-9_])/gi;

export const normalizeKlingV45PromptMentions = (prompt: string): string =>
  prompt.replace(KLING_V45_IMAGE_MENTION_ALIAS_REGEX, (_, indexText: string) => `@image_${indexText}`);
