import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createFauxCore, fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { createSecureBackendServer } from './server.mjs';
import { CANVAS_AGENT_STREAM_PATH } from './canvas-agent-stream.mjs';

const DESKTOP_AUTH_TOKEN = 'desktop-test-token';
const MODEL_ID = 'google/gemini-3.5-flash';

const listen = async (server) => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
};

const systemMessage = {
  role: 'system',
  content: 'You are a test assistant.',
  toolsAdded: [{ name: 'inspect_canvas', description: 'Read the canvas.', parameters: { type: 'object', properties: {} } }],
  timestamp: 1,
};
const userMessage = (content) => ({ role: 'user', content, timestamp: 2 });
const requestBody = (overrides = {}) => JSON.stringify({
  modelId: MODEL_ID,
  context: { messages: [systemMessage, userMessage('What is on my canvas?')] },
  ...overrides,
});

const parseEvents = (text) => text
  .split('\n')
  .filter(line => line.startsWith('data: '))
  .map(line => JSON.parse(line.slice(6)));

const startServer = async (t, { env = {}, streamImpl } = {}) => {
  const server = createSecureBackendServer({
    env: { OPENROUTER_API_KEY: 'openrouter-secret', ...env },
    canvasAgentStream: streamImpl,
  });
  const baseUrl = await listen(server);
  t.after(() => server.close());
  return `${baseUrl}${CANVAS_AGENT_STREAM_PATH}`;
};

const post = (url, body, headers = {}) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body,
});

const fauxStream = (responses) => {
  const core = createFauxCore({});
  core.setResponses(responses);
  const contexts = [];
  return {
    contexts,
    streamImpl: (_model, context, options) => {
      contexts.push({ context, options });
      return core.streamSimple(core.getModel(), context, options);
    },
  };
};

test('canvas agent stream requires the desktop token on tokened backends', async (t) => {
  const { streamImpl } = fauxStream([fauxAssistantMessage('hello')]);
  const url = await startServer(t, { env: { CANVA_BANANA_DESKTOP_AUTH_TOKEN: DESKTOP_AUTH_TOKEN }, streamImpl });
  const rejected = await post(url, requestBody(), { Origin: 'null' });
  assert.equal(rejected.status, 403);
  const accepted = await post(url, requestBody(), { Origin: 'null', 'x-canva-banana-desktop-token': DESKTOP_AUTH_TOKEN });
  assert.equal(accepted.status, 200);
  await accepted.text();
});

test('canvas agent stream rejects missing keys, unlisted models, and oversized bodies', async (t) => {
  const { streamImpl, contexts } = fauxStream([]);
  const missingKeyServer = createSecureBackendServer({ env: {}, canvasAgentStream: streamImpl });
  const missingKeyUrl = `${await listen(missingKeyServer)}${CANVAS_AGENT_STREAM_PATH}`;
  t.after(() => missingKeyServer.close());
  assert.equal((await post(missingKeyUrl, requestBody())).status, 503);

  const url = await startServer(t, { streamImpl });
  const unlisted = await post(url, requestBody({ modelId: 'openrouter/unknown' }));
  assert.equal(unlisted.status, 400);
  const oversized = await post(url, requestBody({ padding: 'x'.repeat(7 * 1024 * 1024) }));
  assert.equal(oversized.status, 413);
  assert.equal(contexts.length, 0);
});

test('canvas agent stream validates the context shape', async (t) => {
  const { streamImpl, contexts } = fauxStream([]);
  const url = await startServer(t, { streamImpl });
  const image = { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' };
  const cases = [
    { messages: [userMessage('no system prompt')] },
    { messages: [systemMessage, { role: 'developer', content: 'x', timestamp: 3 }] },
    { messages: [systemMessage, userMessage([image, image, image, image, image])] },
    { messages: [systemMessage, userMessage([{ type: 'image', data: 'AAAA', mimeType: 'image/svg+xml' }])] },
    { messages: [systemMessage, userMessage('x'.repeat(16_001))] },
    { messages: [systemMessage, { role: 'toolResult', content: [{ type: 'text', text: 'x' }], isError: false, timestamp: 3 }] },
  ];
  for (const context of cases) {
    const response = await post(url, requestBody({ context }));
    assert.equal(response.status, 400, JSON.stringify(context).slice(0, 120));
  }
  assert.equal(contexts.length, 0);
});

test('canvas agent stream relays a text turn as proxy events without partial messages', async (t) => {
  const { streamImpl, contexts } = fauxStream([fauxAssistantMessage('Your canvas is empty.')]);
  const url = await startServer(t, { streamImpl });
  const response = await post(url, requestBody({ model: { id: 'ignored' }, options: { maxTokens: 1 } }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  const events = parseEvents(await response.text());
  assert.equal(events[0].type, 'start');
  assert.equal(events.at(-1).type, 'done');
  assert.equal(events.at(-1).reason, 'stop');
  assert.ok(events.at(-1).usage);
  assert.ok(events.every(event => !('partial' in event)));
  assert.equal(events.filter(event => event.type === 'text_delta').map(event => event.delta).join(''), 'Your canvas is empty.');
  assert.equal(contexts[0].options.maxTokens, 4096);
  assert.equal(contexts[0].options.apiKey, 'openrouter-secret');
  assert.equal(contexts[0].context.messages.length, 2);
});

test('canvas agent stream relays tool calls with ids and names', async (t) => {
  const { streamImpl } = fauxStream([
    fauxAssistantMessage([fauxToolCall('inspect_canvas', { detail: 'full' }, { id: 'call-1' })], { stopReason: 'toolUse' }),
  ]);
  const url = await startServer(t, { streamImpl });
  const events = parseEvents(await (await post(url, requestBody())).text());
  const start = events.find(event => event.type === 'toolcall_start');
  const end = events.find(event => event.type === 'toolcall_end');
  assert.equal(start.id, 'call-1');
  assert.equal(start.toolName, 'inspect_canvas');
  assert.deepEqual(end.toolCall.arguments, { detail: 'full' });
  assert.equal(events.at(-1).type, 'done');
  assert.equal(events.at(-1).reason, 'toolUse');
});

test('canvas agent stream hides provider error details', async (t) => {
  const { streamImpl } = fauxStream([fauxAssistantMessage('', { stopReason: 'error', errorMessage: 'upstream secret detail' })]);
  const url = await startServer(t, { streamImpl });
  const events = parseEvents(await (await post(url, requestBody())).text());
  const error = events.at(-1);
  assert.equal(error.type, 'error');
  assert.doesNotMatch(error.errorMessage, /secret/);
  assert.ok(error.usage);
});

test('canvas agent stream aborts the upstream call when the client disconnects', async (t) => {
  let upstreamSignal;
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  const streamImpl = (_model, _context, options) => {
    upstreamSignal = options.signal;
    return (async function* () {
      yield { type: 'start', partial: { content: [] } };
      markStarted();
      await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true }));
    })();
  };
  const url = await startServer(t, { streamImpl });
  const controller = new AbortController();
  const response = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: requestBody(), signal: controller.signal,
  });
  const reader = response.body.getReader();
  await reader.read();
  await started;
  controller.abort();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(upstreamSignal.aborted, true);
});
