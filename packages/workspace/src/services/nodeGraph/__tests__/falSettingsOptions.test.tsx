import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { useFalSettings, type GenerationSetterKey, type UseFalSettingsResult } from '../../../hooks/useFalSettings';
import { NODE_SETTINGS_WRITE_DELAY_MS, useNodeFalSettings } from '../../../hooks/useNodeFalSettings';
import type { GenerationTransferOptions } from '../../../utils/generationTransferSettings';
import { expandSettingControls, type SettingControl } from '../../canvasAgent/settingControls';
import { buildPromptBarModelControls, getPromptBarModelOptions } from '../../promptBarConfig';
import { getSeedanceVideoPickerModelId } from '../../seedanceVideoPicker';
import { FAL_OPTION_STATE_KEYS, readGenerationOptions } from '../falSettingsOptions';
import { BASE_RECIPE_OPTIONS, completeRecipeOptions, dropRunSpecificOptions, pickSentOptions, type RecipeInputIds } from '../recipeOptions';
import type { NodeRecipe } from '../types';
import { IMAGE_CASES, VIDEO_CASES, type ModelCase } from './modelCases';

type Wiring = { name: string; ids: RecipeInputIds };

const PROMPT = 'A red fox';
const IMAGE_WIRINGS: readonly Wiring[] = [{ name: 'no source', ids: {} }, { name: 'a source', ids: { primaryImageId: 'start' } }];
const VIDEO_WIRINGS: readonly Wiring[] = [
  { name: 'no start', ids: { referenceImageIds: ['one', 'two'] } },
  { name: 'a start', ids: { primaryImageId: 'start' } },
  { name: 'a source video', ids: { sourceVideoId: 'clip' } },
];

const recipeOf = ({ modelId, options }: ModelCase, modelMode: NodeRecipe['modelMode']): NodeRecipe => ({
  provider: 'fal', modelId, modelMode, prompt: PROMPT, options,
});

const SWEEP = [
  ...IMAGE_CASES.flatMap(testCase => IMAGE_WIRINGS.map(wiring => ({ ...testCase, wiring, recipe: recipeOf(testCase, 'image') }))),
  ...VIDEO_CASES.flatMap(testCase => VIDEO_WIRINGS.map(wiring => ({ ...testCase, wiring, recipe: recipeOf(testCase, 'video') }))),
].map(row => ({ ...row, title: `${row.name} with ${row.wiring.name}` }));

const onlyState = (options: GenerationTransferOptions): GenerationTransferOptions => Object.fromEntries(
  Object.entries(options).filter(([key, value]) => key in FAL_OPTION_STATE_KEYS && value !== undefined),
);

const mountSettings = (recipe: NodeRecipe, ids: RecipeInputIds) => {
  const onChange = vi.fn<(next: NodeRecipe) => void>();
  const view = renderHook(
    (props: { recipe: NodeRecipe }) => useNodeFalSettings({ recipe: props.recipe, prompt: PROMPT, ids, onChange, tokenHubSeedanceEnabled: true }),
    { initialProps: { recipe } },
  );
  const readControls = (): SettingControl[] => {
    const { controlsInput } = view.result.current;
    return controlsInput ? expandSettingControls(buildPromptBarModelControls(controlsInput) ?? []) : [];
  };
  return { ...view, onChange, readControls };
};

const settle = () => act(() => { vi.advanceTimersByTime(NODE_SETTINGS_WRITE_DELAY_MS); });

describe('option key map', () => {
  it('covers exactly the settings a saved generation can restore', () => {
    expectTypeOf<keyof typeof FAL_OPTION_STATE_KEYS>().toEqualTypeOf<GenerationSetterKey>();
    expectTypeOf<(typeof FAL_OPTION_STATE_KEYS)[GenerationSetterKey]>().toExtend<keyof UseFalSettingsResult>();
    const uncovered = Object.keys(FAL_OPTION_STATE_KEYS).filter(key => !(key in BASE_RECIPE_OPTIONS));
    expect(uncovered).toEqual(['ideogram46ContextWindowBox']);
  });
});

describe('a new node', () => {
  it('starts with the settings a new prompt bar starts with', () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    const footer = dropRunSpecificOptions(readGenerationOptions(result.current));
    expect(BASE_RECIPE_OPTIONS).toMatchObject(footer);
  });
});

describe('round trip', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it.each(SWEEP)('$title reads back what was stored', ({ recipe, wiring }) => {
    const inputs = { prompt: PROMPT, ids: wiring.ids };
    const completed = completeRecipeOptions(recipe, inputs);
    expect(completeRecipeOptions({ ...recipe, options: completed }, inputs)).toEqual(completed);

    const { result, onChange } = mountSettings(recipe, wiring.ids);
    settle();
    expect(result.current.fal.falModelId).toBe(recipe.modelId);
    expect(result.current.fal.falModelMode).toBe(recipe.modelMode);
    expect(readGenerationOptions(result.current.fal)).toEqual(onlyState(completed));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('locks Kling 4.5 Preview aspect ratio to source when only an end frame is wired', () => {
    const klingCase = VIDEO_CASES.find(candidate => candidate.modelId === 'kling/v4.5-preview');
    expect(klingCase).toBeDefined();
    const { readControls } = mountSettings(recipeOf(klingCase!, 'video'), { videoLastFrameImageId: 'end' });
    settle();
    expect(readControls().find(control => control.id === 'kling-v45-aspect-ratio-select')).toMatchObject({ disabled: true, value: 'source' });
  });

  it.each(SWEEP)('$title keeps every choice of every control', ({ recipe, wiring }) => {
    const { result, onChange, readControls, rerender } = mountSettings(recipe, wiring.ids);
    const controls = readControls();
    const start: NodeRecipe = { ...recipe, options: completeRecipeOptions(recipe, { prompt: PROMPT, ids: wiring.ids }) };
    const sentAtStart = pickSentOptions(start, start.options);
    controls.filter(control => !control.disabled).forEach(({ id }) => {
      const choices = readControls().find(control => control.id === id)?.options.filter(option => !option.disabled && option.value !== 'placeholder') ?? [];
      choices.forEach(({ value }) => {
        rerender({ recipe: start });
        const control = readControls().find(candidate => candidate.id === id);
        if (!control || control.value === value || control.options.every(option => option.value !== value)) return;
        onChange.mockClear();
        act(() => { control.apply(value); });
        settle();
        const label = `${id}=${value}`;
        expect(onChange, label).toHaveBeenCalledTimes(1);
        const [written] = onChange.mock.calls[0];
        rerender({ recipe: written });
        settle();
        expect(onChange, label).toHaveBeenCalledTimes(1);
        expect(readControls().find(candidate => candidate.id === id)?.value ?? value, label).toBe(value);
        expect(readGenerationOptions(result.current.fal), label).toEqual(onlyState(written.options));
        expect(completeRecipeOptions(written, { prompt: PROMPT, ids: wiring.ids }), label).toEqual(written.options);
        expect(pickSentOptions(written, written.options), label).not.toEqual(sentAtStart);
      });
    });
  });

  it.each([...IMAGE_CASES, ...VIDEO_CASES].map(testCase => ({
    ...testCase, recipe: recipeOf(testCase, IMAGE_CASES.includes(testCase) ? 'image' : 'video'),
  })))('$name moves to every other model and stores what it shows', ({ recipe }) => {
    const start: NodeRecipe = { ...recipe, options: completeRecipeOptions(recipe, { prompt: PROMPT, ids: {} }) };
    const { result, onChange, rerender } = mountSettings(start, {});
    [...getPromptBarModelOptions('image'), ...getPromptBarModelOptions('video', true)].forEach(({ value }) => {
      rerender({ recipe: start });
      onChange.mockClear();
      act(() => { result.current.selectModel(value); });
      settle();
      const written = onChange.mock.calls[0]?.[0] ?? start;
      rerender({ recipe: written });
      settle();
      expect(getSeedanceVideoPickerModelId(written.modelId, written.options.seedance2VolcengineModel), value).toBe(
        onChange.mock.calls.length > 0 ? value : getSeedanceVideoPickerModelId(start.modelId, start.options.seedance2VolcengineModel),
      );
      expect(onChange.mock.calls.length, value).toBeLessThanOrEqual(1);
      expect(readGenerationOptions(result.current.fal), value).toEqual(onlyState(written.options));
      expect(completeRecipeOptions(written, { prompt: PROMPT, ids: {} }), value).toEqual(written.options);
    });
  });
});
