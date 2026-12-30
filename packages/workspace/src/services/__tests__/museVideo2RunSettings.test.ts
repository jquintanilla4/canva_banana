import { describe, expect, it } from 'vitest';
import {
  MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_DEFAULTS,
  MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID,
  getMuseVideo2PromptMaxLength,
  hasMuseVideo2PromptMentions,
  resolveMuseVideo2Endpoint,
} from '../museVideo2Config';
import { resolveMuseVideo2RunSettings, serializeMuseVideo2GenerationOptions } from '../museVideo2RunSettings';
import { serializeMuseVideo2Input } from '../fal/museVideo2';

describe('Muse Video 2 run settings', () => {
  it('resolves defaults and accepts valid options', () => {
    expect(resolveMuseVideo2RunSettings()).toEqual({
      variant: 'generate',
      resolution: '720p',
      aspectRatio: 'auto',
      duration: '5',
    });
    expect(resolveMuseVideo2RunSettings({
      variant: 'continue',
      resolution: '720p',
      aspectRatio: '21:9',
      duration: '30',
    })).toEqual({
      variant: 'continue',
      resolution: '720p',
      aspectRatio: '21:9',
      duration: '30',
    });
    expect(resolveMuseVideo2RunSettings({ modelId: MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID }).variant).toBe('continue');
    expect(resolveMuseVideo2RunSettings({
      modelId: MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
      variant: 'generate',
    }).variant).toBe('continue');
  });

  it('repairs invalid values to defaults', () => {
    expect(resolveMuseVideo2RunSettings({
      variant: 'invalid',
      resolution: '1080p',
      aspectRatio: '2:1',
      duration: '31',
    })).toEqual({
      variant: MUSE_VIDEO_2_DEFAULTS.museVideo2Variant,
      resolution: MUSE_VIDEO_2_DEFAULTS.museVideo2Resolution,
      aspectRatio: MUSE_VIDEO_2_DEFAULTS.museVideo2AspectRatio,
      duration: MUSE_VIDEO_2_DEFAULTS.museVideo2Duration,
    });
    expect(resolveMuseVideo2RunSettings({ duration: '3' }).duration).toBe('5');
  });

  it('serializes generation options and fal inputs across all five endpoints', () => {
    const autoSettings = resolveMuseVideo2RunSettings({
      variant: 'generate',
      resolution: '720p',
      aspectRatio: 'auto',
      duration: '12',
    });
    expect(serializeMuseVideo2GenerationOptions(autoSettings)).toEqual({
      museVideo2Variant: 'generate',
      museVideo2Resolution: '720p',
      museVideo2AspectRatio: 'auto',
      museVideo2Duration: '12',
    });
    expect(serializeMuseVideo2Input(autoSettings, MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID)).toEqual({
      duration: 12,
      resolution: '720p',
      aspect_ratio: '16:9',
    });
    expect(serializeMuseVideo2Input(autoSettings, MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID)).toEqual({
      duration: 12,
      resolution: '720p',
      aspect_ratio: '16:9',
    });
    expect(serializeMuseVideo2Input(autoSettings, MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID)).toEqual({
      duration: 12,
      resolution: '720p',
    });
    expect(serializeMuseVideo2Input(autoSettings, MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID)).toEqual({
      duration: 12,
      resolution: '720p',
    });
    expect(serializeMuseVideo2Input(autoSettings, MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID)).toEqual({
      duration: 12,
      resolution: '720p',
    });

    const explicitRatio = resolveMuseVideo2RunSettings({ aspectRatio: '9:16', duration: '4' });
    for (const endpoint of [
      MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
    ]) {
      expect(serializeMuseVideo2Input(explicitRatio, endpoint)).toEqual({
        duration: 4,
        resolution: '720p',
        aspect_ratio: '9:16',
      });
    }
  });

  it('routes inputs to the expected endpoint and checks prompt mentions and limits', () => {
    expect(resolveMuseVideo2Endpoint({
      variant: 'generate',
      hasStartImage: false,
      referenceImageCount: 0,
      referenceVideoCount: 0,
      referenceAudioCount: 0,
      hasPromptMentions: false,
    })).toBe(MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID);
    expect(resolveMuseVideo2Endpoint({
      variant: 'generate',
      hasStartImage: true,
      referenceImageCount: 0,
      referenceVideoCount: 0,
      referenceAudioCount: 0,
      hasPromptMentions: false,
    })).toBe(MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID);
    expect(resolveMuseVideo2Endpoint({
      variant: 'generate',
      hasStartImage: true,
      referenceImageCount: 0,
      referenceVideoCount: 0,
      referenceAudioCount: 0,
      hasPromptMentions: true,
    })).toBe(MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID);
    expect(resolveMuseVideo2Endpoint({
      variant: 'generate',
      hasStartImage: false,
      referenceImageCount: 0,
      referenceVideoCount: 0,
      referenceAudioCount: 1,
      hasPromptMentions: false,
    })).toBe(MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID);
    expect(resolveMuseVideo2Endpoint({
      variant: 'generate',
      hasStartImage: false,
      referenceImageCount: 2,
      referenceVideoCount: 1,
      referenceAudioCount: 1,
      hasPromptMentions: false,
    })).toBe(MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID);
    expect(resolveMuseVideo2Endpoint({
      variant: 'continue',
      hasStartImage: false,
      referenceImageCount: 1,
      referenceVideoCount: 0,
      referenceAudioCount: 1,
      hasPromptMentions: false,
    })).toBe(MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID);

    expect(hasMuseVideo2PromptMentions('Use @image 1 and @audio 2')).toBe(true);
    expect(hasMuseVideo2PromptMentions('email@image1.com')).toBe(false);
    expect(getMuseVideo2PromptMaxLength(MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID)).toBe(9964);
    expect(getMuseVideo2PromptMaxLength(MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID)).toBe(10000);
  });
});
