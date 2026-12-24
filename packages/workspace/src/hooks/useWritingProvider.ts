import { deepSeekModels } from '../services/canvasAgent/deepSeek';
import type { WritingProvider } from '../services/canvasAgent/writingModels';
import { useCanvasAgentModels } from './useCanvasAgentModels';
import { useChatGPT, useChatGPTModels } from './useChatGPT';

export const useWritingProvider = (provider: WritingProvider, enabled: boolean, checkAccount = false) => {
  const usesChatGPT = enabled && provider === 'chatgpt';
  const account = useChatGPT(usesChatGPT || checkAccount);
  const openrouter = useCanvasAgentModels(enabled && provider === 'openrouter');
  const chatgpt = useChatGPTModels(usesChatGPT, account);
  return {
    account,
    models: { openrouter, chatgpt, deepseek: deepSeekModels }[provider],
    issue: provider === 'chatgpt' ? chatgpt.issue : undefined,
  };
};
