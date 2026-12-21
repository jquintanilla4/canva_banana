import { vi } from 'vitest';
import { DEFAULT_CANVAS_AGENT_MODEL_ID } from '../services/openRouterChatService';

const USAGE = { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

const WRITING_MODELS = [
  { id: DEFAULT_CANVAS_AGENT_MODEL_ID, name: 'DeepSeek: DeepSeek V4.1 Flash 1214', recommended: true, inputPrice: 0.1, outputPrice: 0.2 },
  { id: 'vendor/second', name: 'Vendor: Second Writer', recommended: false, inputPrice: 1, outputPrice: 2 },
];

export type HeldStream = {
  body: { modelId: string; context: { messages: { role: string; content: unknown }[] } };
  signal?: AbortSignal | null;
  write: (text: string) => void;
  finish: () => void;
  fail: (errorMessage?: string) => void;
};

export const createTextStreams = () => {
  const streams: HeldStream[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!String(input).endsWith('/stream')) return new Response(JSON.stringify({ models: WRITING_MODELS }), { status: 200 });
    const encoder = new TextEncoder();
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({ start: started => { controller = started; } });
    const send = (event: object) => controller?.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    const close = () => { try { controller?.close(); } catch { return; } };
    init?.signal?.addEventListener('abort', () => { try { controller?.error(new DOMException('Aborted', 'AbortError')); } catch { return; } });
    send({ type: 'start' });
    send({ type: 'text_start', contentIndex: 0 });
    streams.push({
      body: JSON.parse(String(init?.body)),
      signal: init?.signal,
      write: delta => send({ type: 'text_delta', contentIndex: 0, delta }),
      finish: () => {
        send({ type: 'text_end', contentIndex: 0 });
        send({ type: 'done', reason: 'stop', usage: USAGE });
        close();
      },
      fail: (errorMessage = 'provider detail') => {
        send({ type: 'error', reason: 'error', errorMessage, usage: USAGE });
        close();
      },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  });
  return { streams, fetchImpl };
};
