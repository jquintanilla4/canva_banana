import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  FAL_SEEDANCE_2_VIDEO_MODEL_ID,
  FAL_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  SEEDANCE2_VOLCENGINE_MODEL_OPTIONS,
  SEEDANCE_2_VIDEO_MODEL_ID,
  WAN_27_VIDEO_MODEL_ID,
} from '../../services/modelConfig';
import { buildPromptBarModelControls } from '../../services/promptBarConfig';
import { buildFooterPromptBarControlsInput } from '../../services/promptBarSettingsView';
import { getInputModeChange, type VideoInputs } from '../../services/canvasAgent/videoInputMode';
import { fakeCanvasItem } from '../../test/fakeAgentHost';
import { describeSettingsControls } from '../../services/canvasAgent/exposedSettings';
import { useFalSettings } from '../useFalSettings';

const ITEMS = [fakeCanvasItem('picture'), fakeCanvasItem('clip', { mediaType: 'video' })];

const setup = (modelId: string, volcengineModel?: string) => {
  const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
  act(() => { result.current.handleModelModeChange('video'); });
  act(() => { result.current.handleFalModelChange(modelId); });
  if (volcengineModel) act(() => { result.current.handleSeedance2VolcengineModelChange(volcengineModel); });
  const modelControls = () => buildPromptBarModelControls(buildFooterPromptBarControlsInput({
    apiProvider: 'fal', fal: result.current,
    flux3: { onFlux3DurationChange: () => {}, onFlux3KeyframeTimingChange: () => {} },
    hasFirstFrameImage: false, isLoading: false, shouldValidateFalOptions: false, isNumImagesInvalid: false,
  })) ?? [];
  const modeFor = (inputs: VideoInputs) => {
    const change = getInputModeChange(describeSettingsControls(modelControls()), inputs, ITEMS);
    const control = modelControls().find(candidate => candidate.id === change?.control);
    if (change && control && 'onChange' in control) act(() => { (control.onChange as (value: string) => void)(change.value); });
    const modeControl = describeSettingsControls(modelControls()).find(candidate => candidate.options.some(option => option.value === 'reference'));
    return modeControl?.value;
  };
  return { modeFor, modelControls };
};

describe('agent video input mode on the real model controls', () => {
  it.each([
    ['Seedance 2.5 on fal', FAL_SEEDANCE_25_VIDEO_MODEL_ID, 'smart'],
    ['Seedance 2.5 on Jimeng', JIMENG_SEEDANCE_25_VIDEO_MODEL_ID, 'smart'],
    ['Seedance 2 on fal', FAL_SEEDANCE_2_VIDEO_MODEL_ID, 'smart'],
    ['Seedance 2 on Jimeng', JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, 'smart'],
    ['Seedance on Volcengine', SEEDANCE_2_VIDEO_MODEL_ID, 'smart'],
    ['MiniMax H3', MINIMAX_H3_VIDEO_MODEL_ID, 'standard'],
    ['Wan 2.7', WAN_27_VIDEO_MODEL_ID, 'smart'],
  ])('%s animates a picture from its first frame and keeps references as references', (_name, modelId, frameMode) => {
    const { modeFor } = setup(modelId);
    expect(modeFor({ firstFrameId: 'picture', referenceIds: [] })).toBe(frameMode);
    expect(modeFor({ referenceIds: ['picture'] })).toBe('reference');
    expect(modeFor({ referenceIds: [] })).toBe(frameMode);
    expect(modeFor({ firstFrameId: 'clip', referenceIds: [] })).toBe('reference');
  });

  it('behaves the same for every Seedance version behind the Volcengine entry', () => {
    expect(SEEDANCE2_VOLCENGINE_MODEL_OPTIONS.length).toBeGreaterThan(1);
    for (const { value: version } of SEEDANCE2_VOLCENGINE_MODEL_OPTIONS) {
      const { modeFor } = setup(SEEDANCE_2_VIDEO_MODEL_ID, version);
      expect(modeFor({ firstFrameId: 'picture', referenceIds: [] })).toBe('smart');
      expect(modeFor({ referenceIds: ['picture'] })).toBe('reference');
    }
  });
});
