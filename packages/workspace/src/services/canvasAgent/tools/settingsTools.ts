import { Type } from '@earendil-works/pi-ai';
import type { AgentMode, AgentSettingsControl, CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { findUnknownIds } from '../canvasItems';

export type SettingChange = { control: string; value: string };
type Unsupported = { control: string; value: string; reason: string; allowed?: string[] };

const describeControl = (control: AgentSettingsControl) => ({
  id: control.id,
  label: control.label,
  value: control.value,
  options: control.options.filter(option => !option.disabled).map(option => (option.label === option.value ? option.value : `${option.value} (${option.label})`)),
  ...(control.disabled ? { disabled: true } : {}),
});

export const describeSettings = (host: CanvasAgentHost) => {
  const snapshot = host.getSnapshot();
  const label = host.getModelOptions(snapshot.mode).find(option => option.value === snapshot.selectedModelId)?.label ?? snapshot.selectedModelId;
  const negative = host.getNegativePrompt();
  return {
    provider: snapshot.provider,
    mode: snapshot.mode,
    model: { id: snapshot.selectedModelId, label },
    ...(snapshot.generation.happyWanAction ? { happyWanAction: snapshot.generation.happyWanAction } : {}),
    ...(negative.available ? { negativePrompt: negative.value } : {}),
    controls: snapshot.settings.map(describeControl),
  };
};

const findOption = (control: AgentSettingsControl, value: string) => {
  const wanted = value.trim().toLowerCase();
  return control.options.find(option => !option.disabled && (option.value.toLowerCase() === wanted || option.label.toLowerCase() === wanted));
};

const modeOfModel = (host: CanvasAgentHost, modelId: string): AgentMode | null => {
  const modes: AgentMode[] = ['image', 'video'];
  return modes.find(mode => host.getModelOptions(mode).some(option => option.value === modelId && !option.disabled)) ?? null;
};

export const applyModelAndMode = async (host: CanvasAgentHost, { mode, modelId }: { mode?: AgentMode; modelId?: string }) => {
  if (modelId) {
    const modelMode = modeOfModel(host, modelId);
    if (!modelMode) throw new AgentToolError('unknown_model', 'That model id is not in the model list. Call list_models.', { modelId });
    if (mode && mode !== modelMode) throw new AgentToolError('mode_mismatch', `That model is a ${modelMode} model.`, { modelId, mode: modelMode });
    if (host.getSnapshot().selectedModelId !== modelId) {
      host.setModel(modelId);
      await host.waitForRender();
    }
    return;
  }
  if (mode && host.getSnapshot().mode !== mode) {
    host.setMode(mode);
    await host.waitForRender();
  }
};

export const applySettingChanges = async (host: CanvasAgentHost, settings: readonly SettingChange[]) => {
  const applied: SettingChange[] = [];
  const unsupported: Unsupported[] = [];
  for (const change of settings) {
    const control = host.getSnapshot().settings.find(candidate => candidate.id === change.control);
    if (!control) {
      unsupported.push({ ...change, reason: 'not_available_for_model' });
      continue;
    }
    const option = findOption(control, change.value);
    if (!option) {
      unsupported.push({ ...change, reason: 'value_not_allowed', allowed: control.options.filter(candidate => !candidate.disabled).map(candidate => candidate.value) });
      continue;
    }
    if (control.disabled || !host.setControl(control.id, option.value)) {
      unsupported.push({ ...change, reason: 'control_disabled' });
      continue;
    }
    applied.push({ control: control.id, value: option.value });
    await host.waitForRender();
  }
  return { applied, unsupported };
};

export const settingChangesParameter = Type.Optional(Type.Array(Type.Object({
  control: Type.String({ maxLength: 120 }),
  value: Type.String({ maxLength: 120 }),
}), { maxItems: 12 }));

export const getGenerationSettingsTool = defineTool({
  name: 'get_generation_settings',
  toolClass: 'read',
  description: 'Read the prompt bar generation settings for the active model: mode, model, and each setting control with its id, current value, and allowed values.',
  parameters: Type.Object({}),
  run: (_params, { host }) => ({ result: describeSettings(host) }),
});

const loadSavedSettings = async (host: CanvasAgentHost, itemId: string) => {
  if (findUnknownIds(host.getSnapshot().items, [itemId]).length > 0) throw new AgentToolError('unknown_item', 'fromItemId is not on the canvas. Call list_items to get current ids.');
  const loaded = host.loadItemSettings(itemId);
  if (loaded === 'no_saved_settings') throw new AgentToolError('no_saved_settings', 'That item has no saved generation settings.');
  if (loaded === 'unavailable') throw new AgentToolError('saved_settings_unavailable', 'The saved settings of that item cannot be loaded, because its model or provider is not available.');
  await host.waitForRender();
};

export const setGenerationSettingsTool = defineTool({
  name: 'set_generation_settings',
  toolClass: 'free',
  description: 'Change the prompt bar generation settings. Switch mode, switch the model to an id from list_models, and set controls by the ids from get_generation_settings. fromItemId first loads the saved settings, inputs and prompt of an item, like the reuse-settings button. Then mode and model apply, then each setting in order. The result lists what applied and what is unsupported, with allowed values.',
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
    if (fromItemId) await loadSavedSettings(host, fromItemId);
    await applyModelAndMode(host, { mode, modelId });
    const { applied, unsupported } = await applySettingChanges(host, settings);
    return { result: { applied, unsupported, settings: describeSettings(host) } };
  },
});

export const settingsTools = [getGenerationSettingsTool, setGenerationSettingsTool];
