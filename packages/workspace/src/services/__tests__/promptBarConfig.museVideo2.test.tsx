import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFalSettings } from '../../hooks/useFalSettings';
import { PromptBarModelControlList, type PromptBarSelectControl } from '../../components/promptBarControls';
import type { GenerationInputs } from '../../types';
import { resolveGenerationTransferOptions } from '../../utils/generationTransferSettings';
import {
  MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_DEFAULTS,
  MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_MODEL_ID,
  MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID,
  MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID,
  isMuseVideo2Model,
} from '../museVideo2Config';
import { buildPromptBarModelControls, getPromptBarModelOptions } from '../promptBarConfig';
import { buildFooterPromptBarControlsInput } from '../promptBarSettingsView';

const savedGeneration: GenerationInputs = {
  kind: 'video',
  provider: 'fal',
  modelId: MUSE_VIDEO_2_MODEL_ID,
  modelMode: 'video',
  prompt: 'A red panda climbs down a sunlit branch',
};

const footerInput = (fal: ReturnType<typeof useFalSettings>, isLoading = false) => buildFooterPromptBarControlsInput({
  apiProvider: 'fal',
  fal,
  flux3: { onFlux3DurationChange: vi.fn(), onFlux3KeyframeTimingChange: vi.fn() },
  hasFirstFrameImage: false,
  isLoading,
  shouldValidateFalOptions: false,
  isNumImagesInvalid: false,
});

const getSelects = (input: ReturnType<typeof footerInput>) => (buildPromptBarModelControls(input) ?? [])
  .filter((control): control is PromptBarSelectControl => !control.kind || control.kind === 'select');

describe('Muse Video 2 prompt settings and controls', () => {
  it('exposes one unified model option and renders variant, aspect ratio, fixed 720p resolution, and 4-30s duration controls', () => {
    expect(getPromptBarModelOptions('video').filter(option => isMuseVideo2Model(option.value))).toEqual([
      { value: MUSE_VIDEO_2_MODEL_ID, label: 'Muse Video 2' },
    ]);

    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    act(() => {
      result.current.handleModelModeChange('video');
      result.current.handleFalModelChange(MUSE_VIDEO_2_MODEL_ID);
    });

    const controls = getSelects(footerInput(result.current));
    expect(controls.map(control => control.id)).toEqual([
      'muse-video-2-variant-select',
      'muse-video-2-aspect-ratio-select',
      'muse-video-2-resolution-select',
      'muse-video-2-duration-select',
    ]);
    expect(controls.map(control => control.value)).toEqual(['generate', 'auto', '720p', '5']);
    expect(controls[0].options.map(option => option.value)).toEqual(['generate', 'continue']);
    expect(controls[1].options.map(option => option.value)).toEqual(['auto', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9']);
    expect(controls[2].options).toEqual([{ value: '720p', label: '720p' }]);
    expect(controls[3].options.map(option => option.value)).toEqual(
      Array.from({ length: 27 }, (_, index) => String(index + 4)),
    );

    render(<PromptBarModelControlList controls={controls} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Select Muse Video 2 variant' }));
    fireEvent.click(screen.getByRole('option', { name: 'Continue' }));
    expect(result.current.museVideo2Variant).toBe('continue');
  });

  it('normalizes all five endpoint aliases to the unified selector and infers Continue from the continue endpoint', () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    for (const alias of [
      MUSE_VIDEO_2_TEXT_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_IMAGE_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_REFERENCE_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_VIDEO_TO_VIDEO_MODEL_ID,
      MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID,
    ]) {
      act(() => {
        expect(result.current.applyGenerationSettings({
          ...savedGeneration,
          modelId: alias,
          falOptions: { museVideo2AspectRatio: '21:9', museVideo2Duration: '12' },
        })).toBe(true);
      });
      expect(result.current).toMatchObject({
        falVideoModelId: MUSE_VIDEO_2_MODEL_ID,
        isMuseVideo2Model: true,
        museVideo2Variant: alias === MUSE_VIDEO_2_CONTINUE_VIDEO_MODEL_ID ? 'continue' : 'generate',
        museVideo2Resolution: '720p',
        museVideo2AspectRatio: '21:9',
        museVideo2Duration: '12',
      });
    }

    const invalid = {
      ...savedGeneration,
      falOptions: {
        museVideo2Variant: 'unknown',
        museVideo2Resolution: '1080p',
        museVideo2AspectRatio: 'source',
        museVideo2Duration: '31',
      },
    } as unknown as GenerationInputs;
    expect(resolveGenerationTransferOptions(invalid, MUSE_VIDEO_2_MODEL_ID)).toMatchObject(MUSE_VIDEO_2_DEFAULTS);
  });
});
