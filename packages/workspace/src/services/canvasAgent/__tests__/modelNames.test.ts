import { describe, expect, it } from 'vitest';
import english from '../../../../../localization/en.json';
import japanese from '../../../../../localization/ja.json';
import korean from '../../../../../localization/ko-KR.json';
import chinese from '../../../../../localization/zh-CN.json';
import { blindModelNames, createModelNameScrubber, PLAIN_MODEL_NAMES } from '../modelNames';

const PROVIDERS = /(?<![a-z0-9])(?:fal|ark|jimeng|volcengine|tokenhub|qianwen|byteplus|bytedance|doubao)(?![a-z])|即梦|火山|千问|豆包/i;
const SETTING_KEYS = /^(?:model|picker|ark|generation)\./;

describe('model names', () => {
  it.each(Object.entries({ english, japanese, korean, chinese }))('leaves no provider name in the %s text of model settings', (_language, catalogue) => {
    const { scrub } = blindModelNames(new Map());
    const texts = Object.entries(catalogue).filter(([key]) => SETTING_KEYS.test(key)).map(([key, text]) => `${key}: ${text}`);
    expect(texts.length).toBeGreaterThan(300);
    expect(texts.filter(text => PROVIDERS.test(scrub(text.slice(text.indexOf(':')))))).toEqual([]);
    ['model.hint.grokOriginal', 'model.hint.grokSafety'].forEach(key => expect(texts.find(text => text.startsWith(key))).not.toMatch(PROVIDERS));
  });

  it('hides Fal as a word and leaves words that contain it', () => {
    const { scrub } = blindModelNames(new Map());
    expect(scrub('Requires your Fal account. False starts in Falmouth, a falcon.')).toBe('Requires your the model account. False starts in Falmouth, a falcon.');
  });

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

  it('scrubs endpoint addresses and whole names from provider errors', () => {
    const { scrub } = blindModelNames(new Map());
    expect(scrub('fal-ai/nano-banana-pro/edit: 422')).toBe('the model: 422');
    expect(scrub('POST https://queue.fal.run/openai/gpt-image-2.6 failed')).toBe('POST the model failed');
    expect(scrub('openai/gpt-image-2.6/sunburst is down.')).toBe('the model is down.');
    expect(scrub('GPT Image 2.6 Sunburst refused this and/or that')).toBe('the model refused this and/or that');
  });

  it('scrubs model and provider names from setting text', () => {
    const scrub = createModelNameScrubber(['Flux 3', 'Kling v4', 'Seedance 2 (FAL)', 'GPT Image 2.5', 'Wan Vision Enhancer']);
    expect(scrub('Select Flux 3 duration')).toBe('Select the model duration');
    expect(scrub('Select a source video for Kling v4 Edit.')).toBe('Select a source video for the model Edit.');
    expect(scrub('Seedance 2 (FAL) 1080p on Jimeng')).toBe('the model 1080p on the model');
    expect(scrub('Select Jimeng Seedance 2 channel', 'Swift Otter')).toBe('Select Swift Otter channel');
    expect(scrub('Describe the first Kling v4 shot', 'Swift Otter')).toBe('Describe the first Swift Otter shot');
    expect(scrub('seedance2.0fast')).toBe('the model');
    expect(scrub('GPT Image 2.5 quality')).toBe('the model quality');
    expect(scrub('Wanted aspect ratio, I\'ve got it, gpt')).toBe('Wanted aspect ratio, I\'ve got it, gpt');
    expect(PLAIN_MODEL_NAMES.scrub('Flux 3')).toBe('Flux 3');
  });
});
