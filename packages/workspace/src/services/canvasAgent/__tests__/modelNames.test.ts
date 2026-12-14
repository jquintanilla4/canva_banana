import { describe, expect, it } from 'vitest';
import { blindModelNames, createModelNameScrubber, PLAIN_MODEL_NAMES } from '../modelNames';

describe('model names', () => {
  it('passes real ids and labels through when blind test is off', () => {
    expect(PLAIN_MODEL_NAMES.exposeId('fal-ai/flux')).toBe('fal-ai/flux');
    expect(PLAIN_MODEL_NAMES.describe('fal-ai/flux', 'Flux')).toBe('Flux');
    expect(PLAIN_MODEL_NAMES.describe(undefined, 'Flux')).toBe('Flux');
  });

  it('swaps ids for the codenames the app shows and maps them back', () => {
    const names = blindModelNames(new Map());
    const codename = names.exposeId('fal-ai/flux');
    expect(codename).not.toContain('flux');
    expect(names.exposeId('fal-ai/flux')).toBe(codename);
    expect(names.resolveId(codename)).toBe('fal-ai/flux');
    expect(names.resolveId('fal-ai/flux')).toBeNull();
    expect(names.describe('fal-ai/flux', 'Flux')).toBe(codename);
  });

  it('hides a saved label that has no model id', () => {
    expect(blindModelNames(new Map()).describe(undefined, 'Flux')).toBeUndefined();
  });

  it('scrubs model and provider names from setting text', () => {
    const scrub = createModelNameScrubber(['Flux 3', 'Kling v4', 'Seedance 2 (FAL)', 'GPT Image 2.5', 'Wan Vision Enhancer']);
    expect(scrub('Select Flux 3 duration')).toBe('Select the model duration');
    expect(scrub('Select a source video for Kling v4 Edit.')).toBe('Select a source video for the model Edit.');
    expect(scrub('Seedance 2 (FAL) 1080p on Jimeng')).toBe('the model 1080p on the model');
    expect(scrub('Select Jimeng Seedance 2 channel', 'Swift Otter')).toBe('Select Swift Otter channel');
    expect(scrub('Describe the first Kling v4 shot', 'Swift Otter')).toBe('Describe the first Swift Otter shot');
    expect(scrub('seedance2.0fast')).toBe('the model');
    expect(scrub('GPT Image 2.5 quality')).toBe('the model Image 2.5 quality');
    expect(scrub('Wanted aspect ratio, I\'ve got it, gpt')).toBe('Wanted aspect ratio, I\'ve got it, gpt');
    expect(PLAIN_MODEL_NAMES.scrub('Flux 3')).toBe('Flux 3');
  });
});
