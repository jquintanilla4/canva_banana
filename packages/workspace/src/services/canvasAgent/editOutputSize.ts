import type { SettingChange } from './tools/settingsTools';
import type { AgentSettingsControl } from './types';

type Size = { width: number; height: number };
type Option = AgentSettingsControl['options'][number];

const PIXELS = /(\d{3,5})\s*[x×]\s*(\d{3,5})/;
const TIER = /(?:^|\s)(\d+(?:\.\d+)?)K\b/i;
const RATIO = /(?:^|\s)\d+(?:\.\d+)?:\d+(?:\.\d+)?(?:\s|$)/;
const NAMED_SHAPE = /^(?:square|landscape|portrait)\b/i;
const AUTO = /^auto\b/i;
const PIXELS_PER_K = 1024;
const SAME_SHAPE_TOLERANCE = 0.03;

const distance = (left: number, right: number) => Math.abs(Math.log(left / right));

const closest = <T>(candidates: readonly T[], distanceOf: (candidate: T) => number): T | undefined => (
  [...candidates].sort((left, right) => distanceOf(left) - distanceOf(right))[0]
);

const readPixels = (option: Option): Size | null => {
  const match = PIXELS.exec(option.label);
  return match ? { width: Number(match[1]), height: Number(match[2]) } : null;
};

const readTier = (option: Option): number | null => {
  const match = readPixels(option) ? null : TIER.exec(option.label);
  return match ? Number(match[1]) * PIXELS_PER_K : null;
};

const setsOutputShape = ({ options }: AgentSettingsControl) => options.some(({ label }) => (
  PIXELS.test(label) || TIER.test(label) || RATIO.test(label) || NAMED_SHAPE.test(label)
));

const withReading = <T>(options: readonly Option[], read: (option: Option) => T | null) => options.flatMap(option => {
  const reading = read(option);
  return reading === null ? [] : [{ option, reading }];
});

const chooseOption = (options: readonly Option[], source: Size): Option | undefined => {
  const sameShape = withReading(options, readPixels)
    .filter(({ reading }) => distance(reading.width / reading.height, source.width / source.height) <= SAME_SHAPE_TOLERANCE);
  const sourceArea = source.width * source.height;
  return closest(sameShape, ({ reading }) => distance(reading.width * reading.height, sourceArea))?.option
    ?? closest(withReading(options, readTier), ({ reading }) => distance(reading, Math.sqrt(sourceArea)))?.option
    ?? options.find(option => AUTO.test(option.label));
};

export const getEditSizeChanges = (controls: readonly AgentSettingsControl[], source: Size): SettingChange[] => {
  if (!(source.width > 0 && source.height > 0)) return [];
  return controls.filter(control => !control.disabled && setsOutputShape(control)).flatMap(control => {
    const choice = chooseOption(control.options.filter(option => !option.disabled), source);
    return choice && choice.value !== control.value ? [{ control: control.id, value: choice.value }] : [];
  });
};
