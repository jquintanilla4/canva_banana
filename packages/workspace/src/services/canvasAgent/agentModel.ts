import type { Api, Model } from '@earendil-works/pi-ai';
import type { CanvasAgentModelId } from '../openRouterChatService';

const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

export const getCanvasAgentModel = (modelId: CanvasAgentModelId): Model<Api> => ({
  type: 'chat',
  id: modelId,
  name: modelId,
  api: 'openai-completions',
  baseUrl: 'https://openrouter.ai/api/v1',
  provider: 'openrouter',
  reasoning: false,
  input: ['text', 'image'],
  cost: ZERO_COST,
  contextWindow: 1_000_000,
  maxTokens: 4096,
});
