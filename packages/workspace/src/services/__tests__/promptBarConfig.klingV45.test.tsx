import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFalSettings } from '../../hooks/useFalSettings';
import { PromptBarModelControlList, type PromptBarSelectControl } from '../../components/promptBarControls';
import type { GenerationInputs } from '../../types';
import { resolveGenerationTransferOptions } from '../../utils/generationTransferSettings';
import {
  KLING_V45_DEFAULTS,
  KLING_V45_DRAFT_TO_VIDEO_MODEL_ID,
  KLING_V45_IMAGE_TO_VIDEO_MODEL_ID,
  KLING_V45_TEXT_TO_VIDEO_MODEL_ID,
  KLING_V45_VIDEO_MODEL_ID,
  isKlingV45VideoModel,
} from '../klingV45Config';
import { buildPromptBarModelControls, getPromptBarModelOptions } from '../promptBarConfig';
import { buildFooterPromptBarControlsInput } from '../promptBarSettingsView';

const savedGeneration: GenerationInputs = {
  kind: 'video',
  provider: 'fal',
  modelId: KLING_V45_VIDEO_MODEL_ID,
  modelMode: 'video',
  prompt: 'A lighthouse keeper climbing stairs',
};

const footerInput = (
  fal: ReturnType<typeof useFalSettings>,
  { hasFirstFrameImage = false, hasLastFrameImage = false, isLoading = false } = {},
) => buildFooterPromptBarControlsInput({
  apiProvider: 'fal',
  fal,
  flux3: { onFlux3DurationChange: vi.fn(), onFlux3KeyframeTimingChange: vi.fn() },
  hasFirstFrameImage,
  hasLastFrameImage,
  isLoading,
  shouldValidateFalOptions: false,
  isNumImagesInvalid: false,
});

const getSelects = (input: ReturnType<typeof footerInput>) => (buildPromptBarModelControls(input) ?? [])
  .filter((control): control is PromptBarSelectControl => !control.kind || control.kind === 'select');

describe('Kling 4.5 Preview prompt settings and controls', () => {
  it('exposes one unified model option and renders aspect ratio, duration, and resolution with draft highlight', () => {
    expect(getPromptBarModelOptions('video').filter(option => isKlingV45VideoModel(option.value))).toEqual([
      { value: KLING_V45_VIDEO_MODEL_ID, label: 'Kling 4.5 Preview' },
    ]);

    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    act(() => {
      result.current.handleModelModeChange('video');
      result.current.handleFalModelChange(KLING_V45_VIDEO_MODEL_ID);
    });

    const controls = getSelects(footerInput(result.current));
    expect(controls.map(control => control.id)).toEqual([
      'kling-v45-aspect-ratio-select',
      'kling-v45-duration-select',
      'kling-v45-resolution-select',
    ]);
    expect(controls.map(control => control.value)).toEqual(['16:9', '10', '1080p']);
    expect(controls[0].options.map(option => option.value)).toEqual(['auto', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9']);
    expect(controls[1].options.map(option => option.value)).toEqual(['auto', ...Array.from({ length: 43 }, (_, index) => String(index + 3))]);
    expect(controls[2].draftModeActive).toBe(false);

    render(<PromptBarModelControlList controls={controls} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Select Kling 4.5 Preview resolution' }));
    fireEvent.click(screen.getByRole('option', { name: '480p (Draft)' }));
    expect(result.current.klingV45Resolution).toBe('480p');

    const draftControls = getSelects(footerInput(result.current));
    expect(draftControls[2]).toMatchObject({ value: '480p', draftModeActive: true });
  });

  it('locks aspect ratio to Source when either a start frame or end frame is selected', () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    act(() => {
      result.current.handleModelModeChange('video');
      result.current.handleFalModelChange(KLING_V45_VIDEO_MODEL_ID);
    });

    for (const frameFlags of [{ hasFirstFrameImage: true }, { hasLastFrameImage: true }]) {
      const controls = getSelects(footerInput(result.current, frameFlags));
      expect(controls[0]).toMatchObject({
        value: 'source',
        disabled: true,
        options: [{ value: 'source', label: 'Source' }],
      });
    }
  });

  it('normalizes all three endpoint aliases to the unified selector and repairs invalid transfer options', () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    for (const alias of [KLING_V45_TEXT_TO_VIDEO_MODEL_ID, KLING_V45_IMAGE_TO_VIDEO_MODEL_ID, KLING_V45_DRAFT_TO_VIDEO_MODEL_ID]) {
      act(() => {
        expect(result.current.applyGenerationSettings({
          ...savedGeneration,
          modelId: alias,
          falOptions: { klingV45Resolution: '480p', klingV45AspectRatio: '4:3', klingV45Duration: 'auto' },
        })).toBe(true);
      });
      expect(result.current).toMatchObject({
        falVideoModelId: KLING_V45_VIDEO_MODEL_ID,
        isKlingV45VideoModel: true,
        klingV45Resolution: '480p',
        klingV45AspectRatio: '4:3',
        klingV45Duration: 'auto',
      });
    }

    const invalid = {
      ...savedGeneration,
      falOptions: { klingV45Resolution: '720p', klingV45AspectRatio: 'source', klingV45Duration: '46' },
    } as unknown as GenerationInputs;
    expect(resolveGenerationTransferOptions(invalid, KLING_V45_VIDEO_MODEL_ID)).toMatchObject(KLING_V45_DEFAULTS);
  });
});
