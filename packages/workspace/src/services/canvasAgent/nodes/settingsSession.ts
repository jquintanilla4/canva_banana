import type { NodeSettingsRequest, NodeSettingsScratchHandle } from '../../../components/nodes/NodeSettingsScratch';
import type { FalAspectRatioOption } from '../../../types';
import { ASPECT_RATIO_EDIT, buildNodeModelControls } from '../../nodeGraph/nodeControls';
import { getRecipeSelectorModelId } from '../../nodeGraph/recipeModel';
import { stableJson } from '../../nodeGraph/recipeSignature';
import { mergeSettings } from '../../nodeGraph/recipeSettings';
import type { NodeRecipe } from '../../nodeGraph/types';
import { createSettingAliases, describeSettings, exposeSettingsControls, findExposedSetting, resolveSettingValue } from '../exposedSettings';
import type { ModelNames } from '../modelNames';
import { expandSettingControls, type SettingControl } from '../settingControls';
import { applySettingChanges, type SettingChange, type SettingsHost, type Unsupported } from '../tools/settingsTools';
import type { AgentNodeApplied, AgentNodeRefusal } from '../types';

const TICK_MS = 16;
const MAX_TICKS = 180;
const STABLE_READS = 3;

export type ModelPick = { pickerId: string; isSelected: (recipe: NodeRecipe) => boolean };

type SettingsChangeRequest = { context: NodeSettingsRequest; model?: ModelPick; settings: readonly SettingChange[] };

type SettingsChangeOutcome = { recipe: NodeRecipe; applied: AgentNodeApplied[]; refused: AgentNodeRefusal[] };

type SettingsSession = {
  readSettings: () => readonly SettingControl[];
  settle: () => Promise<void>;
};

const tick = () => new Promise<void>(resolve => { setTimeout(resolve, TICK_MS); });

const waitUntil = async (isDone: () => boolean): Promise<void> => {
  for (let count = 0; count < MAX_TICKS; count += 1) {
    if (isDone()) return;
    await tick();
  }
  throw new Error('The node settings did not load in time, so nothing was changed. Try again.');
};

const waitUntilStable = async (read: () => string | undefined): Promise<void> => {
  let previous: string | undefined;
  let repeats = 0;
  await waitUntil(() => {
    const now = read();
    repeats = now !== undefined && now === previous ? repeats + 1 : 0;
    previous = now;
    return repeats >= STABLE_READS;
  });
};

const describeSession = (settings: readonly SettingControl[]) => JSON.stringify(
  settings.map(({ id, value, disabled, options }) => [id, value, disabled, options.map(option => [option.value, option.disabled])]),
);

const readValue = ({ options, value }: { options: ReadonlyArray<{ value: string; label: string }>; value: string }) => (
  options.find(option => option.value === value)?.label ?? value
);

const refuse = (
  { control, value, reason, allowed }: Unsupported, available: string[],
): AgentNodeRefusal => {
  if (reason === 'value_not_allowed') return { field: 'settings', control, value, reason: 'invalid_value', allowed };
  return reason === 'not_available_for_model'
    ? { field: 'settings', control, value, reason: 'unknown_control', available }
    : { field: 'settings', control, value, reason };
};

const applySettings = async (names: ModelNames, session: SettingsSession, changes: readonly SettingChange[]) => {
  const aliases = createSettingAliases();
  const expose = () => exposeSettingsControls(names, describeSettings(session.readSettings()), aliases);
  const host: SettingsHost = {
    getSnapshot: () => ({ settings: expose() }),
    setControl: (id, value) => {
      const control = findExposedSetting(names, session.readSettings(), id, { aliases });
      const resolved = control ? resolveSettingValue(names, control, value, aliases) : null;
      if (!control || control.disabled || resolved === null) return false;
      control.apply(resolved);
      return true;
    },
    waitForRender: session.settle,
  };
  expose();
  const { applied, unsupported } = await applySettingChanges(host, changes);
  return () => {
    const settings = expose();
    const outcomes = applied.map(({ control, value }): AgentNodeApplied | AgentNodeRefusal => {
      const current = settings.find(candidate => candidate.id === control);
      if (current?.value === value) return { field: 'settings', control, label: current.label, value: readValue(current) };
      return { field: 'settings', control, value, reason: current ? 'not_kept' : 'removed_by_another_setting', ...(current ? { now: current.value } : {}) };
    });
    return {
      applied: outcomes.flatMap(outcome => ('reason' in outcome ? [] : [outcome])),
      refused: [
        ...unsupported.map(change => refuse(change as Unsupported, settings.map(({ id }) => id))),
        ...outcomes.flatMap(outcome => ('reason' in outcome ? [outcome] : [])),
      ],
    };
  };
};

const changeGoogleSettings = async (names: ModelNames, { context, settings }: SettingsChangeRequest): Promise<SettingsChangeOutcome> => {
  let recipe = context.recipe;
  const session: SettingsSession = {
    readSettings: () => expandSettingControls(buildNodeModelControls({ ...context, recipe }, null, ({ handler, args }) => {
      if (handler === ASPECT_RATIO_EDIT) recipe = { ...recipe, options: { ...recipe.options, aspectRatioSelection: args[0] as FalAspectRatioOption } };
    })),
    settle: () => Promise.resolve(),
  };
  const report = await applySettings(names, session, settings);
  return { recipe, ...report() };
};

const changeModelSettings = async (
  scratch: NodeSettingsScratchHandle, names: ModelNames, { context, model, settings }: SettingsChangeRequest,
): Promise<SettingsChangeOutcome> => {
  const read = () => scratch.current();
  const readSettings = () => read()?.readControls() ?? [];
  const settle = () => waitUntilStable(() => (read()?.isReady() ? describeSession(readSettings()) : undefined));
  const readRecipe = async (): Promise<NodeRecipe> => {
    let recipe = context.recipe;
    await waitUntilStable(() => {
      recipe = read()?.readRecipe() ?? recipe;
      return stableJson(recipe);
    });
    return recipe;
  };

  scratch.close();
  await waitUntil(() => read() === null);
  scratch.open(context);
  try {
    const loadsFirst = getRecipeSelectorModelId(context.recipe) !== undefined;
    await waitUntil(() => {
      const session = read();
      return session !== null && (session.isReady() || !loadsFirst);
    });
    if (model) {
      read()?.selectModel(model.pickerId);
      await waitUntil(() => {
        const recipe = read()?.readRecipe();
        return recipe !== undefined && model.isSelected(recipe);
      });
    }
    await settle();
    const report = await applySettings(names, { readSettings, settle }, settings);
    const recipe = await readRecipe();
    return { recipe: mergeSettings(context.recipe, recipe), ...report() };
  } finally {
    scratch.close();
  }
};

export const changeNodeSettings = async (
  scratch: NodeSettingsScratchHandle | null, names: ModelNames, request: SettingsChangeRequest,
): Promise<SettingsChangeOutcome> => {
  const { context, model, settings } = request;
  if (!model && settings.length === 0) return { recipe: context.recipe, applied: [], refused: [] };
  if (!model && context.recipe.provider === 'google') return changeGoogleSettings(names, request);
  if (!scratch) throw new Error('Node settings are not available here.');
  return changeModelSettings(scratch, names, request);
};
