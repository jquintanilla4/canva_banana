import type { Translate } from '../../../../localization/index.mjs';
import { DEFAULT_CANVAS_AGENT_MODEL_ID, isCanvasAgentModelId, isChatGPTModel } from '../openRouterChatService';
import type { CanvasAgentModelList } from './agentModels';
import { DIRECT_DEEPSEEK_MODEL_ID, isDirectDeepSeekModel } from './deepSeek';

export const WRITING_PROVIDERS = ['openrouter', 'deepseek', 'chatgpt'] as const;
export type WritingProvider = typeof WRITING_PROVIDERS[number];

export const writingDefaults = {
  openrouter: DEFAULT_CANVAS_AGENT_MODEL_ID,
  deepseek: DIRECT_DEEPSEEK_MODEL_ID,
  chatgpt: 'chatgpt:default',
} satisfies Record<WritingProvider, string>;

export const writingProvider = (id: string): WritingProvider => {
  if (id.startsWith('chatgpt:')) return 'chatgpt';
  if (id.startsWith('deepseek:')) return 'deepseek';
  return 'openrouter';
};

export const isWritingModelId = (id: unknown): id is string => (
  isCanvasAgentModelId(id) || isDirectDeepSeekModel(id) || isChatGPTModel(id)
);

export const writingModelSlug = (id: string) => id.replace(/^(chatgpt|deepseek):/, '');

export const writingProviderLabel = (provider: WritingProvider, t: Translate) => (
  t(provider === 'deepseek' ? 'nodes.write.deepseek' : `chatGPT.${provider}`)
);

export const describeWritingModel = (modelId: string, list: CanvasAgentModelList | null, t: Translate) => {
  const provider = writingProviderLabel(writingProvider(modelId), t);
  const name = list?.models.find(({ id }) => id === modelId)?.name ?? writingModelSlug(modelId);
  return { provider, name, label: t('nodes.write.modelLabel', { name, provider }) };
};
