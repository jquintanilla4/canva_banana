import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expandSettingControls } from '../../services/canvasAgent/settingControls';
import { FLUX_3_VIDEO_MODEL_ID, GPT_IMAGE_26_MODEL_ID, GROK_IMAGINE_IMAGE_MODEL_ID, WAN_ANIMATE_MODEL_ID } from '../../services/modelConfig';
import { NANO_BANANA_PRO_TEXT_TO_IMAGE_MODEL_ID } from '../../services/nanoBananaConfig';
import { completeRecipeOptions, type RecipeInputIds } from '../../services/nodeGraph/recipeOptions';
import type { NodeRecipe } from '../../services/nodeGraph/types';
import { buildPromptBarModelControls } from '../../services/promptBarConfig';
import { RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID } from '../../services/recraftConfig';
import { NODE_SETTINGS_WRITE_DELAY_MS, useNodeFalSettings, type UseNodeFalSettingsResult } from '../useNodeFalSettings';

const NO_IDS: RecipeInputIds = {};
const gptRecipe = (options: NodeRecipe['options'] = {}): NodeRecipe => ({
  provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image', prompt: 'A red fox', options,
});
const keyframesRecipe: NodeRecipe = {
  provider: 'fal', modelId: FLUX_3_VIDEO_MODEL_ID, modelMode: 'video', prompt: 'A red fox', options: { flux3Variant: 'keyframes', flux3Duration: '10' },
};

type Props = { recipe: NodeRecipe; ids: RecipeInputIds; prompt: string };

const mount = (recipe: NodeRecipe, ids: RecipeInputIds = NO_IDS) => {
  const onChange = vi.fn<(next: NodeRecipe) => void>();
  const initialProps: Props = { recipe, ids, prompt: recipe.prompt };
  const view = renderHook((props: Props) => useNodeFalSettings({ ...props, onChange }), { initialProps });
  return { ...view, onChange, update: (next: Partial<Props>) => view.rerender({ ...initialProps, ...next }) };
};
const controlsOf = ({ controlsInput }: UseNodeFalSettingsResult) => (
  controlsInput ? expandSettingControls(buildPromptBarModelControls(controlsInput) ?? []) : []
);
const settle = () => act(() => { vi.advanceTimersByTime(NODE_SETTINGS_WRITE_DELAY_MS); });

describe('node settings', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('shows the recipe without writing it back', () => {
    const { result, onChange, update } = mount(gptRecipe({ gptImage26Quality: 'low', numImages: 3 }));
    settle();
    expect(result.current.fal).toMatchObject({ gptImage26Quality: 'low', falNumImages: 3 });
    update({ recipe: gptRecipe({ gptImage26Quality: 'low', numImages: 3 }) });
    settle();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('writes the complete settings once for edits made together', () => {
    const { result, onChange, update } = mount(gptRecipe());
    act(() => {
      result.current.controlsInput?.onGptImage26QualityChange?.('low');
      result.current.controlsInput?.onFalNumImagesChange?.(2);
    });
    settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    const [written] = onChange.mock.calls[0];
    expect(written).toMatchObject({ prompt: 'A red fox', options: { gptImage26Quality: 'low', numImages: 2 } });
    expect(completeRecipeOptions(written, { prompt: 'A red fox', ids: NO_IDS })).toEqual(written.options);
    update({ recipe: written });
    settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(result.current.fal.gptImage26Quality).toBe('low');
  });

  it('writes nothing when an edit is taken back in time', () => {
    const { result, onChange } = mount(gptRecipe({ gptImage26Quality: 'high' }));
    act(() => { result.current.controlsInput?.onGptImage26QualityChange?.('low'); });
    act(() => { result.current.controlsInput?.onGptImage26QualityChange?.('high'); });
    settle();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows an outside change such as undo, and drops the edit it overtakes', () => {
    const { result, onChange, update } = mount(gptRecipe({ gptImage26Quality: 'high' }));
    act(() => { result.current.controlsInput?.onGptImage26QualityChange?.('low'); });
    update({ recipe: gptRecipe({ gptImage26Quality: 'medium' }) });
    settle();
    expect(result.current.fal.gptImage26Quality).toBe('medium');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('returns to the old settings when an edit is undone', () => {
    const start = gptRecipe({ gptImage26Quality: 'high' });
    const { result, onChange, update } = mount(start);
    act(() => { result.current.controlsInput?.onGptImage26QualityChange?.('low'); });
    settle();
    update({ recipe: onChange.mock.calls[0][0] });
    update({ recipe: start });
    settle();
    expect(result.current.fal.gptImage26Quality).toBe('high');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps an edit while the prompt and the wires change', () => {
    const { result, onChange, update } = mount(gptRecipe());
    act(() => { result.current.controlsInput?.onGptImage26QualityChange?.('low'); });
    update({ prompt: 'A blue owl', ids: { primaryImageId: 'a' } });
    settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].options.gptImage26Quality).toBe('low');
  });

  it('writes at once when asked, and when it unmounts', () => {
    const first = mount(gptRecipe());
    act(() => { first.result.current.controlsInput?.onGptImage26QualityChange?.('low'); });
    act(() => { first.result.current.flush(); });
    expect(first.onChange).toHaveBeenCalledTimes(1);
    settle();
    expect(first.onChange).toHaveBeenCalledTimes(1);

    const second = mount(gptRecipe());
    act(() => { second.result.current.controlsInput?.onGptImage26QualityChange?.('low'); });
    second.unmount();
    expect(second.onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps an edit that is flushed before it is shown', () => {
    const { result, onChange } = mount(gptRecipe());
    act(() => {
      result.current.controlsInput?.onGptImage26QualityChange?.('low');
      result.current.flush();
    });
    settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].options.gptImage26Quality).toBe('low');
  });

  it('changes the model and fills its settings', () => {
    const { result, onChange, update } = mount(gptRecipe({ numImages: 2 }));
    act(() => { result.current.selectModel(FLUX_3_VIDEO_MODEL_ID); });
    settle();
    const [written] = onChange.mock.calls[0];
    expect(written).toMatchObject({ provider: 'fal', modelId: FLUX_3_VIDEO_MODEL_ID, modelMode: 'video', prompt: 'A red fox' });
    update({ recipe: written });
    settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(controlsOf(result.current).some(({ id }) => id === 'flux3-variant-select')).toBe(true);
  });

  it('follows the keyframe pictures and stores the times a person sets', () => {
    const ids: RecipeInputIds = { referenceImageIds: ['one', 'two', 'three'] };
    const { result, onChange } = mount(keyframesRecipe, ids);
    expect(result.current.fal.flux3KeyframeTimings.map(({ imageId }) => imageId)).toEqual(['one', 'two', 'three']);
    act(() => { result.current.controlsInput?.onFlux3KeyframeTimingChange?.('two', 4); });
    settle();
    expect(onChange.mock.calls[0][0].options.flux3KeyframeTimings).toEqual([
      expect.objectContaining({ imageId: 'one' }), { imageId: 'two', timestampSeconds: 4 }, expect.objectContaining({ imageId: 'three' }),
    ]);
  });

  it('stores colors', () => {
    const { result, onChange } = mount({ ...gptRecipe(), modelId: RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID });
    act(() => { result.current.controlsInput?.onRecraftColorsChange?.(['#010203']); });
    settle();
    expect(onChange.mock.calls[0][0].options.recraftColors).toEqual([{ r: 1, g: 2, b: 3 }]);
  });

  it('shows no controls for a retired model until another model is picked', () => {
    const { result, onChange } = mount({ ...gptRecipe(), modelId: WAN_ANIMATE_MODEL_ID, modelMode: 'video' });
    settle();
    expect(result.current.controlsInput).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    act(() => { result.current.selectModel(GPT_IMAGE_26_MODEL_ID); });
    settle();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatchObject({ modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image' });
  });

  it('keeps an automatic ratio while passing through a model that needs a fixed one', () => {
    const start: NodeRecipe = { ...gptRecipe(), modelId: NANO_BANANA_PRO_TEXT_TO_IMAGE_MODEL_ID, options: {} };
    const { result, onChange, update } = mount(start);
    settle();
    const pick = (modelId: string): NodeRecipe => {
      act(() => { result.current.selectModel(modelId); });
      settle();
      const [written] = onChange.mock.calls[onChange.mock.calls.length - 1];
      update({ recipe: written });
      settle();
      return written;
    };
    expect(pick(GROK_IMAGINE_IMAGE_MODEL_ID).options).toMatchObject({ aspectRatioSelection: 'default', grokImageAspectRatio: '1:1' });
    expect(pick(NANO_BANANA_PRO_TEXT_TO_IMAGE_MODEL_ID).options.aspectRatioSelection).toBe('default');
  });

  it('moves a Google recipe to the picked model', () => {
    const { result, onChange } = mount({ ...gptRecipe(), provider: 'google' });
    expect(result.current.controlsInput).toBeNull();
    act(() => { result.current.selectModel(GPT_IMAGE_26_MODEL_ID); });
    settle();
    expect(onChange.mock.calls[0][0]).toMatchObject({ provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID });
  });
});
