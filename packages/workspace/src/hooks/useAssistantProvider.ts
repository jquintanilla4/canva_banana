import { useEffect } from 'react';
import { readAssistantModel, rememberAssistantModel } from '../services/canvasAgent/assistantPreference';
import { isChatGPTModel } from '../services/openRouterChatService';
import { useCanvasAgentModels } from './useCanvasAgentModels';
import type { CanvasAgentSession } from './useCanvasAgentSession';
import { useChatGPT, useChatGPTModels } from './useChatGPT';

export const ASSISTANT_PROVIDERS = ['openrouter', 'chatgpt'] as const;
type AssistantProvider = typeof ASSISTANT_PROVIDERS[number];
type ModelSession = Pick<CanvasAgentSession, 'model' | 'setModel' | 'isActiveRunning'>;

export const useAssistantProvider = (isOpen: boolean, { model, setModel, isActiveRunning }: ModelSession) => {
  const provider: AssistantProvider = isChatGPTModel(model) ? 'chatgpt' : 'openrouter';
  const account = useChatGPT(isOpen && provider === 'chatgpt');
  const openRouter = useCanvasAgentModels(isOpen && provider === 'openrouter');
  const chatGPT = useChatGPTModels(isOpen && provider === 'chatgpt', account);
  const models = provider === 'chatgpt' ? chatGPT : openRouter;
  const unavailable = models.status === 'ready' && !models.list.models.some(candidate => candidate.id === model);
  const fallback = unavailable ? models.list.defaultModelId : null;

  useEffect(() => {
    if (fallback && !isActiveRunning) setModel(fallback);
  }, [fallback, isActiveRunning, setModel]);

  const selectModel = (id: string) => {
    if (isActiveRunning) return;
    rememberAssistantModel(id);
    setModel(id);
  };
  const canSelectProvider = (next: AssistantProvider) => !isActiveRunning && (next === 'openrouter' || !!account.bridge);
  const selectProvider = (next: AssistantProvider) => {
    if (next !== provider && canSelectProvider(next)) selectModel(readAssistantModel(next));
  };
  const canSend = !isActiveRunning && (provider === 'openrouter' ||
    (!!account.active && !account.pending && models.status === 'ready' && !unavailable));

  return {
    provider, model, models, account, canSend, selectModel, selectProvider, canSelectProvider,
    showProviders: !!account.bridge || provider === 'chatgpt',
    showModels: provider === 'openrouter' || models.status === 'ready',
    modelIssue: provider === 'chatgpt' ? chatGPT.issue : undefined,
  };
};
