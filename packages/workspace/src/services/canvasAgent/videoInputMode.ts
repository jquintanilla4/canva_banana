import type { CanvasImage } from '../../types';
import type { AgentSettingsControl } from './types';

export type VideoInputs = { firstFrameId?: string; lastFrameId?: string; referenceIds: readonly string[] };

const FRAME_NAMES = ['smart', 'smart mode', 'standard'];
const REFERENCE_NAMES = ['reference'];
const KEYFRAME_NAMES = ['keyframes'];
const LAST_FRAME_NAMES = ['first-last-frame', 'first & last frame'];
const EXTEND_NAMES = ['extend'];

const isStillImage = (item: CanvasImage | undefined) => (item?.mediaType ?? 'image') === 'image';

const findValue = (control: AgentSettingsControl, names: readonly string[]) => control.options.find(option => (
  !option.disabled && (names.includes(option.value) || names.includes(option.label.toLowerCase()))
))?.value;

export const findInputModeControl = (controls: readonly AgentSettingsControl[]) => (
  controls.find(control => findValue(control, FRAME_NAMES) !== undefined && findValue(control, [...REFERENCE_NAMES, ...KEYFRAME_NAMES]) !== undefined)
);

export const turnsStartFrameIntoReference = (control: AgentSettingsControl, value: string, inputs: VideoInputs, items: readonly CanvasImage[]) => (
  (value === findValue(control, REFERENCE_NAMES) || REFERENCE_NAMES.includes(value.toLowerCase()))
  && findValue(control, FRAME_NAMES) !== undefined
  && inputs.referenceIds.length === 0
  && Boolean(inputs.firstFrameId)
  && isStillImage(items.find(item => item.id === inputs.firstFrameId))
);

const chooseInputMode = (control: AgentSettingsControl, inputs: VideoInputs, items: readonly CanvasImage[]) => {
  const frameValue = findValue(control, FRAME_NAMES);
  const referenceValue = findValue(control, REFERENCE_NAMES);
  const startsFromClip = Boolean(inputs.firstFrameId) && !isStillImage(items.find(item => item.id === inputs.firstFrameId));
  if (inputs.referenceIds.length === 0 && !startsFromClip) {
    return (inputs.lastFrameId ? findValue(control, LAST_FRAME_NAMES) : undefined) ?? frameValue ?? control.value;
  }
  if (referenceValue !== undefined) return control.value === frameValue ? referenceValue : control.value;
  return findValue(control, startsFromClip ? EXTEND_NAMES : KEYFRAME_NAMES) ?? control.value;
};

export const getInputModeChange = (controls: readonly AgentSettingsControl[], inputs: VideoInputs, items: readonly CanvasImage[]) => {
  const control = findInputModeControl(controls);
  if (!control) return null;
  const value = chooseInputMode(control, inputs, items);
  return value === control.value ? null : { control: control.id, value };
};
