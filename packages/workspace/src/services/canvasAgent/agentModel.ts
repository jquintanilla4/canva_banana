import type { Api, Model } from '@earendil-works/pi-ai';
import { OPENROUTER_CHAT_MODELS, type OpenRouterChatModelId } from '../openRouterChatService';

const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const MODEL_APIS: Record<OpenRouterChatModelId, { api: Api; baseUrl: string }> = {
  'google/gemini-3.5-flash': { api: 'openai-completions', baseUrl: 'https://openrouter.ai/api/v1' },
  'anthropic/claude-sonnet-4.6': { api: 'anthropic-messages', baseUrl: 'https://openrouter.ai/api' },
  'openai/gpt-5.5': { api: 'openai-completions', baseUrl: 'https://openrouter.ai/api/v1' },
};

export const getCanvasAgentModel = (modelId: OpenRouterChatModelId): Model<Api> => {
  const label = OPENROUTER_CHAT_MODELS.find(model => model.id === modelId)?.label ?? modelId;
  const { api, baseUrl } = MODEL_APIS[modelId];
  return {
    type: 'chat',
    id: modelId,
    name: label,
    api,
    baseUrl,
    provider: 'openrouter',
    reasoning: false,
    input: ['text', 'image'],
    cost: ZERO_COST,
    contextWindow: 1_000_000,
    maxTokens: 4096,
  };
};
