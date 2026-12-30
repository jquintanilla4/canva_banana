import type { PromptBarSelectControl } from '../../components/promptBarControls';
import type {
  MuseVideo2AspectRatio,
  MuseVideo2Duration,
  MuseVideo2Resolution,
  MuseVideo2Variant,
} from '../../types';
import {
  MUSE_VIDEO_2_ASPECT_RATIO_OPTIONS,
  MUSE_VIDEO_2_DEFAULTS,
  MUSE_VIDEO_2_DURATION_OPTIONS,
  MUSE_VIDEO_2_RESOLUTION_OPTIONS,
  MUSE_VIDEO_2_VARIANT_OPTIONS,
} from '../museVideo2Config';

export interface MuseVideo2ControlsInput {
  isLoading: boolean;
  variant?: MuseVideo2Variant;
  resolution?: MuseVideo2Resolution;
  aspectRatio?: MuseVideo2AspectRatio;
  duration?: MuseVideo2Duration;
  onVariantChange: (value: string) => void;
  onResolutionChange: (value: string) => void;
  onAspectRatioChange: (value: string) => void;
  onDurationChange: (value: string) => void;
}

export const buildMuseVideo2Controls = (input: MuseVideo2ControlsInput): ReadonlyArray<PromptBarSelectControl> => {
  const variant = input.variant ?? MUSE_VIDEO_2_DEFAULTS.museVideo2Variant;
  const aspectRatio = input.aspectRatio ?? MUSE_VIDEO_2_DEFAULTS.museVideo2AspectRatio;
  const resolution = input.resolution ?? MUSE_VIDEO_2_DEFAULTS.museVideo2Resolution;
  const duration = input.duration ?? MUSE_VIDEO_2_DEFAULTS.museVideo2Duration;
  const id = (name: string) => `muse-video-2-${name}-select`;

  return [{
    id: id('variant'),
    prefixLabel: { key: 'model.label.variant' },
    ariaLabel: { key: 'model.access.museVideo2Variant' },
    options: MUSE_VIDEO_2_VARIANT_OPTIONS.map(option => ({
      ...option,
      labelKey: option.value === 'continue'
        ? 'model.option.museVideo2Continue' as const
        : 'model.option.museVideo2Generate' as const,
    })),
    value: variant,
    onChange: input.onVariantChange,
    disabled: input.isLoading,
  }, {
    id: id('aspect-ratio'),
    prefixLabel: { key: 'model.label.aspectShort' },
    ariaLabel: { key: 'model.access.museVideo2AspectRatio' },
    options: MUSE_VIDEO_2_ASPECT_RATIO_OPTIONS.map(option => ({
      ...option,
      ...(option.value === 'auto' ? { labelKey: 'picker.auto' as const } : {}),
    })),
    value: aspectRatio,
    onChange: input.onAspectRatioChange,
    disabled: input.isLoading,
  }, {
    id: id('resolution'),
    prefixLabel: { key: 'model.label.resolution' },
    ariaLabel: { key: 'model.access.museVideo2Resolution' },
    options: MUSE_VIDEO_2_RESOLUTION_OPTIONS.map(option => ({ ...option })),
    value: resolution,
    onChange: input.onResolutionChange,
    disabled: input.isLoading,
  }, {
    id: id('duration'),
    ariaLabel: { key: 'model.access.museVideo2Duration' },
    options: MUSE_VIDEO_2_DURATION_OPTIONS.map(option => ({ ...option })),
    value: duration,
    onChange: input.onDurationChange,
    disabled: input.isLoading,
  }];
};
