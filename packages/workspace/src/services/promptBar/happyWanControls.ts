import type { PromptBarControlOption, PromptBarSelectControl } from '../../components/promptBarControls';
import {
  HAPPY_WAN_ASPECT_RATIOS,
  HAPPY_WAN_MAX_DURATION,
  HAPPY_WAN_MIN_DURATION,
  HAPPY_WAN_OUTPUT_OPTIONS,
  HAPPY_WAN_RESOLUTIONS,
  resolveHappyWanSettings,
  type HappyWanSettings,
} from '../happyWanConfig';

const aspectRatioOptions = HAPPY_WAN_ASPECT_RATIOS.map(value => value === 'adaptive'
  ? { value, label: 'Adaptive', labelKey: 'model.happyWan.adaptive' }
  : { value, label: value }) satisfies PromptBarControlOption[];

const durationOptions = [
  { value: 'auto', label: 'Auto', labelKey: 'model.happyWan.autoDuration' },
  ...Array.from({ length: HAPPY_WAN_MAX_DURATION - HAPPY_WAN_MIN_DURATION + 1 }, (_, index) => {
    const seconds = index + HAPPY_WAN_MIN_DURATION;
    return { value: String(seconds), label: `${seconds}s` };
  }),
] satisfies PromptBarControlOption[];

export const buildHappyWanControls = (
  settings: HappyWanSettings,
  update: (patch: Partial<HappyWanSettings>) => void,
  isLoading: boolean,
  idPrefix?: string,
  provider: 'fal' | 'qianwen' = 'fal',
): PromptBarSelectControl[] => {
  const id = (name: string) => [idPrefix, 'happy-wan', name].filter(Boolean).join('-');
  const outputOptions = HAPPY_WAN_OUTPUT_OPTIONS[settings.action];
  const usesSourceAspectRatio = outputOptions.aspectRatio === 'source';
  const usesSourceDuration = outputOptions.duration === 'source';
  return [{
    id: id('aspect-ratio'),
    prefixLabel: { key: 'model.label.aspectShort' },
    ariaLabel: { key: 'model.label.aspectRatio' },
    options: usesSourceAspectRatio
      ? [{ value: 'source', label: 'Match source', labelKey: 'model.option.matchSource' }]
      : aspectRatioOptions,
    value: usesSourceAspectRatio ? 'source' : settings.aspectRatio,
    onChange: value => {
      if (!usesSourceAspectRatio) update({ aspectRatio: resolveHappyWanSettings({ aspectRatio: value }).aspectRatio });
    },
    disabled: isLoading || usesSourceAspectRatio,
  }, {
    id: id('resolution'),
    ariaLabel: { key: 'model.label.resolution' },
    options: HAPPY_WAN_RESOLUTIONS.map(value => ({ value, label: value })),
    value: settings.resolution,
    onChange: value => update({ resolution: resolveHappyWanSettings({ resolution: value }).resolution }),
    disabled: isLoading,
  }, {
    id: id('duration'),
    prefixLabel: usesSourceDuration ? undefined : { key: 'model.label.duration' },
    ariaLabel: { key: outputOptions.duration === 'extension' && provider === 'fal' ? 'model.happyWan.extensionDuration' : 'model.label.duration' },
    options: usesSourceDuration
      ? [{ value: 'source', label: 'Source duration', labelKey: 'model.option.sourceDuration' }]
      : durationOptions,
    value: usesSourceDuration ? 'source' : settings.duration === null ? 'auto' : String(settings.duration),
    onChange: value => {
      if (!usesSourceDuration) update({ duration: resolveHappyWanSettings({ duration: value === 'auto' ? null : Number(value) }).duration });
    },
    disabled: isLoading || usesSourceDuration,
  }, {
    id: id('audio'),
    prefixLabel: { key: 'model.label.audio' },
    ariaLabel: { key: 'model.happyWan.outputAudio' },
    options: [
      { value: 'on', label: 'On', labelKey: 'common.on' },
      { value: 'off', label: 'Off', labelKey: 'common.off' },
    ],
    value: settings.audio ? 'on' : 'off',
    onChange: value => update({ audio: value === 'on' }),
    disabled: isLoading,
  }];
};
