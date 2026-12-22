export const OPENROUTER_MAX_CHAT_MESSAGES = 40;
export const OPENROUTER_MAX_MESSAGE_CHARS = 12000;

export const DEFAULT_CANVAS_AGENT_MODEL_ID = 'deepseek/deepseek-v4.1-flash-1214';
const MAX_MODEL_ID_CHARS = 160;
const MODEL_ID_PATTERN = /^~?[a-z0-9][\w.-]*\/[\w.:-]+$/i;

export type CanvasAgentModelId = string;

export const isCanvasAgentModelId = (value: unknown): value is CanvasAgentModelId => typeof value === 'string'
  && value.length <= MAX_MODEL_ID_CHARS
  && MODEL_ID_PATTERN.test(value);

export const isChatGPTModel = (value: unknown): value is `chatgpt:${string}` => typeof value === 'string' && /^chatgpt:[\w.-]{1,150}$/.test(value);

export type OpenRouterChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};
