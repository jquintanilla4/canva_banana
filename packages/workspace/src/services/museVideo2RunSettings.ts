import type {
  GenerationFalOptions,
  MuseVideo2AspectRatio,
  MuseVideo2Duration,
  MuseVideo2Resolution,
  MuseVideo2Variant,
} from '../types';
import {
  MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_DEFAULTS,
  isMuseVideo2AspectRatio,
  isMuseVideo2Duration,
  isMuseVideo2Resolution,
  isMuseVideo2Variant,
} from './museVideo2Config';

export interface MuseVideo2RunSettings {
  readonly variant: MuseVideo2Variant;
  readonly resolution: MuseVideo2Resolution;
  readonly aspectRatio: MuseVideo2AspectRatio;
  readonly duration: MuseVideo2Duration;
}

export interface MuseVideo2RunSettingsInput {
  modelId?: string;
  variant?: unknown;
  resolution?: unknown;
  aspectRatio?: unknown;
  duration?: unknown;
}

export const resolveMuseVideo2RunSettings = (input: MuseVideo2RunSettingsInput = {}): MuseVideo2RunSettings => {
  const variant: MuseVideo2Variant = input.modelId === MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID
    ? 'continue'
    : isMuseVideo2Variant(input.variant)
      ? input.variant
      : MUSE_VIDEO_2_DEFAULTS.museVideo2Variant;
  return {
    variant,
    resolution: isMuseVideo2Resolution(input.resolution) ? input.resolution : MUSE_VIDEO_2_DEFAULTS.museVideo2Resolution,
    aspectRatio: isMuseVideo2AspectRatio(input.aspectRatio) ? input.aspectRatio : MUSE_VIDEO_2_DEFAULTS.museVideo2AspectRatio,
    duration: isMuseVideo2Duration(input.duration) ? input.duration : MUSE_VIDEO_2_DEFAULTS.museVideo2Duration,
  };
};

export const serializeMuseVideo2GenerationOptions = (settings: MuseVideo2RunSettings) => ({
  museVideo2Variant: settings.variant,
  museVideo2Resolution: settings.resolution,
  museVideo2AspectRatio: settings.aspectRatio,
  museVideo2Duration: settings.duration,
} satisfies GenerationFalOptions);
