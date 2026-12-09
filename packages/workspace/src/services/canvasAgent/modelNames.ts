import { getBlindTestModelLabel, type BlindTestMapping } from '../blindTestService';

const blindTestKeys = new WeakMap<BlindTestMapping, string>();

export const blindTestKeyOf = (mapping: BlindTestMapping | undefined): string | null => {
  if (!mapping) return null;
  const existing = blindTestKeys.get(mapping);
  if (existing) return existing;
  const key = crypto.randomUUID();
  blindTestKeys.set(mapping, key);
  return key;
};

export type ModelNames = {
  hidden: boolean;
  exposeId: (modelId: string) => string;
  resolveId: (agentModelId: string) => string | null;
  describe: (modelId: string | undefined, label: string | undefined) => string | undefined;
};

export const PLAIN_MODEL_NAMES: ModelNames = {
  hidden: false,
  exposeId: modelId => modelId,
  resolveId: agentModelId => agentModelId,
  describe: (modelId, label) => label ?? modelId,
};

export const blindModelNames = (mapping: BlindTestMapping): ModelNames => ({
  hidden: true,
  exposeId: modelId => getBlindTestModelLabel(modelId, mapping),
  resolveId: agentModelId => [...mapping].find(([, codename]) => codename === agentModelId)?.[0] ?? null,
  describe: modelId => (modelId ? getBlindTestModelLabel(modelId, mapping) : undefined),
});
