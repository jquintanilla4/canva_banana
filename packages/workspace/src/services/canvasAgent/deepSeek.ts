import { DEEPSEEK_MODELS } from '@earendil-works/pi-ai/providers/deepseek.models';

export const deepSeekFlash = DEEPSEEK_MODELS['deepseek-flash'];
export const DIRECT_DEEPSEEK_MODEL_ID = `deepseek:${deepSeekFlash.id}` as const;

export const isDirectDeepSeekModel = (value: unknown): value is typeof DIRECT_DEEPSEEK_MODEL_ID => value === DIRECT_DEEPSEEK_MODEL_ID;

export const deepSeekModels = {
  status: 'ready' as const,
  list: {
    defaultModelId: DIRECT_DEEPSEEK_MODEL_ID,
    models: [{
      id: DIRECT_DEEPSEEK_MODEL_ID,
      name: deepSeekFlash.name,
      recommended: false,
      inputPrice: deepSeekFlash.cost.input,
      outputPrice: deepSeekFlash.cost.output,
      contextLength: deepSeekFlash.contextWindow,
    }],
  },
  retry: () => {},
  refreshIfStale: () => {},
};
