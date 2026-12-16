import { act, render } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { FLUX_3_VIDEO_MODEL_ID, GPT_IMAGE_26_MODEL_ID } from '../../../services/modelConfig';
import type { NodeRecipe } from '../../../services/nodeGraph/types';
import { NodeSettingsScratch, type NodeSettingsScratchHandle } from '../NodeSettingsScratch';

const recipe: NodeRecipe = {
  provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image', prompt: 'A red fox', options: { gptImage26Quality: 'high' },
};

const openScratch = () => {
  const ref = createRef<NodeSettingsScratchHandle>();
  const view = render(<NodeSettingsScratch ref={ref} />);
  act(() => { ref.current?.open({ recipe, prompt: recipe.prompt, ids: {} }); });
  const instance = () => {
    const current = ref.current?.current();
    if (!current) throw new Error('The scratch settings are closed');
    return current;
  };
  return { ...view, ref, instance };
};

describe('NodeSettingsScratch', () => {
  it('reads and changes the settings of a recipe without showing anything', () => {
    const { container, instance } = openScratch();
    expect(container.childElementCount).toBe(0);
    expect(instance().isReady()).toBe(true);
    const quality = () => instance().readControls().find(control => control.options.some(({ value }) => value === 'medium') && control.value !== '');
    expect(quality()?.value).toBe('high');
    act(() => { quality()?.apply('low'); });
    let written: NodeRecipe | undefined;
    act(() => { written = instance().readRecipe(); });
    expect(written?.options.gptImage26Quality).toBe('low');
    expect(recipe.options.gptImage26Quality).toBe('high');
  });

  it('changes the model, and starts fresh when it opens again', () => {
    const { ref, instance } = openScratch();
    act(() => { instance().selectModel(FLUX_3_VIDEO_MODEL_ID); });
    let written: NodeRecipe | undefined;
    act(() => { written = instance().readRecipe(); });
    expect(written).toMatchObject({ modelId: FLUX_3_VIDEO_MODEL_ID, modelMode: 'video' });
    act(() => { ref.current?.open({ recipe, prompt: recipe.prompt, ids: {} }); });
    expect(instance().readRecipe()).toBe(recipe);
    act(() => { ref.current?.close(); });
    expect(ref.current?.current()).toBeNull();
  });
});
