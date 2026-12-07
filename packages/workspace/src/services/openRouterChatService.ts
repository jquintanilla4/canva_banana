import { workspaceFetch } from './workspaceSession';
import { getSecureBackendApiBaseUrl, getSecureBackendAuthHeaders } from './secureBackendService';
import type { CanvasPromptContext } from './canvasPromptAgent';

export const OPENROUTER_CHAT_MODELS = [
  { id: 'google/gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'anthropic/claude-sonnet-4.6', label: 'Claude Sonnet 4.6' },
  { id: 'openai/gpt-5.5', label: 'GPT 5.5' },
] as const;
export const OPENROUTER_MAX_CHAT_MESSAGES = 40; // Backend rejects longer transcripts.
export const OPENROUTER_MAX_MESSAGE_CHARS = 12000; // Backend per-message character limit.

export type OpenRouterChatModelId = typeof OPENROUTER_CHAT_MODELS[number]['id'];

export type OpenRouterChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export type OpenRouterChatResponse = {
  message: OpenRouterChatMessage;
  model: string;
  usage?: unknown;
  action?: unknown;
};

type OpenRouterChatPayload = {
  model: OpenRouterChatModelId;
  messages: OpenRouterChatMessage[];
  batchTools?: true;
  canPickCsv?: true;
  csvAttachment?: { name: string; rowCount: number; columns: { name: string; count: number }[] };
  canvas?: CanvasPromptContext;
};

type OpenRouterChatErrorResponse = {
  detail?: unknown;
};

export type CanvasAgentProgress = 'canvas' | 'csv';

const readCanvasAgentStream = async (body: ReadableStream<Uint8Array>, onProgress?: (step: CanvasAgentProgress) => void): Promise<OpenRouterChatResponse> => {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new Error('The canvas agent response ended before completing.');
      const lines = (pending + decoder.decode(value, { stream: true })).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.type === 'result') return event.result;
        if (event.type === 'error' && typeof event.detail === 'string') throw new Error(event.detail);
        if (event.type === 'progress' && (event.step === 'canvas' || event.step === 'csv')) onProgress?.(event.step);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
};

const OPENROUTER_CHAT_ENDPOINT = '/api/openrouter/chat'; // Secure backend keeps the OpenRouter key server-side.
const OPENROUTER_BACKEND_UNREACHABLE_MESSAGE_SUFFIX = 'Run `npm run secure-backend:dev` so the Node backend can call OpenRouter.';

export const sendOpenRouterChat = async (payload: OpenRouterChatPayload, signal?: AbortSignal, onProgress?: (step: CanvasAgentProgress) => void): Promise<OpenRouterChatResponse> => {
  const baseUrl = getSecureBackendApiBaseUrl();
  let response: Response;
  try {
    response = await workspaceFetch(`${baseUrl}${OPENROUTER_CHAT_ENDPOINT}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getSecureBackendAuthHeaders() },
      body: JSON.stringify(onProgress ? { ...payload, streamTools: true } : payload),
      signal,
    });
  } catch (error) {
    const errorText = error instanceof Error ? error.message : String(error);
    throw new Error(`Prompt chat could not reach the local backend at ${baseUrl}. ${OPENROUTER_BACKEND_UNREACHABLE_MESSAGE_SUFFIX} ${errorText}`);
  }

  if (response.ok && response.body && response.headers.get('Content-Type')?.startsWith('application/x-ndjson')) {
    return readCanvasAgentStream(response.body, onProgress);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorPayload = data as OpenRouterChatErrorResponse;
    const detail = typeof errorPayload.detail === 'string' ? errorPayload.detail : 'Prompt chat request failed.';
    throw new Error(detail);
  }

  return data as OpenRouterChatResponse;
};
