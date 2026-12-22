import { DEFAULT_CANVAS_AGENT_MODEL_ID, isCanvasAgentModelId, isChatGPTModel } from '../openRouterChatService';
import { getDesktopBridge, workspaceStorageKey } from '../runtimeConfig';

const key = () => workspaceStorageKey('assistant-model');
export const readAssistantModel = (provider?: 'chatgpt' | 'openrouter') => {
  const fallback = provider === 'chatgpt' ? 'chatgpt:default' : DEFAULT_CANVAS_AGENT_MODEL_ID;
  if (!getDesktopBridge()?.chatGPT) return fallback;
  try {
    const value = localStorage.getItem(provider ? `${key()}-${provider}` : key());
    if (value && (provider !== 'openrouter' && isChatGPTModel(value) || provider !== 'chatgpt' && isCanvasAgentModelId(value))) return value;
  } catch {
    return fallback;
  }
  return fallback;
};

export const rememberAssistantModel = (value: string) => {
  if (!getDesktopBridge()?.chatGPT) return;
  try {
    localStorage.setItem(key(), value);
    localStorage.setItem(`${key()}-${isChatGPTModel(value) ? 'chatgpt' : 'openrouter'}`, value);
  } catch {
    return;
  }
};
