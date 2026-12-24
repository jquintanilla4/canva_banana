import { getDesktopBridge, workspaceStorageKey } from '../runtimeConfig';
import { isWritingModelId, writingDefaults, writingProvider, type WritingProvider } from './writingModels';

const key = () => workspaceStorageKey('assistant-model');
export const readAssistantModel = (provider?: WritingProvider) => {
  const fallback = writingDefaults[provider ?? 'openrouter'];
  try {
    const value = localStorage.getItem(provider ? `${key()}-${provider}` : key());
    if (!isWritingModelId(value)) return fallback;
    const saved = writingProvider(value);
    if ((provider && saved !== provider) || (saved === 'chatgpt' && !getDesktopBridge()?.chatGPT)) return fallback;
    return value;
  } catch {
    return fallback;
  }
};

export const rememberAssistantModel = (value: string) => {
  try {
    localStorage.setItem(key(), value);
    localStorage.setItem(`${key()}-${writingProvider(value)}`, value);
  } catch {
    return;
  }
};
