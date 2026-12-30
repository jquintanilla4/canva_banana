import type { PromptBarSelectControl } from '../../components/promptBarControls';
import type { KlingV45AspectRatio, KlingV45Duration, KlingV45Resolution } from '../../types';
import {
  KLING_V45_ASPECT_RATIO_OPTIONS,
  KLING_V45_DEFAULTS,
  KLING_V45_DURATION_OPTIONS,
  KLING_V45_RESOLUTION_OPTIONS,
} from '../klingV45Config';

export interface KlingV45ControlsInput {
  isLoading: boolean;
  resolution?: KlingV45Resolution;
  aspectRatio?: KlingV45AspectRatio;
  duration?: KlingV45Duration;
  usesSourceAspectRatio?: boolean;
  onResolutionChange: (value: string) => void;
  onAspectRatioChange: (value: string) => void;
  onDurationChange: (value: string) => void;
}

export const buildKlingV45Controls = (input: KlingV45ControlsInput): ReadonlyArray<PromptBarSelectControl> => {
  const resolution = input.resolution ?? KLING_V45_DEFAULTS.klingV45Resolution;
  const aspectRatio = input.aspectRatio ?? KLING_V45_DEFAULTS.klingV45AspectRatio;
  const duration = input.duration ?? KLING_V45_DEFAULTS.klingV45Duration;
  const usesSourceAspectRatio = Boolean(input.usesSourceAspectRatio);
  const isDraft = resolution === '480p';
  const id = (name: string) => `kling-v45-${name}-select`;

  return [{
    id: id('aspect-ratio'),
    prefixLabel: { key: 'model.label.aspectShort' },
    ariaLabel: { key: 'model.access.klingV45AspectRatio' },
    options: usesSourceAspectRatio
      ? [{ value: 'source', label: 'Source', labelKey: 'picker.source' as const }]
      : KLING_V45_ASPECT_RATIO_OPTIONS.map(option => ({
        ...option,
        ...(option.value === 'auto' ? { labelKey: 'picker.auto' as const } : {}),
      })),
    value: usesSourceAspectRatio ? 'source' : aspectRatio,
    onChange: value => {
      if (!usesSourceAspectRatio) input.onAspectRatioChange(value);
    },
    disabled: input.isLoading || usesSourceAspectRatio,
    ...(usesSourceAspectRatio ? { tooltip: { key: 'model.hint.klingV45SourceAspectRatio' } } : {}),
  }, {
    id: id('duration'),
    ariaLabel: { key: 'model.access.klingV45Duration' },
    options: KLING_V45_DURATION_OPTIONS.map(option => ({
      ...option,
      ...(option.value === 'auto' ? { labelKey: 'picker.auto' as const } : {}),
    })),
    value: duration,
    onChange: input.onDurationChange,
    disabled: input.isLoading,
  }, {
    id: id('resolution'),
    prefixLabel: { key: 'model.label.resolution' },
    ariaLabel: { key: 'model.access.klingV45Resolution' },
    options: KLING_V45_RESOLUTION_OPTIONS.map(option => ({
      ...option,
      ...(option.value === '480p' ? { labelKey: 'model.option.klingV45DraftResolution' as const } : {}),
    })),
    value: resolution,
    onChange: input.onResolutionChange,
    disabled: input.isLoading,
    draftModeActive: isDraft,
    ...(isDraft ? { tooltip: { key: 'model.hint.klingV45DraftResolution' } } : {}),
  }];
};
