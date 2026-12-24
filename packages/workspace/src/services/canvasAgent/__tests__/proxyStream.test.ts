import { describe, expect, it, vi } from 'vitest';
import type { AssistantMessageEventStream, TranscriptContext } from '@earendil-works/pi-ai';
import { createCanvasAgentStreamFn } from '../proxyStream';
import { getCanvasAgentModel } from '../agentModel';

const sse = (events: unknown[]) => new Response(
  new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      const text = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('');
      controller.enqueue(encoder.encode(text.slice(0, 40)));
      controller.enqueue(encoder.encode(text.slice(40)));
      controller.close();
    },
  }),
  { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
);

const usage = { input: 1, output: 2, cacheRead: 0, cacheWrite: 0, totalTokens: 3, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
const context = { messages: [{ role: 'system', content: 'sys', timestamp: 0 }, { role: 'user', content: 'hi', timestamp: 1 }] } as unknown as TranscriptContext;

const createStream = (fetchImpl: typeof fetch) => {
  const streamFn = createCanvasAgentStreamFn({
    getBaseUrl: () => 'http://127.0.0.1:8787',
    getHeaders: () => ({ 'x-canva-banana-desktop-token': 'token' }),
    fetchImpl,
  });
  return (...args: Parameters<typeof streamFn>) => streamFn(...args) as AssistantMessageEventStream;
};

describe('createCanvasAgentStreamFn', () => {
  it('posts the model id and messages and rebuilds text and tool calls', async () => {
    const fetchImpl = vi.fn(async () => sse([
      { type: 'start' },
      { type: 'text_start', contentIndex: 0 },
      { type: 'text_delta', contentIndex: 0, delta: 'Looking ' },
      { type: 'text_delta', contentIndex: 0, delta: 'now' },
      { type: 'text_end', contentIndex: 0 },
      { type: 'toolcall_start', contentIndex: 1, id: 'call-1', toolName: 'list_items' },
      { type: 'toolcall_delta', contentIndex: 1, delta: '{"limit":' },
      { type: 'toolcall_delta', contentIndex: 1, delta: '5}' },
      { type: 'toolcall_end', contentIndex: 1, toolCall: { type: 'toolCall', id: 'call-1', name: 'list_items', arguments: { limit: 5 } } },
      { type: 'done', reason: 'toolUse', usage },
    ]));
    const model = getCanvasAgentModel('google/gemini-3.5-flash');
    const message = await createStream(fetchImpl as unknown as typeof fetch)(model, context, { sessionId: 'conv-123' }).result();

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:8787/api/canvas-agent/stream');
    expect((init.headers as Record<string, string>)['x-canva-banana-desktop-token']).toBe('token');
    expect(JSON.parse(init.body as string)).toEqual({ modelId: 'google/gemini-3.5-flash', context: { messages: context.messages }, sessionId: 'conv-123' });
    expect(message.stopReason).toBe('toolUse');
    expect(message.content).toEqual([
      { type: 'text', text: 'Looking now' },
      { type: 'toolCall', id: 'call-1', name: 'list_items', arguments: { limit: 5 } },
    ]);
    expect(message.usage.totalTokens).toBe(3);
  });

  it('turns an HTTP failure into an error message with the server detail', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ detail: 'OpenRouter is not configured.' }), { status: 503 }));
    const message = await createStream(fetchImpl as unknown as typeof fetch)(getCanvasAgentModel('openai/gpt-5.5'), context).result();

    expect(message.stopReason).toBe('error');
    expect(message.errorMessage).toBe('OpenRouter is not configured.');
  });

  it('reports a stream that closes before done as an error', async () => {
    const fetchImpl = vi.fn(async () => sse([{ type: 'start' }, { type: 'text_start', contentIndex: 0 }]));
    const message = await createStream(fetchImpl as unknown as typeof fetch)(getCanvasAgentModel('openai/gpt-5.5'), context).result();

    expect(message.stopReason).toBe('error');
  });

  it('reports an aborted request as aborted', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    const pending = createStream(fetchImpl as unknown as typeof fetch)(getCanvasAgentModel('openai/gpt-5.5'), context, { signal: controller.signal }).result();
    controller.abort();

    expect((await pending).stopReason).toBe('aborted');
  });

  it('describes any OpenRouter model id, leaving the API choice to the backend', () => {
    expect(getCanvasAgentModel('deepseek/deepseek-v4.1-flash')).toMatchObject({ id: 'deepseek/deepseek-v4.1-flash', provider: 'openrouter', input: ['text', 'image'] });
  });

  it('keeps the direct DeepSeek route in the proxy request and Pi identity in the transcript', async () => {
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      expect(JSON.parse(String(init.body))).toEqual({ modelId: 'deepseek:deepseek-flash', context });
      return sse([{ type: 'done', reason: 'stop', usage }]);
    });
    const model = getCanvasAgentModel('deepseek:deepseek-flash');
    const message = await createStream(fetchImpl)(model, context).result();
    expect(message).toMatchObject({ provider: 'deepseek', model: 'deepseek-flash', stopReason: 'stop' });
    const missing = createStream(async () => new Response(JSON.stringify({ code: 'missing_key' }), { status: 503 }));
    expect((await missing(model, context).result()).errorMessage).toBe('deepseek:missing_key');
  });

  it('streams ChatGPT locally and never sends its conversation through the OpenRouter proxy', async () => {
    const fetchImpl = vi.fn();
    const model = getCanvasAgentModel('chatgpt:sample', 'account-a');
    const stream = createStream(fetchImpl);
    const previous = window.canvaBananaDesktop;
    try {
      window.canvaBananaDesktop = { chatGPT: {
        account: vi.fn(), usage: vi.fn(), stop: vi.fn(), models: vi.fn(),
        stream: async (request, send) => {
          expect(request.accountId).toBe('account-a');
          expect(request.modelId).toBe('sample');
          expect(request.sessionId).toBe('conv-chatgpt');
          send({ type: 'start' });
          send({ type: 'text_start', contentIndex: 0 });
          send({ type: 'text_delta', contentIndex: 0, delta: 'hello' });
          send({ type: 'text_end', contentIndex: 0 });
          send({ type: 'done', reason: 'stop', usage });
          return 'done';
        },
      } };
      const message = await stream(model, context, { sessionId: 'conv-chatgpt' }).result();
      expect(message.content).toEqual([{ type: 'text', text: 'hello' }]);
      expect(message.provider).toBe('openai');
      delete window.canvaBananaDesktop;
      expect((await stream(model, context).result()).errorMessage).toBe('chatgpt:reconnect');
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally {
      window.canvaBananaDesktop = previous;
    }
  });
});
