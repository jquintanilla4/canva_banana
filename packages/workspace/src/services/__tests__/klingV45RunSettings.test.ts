import { describe, expect, it } from 'vitest';
import {
  KLING_V45_DEFAULTS,
  KLING_V45_IMAGE_TO_VIDEO_MODEL_ID,
  KLING_V45_TEXT_TO_VIDEO_MODEL_ID,
  getKlingV45ImageDimensionsError,
  isKlingV45PromptWithinLimit,
  normalizeKlingV45PromptMentions,
} from '../klingV45Config';
import { resolveKlingV45RunSettings, serializeKlingV45GenerationOptions } from '../klingV45RunSettings';
import { serializeKlingV45Input } from '../fal/klingV45';

describe('Kling 4.5 Preview run settings', () => {
  it('resolves defaults and accepts valid options', () => {
    expect(resolveKlingV45RunSettings()).toEqual({
      resolution: '1080p',
      aspectRatio: '16:9',
      duration: '10',
    });
    expect(resolveKlingV45RunSettings({
      resolution: '480p',
      aspectRatio: 'auto',
      duration: 'auto',
    })).toEqual({
      resolution: '480p',
      aspectRatio: 'auto',
      duration: 'auto',
    });
    expect(resolveKlingV45RunSettings({
      resolution: '1080p',
      aspectRatio: '4:3',
      duration: '45',
    })).toEqual({
      resolution: '1080p',
      aspectRatio: '4:3',
      duration: '45',
    });
  });

  it('repairs invalid values to defaults', () => {
    expect(resolveKlingV45RunSettings({
      resolution: '720p',
      aspectRatio: 'source',
      duration: '46',
    })).toEqual({
      resolution: KLING_V45_DEFAULTS.klingV45Resolution,
      aspectRatio: KLING_V45_DEFAULTS.klingV45AspectRatio,
      duration: KLING_V45_DEFAULTS.klingV45Duration,
    });
    expect(resolveKlingV45RunSettings({ duration: '2' }).duration).toBe('10');
  });

  it('serializes generation options and fal inputs for text-to-video and image-to-video', () => {
    const autoDraft = resolveKlingV45RunSettings({
      resolution: '480p',
      aspectRatio: '21:9',
      duration: 'auto',
    });
    expect(serializeKlingV45GenerationOptions(autoDraft)).toEqual({
      klingV45Resolution: '480p',
      klingV45AspectRatio: '21:9',
      klingV45Duration: 'auto',
    });
    expect(serializeKlingV45Input(autoDraft, KLING_V45_TEXT_TO_VIDEO_MODEL_ID)).toEqual({
      resolution: '480p',
      duration: null,
      enable_safety_checker: true,
      aspect_ratio: '21:9',
    });
    expect(serializeKlingV45Input(autoDraft, KLING_V45_IMAGE_TO_VIDEO_MODEL_ID)).toEqual({
      resolution: '480p',
      duration: null,
      enable_safety_checker: true,
    });
  });

  it('validates prompt length, image dimensions, and normalizes frame mentions', () => {
    expect(isKlingV45PromptWithinLimit('a'.repeat(52000))).toBe(true);
    expect(isKlingV45PromptWithinLimit('a'.repeat(52001))).toBe(false);
    expect(isKlingV45PromptWithinLimit('あ'.repeat(22000))).toBe(true);
    expect(isKlingV45PromptWithinLimit('あ'.repeat(22001))).toBe(false);

    expect(getKlingV45ImageDimensionsError(300, 300)).toBeNull();
    expect(getKlingV45ImageDimensionsError(299, 500, 'Start frame')).toContain('300x300');
    expect(getKlingV45ImageDimensionsError(300, 1000, 'End frame')).toContain('2:5 and 5:2');
    expect(getKlingV45ImageDimensionsError(1000, 300, 'Start frame')).toContain('2:5 and 5:2');

    expect(normalizeKlingV45PromptMentions('Push in from @Image1 to @ image 2 and keep @image_1')).toBe(
      'Push in from @image_1 to @image_2 and keep @image_1',
    );
  });
});
