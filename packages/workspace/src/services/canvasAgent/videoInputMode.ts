import type { CanvasImage } from '../../types';
import type { AgentSettingsControl } from './types';

export type VideoInputs = { firstFrameId?: string; lastFrameId?: string; referenceIds: readonly string[] };

const REFERENCE_VALUE = 'reference';
const FRAME_VALUES = ['smart', 'standard'];

const isStillImage = (item: CanvasImage | undefined) => (item?.mediaType ?? 'image') === 'image';

const hasValue = (control: AgentSettingsControl, value: string) => control.options.some(option => option.value === value && !option.disabled);

const findFrameValue = (control: AgentSettingsControl) => FRAME_VALUES.find(value => hasValue(control, value));

export const findInputModeControl = (controls: readonly AgentSettingsControl[]) => (
  controls.find(control => hasValue(control, REFERENCE_VALUE) && findFrameValue(control) !== undefined)
);

const chooseInputMode = (control: AgentSettingsControl, inputs: VideoInputs, items: readonly CanvasImage[]) => {
  const frameValue = findFrameValue(control);
  const startsFromClip = Boolean(inputs.firstFrameId) && !isStillImage(items.find(item => item.id === inputs.firstFrameId));
  if (inputs.referenceIds.length === 0 && !startsFromClip) return frameValue ?? control.value;
  return control.value === frameValue ? REFERENCE_VALUE : control.value;
};

export const getInputModeChange = (controls: readonly AgentSettingsControl[], inputs: VideoInputs, items: readonly CanvasImage[]) => {
  const control = findInputModeControl(controls);
  if (!control) return null;
  const value = chooseInputMode(control, inputs, items);
  return value === control.value ? null : { control: control.id, value };
};
