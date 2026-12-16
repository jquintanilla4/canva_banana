import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PromptBarControl } from '../../components/promptBarControls';
import { getRecipeProvider } from '../../services/nodeGraph/providerInput';
import { applyStoredControlEdit, buildStoredControlsInput, type NodeControlsContext, type StoredControlEdit } from '../../services/nodeGraph/nodeControls';
import { FAL_OPTION_STATE_KEYS } from '../../services/nodeGraph/falSettingsOptions';
import { BASE_RECIPE_OPTIONS, completeRecipeOptions, type RecipeInputIds } from '../../services/nodeGraph/recipeOptions';
import type { NodeRecipe } from '../../services/nodeGraph/types';
import { buildPromptBarModelControls, getPromptBarModelOptions, type PromptBarControlsInput } from '../../services/promptBarConfig';
import { GPT_IMAGE_26_MODEL_ID } from '../../services/gptImage26Config';
import { resolveSeedanceVideoPickerSelection } from '../../services/seedanceVideoPicker';
import { useNodeFalSettings } from '../useNodeFalSettings';

const WIRED: RecipeInputIds = {
  primaryImageId: 'first', videoLastFrameImageId: 'last', referenceImageIds: ['one', 'two'], referenceVideoIds: [], referenceAudioIds: [],
  elementImageIds: ['element'], sourceVideoId: 'clip', sourceAudioId: 'voice',
};
const UNWIRED: RecipeInputIds = {};

const recipeOf = (modelId: string, modelMode: 'image' | 'video', options: NodeRecipe['options'] = BASE_RECIPE_OPTIONS): NodeRecipe => ({
  provider: getRecipeProvider({ provider: 'fal', modelId }), modelId, modelMode, prompt: 'A red fox', options,
});

const MODELS = (['image', 'video'] as const).flatMap(mode => getPromptBarModelOptions(mode, true).map(({ value, label }) => ({ mode, value, label })));

const pickRecipe = (pickerId: string, mode: 'image' | 'video'): NodeRecipe => {
  const seedance = resolveSeedanceVideoPickerSelection(pickerId);
  return seedance ? recipeOf(seedance.modelId, mode, { ...BASE_RECIPE_OPTIONS, seedance2VolcengineModel: seedance.model }) : recipeOf(pickerId, mode);
};

const CASES = MODELS.flatMap(({ mode, value, label }) => {
  const recipe = pickRecipe(value, mode);
  return [
    { name: `${label} alone`, recipe, ids: UNWIRED },
    { name: `${label} wired`, recipe, ids: WIRED },
    { name: `${label} from nothing`, recipe: { ...recipe, options: {} }, ids: UNWIRED },
  ];
});

const describeControl = (control: PromptBarControl): unknown => JSON.parse(JSON.stringify(control));
const controlsOf = (input: PromptBarControlsInput | null): unknown[] => (input ? buildPromptBarModelControls(input) ?? [] : []).map(describeControl);

const mountEngine = ({ recipe, prompt, ids }: NodeControlsContext, onChange: (next: NodeRecipe) => void = () => undefined) => (
  renderHook(() => useNodeFalSettings({ recipe, prompt, ids, onChange, tokenHubSeedanceEnabled: true })).result
);

describe('controls drawn from stored settings', () => {
  it('covers the whole model list', () => {
    expect(CASES.length).toBeGreaterThan(60);
  });

  it.each(CASES)('$name matches the mounted settings', ({ recipe, ids }) => {
    const context = { recipe, prompt: recipe.prompt, ids, tokenHubSeedanceEnabled: true };
    const stored = controlsOf(buildStoredControlsInput(context));
    expect(buildStoredControlsInput(context)).not.toBeNull();
    expect(stored).toEqual(controlsOf(mountEngine(context).current.controlsInput));
  });

  it.each(CASES)('$name shows the values a run would send', ({ recipe, ids }) => {
    const input = buildStoredControlsInput({ recipe, prompt: recipe.prompt, ids, tokenHubSeedanceEnabled: true });
    const sent = completeRecipeOptions(recipe, { prompt: recipe.prompt, ids });
    const shown = Object.entries(input ?? {});
    const compared = Object.entries(FAL_OPTION_STATE_KEYS).flatMap(([option, state]) => {
      const value = shown.find(([key]) => key === state);
      return value ? [[value[1], Object.entries(sent).find(([key]) => key === option)?.[1]]] : [];
    });
    expect(compared.length).toBeGreaterThan(50);
    compared.forEach(([value, expected]) => expect(value).toEqual(expected));
  });

  it.each(MODELS)('$label still matches after every setting is changed', ({ value, mode }) => {
    let recipe = pickRecipe(value, mode);
    const { result, rerender } = renderHook(() => useNodeFalSettings({
      recipe, prompt: recipe.prompt, ids: UNWIRED, tokenHubSeedanceEnabled: true, onChange: next => { recipe = next; },
    }));
    const readControls = () => (result.current.controlsInput ? buildPromptBarModelControls(result.current.controlsInput) ?? [] : []);
    readControls().map(({ id }) => id).forEach(id => {
      const control = readControls().find(candidate => candidate.id === id);
      if (!control || (control.kind && control.kind !== 'select') || !('options' in control)) return;
      const last = control.options.filter(option => !option.disabled).at(-1);
      act(() => control.onChange(last?.value ?? control.value));
      act(() => result.current.flush());
      rerender();
      expect(controlsOf(buildStoredControlsInput({ recipe, prompt: recipe.prompt, ids: UNWIRED, tokenHubSeedanceEnabled: true }))).toEqual(controlsOf(result.current.controlsInput));
    });
  });

  it('hands an edit made before the settings mount to the mounted settings', () => {
    const recipe = recipeOf(GPT_IMAGE_26_MODEL_ID, 'image');
    const context = { recipe, prompt: '', ids: UNWIRED };
    const edits: StoredControlEdit[] = [];
    buildStoredControlsInput(context, edit => edits.push(edit))?.onFalNumImagesChange?.(3);
    const onChange = vi.fn<(next: NodeRecipe) => void>();
    const engine = mountEngine(context, onChange);
    act(() => {
      const { controlsInput } = engine.current;
      if (controlsInput) edits.forEach(edit => applyStoredControlEdit(controlsInput, edit));
    });
    act(() => engine.current.flush());
    expect(edits).toHaveLength(1);
    expect(onChange.mock.calls[0][0].options.numImages).toBe(3);
  });

  it('has nothing to show for a retired model', () => {
    expect(buildStoredControlsInput({ recipe: recipeOf('fal-ai/retired', 'image'), prompt: '', ids: UNWIRED })).toBeNull();
  });
});
