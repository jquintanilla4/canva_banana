import type { Translate } from '../../../../localization/index.mjs';
import type { PromptBarControl, PromptBarControlOption } from '../../components/promptBarControls';
import { localizeModelOption, localizeModelText } from '../../localization/modelUiCopy';
import { englishMessage, renderUiMessage } from '../../localization/uiMessage';
import type { ModelNames } from './modelNames';
import { expandSettingControls, formatSeconds, type SettingControl } from './settingControls';
import type { ApprovalDetail } from './transcriptTypes';
import type { AgentOption, AgentSettingsControl } from './types';

export const toAgentOption = (option: PromptBarControlOption): AgentOption => ({
  value: option.value,
  label: option.labelKey ? englishMessage(option.labelKey) : option.label,
  ...(option.disabled ? { disabled: true as const } : {}),
});

export const describeSettings = (settings: readonly SettingControl[]): AgentSettingsControl[] => settings
  .map(({ id, label, value, options, disabled, accepts, itemId, problem }) => ({
    id,
    label: renderUiMessage(label, englishMessage),
    value,
    options: options.map(toAgentOption),
    disabled,
    ...(accepts ? { accepts } : {}),
    ...(itemId ? { itemId } : {}),
    ...(problem ? { problem } : {}),
  }));

export const describeSettingsControls = (controls: ReadonlyArray<PromptBarControl>): AgentSettingsControl[] => (
  describeSettings(expandSettingControls(controls))
);

export const describeSettingsForDisplay = (controls: ReadonlyArray<PromptBarControl>, t: Translate, locale: string): ApprovalDetail[] => {
  const modelText = (source: string) => (locale === 'en' ? source : localizeModelText(source, t));
  const optionText = (source: string) => (locale === 'en' ? source : localizeModelOption(source, t));
  const describe = (control: SettingControl): ApprovalDetail => {
    const option = control.options.find(candidate => candidate.value === control.value);
    const value = !option ? control.value : option.labelKey ? t(option.labelKey) : optionText(option.label);
    return { key: typeof control.label === 'string' ? modelText(control.label) : renderUiMessage(control.label, t), value };
  };
  const keyframes = controls.flatMap(control => (control.kind === 'keyframes' && !control.disabled && control.entries.length > 0 ? [{
    key: t('flux.timing'),
    value: control.entries.map(entry => optionText(`${formatSeconds(entry.timestampSeconds)}s`)).join(', '),
  }] : []));
  const advanced = controls.filter(control => control.kind === 'volcengine-settings');
  const popovers = controls.filter(control => control.kind === 'settings-popover');
  const standard = controls.filter(control => control.kind !== 'keyframes' && control.kind !== 'volcengine-settings' && control.kind !== 'settings-popover');
  const visible = (control: SettingControl) => !control.disabled;
  const isNonDefaultPopoverField = (control: SettingControl) => (
    visible(control) && control.value.trim() !== (control.defaultValue ?? '')
  );
  return [
    ...expandSettingControls(standard).filter(visible).map(describe),
    ...keyframes,
    ...expandSettingControls(advanced).filter(control => visible(control) && control.value === 'true').map(describe),
    ...expandSettingControls(popovers).filter(isNonDefaultPopoverField).map(describe),
  ];
};

const createNumberedNames = (prefix: string) => {
  const values: string[] = [];
  return {
    nameOf: (value: string): string => {
      if (!values.includes(value)) values.push(value);
      return `${prefix}-${values.indexOf(value) + 1}`;
    },
    valueOf: (name: string): string | undefined => (name.startsWith(`${prefix}-`) ? values[Number(name.slice(prefix.length + 1)) - 1] : undefined),
  };
};

export const createSettingAliases = () => {
  const settings = createNumberedNames('setting');
  const choices = new Map<string, ReturnType<typeof createNumberedNames>>();
  const choicesOf = (controlId: string) => {
    const known = choices.get(controlId) ?? createNumberedNames('choice');
    choices.set(controlId, known);
    return known;
  };
  return { settings, choicesOf };
};

export type SettingAliases = ReturnType<typeof createSettingAliases>;

export const exposeSettingsControls = (names: ModelNames, controls: AgentSettingsControl[], aliases: SettingAliases = createSettingAliases()): AgentSettingsControl[] => {
  if (!names.hidden) return controls;
  return controls.map(control => {
    const choices = aliases.choicesOf(control.id);
    const options = control.options.map(option => ({ ...option, value: choices.nameOf(option.value), label: names.scrub(option.label) }));
    return {
      ...control,
      id: aliases.settings.nameOf(control.id),
      label: names.scrub(control.label),
      value: control.options.some(option => option.value === control.value) ? choices.nameOf(control.value) : names.scrub(control.value),
      ...(control.accepts ? { accepts: names.scrub(control.accepts) } : {}),
      ...(control.problem ? { problem: names.scrub(control.problem) } : {}),
      options,
    };
  });
};

export const findExposedSetting = (
  names: ModelNames,
  settings: readonly SettingControl[],
  agentId: string,
  { aliases = createSettingAliases(), idOf = control => control.id }: { aliases?: SettingAliases; idOf?: (control: SettingControl) => string } = {},
): SettingControl | undefined => {
  exposeSettingsControls(names, describeSettings(settings), aliases);
  const id = names.hidden ? aliases.settings.valueOf(agentId) : agentId;
  return settings.find(control => (names.hidden ? control.id : idOf(control)) === id);
};

export const resolveSettingValue = (names: ModelNames, control: SettingControl, value: string, aliases: SettingAliases = createSettingAliases()): string | null => {
  if (!names.hidden || control.options.length === 0) return control.parse(value);
  const choices = aliases.choicesOf(control.id);
  control.options.forEach(option => choices.nameOf(option.value));
  const actual = choices.valueOf(value);
  return actual === undefined ? null : control.parse(actual);
};

export const scrubDetails = (names: ModelNames, details: ApprovalDetail[]): ApprovalDetail[] => (
  names.hidden ? details.map(detail => ({ key: names.scrub(detail.key), value: names.scrub(detail.value) })) : details
);
