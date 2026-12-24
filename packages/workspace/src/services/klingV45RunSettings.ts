import type { GenerationFalOptions, KlingV45AspectRatio, KlingV45Duration, KlingV45Resolution } from '../types';
import {
  KLING_V45_DEFAULTS,
  isKlingV45AspectRatio,
  isKlingV45Duration,
  isKlingV45Resolution,
} from './klingV45Config';

export interface KlingV45RunSettings {
  readonly resolution: KlingV45Resolution;
  readonly aspectRatio: KlingV45AspectRatio;
  readonly duration: KlingV45Duration;
}

export interface KlingV45RunSettingsInput {
  resolution?: unknown;
  aspectRatio?: unknown;
  duration?: unknown;
}

export const resolveKlingV45RunSettings = (input: KlingV45RunSettingsInput = {}): KlingV45RunSettings => ({
  resolution: isKlingV45Resolution(input.resolution) ? input.resolution : KLING_V45_DEFAULTS.klingV45Resolution,
  aspectRatio: isKlingV45AspectRatio(input.aspectRatio) ? input.aspectRatio : KLING_V45_DEFAULTS.klingV45AspectRatio,
  duration: isKlingV45Duration(input.duration) ? input.duration : KLING_V45_DEFAULTS.klingV45Duration,
});

export const serializeKlingV45GenerationOptions = (settings: KlingV45RunSettings) => ({
  klingV45Resolution: settings.resolution,
  klingV45AspectRatio: settings.aspectRatio,
  klingV45Duration: settings.duration,
} satisfies GenerationFalOptions);
