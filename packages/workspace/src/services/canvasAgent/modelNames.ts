import { getBlindTestModelLabel, type BlindTestMapping } from '../blindTestService';

export type ModelNames = {
  hidden: boolean;
  exposeId: (modelId: string) => string;
  resolveId: (agentModelId: string) => string;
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
  resolveId: agentModelId => [...mapping].find(([, codename]) => codename === agentModelId)?.[0] ?? agentModelId,
  describe: modelId => (modelId ? getBlindTestModelLabel(modelId, mapping) : undefined),
});
