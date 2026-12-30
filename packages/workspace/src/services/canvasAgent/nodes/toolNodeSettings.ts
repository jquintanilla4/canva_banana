import type { MessageKey } from '../../../../../localization/index.mjs';
import { englishMessage } from '../../../localization/uiMessage';
import { applyToolControl, listToolControls, type NumberToolControl, type ToolControl, type ToolInput, type ToolSettingsChange } from '../../nodeGraph/toolSettings';
import { getLanguageControl, withLanguage } from '../../nodeGraph/transcribeSettings';
import type { MediaToolNode, SeparateStemsNode, TranscribeNode } from '../../nodeGraph/types';
import { applyStemControl, listStemControls } from '../../stemSeparationConfig';
import type { AgentNodeApplied, AgentNodeRefusal, AgentSettingsControl } from '../types';

export type ToolNode = MediaToolNode | SeparateStemsNode | TranscribeNode;
type SettingChange = { control: string; value: string };
type ToolNodeChange = { ok: true; node: ToolNode } | Extract<ToolSettingsChange, { ok: false }>;
type ToolChangesOutcome = { node: ToolNode; applied: AgentNodeApplied[]; refused: AgentNodeRefusal[] };

const UNIT_NAMES: Record<NumberToolControl['unit'], string> = { px: 'pixels', percent: 'percent', seconds: 'seconds', degrees: 'degrees' };
const WRITTEN_UNIT = /\s*(px|pixels?|%|percent|s|sec|seconds?|°|deg|degrees?)$/i;
const SWITCH_OPTIONS = [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }];
const SWITCH_WORDS: Record<string, string> = { on: 'on', true: 'on', off: 'off', false: 'off' };

const toLabel = (labelKey: MessageKey | undefined, value: string): string => (labelKey ? englishMessage(labelKey) : value);

const listControls = (node: ToolNode, input: ToolInput | undefined): ToolControl[] => {
  if (node.kind === 'transcribe') return [getLanguageControl(node)];
  if (node.kind === 'separateStems') return listStemControls(node.settings);
  return listToolControls(node.settings, input);
};

const describeAccepted = ({ unit, emptyLabelKey }: NumberToolControl): string => (
  `a number in ${UNIT_NAMES[unit]}${emptyLabelKey ? ', or empty' : ''}`
);

const listOptions = (control: ToolControl): AgentSettingsControl['options'] => {
  if (control.kind === 'switch') return SWITCH_OPTIONS;
  return control.kind === 'select' ? control.options.map(({ value, labelKey }) => ({ value, label: toLabel(labelKey, value) })) : [];
};

export const describeToolControls = (node: ToolNode, input?: ToolInput): AgentSettingsControl[] => listControls(node, input).map(control => ({
  id: control.id,
  label: englishMessage(control.labelKey),
  value: control.value,
  options: listOptions(control),
  disabled: control.kind === 'number' && control.isReadOnly === true,
  ...(control.kind === 'number' ? { accepts: describeAccepted(control), min: control.min, ...(control.max === undefined ? {} : { max: control.max }) } : {}),
}));

const readValue = (control: ToolControl, value: string): string => {
  const written = value.trim().toLowerCase();
  if (control.kind === 'number') return value.trim().replace(WRITTEN_UNIT, '');
  if (control.kind === 'switch') return SWITCH_WORDS[written] ?? value;
  return control.options.find(option => [option.value, toLabel(option.labelKey, option.value)].some(text => text.toLowerCase() === written))?.value ?? value;
};

const applyChange = (node: ToolNode, { control: id, value }: SettingChange, input: ToolInput | undefined): ToolNodeChange => {
  const control = listControls(node, input).find(candidate => candidate.id === id);
  if (!control) return { ok: false, reason: 'unknown_control' };
  const wanted = readValue(control, value);
  if (node.kind === 'transcribe') {
    const allowed = listOptions(control).map(option => option.value);
    return allowed.includes(wanted) ? { ok: true, node: withLanguage(node, wanted) } : { ok: false, reason: 'invalid_value', allowed };
  }
  if (node.kind === 'separateStems') {
    const changed = applyStemControl(node.settings, id, wanted);
    return changed.ok === false ? changed : { ok: true, node: { ...node, settings: changed.settings } };
  }
  const changed = applyToolControl(node.settings, id, wanted, input);
  return changed.ok === false ? changed : { ok: true, node: { ...node, settings: changed.settings } };
};

const findNeededSetting = (node: ToolNode, id: string, input: ToolInput | undefined): AgentNodeRefusal['needs'] => (
  listControls(node, input).filter(({ kind }) => kind === 'select').flatMap(control => (
    listOptions(control).flatMap(({ value }) => {
      const changed = applyChange(node, { control: control.id, value }, input);
      return changed.ok && listControls(changed.node, input).some(candidate => candidate.id === id) ? [{ control: control.id, value }] : [];
    })
  ))[0]
);

const refuse = (node: ToolNode, { control, value }: SettingChange, { ok: _ok, ...refusal }: Extract<ToolNodeChange, { ok: false }>, input: ToolInput | undefined): AgentNodeRefusal => {
  const base = { field: 'settings', control, value } as const;
  if (refusal.reason !== 'unknown_control') return { ...base, ...refusal };
  const needs = findNeededSetting(node, control, input);
  return { ...base, ...(needs ? { reason: 'needs_another_setting', needs } : { reason: 'unknown_control', available: listControls(node, input).map(({ id }) => id) }) };
};

const choicesFirst = (node: ToolNode, changes: readonly SettingChange[], input: ToolInput | undefined): SettingChange[] => {
  const choices = new Set(listControls(node, input).filter(({ kind }) => kind === 'select').map(({ id }) => id));
  return [...changes.filter(({ control }) => choices.has(control)), ...changes.filter(({ control }) => !choices.has(control))];
};

export const applyToolChanges = (start: ToolNode, changes: readonly SettingChange[], input?: ToolInput): ToolChangesOutcome => {
  let node = start;
  let waiting = choicesFirst(start, changes, input);
  const accepted: string[] = [];
  let hasProgress = true;
  while (hasProgress && waiting.length > 0) {
    const left = waiting.filter(change => {
      const changed = applyChange(node, change, input);
      if (changed.ok === false) return true;
      node = changed.node;
      accepted.push(change.control);
      return false;
    });
    hasProgress = left.length < waiting.length;
    waiting = left;
  }
  const settled = describeToolControls(node, input);
  return {
    node,
    applied: settled.filter(({ id }) => accepted.includes(id)).map(({ id, label, value, options }) => ({
      field: 'settings', control: id, label, value: options.find(option => option.value === value)?.label ?? (value || 'empty'),
    })),
    refused: waiting.flatMap(change => {
      const changed = applyChange(node, change, input);
      return changed.ok === false ? [refuse(node, change, changed, input)] : [];
    }),
  };
};
