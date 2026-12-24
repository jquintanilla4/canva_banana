import { DIRECT_DEEPSEEK_MODEL_ID } from './deepSeek';
import {
  createAssistantMessageEventStream,
  parseStreamingJson,
  type AssistantMessage,
  type AssistantMessageEvent,
  type AssistantMessageEventStream,
  type ToolCall,
  type Usage,
} from '@earendil-works/pi-ai';
import type { ProxyAssistantMessageEvent, StreamFn } from '@earendil-works/pi-agent-core';
import { getDesktopBridge } from '../runtimeConfig';

export const CANVAS_AGENT_STREAM_PATH = '/api/canvas-agent/stream';
export const PROVIDER_UNREACHABLE = 'provider_unreachable';

type StreamingToolCall = ToolCall & { partialJson?: string };

export type CanvasAgentStreamOptions = {
  getBaseUrl: () => string;
  getHeaders: () => Record<string, string>;
  fetchImpl: typeof fetch;
};

const emptyUsage = (): Usage => ({
  input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
});

const contentAt = (partial: AssistantMessage, index: number) => partial.content[index];

export const reduceProxyEvent = (event: ProxyAssistantMessageEvent, partial: AssistantMessage): AssistantMessageEvent | null => {
  switch (event.type) {
    case 'start':
      return { type: 'start', partial };
    case 'text_start':
      partial.content[event.contentIndex] = { type: 'text', text: '' };
      return { type: 'text_start', contentIndex: event.contentIndex, partial };
    case 'text_delta': {
      const content = contentAt(partial, event.contentIndex);
      if (content?.type !== 'text') return null;
      content.text += event.delta;
      return { type: 'text_delta', contentIndex: event.contentIndex, delta: event.delta, partial };
    }
    case 'text_end': {
      const content = contentAt(partial, event.contentIndex);
      if (content?.type !== 'text') return null;
      if (event.contentSignature) content.textSignature = event.contentSignature;
      return { type: 'text_end', contentIndex: event.contentIndex, content: content.text, partial };
    }
    case 'thinking_start':
      partial.content[event.contentIndex] = { type: 'thinking', thinking: '' };
      return { type: 'thinking_start', contentIndex: event.contentIndex, partial };
    case 'thinking_delta': {
      const content = contentAt(partial, event.contentIndex);
      if (content?.type !== 'thinking') return null;
      content.thinking += event.delta;
      return { type: 'thinking_delta', contentIndex: event.contentIndex, delta: event.delta, partial };
    }
    case 'thinking_end': {
      const content = contentAt(partial, event.contentIndex);
      if (content?.type !== 'thinking') return null;
      if (event.contentSignature) content.thinkingSignature = event.contentSignature;
      return { type: 'thinking_end', contentIndex: event.contentIndex, content: content.thinking, partial };
    }
    case 'toolcall_start': {
      const call: StreamingToolCall = { type: 'toolCall', id: event.id, name: event.toolName, arguments: {} };
      call.partialJson = '';
      partial.content[event.contentIndex] = call;
      return { type: 'toolcall_start', contentIndex: event.contentIndex, partial };
    }
    case 'toolcall_delta': {
      const content = contentAt(partial, event.contentIndex) as StreamingToolCall | undefined;
      if (content?.type !== 'toolCall') return null;
      const partialJson = `${content.partialJson ?? ''}${event.delta}`;
      const next: StreamingToolCall = { ...content, arguments: parseStreamingJson(partialJson) ?? {} };
      next.partialJson = partialJson;
      partial.content[event.contentIndex] = next;
      return { type: 'toolcall_delta', contentIndex: event.contentIndex, delta: event.delta, partial };
    }
    case 'toolcall_end': {
      const content = contentAt(partial, event.contentIndex) as StreamingToolCall | undefined;
      if (content?.type !== 'toolCall') return null;
      const { partialJson: _partialJson, ...rest } = content;
      const toolCall: ToolCall = { ...rest, ...event.toolCall };
      partial.content[event.contentIndex] = toolCall;
      return { type: 'toolcall_end', contentIndex: event.contentIndex, toolCall, partial };
    }
    case 'done':
      partial.stopReason = event.reason;
      partial.usage = event.usage ?? emptyUsage();
      return { type: 'done', reason: event.reason, message: partial };
    case 'error':
      partial.stopReason = event.reason;
      partial.errorMessage = event.errorMessage;
      partial.usage = event.usage ?? emptyUsage();
      return { type: 'error', reason: event.reason, error: partial };
    default:
      return null;
  }
};

const readEvents = async (body: ReadableStream<Uint8Array>, onEvent: (event: ProxyAssistantMessageEvent) => boolean) => {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const processLine = (line: string) => {
    if (!line.startsWith('data: ')) return false;
    const data = line.slice(6).trim();
    return data ? onEvent(JSON.parse(data) as ProxyAssistantMessageEvent) : false;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      if (lines.some(processLine)) return true;
    }
    buffer += decoder.decode();
    return buffer ? processLine(buffer) : false;
  } finally {
    await reader.cancel().catch(() => {});
  }
};

const readErrorDetail = async (response: Response, provider: string) => {
  try {
    const payload = await response.json() as { detail?: unknown; code?: unknown };
    if (provider === 'deepseek' && payload.code === 'missing_key') return 'deepseek:missing_key';
    return typeof payload.detail === 'string' ? payload.detail : `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
};

export const createCanvasAgentStreamFn = ({ getBaseUrl, getHeaders, fetchImpl }: CanvasAgentStreamOptions): StreamFn => (model, context, options) => {
  const stream: AssistantMessageEventStream = createAssistantMessageEventStream();
  const partial: AssistantMessage = {
    role: 'assistant',
    stopReason: 'pending',
    content: [],
    api: model.api,
    provider: model.provider,
    model: model.id,
    usage: emptyUsage(),
    timestamp: Date.now(),
  };
  const fail = (reason: 'aborted' | 'error', errorMessage: string) => {
    partial.stopReason = reason;
    partial.errorMessage = errorMessage;
    stream.push({ type: 'error', reason, error: partial });
  };
  void (async () => {
    try {
      const onEvent = (event: ProxyAssistantMessageEvent) => {
        const reduced = reduceProxyEvent(event, partial);
        if (reduced) stream.push(reduced);
        return event.type === 'done' || event.type === 'error';
      };
      const sessionId = options?.sessionId;
      if (model.provider === 'openai') {
        const bridge = getDesktopBridge()?.chatGPT;
        if (!bridge || !('accountId' in model) || typeof model.accountId !== 'string') return fail('error', 'chatgpt:reconnect');
        const requestId = crypto.randomUUID();
        const stop = () => { void bridge.stop(requestId).catch(() => {}); };
        if (options?.signal?.aborted) return fail('aborted', 'aborted');
        options?.signal?.addEventListener('abort', stop, { once: true });
        try {
          const status = await bridge.stream({
            requestId,
            accountId: model.accountId,
            modelId: model.id,
            context: { messages: context.messages },
            ...(sessionId ? { sessionId } : {}),
          }, event => onEvent(event as ProxyAssistantMessageEvent));
          if (status !== 'done') fail(status === 'aborted' ? 'aborted' : 'error', `chatgpt:${status}`);
        } catch {
          fail('error', 'chatgpt:failed');
        } finally {
          options?.signal?.removeEventListener('abort', stop);
        }
        return;
      }
      const response = await fetchImpl(`${getBaseUrl()}${CANVAS_AGENT_STREAM_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getHeaders() },
        body: JSON.stringify({
          modelId: model.provider === 'deepseek' ? DIRECT_DEEPSEEK_MODEL_ID : model.id,
          context: { messages: context.messages },
          ...(sessionId ? { sessionId } : {}),
        }),
        signal: options?.signal,
      });
      if (!response.ok || !response.body) {
        fail('error', await readErrorDetail(response, model.provider));
        return;
      }
      const finished = await readEvents(response.body, onEvent);
      if (!finished) fail(options?.signal?.aborted ? 'aborted' : 'error', 'The assistant connection closed early.');
    } catch (error) {
      fail(options?.signal?.aborted ? 'aborted' : 'error', error instanceof Error ? error.message : String(error));
    } finally {
      stream.end();
    }
  })();
  return stream;
};
