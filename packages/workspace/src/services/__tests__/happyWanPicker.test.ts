import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFalSettings } from '../../hooks/useFalSettings';
import { applyBlindTestMode } from '../blindTestService';
import { formatMessage, localeOptions } from '../../../../localization/index.mjs';
import { getNewVideoPromptBarDefaults } from '../../utils/videoPromptBarDefaults';
import { buildEmbeddedVideoGenerationProviderInput, getEmbeddedVideoProvider } from '../../utils/embeddedVideoRouting';
import { resolveGenerationTransferModelId } from '../../utils/generationTransferSettings';
import type { GenerationInputs } from '../../types';
import { FAL_VIDEO_MODEL_OPTIONS, MINIMAX_H3_VIDEO_MODEL_ID, normalizeFalModelId } from '../modelConfig';
import {
  HAPPY_WAN_ENDPOINTS,
  HAPPY_WAN_VIDEO_MODEL_ID,
  QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID,
  isHappyWanVideoModel,
  getHappyWanAction,
  migrateSavedHappyWanModelId,
  resolveHappyWanSettings,
} from '../happyWanConfig';

const legacySettings = Object.assign(resolveHappyWanSettings({ action: 'extend', duration: 45, audio: false }), { provider: 'qianwen' });

describe('HappyWan picker identities', () => {
  it.each([
    'Continue from the first frame as the bird takes flight.',
    'Pick up where the first frame leaves off as the bird takes flight.',
    '이어서 새가 날아오르는 장면을 보여 주세요.',
  ])('requires a source for generic continuation: %s', prompt => {
    expect(getHappyWanAction(prompt, false)).toBe('generate');
    expect(getHappyWanAction(prompt, true)).toBe('extend');
    expect(getHappyWanAction('Extend this video', false)).toBe('extend');
  });

  it('keeps localized HappyWan labels from replacing blind-test codenames', () => {
    const options = FAL_VIDEO_MODEL_OPTIONS.filter(option => option.value === HAPPY_WAN_VIDEO_MODEL_ID || option.value === QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID);
    const aliases = new Map([[HAPPY_WAN_VIDEO_MODEL_ID, 'Swift Falcon'], [QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID, 'Silent Panther']]);
    expect(applyBlindTestMode(options, aliases, true)).toEqual(options.map(option => ({ ...option, label: aliases.get(option.value), labelKey: undefined })));
  });
  it.each([
    [HAPPY_WAN_VIDEO_MODEL_ID, 'HappyWan', 'fal'],
    [QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID, 'HappyWan (QW)', 'qianwen'],
  ] as const)('registers %s with its provider and exact localized label', (modelId, label, provider) => {
    const option = FAL_VIDEO_MODEL_OPTIONS.find(option => option.value === modelId);
    expect(option).toMatchObject({ value: modelId, label });
    expect(option && 'labelKey' in option ? localeOptions.map(locale => formatMessage(locale.id, option.labelKey)) : []).toEqual(localeOptions.map(() => label));
    expect(isHappyWanVideoModel(modelId)).toBe(true);
    expect(normalizeFalModelId(modelId)).toBe(modelId);
    expect(getEmbeddedVideoProvider(modelId)).toBe(provider);
  });

  it.each(Object.values(HAPPY_WAN_ENDPOINTS))('keeps legacy endpoint %s on FAL', modelId => {
    expect(normalizeFalModelId(modelId)).toBe(HAPPY_WAN_VIDEO_MODEL_ID);
    expect(migrateSavedHappyWanModelId(modelId, legacySettings)).toBe(modelId);
    expect(getEmbeddedVideoProvider(modelId)).toBe('fal');
  });

  it.each(['provider', 'settings'] as const)('loads a saved Qianwen %s marker into the explicit model selection', marker => {
    const saved: GenerationInputs = {
      kind: 'video', provider: marker === 'provider' ? 'qianwen' : 'fal', modelId: HAPPY_WAN_VIDEO_MODEL_ID,
      prompt: 'Extend this video with a wider shot', sourceVideoId: 'source',
      falOptions: { happyWan: marker === 'settings' ? legacySettings : resolveHappyWanSettings({ action: 'extend', duration: 45, audio: false }) },
    };
    expect(resolveGenerationTransferModelId(saved)).toBe(QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID);
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    act(() => { expect(result.current.applyGenerationSettings(saved)).toBe(true); });
    expect(result.current.falVideoModelId).toBe(QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID);
    expect(result.current.happyWan).toMatchObject({ action: 'extend', duration: 45, audio: false });
    expect(result.current.happyWan).not.toHaveProperty('provider');
  });

  it('routes the current FAL bar by selection after stale Qianwen settings survive', () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    const bar = {
      ...getNewVideoPromptBarDefaults(result.current),
      id: 'bar', assignedAreaId: null, x: 0, y: 0, width: 400, height: 100,
      modelId: HAPPY_WAN_VIDEO_MODEL_ID,
      prompt: 'A moving scene', falOptions: { happyWan: legacySettings },
    };
    const request = buildEmbeddedVideoGenerationProviderInput(bar, bar.modelId);
    expect(request.provider).toBe('fal');
    expect(request.falOptions?.happyWan).not.toHaveProperty('provider');
    expect(migrateSavedHappyWanModelId(MINIMAX_H3_VIDEO_MODEL_ID, legacySettings)).toBe(MINIMAX_H3_VIDEO_MODEL_ID);
  });

  it('preserves a restored extension whose prompt only describes what happens next', () => {
    const { result } = renderHook(() => useFalSettings({ apiProvider: 'fal' }));
    const bar = {
      ...getNewVideoPromptBarDefaults(result.current),
      id: 'bar', assignedAreaId: 'area', x: 0, y: 0, width: 400, height: 100,
      modelId: QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID,
      prompt: 'Keep the camera panning', falOptions: { happyWan: legacySettings },
    };
    expect(buildEmbeddedVideoGenerationProviderInput(bar, bar.modelId, false, 'source').falOptions?.happyWan?.action).toBe('extend');
    expect(buildEmbeddedVideoGenerationProviderInput(bar, bar.modelId).falOptions?.happyWan?.action).toBe('generate');
  });
});
