import { Type } from '@earendil-works/pi-ai';
import type { AgentMode, AgentOption, AgentSettingsControl, CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { collectGenerationInputIds } from '../runInputsDigest';
import { findUnknownIds } from '../canvasItems';
import { describeActiveModel } from '../newestModels';

export type SettingChange = { control: string; value: string };
const MAX_SETTING_CHANGES = 20;

export type Unsupported = { control: string; value: string; reason: string; allowed?: string[] };

const listOption = ({ value, label }: AgentOption) => (label === value ? value : `${value} (${label})`);

const pickRange = ({ min, max }: AgentSettingsControl) => ({ ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) });

export const describeControl = (control: AgentSettingsControl) => ({
  id: control.id,
  label: control.label,
  value: control.value,
  ...(control.accepts ? { accepts: control.accepts, ...pickRange(control) } : {
    options: control.options.filter(option => !option.disabled).map(listOption),
  }),
  ...(control.itemId ? { itemId: control.itemId } : {}),
  ...(control.problem ? { problem: control.problem } : {}),
  ...(control.disabled ? { disabled: true } : {}),
});

export const describeSettings = (host: CanvasAgentHost) => {
  const snapshot = host.getSnapshot();
  const negative = host.getNegativePrompt();
  return {
    provider: snapshot.provider,
    mode: snapshot.mode,
    model: describeActiveModel(host, snapshot.mode, snapshot.selectedModelId),
    ...(snapshot.generation.happyWanAction ? { happyWanAction: snapshot.generation.happyWanAction } : {}),
    ...(negative.available ? { negativePrompt: negative.value } : {}),
    controls: snapshot.settings.map(describeControl),
  };
};

const findOption = (control: AgentSettingsControl, value: string) => {
  const wanted = value.trim().toLowerCase();
  return control.options.find(option => !option.disabled && [option.value, option.label, listOption(option)].some(text => text.toLowerCase() === wanted));
};

export type SettingsHost = Pick<CanvasAgentHost, 'setControl' | 'waitForRender'> & { getSnapshot: () => { settings: AgentSettingsControl[] } };

const findControl = (host: SettingsHost, controlId: string) => host.getSnapshot().settings.find(candidate => candidate.id === controlId);

const findControlOnceSettled = async (host: SettingsHost, controlId: string) => {
  const control = findControl(host, controlId);
  if (control) return control;
  await host.waitForRender();
  return findControl(host, controlId);
};

const applyFreeValue = async (host: SettingsHost, control: AgentSettingsControl, change: SettingChange): Promise<SettingChange | Unsupported> => {
  if (control.disabled) return { ...change, reason: 'control_disabled' };
  if (!host.setControl(control.id, change.value)) return { ...change, reason: 'value_not_allowed', allowed: [control.accepts ?? ''] };
  await host.waitForRender();
  return { control: control.id, value: findControl(host, control.id)?.value ?? change.value };
};

const modeOfModel = (host: CanvasAgentHost, modelId: string): AgentMode | null => {
  const modes: AgentMode[] = ['image', 'video'];
  return modes.find(mode => host.getModelOptions(mode).some(option => option.value === modelId && !option.disabled)) ?? null;
};

const assertStrokesKept = (host: CanvasAgentHost, mode: AgentMode, modelId: string) => {
  const strokes = host.getStrokeCount();
  if (strokes === 0 || (mode === 'image' && host.modelTakesStrokes(modelId))) return;
  throw new AgentToolError('strokes_would_be_cleared', 'That model does not use drawn strokes, so switching to it clears them. Ask the user first, then clear them with clear_strokes and try again, or keep an image model that uses strokes.', { strokes });
};

export const applyModelAndMode = async (host: CanvasAgentHost, { mode, modelId }: { mode?: AgentMode; modelId?: string }) => {
  if (modelId) {
    const modelMode = modeOfModel(host, modelId);
    if (!modelMode) throw new AgentToolError('unknown_model', 'That model id is not in the model list. Call list_models.', { modelId });
    if (mode && mode !== modelMode) throw new AgentToolError('mode_mismatch', `That model is a ${modelMode} model.`, { modelId, mode: modelMode });
    if (host.getSnapshot().selectedModelId !== modelId) {
      assertStrokesKept(host, modelMode, modelId);
      host.setModel(modelId);
      await host.waitForRender();
    }
    return;
  }
  const snapshot = host.getSnapshot();
  if (mode && snapshot.mode !== mode) {
    assertStrokesKept(host, mode, mode === 'video' ? snapshot.videoModelId : snapshot.imageModelId);
    host.setMode(mode);
    await host.waitForRender();
  }
};

const applyOption = async (host: SettingsHost, control: AgentSettingsControl, change: SettingChange): Promise<SettingChange | Unsupported> => {
  const option = findOption(control, change.value);
  if (!option) {
    return { ...change, reason: 'value_not_allowed', allowed: control.options.filter(candidate => !candidate.disabled).map(candidate => candidate.value) };
  }
  if (control.disabled || !host.setControl(control.id, option.value)) return { ...change, reason: 'control_disabled' };
  await host.waitForRender();
  return { control: control.id, value: option.value };
};

export const applySettingChanges = async (host: SettingsHost, settings: readonly SettingChange[]) => {
  const applied: SettingChange[] = [];
  const unsupported: Unsupported[] = [];
  let pending: SettingChange[] = [...settings];
  const report = (outcome: SettingChange | Unsupported) => {
    if ('reason' in outcome) unsupported.push(outcome);
    else applied.push(outcome);
  };
  for (let pass = 0; pending.length > 0 && pass <= settings.length; pass += 1) {
    const nextPending: SettingChange[] = [];
    let progressed = false;
    for (const change of pending) {
      const control = findControl(host, change.control);
      if (control && !control.accepts) {
        report(await applyOption(host, control, change));
        progressed = true;
      } else {
        nextPending.push(change);
      }
    }
    pending = nextPending;
    if (!progressed) break;
  }
  for (const change of pending) {
    const control = await findControlOnceSettled(host, change.control);
    if (!control) report({ ...change, reason: 'not_available_for_model' });
    else report(await (control.accepts ? applyFreeValue : applyOption)(host, control, change));
  }
  return { applied, unsupported };
};

export const settingChangesParameter = Type.Optional(Type.Array(Type.Object({
  control: Type.String({ maxLength: 120 }),
  value: Type.String({ maxLength: 2000 }),
}), { maxItems: MAX_SETTING_CHANGES }));

export const getGenerationSettingsTool = defineTool({
  name: 'get_generation_settings',
  toolClass: 'read',
  description: 'Read the prompt bar generation settings for the active model: mode, model, and each control with its id, value, and allowed options, or accepts for free values.',
  parameters: Type.Object({}),
  run: (_params, { host }) => ({ result: describeSettings(host) }),
});

const loadSavedSettings = async (host: CanvasAgentHost, itemId: string) => {
  if (findUnknownIds(host.getSnapshot().items, [itemId]).length > 0) throw new AgentToolError('unknown_item', 'fromItemId is not on the canvas. Call list_items to get current ids.');
  const items = host.getSnapshot().items;
  const generation = items.find(item => item.id === itemId)?.metadata?.generation;
  const missingInputs = generation ? findUnknownIds(items, collectGenerationInputIds(generation)) : [];
  const loaded = host.loadItemSettings(itemId);
  if (loaded === 'no_saved_settings') throw new AgentToolError('no_saved_settings', 'That item has no saved generation settings.');
  if (loaded === 'unavailable') throw new AgentToolError('saved_settings_unavailable', 'The saved settings of that item cannot be loaded, because its model or provider is not available.');
  await host.waitForRender();
  const savedNegativePrompt = generation?.falOptions?.negativePrompt?.trim();
  const negative = host.getNegativePrompt();
  return {
    itemId,
    prompt: host.getSnapshot().prompt,
    selectedIds: host.getSnapshot().selection.selectedIds,
    ...(missingInputs.length > 0 ? { missingInputs, warning: 'Some items the original used are no longer on the canvas, so they were not selected. Tell the user.' } : {}),
    ...(generation?.editPaths?.length ? { strokes: 'The strokes drawn for the original were not restored. Draw them again with draw_strokes if they matter.' } : {}),
    ...(savedNegativePrompt && !(negative.available && negative.value.trim() === savedNegativePrompt) ? { negativePrompt: 'The saved negative prompt was not restored, because this model has no field for it. Tell the user.' } : {}),
    next: 'The prompt bar now holds this item\'s settings. Change what the user asked for, then generate with the same modelId and inputs.',
  };
};

export const setGenerationSettingsTool = defineTool({
  name: 'set_generation_settings',
  toolClass: 'free',
  description: 'Change the prompt bar generation settings. Switch mode, switch the model to an id from list_models, and set controls by the ids from get_generation_settings. fromItemId first loads the saved settings, inputs and prompt of an item, like the reuse-settings button. Then mode and model apply, then each setting in order.',
  parameters: Type.Object({
    mode: Type.Optional(Type.Union([Type.Literal('image'), Type.Literal('video')])),
    modelId: Type.Optional(Type.String({ maxLength: 160 })),
    settings: settingChangesParameter,
    fromItemId: Type.Optional(Type.String({ maxLength: 128 })),
  }),
  run: async ({ mode, modelId, settings = [], fromItemId }, { host }) => {
    if (host.getSnapshot().provider !== 'fal') {
      throw new AgentToolError('unsupported_provider', 'Generation settings can only be changed for the FAL provider.');
    }
    const loadedFrom = fromItemId ? await loadSavedSettings(host, fromItemId) : undefined;
    await applyModelAndMode(host, { mode, modelId });
    const { applied, unsupported } = await applySettingChanges(host, settings);
    return { result: { ...(loadedFrom ? { loadedFrom } : {}), applied, unsupported, settings: describeSettings(host) } };
  },
});

export const settingsTools = [getGenerationSettingsTool, setGenerationSettingsTool];
