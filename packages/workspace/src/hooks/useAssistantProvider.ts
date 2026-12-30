import { useEffect } from 'react';
import { readAssistantModel, rememberAssistantModel } from '../services/canvasAgent/assistantPreference';
import { WRITING_PROVIDERS, writingProvider, type WritingProvider } from '../services/canvasAgent/writingModels';
import { useWritingProvider } from './useWritingProvider';
import type { CanvasAgentSession } from './useCanvasAgentSession';

type ModelSession = Pick<CanvasAgentSession, 'model' | 'setModel' | 'isActiveRunning'>;

export const useAssistantProvider = (isOpen: boolean, { model, setModel, isActiveRunning }: ModelSession) => {
  const provider = writingProvider(model);
  const { account, models, issue } = useWritingProvider(provider, isOpen);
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
  const canSelectProvider = (next: WritingProvider) => !isActiveRunning && (next !== 'chatgpt' || !!account.bridge);
  const selectProvider = (next: WritingProvider) => {
    if (next !== provider && canSelectProvider(next)) selectModel(readAssistantModel(next));
  };
  const canSend = !isActiveRunning && (provider !== 'chatgpt' ||
    (!!account.active && !account.pending && models.status === 'ready' && !unavailable));

  return {
    provider, model, models, account, canSend, selectModel, selectProvider, canSelectProvider,
    providers: WRITING_PROVIDERS.filter(id => id !== 'chatgpt' || account.bridge || provider === 'chatgpt'),
    showModels: provider !== 'chatgpt' || models.status === 'ready',
    modelIssue: issue,
  };
};
