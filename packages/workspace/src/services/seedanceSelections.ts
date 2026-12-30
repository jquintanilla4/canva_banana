import type { Seedance2Variant } from '../types';
import type {
  JimengSeedance2ModelVersionSelectionValue,
  Seedance25AspectRatioSelectionValue,
  Seedance25DurationSelectionValue,
  Seedance2AspectRatioSelectionValue,
  Seedance2ResolutionSelectionValue,
  Seedance2VolcengineDurationSelectionValue,
  Seedance2VolcengineModelSelectionValue,
} from './modelConfig';
import {
  JIMENG_SEEDANCE_25_VIDEO_MODEL_ID,
  JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  getProviderSafeSeedance2Variant,
  getVolcengineSafeSeedance2Settings,
  isSeedance2DurationSelectionValue,
  isSeedance2VideoModel,
  isVolcengineSeedance2VideoModel,
  normalizeJimengSeedance25AspectRatio,
  normalizeJimengSeedance25Duration,
} from './modelConfig';

const getJimengSafeSeedance2Resolution = (
  resolution: Seedance2ResolutionSelectionValue,
  modelVersion: JimengSeedance2ModelVersionSelectionValue,
): Seedance2ResolutionSelectionValue => (
  resolution === '480p' || ((resolution === '1080p' || resolution === '4k') && modelVersion !== 'seedance2.0_vip') ? '720p' : resolution
);

export type SeedanceSelections = {
  seedance2Variant: Seedance2Variant;
  seedance2JimengModelVersion: JimengSeedance2ModelVersionSelectionValue;
  seedance2VolcengineModel: Seedance2VolcengineModelSelectionValue;
  seedance2AspectRatio: Seedance2AspectRatioSelectionValue;
  seedance2Resolution: Seedance2ResolutionSelectionValue;
  seedance2Duration: Seedance2VolcengineDurationSelectionValue;
  seedance2CameraFixed: boolean;
  seedance25AspectRatio: Seedance25AspectRatioSelectionValue;
  seedance25Duration: Seedance25DurationSelectionValue;
};

export const normalizeSeedanceSelections = (
  modelId: string,
  current: SeedanceSelections,
  hasFirstFrame = false,
): SeedanceSelections => {
  if (modelId === JIMENG_SEEDANCE_25_VIDEO_MODEL_ID) {
    return {
      ...current,
      seedance25AspectRatio: normalizeJimengSeedance25AspectRatio(current.seedance25AspectRatio),
      seedance25Duration: normalizeJimengSeedance25Duration(current.seedance25Duration),
    };
  }
  if (!isSeedance2VideoModel(modelId)) return current;
  if (isVolcengineSeedance2VideoModel(modelId)) {
    const { seedance2Variant, seedance2AspectRatio, seedance2Resolution, seedance2Duration, seedance2CameraFixed } = current;
    return {
      ...current,
      ...getVolcengineSafeSeedance2Settings(current.seedance2VolcengineModel, {
        seedance2Variant, seedance2AspectRatio, seedance2Resolution, seedance2Duration, seedance2CameraFixed,
      }, hasFirstFrame),
    };
  }
  const isJimeng = modelId === JIMENG_SEEDANCE_2_VIDEO_MODEL_ID;
  const falSafeResolution = current.seedance2Resolution === '4k' ? '1080p' : current.seedance2Resolution;
  return {
    ...current,
    seedance2Variant: getProviderSafeSeedance2Variant(modelId, current.seedance2Variant),
    seedance2AspectRatio: isJimeng && current.seedance2AspectRatio === 'adaptive' ? '16:9' : current.seedance2AspectRatio,
    seedance2Resolution: isJimeng
      ? getJimengSafeSeedance2Resolution(current.seedance2Resolution, current.seedance2JimengModelVersion)
      : falSafeResolution,
    seedance2Duration: isSeedance2DurationSelectionValue(current.seedance2Duration) ? current.seedance2Duration : '5',
  };
};
