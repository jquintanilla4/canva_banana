import type { Api, Model } from '@earendil-works/pi-ai';
import type { CanvasAgentModelId } from '../openRouterChatService';
import { deepSeekFlash } from './deepSeek';
import { isWritingModelId, writingModelSlug, writingProvider } from './writingModels';

const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

export const getCanvasAgentModel = (modelId: CanvasAgentModelId, accountId: string | null = null): Model<Api> & { accountId?: string | null } => {
  if (!isWritingModelId(modelId)) throw new Error('Unsupported writing model');
  const provider = writingProvider(modelId);
  if (provider === 'deepseek') return deepSeekFlash;
  return {
    type: 'chat',
    name: modelId,
    ...(provider === 'chatgpt' ? {
      accountId,
      id: writingModelSlug(modelId),
      api: 'openai-responses',
      baseUrl: 'https://api.openai.com/v1',
      provider: 'openai',
    } : {
      id: modelId,
      api: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      provider: 'openrouter',
    }),
    reasoning: false,
    input: ['text', 'image'],
    cost: ZERO_COST,
    contextWindow: 1_000_000,
    maxTokens: 4096,
  };
};
