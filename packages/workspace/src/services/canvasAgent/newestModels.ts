import { describeModelNote } from './modelNotes';
import type { AgentMode, AgentOption, CanvasAgentHost } from './types';

const PROVIDER = /\s*\(([^)]*)\)\s*$/;
const VERSION = /^(.*?)\s+v?(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*)(?:\s|$)/i;

const readModel = ({ value, label }: AgentOption) => {
  const provider = PROVIDER.exec(label)?.[1] ?? null;
  const name = label.replace(PROVIDER, '');
  const match = VERSION.exec(name);
  return {
    id: value,
    family: (match?.[1] ?? name).toLowerCase(),
    version: match ? Math.max(...match[2].split('/').map(Number)) : 0,
    isFal: provider === null || provider.toLowerCase() === 'fal',
  };
};

type ReadModel = ReturnType<typeof readModel>;

const isBetter = (candidate: ReadModel, current: ReadModel) => (
  candidate.version === current.version ? candidate.isFal && !current.isFal : candidate.version > current.version
);

export const findNewestModelIds = (options: readonly AgentOption[]): ReadonlySet<string> => {
  const models = options.map(readModel);
  const families = [...new Set(models.map(model => model.family))].map(family => models.filter(model => model.family === family));
  return new Set(families
    .filter(members => members.length > 1)
    .map(members => members.reduce((best, model) => (isBetter(model, best) ? model : best)).id));
};

export const findNewerVersion = (options: readonly AgentOption[], modelId: string): AgentOption | null => {
  const current = options.find(option => option.value === modelId);
  if (!current) return null;
  const { family, version } = readModel(current);
  const newestIds = findNewestModelIds(options);
  return options.find(option => {
    const model = readModel(option);
    return newestIds.has(option.value) && model.family === family && model.version > version;
  }) ?? null;
};

export const describeActiveModel = (host: CanvasAgentHost, mode: AgentMode, id: string) => {
  const options = host.getModelOptions(mode).filter(option => !option.disabled || option.value === id);
  const newer = host.modelNamesHidden() ? null : findNewerVersion(options, id);
  return {
    id,
    label: options.find(option => option.value === id)?.label ?? id,
    ...describeModelNote(host, id),
    ...(newer ? { newerVersion: { id: newer.value, label: newer.label } } : {}),
  };
};
