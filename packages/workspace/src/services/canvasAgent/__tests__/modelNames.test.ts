import { describe, expect, it } from 'vitest';
import { blindModelNames, PLAIN_MODEL_NAMES } from '../modelNames';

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
});
