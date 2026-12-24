import type {
  PromptBarColorControl,
  PromptBarColorList,
  PromptBarControl,
  PromptBarControlOption,
  PromptBarKeyframesControl,
  PromptBarRegionControl,
  PromptBarSelectControl,
  PromptBarSettingsPopoverControl,
  PromptBarVolcengineControl,
} from '../../components/promptBarControls';
import { englishMessage, renderUiMessage, type UiMessage } from '../../localization/uiMessage';
import type { VolcengineSettings } from '../volcengineSettings';

export type SettingControl = {
  id: string;
  label: UiMessage;
  value: string;
  defaultValue?: string;
  options: ReadonlyArray<PromptBarControlOption>;
  disabled: boolean;
  accepts?: string;
  itemId?: string;
  problem?: string;
  parse: (value: string) => string | null;
  apply: (value: string) => void;
};

type VolcengineToggle = 'draft' | 'returnLastFrame' | 'webSearch' | 'watermark';

const HEX_COLOR = /^#?([0-9a-f]{6})$/i;
const SECONDS = /^(\d+(?:\.\d+)?)\s*s?$/i;
const NO_COLORS = 'none';
const ON = 'true';
const OFF = 'false';
const KEEP = 'keep';
const CLEAR = 'clear';

const TOGGLE_OPTIONS: ReadonlyArray<PromptBarControlOption> = [{ value: ON, label: 'ON' }, { value: OFF, label: 'OFF' }];
const SAVED_OPTIONS: ReadonlyArray<PromptBarControlOption> = [{ value: KEEP, label: 'Keep' }, { value: CLEAR, label: 'Clear' }];

export const VOLCENGINE_TOGGLE_LABELS: Record<VolcengineToggle, UiMessage> = {
  draft: { key: 'ark.draftMode' },
  returnLastFrame: { key: 'ark.returnLastFrame' },
  webSearch: { key: 'model.label.webSearch' },
  watermark: { key: 'ark.watermark' },
};

const parseOption = (options: ReadonlyArray<PromptBarControlOption>) => (value: string) => (
  options.find(option => option.value === value && !option.disabled)?.value ?? null
);

const parseColor = (value: string) => {
  const match = HEX_COLOR.exec(value.trim());
  return match ? `#${match[1].toLowerCase()}` : null;
};

const parseColorList = (max: number) => (value: string) => {
  const text = value.trim();
  if (text === '' || text.toLowerCase() === NO_COLORS) return NO_COLORS;
  const colors = text.split(/[\s,]+/).filter(Boolean).map(parseColor);
  return colors.length <= max && colors.every(color => color !== null) ? colors.join(', ') : null;
};

const parseSeconds = (durationSeconds: number) => (value: string) => {
  const match = SECONDS.exec(value.trim());
  return match && Number(match[1]) <= durationSeconds ? String(Number(match[1])) : null;
};

export const formatSeconds = (seconds: number) => String(Number(seconds.toFixed(3)));

const expandSelect = (control: PromptBarSelectControl): SettingControl => ({
  id: control.id,
  label: control.prefixLabel ?? control.ariaLabel,
  value: control.value,
  options: control.options,
  disabled: control.disabled,
  ...(control.errorMessage ? { problem: control.errorMessage } : {}),
  parse: parseOption(control.options),
  apply: control.onChange,
});

const expandColor = (control: PromptBarColorControl): SettingControl => ({
  id: control.id,
  label: control.ariaLabel,
  value: control.value,
  options: [],
  disabled: control.disabled,
  accepts: 'a hex colour such as #1a2b3c',
  ...(control.errorMessage ? { problem: control.errorMessage } : {}),
  parse: parseColor,
  apply: control.onChange,
});

const expandColorList = (list: PromptBarColorList, disabled: boolean): SettingControl => ({
  id: list.id,
  label: list.label,
  value: list.values.length > 0 ? list.values.join(', ') : NO_COLORS,
  options: [],
  disabled,
  accepts: `up to ${list.max} hex colours separated by commas, or ${NO_COLORS}`,
  parse: parseColorList(list.max),
  apply: value => list.onChange(value === NO_COLORS ? [] : value.split(', ')),
});

const expandKeyframes = (control: PromptBarKeyframesControl): SettingControl[] => control.entries.map((entry, index) => ({
  id: `${control.id}-${index + 1}`,
  label: { key: 'agent.setting.keyframeTime', values: { number: index + 1 } },
  value: formatSeconds(entry.timestampSeconds),
  options: [],
  disabled: control.disabled,
  accepts: `seconds from 0 to ${control.durationSeconds}; every keyframe needs a different time`,
  itemId: entry.imageId,
  ...(index === 0 && control.errorMessage ? { problem: control.errorMessage } : {}),
  parse: parseSeconds(control.durationSeconds),
  apply: value => control.onTimingChange(entry.imageId, Number(value)),
}));

const withoutSetting = (settings: VolcengineSettings, key: 'assets' | 'priority') => {
  const next = { ...settings };
  delete next[key];
  return next;
};

const expandVolcengine = (control: PromptBarVolcengineControl): SettingControl[] => {
  const { settings, onSettingsChange, disabled } = control;
  const toggle = (key: VolcengineToggle): SettingControl => ({
    id: `${control.id}-${key}`,
    label: VOLCENGINE_TOGGLE_LABELS[key],
    value: settings[key] ? ON : OFF,
    options: TOGGLE_OPTIONS,
    disabled,
    parse: parseOption(TOGGLE_OPTIONS),
    apply: value => onSettingsChange({ ...settings, [key]: value === ON }),
  });
  const saved = (key: 'assets' | 'priority', label: UiMessage): SettingControl => ({
    id: `${control.id}-${key}`,
    label,
    value: KEEP,
    options: SAVED_OPTIONS,
    disabled,
    parse: parseOption(SAVED_OPTIONS),
    apply: value => { if (value === CLEAR) onSettingsChange(withoutSetting(settings, key)); },
  });
  return [
    ...(control.supportsDraft ? [toggle('draft')] : []),
    toggle('returnLastFrame'),
    toggle('webSearch'),
    toggle('watermark'),
    ...(settings.assets?.length ? [saved('assets', { key: 'ark.clear' })] : []),
    ...(settings.priority !== undefined ? [saved('priority', { key: 'ark.reset' })] : []),
  ];
};

const expandRegion = (control: PromptBarRegionControl): SettingControl => ({
  id: control.id,
  label: control.prefixLabel,
  value: control.value,
  options: [],
  disabled: control.disabled,
  accepts: control.accepts,
  ...(control.errorMessage ? { problem: control.errorMessage } : {}),
  parse: control.parse,
  apply: control.onChange,
});

const expandSettingsPopover = (control: PromptBarSettingsPopoverControl): SettingControl[] =>
  control.fields.map(field => ({
    id: field.id,
    label: field.label,
    value: field.value,
    defaultValue: field.defaultValue,
    options: field.options ?? [],
    disabled: control.disabled || Boolean(field.disabled),
    ...(field.accepts ? { accepts: field.accepts } : {}),
    ...(field.error ? { problem: renderUiMessage(field.error, englishMessage) } : {}),
    parse: field.parse,
    apply: field.onChange,
  }));

const unsupportedControl = (control: never): never => {
  throw new Error(`The assistant cannot use this control: ${JSON.stringify(control)}`);
};

const expandControl = (control: PromptBarControl): SettingControl[] => {
  switch (control.kind) {
    case undefined:
    case 'select': return [expandSelect(control)];
    case 'color': return [control.colorList ? expandColorList(control.colorList, control.disabled) : expandColor(control)];
    case 'action': return [expandColorList(control.colorList, control.disabled)];
    case 'keyframes': return expandKeyframes(control);
    case 'region': return [expandRegion(control)];
    case 'volcengine-settings': return expandVolcengine(control);
    case 'settings-popover': return expandSettingsPopover(control);
    default: return unsupportedControl(control);
  }
};

export const expandSettingControls = (controls: ReadonlyArray<PromptBarControl>): SettingControl[] => {
  const byId = new Map<string, SettingControl>();
  controls.flatMap(expandControl).forEach(control => {
    if (!byId.has(control.id)) byId.set(control.id, control);
  });
  return [...byId.values()];
};
