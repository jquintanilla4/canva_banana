import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getEditSizeChanges } from '../../services/canvasAgent/editOutputSize';
import { FAL_IMAGE_MODEL_OPTIONS } from '../../services/modelConfig';
import { buildPromptBarModelControls } from '../../services/promptBarConfig';
import { buildFooterPromptBarControlsInput } from '../../services/promptBarSettingsView';
import { describeSettingsControls } from '../../services/canvasAgent/exposedSettings';
import { useFalSettings } from '../useFalSettings';

const readControls = (label: string) => {
  const modelId = FAL_IMAGE_MODEL_OPTIONS.find(option => option.label === label)!.value;
  const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
  act(() => { result.current.handleModelModeChange('image'); });
  act(() => { result.current.handleFalModelChange(modelId); });
  return describeSettingsControls(buildPromptBarModelControls(buildFooterPromptBarControlsInput({
    apiProvider: 'fal', fal: result.current,
    flux3: { onFlux3DurationChange: () => {}, onFlux3KeyframeTimingChange: () => {} },
    hasFirstFrameImage: true, isLoading: false, shouldValidateFalOptions: false, isNumImagesInvalid: false,
  })) ?? []);
};

const pickSizes = (label: string, width: number, height: number) => {
  const controls = readControls(label);
  const changes = getEditSizeChanges(controls, { width, height });
  return Object.fromEntries(controls.filter(control => /size|resolution|aspect/.test(control.id))
    .map(control => [control.id, changes.find(change => change.control === control.id)?.value ?? control.value]));
};

describe('edit output size on the real image model controls', () => {
  it.each([
    ['GPT Image 2.6 Sunburst', 3072, 1728, { 'fal-gpt-image-26-size-select': '2560x1440' }],
    ['GPT Image 2.6 Sunburst', 1024, 1024, { 'fal-gpt-image-26-size-select': 'square_hd' }],
    ['GPT Image 2.6 Sunburst', 1000, 5000, { 'fal-gpt-image-26-size-select': 'auto' }],
    ['GPT Image 2.5 (TokenHub)', 3072, 1728, { 'tokenhub-gpt-image-25-size-select': '2560x1440' }],
    ['Seedream 5.5', 1088, 608, { 'fal-seedream-55-size-select': 'auto_1K' }],
    ['Seedream 5.5', 3072, 1728, { 'fal-seedream-55-size-select': 'auto_2K' }],
    ['Seedream 5.5 (VE)', 3072, 1728, { 'fal-seedream-55-size-select': 'auto_2K' }],
    ['NanoBanana 2.1', 3072, 1728, { 'fal-aspect-ratio-select': 'default', 'fal-resolution-select': '2K' }],
    ['NanoBanana 2.1 (TokenHub)', 4096, 4096, { 'tokenhub-nano-banana-aspect-ratio-select': 'default', 'tokenhub-nano-banana-resolution-select': '4K' }],
    ['NanoBanana 3', 3072, 1728, { 'fal-nano-banana-3-aspect-ratio-select': 'auto', 'fal-nano-banana-3-resolution-select': '2K' }],
    ['NanoBanana 3', 4096, 4096, { 'fal-nano-banana-3-aspect-ratio-select': 'auto', 'fal-nano-banana-3-resolution-select': '4K' }],
    ['NanoBanana 3', 8192, 8192, { 'fal-nano-banana-3-aspect-ratio-select': 'auto', 'fal-nano-banana-3-resolution-select': '8K' }],
    ['FLUX 3.1', 3072, 1728, { 'flux3-image-aspect-ratio-select': 'auto', 'flux3-image-resolution-select': '2k' }],
    ['Grok Imagine 2.0', 1500, 1500, { 'grok-image-aspect-ratio-select': 'auto', 'grok-image-resolution-select': '1.5k' }],
    ['Ideogram 4.6', 2560, 1440, { 'fal-ideogram-46-size-select': '2560x1440' }],
    ['Ideogram 4.6', 4096, 2304, { 'fal-ideogram-46-size-select': '4096x2304' }],
    ['Krea 3', 3072, 1728, { 'fal-krea-3-size-select': 'auto' }],
  ])('%s edits a %sx%s picture at the closest size', (label, width, height, expected) => {
    expect(pickSizes(label, width, height)).toMatchObject(expected);
  });

  it('changes nothing besides size, and nothing when the source size is unknown', () => {
    for (const { label } of FAL_IMAGE_MODEL_OPTIONS) {
      const controls = readControls(label);
      expect(getEditSizeChanges(controls, { width: 3072, height: 1728 }).filter(change => !/size|resolution|aspect/.test(change.control))).toEqual([]);
      expect(getEditSizeChanges(controls, { width: 0, height: 0 })).toEqual([]);
    }
  });
});
