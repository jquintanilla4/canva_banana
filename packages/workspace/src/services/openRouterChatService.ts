export const OPENROUTER_CHAT_MODELS = [
  { id: 'google/gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'anthropic/claude-sonnet-4.6', label: 'Claude Sonnet 4.6' },
  { id: 'openai/gpt-5.5', label: 'GPT 5.5' },
] as const;
export const OPENROUTER_MAX_CHAT_MESSAGES = 40;
export const OPENROUTER_MAX_MESSAGE_CHARS = 12000;

export type OpenRouterChatModelId = typeof OPENROUTER_CHAT_MODELS[number]['id'];

export type OpenRouterChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};
