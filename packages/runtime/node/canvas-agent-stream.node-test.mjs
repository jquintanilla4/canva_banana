import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createFauxCore, fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { createModels } from '@earendil-works/pi-ai/models';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';
import { createSecureBackendServer } from './server.mjs';
import { CANVAS_AGENT_STREAM_PATH } from './canvas-agent-stream.mjs';
import { createCanvasAgentModelCatalog } from './canvas-agent-models.mjs';

const DESKTOP_AUTH_TOKEN = 'desktop-test-token';
const MODEL_ID = 'deepseek/deepseek-v4.1-flash';
const NEW_MODEL_ID = 'vendor/newer-vision-model';
const THINKER_MODEL_ID = 'vendor/always-thinks';

const catalogEntry = (id) => ({
  id,
  name: id,
  architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
  supported_parameters: ['tools'],
  pricing: { prompt: '0', completion: '0' },
});
const thinkerEntry = {
  ...catalogEntry(THINKER_MODEL_ID),
  supported_parameters: ['tools', 'reasoning'],
  reasoning: { mandatory: true, supported_efforts: ['max', 'high', 'low'] },
  top_provider: { max_completion_tokens: 65536 },
};
const ANTHROPIC_MODEL_ID = 'anthropic/claude-sonnet-5.5';
const fakeCatalog = (entries = [catalogEntry(MODEL_ID), catalogEntry(NEW_MODEL_ID), thinkerEntry, catalogEntry(ANTHROPIC_MODEL_ID)]) => {
  let loads = 0;
  const catalog = createCanvasAgentModelCatalog({
    fetchImpl: async () => {
      loads += 1;
      return new Response(JSON.stringify({ data: entries }), { status: 200 });
    },
  });
  return { catalog, loads: () => loads };
};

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

const startServer = async (t, { env = {}, streamImpl, catalog = fakeCatalog().catalog } = {}) => {
  const server = createSecureBackendServer({
    env: { OPENROUTER_API_KEY: 'openrouter-secret', ...env },
    canvasAgentStream: streamImpl,
    canvasAgentModels: catalog,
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
    streamImpl: (model, context, options) => {
      contexts.push({ model, context, options });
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

test('canvas agent stream accepts any listed model, including ones newer than the bundled catalog', async (t) => {
  const { streamImpl, contexts } = fauxStream([fauxAssistantMessage('hello'), fauxAssistantMessage('hi')]);
  const models = fakeCatalog();
  const url = await startServer(t, { streamImpl, catalog: models.catalog });
  const bundled = await post(url, requestBody());
  await bundled.text();
  const newer = await post(url, requestBody({ modelId: NEW_MODEL_ID }));
  await newer.text();
  assert.equal(bundled.status, 200);
  assert.equal(newer.status, 200);
  assert.equal(contexts.length, 2);
  assert.equal(models.loads(), 1);
});

test('canvas agent stream gives always-reasoning models a low effort and room to answer', async (t) => {
  const { streamImpl, contexts } = fauxStream([fauxAssistantMessage('hello'), fauxAssistantMessage('hi')]);
  const url = await startServer(t, { streamImpl });
  await (await post(url, requestBody({ modelId: THINKER_MODEL_ID }))).text();
  await (await post(url, requestBody())).text();
  assert.equal(contexts[0].options.reasoning, 'low');
  assert.equal(contexts[0].options.maxTokens, 16384);
  assert.equal(contexts[0].model.thinkingLevelMap.off, null);
  assert.equal(contexts[1].options.reasoning, undefined);
  assert.equal(contexts[1].options.maxTokens, 4096);
});

test('canvas agent stream replays a model\u2019s own turns with the API it resolved to, keeping their thinking', async (t) => {
  const { streamImpl, contexts } = fauxStream([fauxAssistantMessage('done')]);
  const url = await startServer(t, { streamImpl });
  const ownTurn = {
    role: 'assistant',
    api: 'openai-completions',
    provider: 'openrouter',
    model: ANTHROPIC_MODEL_ID,
    stopReason: 'toolUse',
    timestamp: 1,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    content: [
      { type: 'thinking', thinking: 'Check the canvas first.', thinkingSignature: 'sig-1' },
      { type: 'toolCall', id: 'call-1', name: 'inspect_canvas', arguments: {} },
    ],
  };
  const otherTurn = { ...ownTurn, model: MODEL_ID };
  const toolResult = { role: 'toolResult', toolCallId: 'call-1', toolName: 'inspect_canvas', content: [{ type: 'text', text: '{}' }], isError: false, timestamp: 2 };
  const response = await post(url, requestBody({
    modelId: ANTHROPIC_MODEL_ID,
    context: { messages: [systemMessage, userMessage('What is on my canvas?'), otherTurn, toolResult, ownTurn, { ...toolResult, timestamp: 3 }] },
  }));
  await response.text();
  assert.equal(response.status, 200);
  const sent = contexts[0].context.messages.filter(message => message.role === 'assistant');
  assert.equal(contexts[0].model.api, 'anthropic-messages');
  assert.equal(sent[0].api, 'openai-completions');
  assert.equal(sent[1].api, 'anthropic-messages');
  assert.equal(sent[1].content[0].thinkingSignature, 'sig-1');
});

test('canvas agent stream reports an unavailable model list as 503', async (t) => {
  const { streamImpl, contexts } = fauxStream([]);
  const catalog = createCanvasAgentModelCatalog({ fetchImpl: async () => new Response('{}', { status: 502 }) });
  const url = await startServer(t, { streamImpl, catalog });
  const response = await post(url, requestBody());
  assert.equal(response.status, 503);
  assert.match((await response.json()).detail, /model list is unavailable/);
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

test('canvas agent stream caps the tools active across tool declarations', async (t) => {
  const { streamImpl, contexts } = fauxStream([fauxAssistantMessage('ok')]);
  const url = await startServer(t, { streamImpl });
  const tools = (prefix, count) => Array.from({ length: count }, (_, index) => ({ name: `${prefix}${index}`, description: 'd', parameters: { type: 'object', properties: {} } }));
  const declare = (toolsAdded, extra = {}) => ({ role: 'system', content: '', toolsAdded, timestamp: 1, ...extra });
  const tooMany = { messages: [declare(tools('a', 50)), declare(tools('b', 31)), userMessage('hi')] };
  assert.equal((await post(url, requestBody({ context: tooMany }))).status, 400);
  const badRemoval = { messages: [declare(tools('a', 2), { toolsRemoved: ['a0'] }), userMessage('hi')] };
  assert.equal((await post(url, requestBody({ context: badRemoval }))).status, 400);
  assert.equal(contexts.length, 0);
  const atCap = { messages: [declare(tools('a', 50)), declare(tools('b', 30)), userMessage('hi')] };
  assert.equal((await post(url, requestBody({ context: atCap }))).status, 200);
  const swapped = { messages: [declare(tools('a', 80)), declare(tools('b', 10), { toolsRemoved: tools('a', 10).map(({ name }) => ({ name })) }), userMessage('hi')] };
  assert.equal((await post(url, requestBody({ context: swapped }))).status, 200);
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

const openRouterStreamWith = (fetchImpl) => {
  const models = createModels();
  models.setProvider(openrouterProvider());
  return (model, context, options) => models.streamSimple(model, context, { ...options, fetch: fetchImpl });
};

const connectTimeout = () => new TypeError('fetch failed', { cause: new Error('Connect Timeout Error') });

const completionResponse = (text) => new Response([
  { id: 'reply-1', choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] },
  { id: 'reply-1', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
].map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

test('canvas agent stream retries a failed connection and then answers', async (t) => {
  let attempts = 0;
  const url = await startServer(t, {
    streamImpl: openRouterStreamWith(async () => {
      attempts += 1;
      if (attempts === 1) throw connectTimeout();
      return completionResponse('Hello.');
    }),
  });
  const events = parseEvents(await (await post(url, requestBody())).text());
  assert.equal(attempts, 2);
  assert.equal(events.filter(({ type }) => type === 'text_delta').map(({ delta }) => delta).join(''), 'Hello.');
  assert.equal(events.at(-1).type, 'done');
});

test('canvas agent stream says the provider is unreachable once its retries run out', async (t) => {
  let attempts = 0;
  const url = await startServer(t, {
    streamImpl: openRouterStreamWith(async () => {
      attempts += 1;
      throw connectTimeout();
    }),
  });
  const events = parseEvents(await (await post(url, requestBody())).text());
  assert.equal(attempts, 4);
  assert.deepEqual(events.map(({ type, errorMessage }) => [type, errorMessage]), [['error', 'provider_unreachable']]);
});

test('canvas agent stream does not retry a request the provider refuses', async (t) => {
  let attempts = 0;
  const url = await startServer(t, {
    streamImpl: openRouterStreamWith(async () => {
      attempts += 1;
      return new Response(JSON.stringify({ error: { message: 'upstream secret detail' } }), { status: 400 });
    }),
  });
  const events = parseEvents(await (await post(url, requestBody())).text());
  assert.equal(attempts, 1);
  assert.equal(events.at(-1).errorMessage, 'The assistant could not complete this response.');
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

test('canvas agent stream says why a request cannot start with a code and no key', async (t) => {
  const { streamImpl } = fauxStream([]);
  const missingKeyServer = createSecureBackendServer({ env: {}, canvasAgentStream: streamImpl });
  const missingKeyUrl = `${await listen(missingKeyServer)}${CANVAS_AGENT_STREAM_PATH}`;
  t.after(() => missingKeyServer.close());
  const url = await startServer(t, { streamImpl });
  const offlineCatalog = createCanvasAgentModelCatalog({ fetchImpl: async () => new Response('{}', { status: 502 }) });
  const offlineUrl = await startServer(t, { streamImpl, catalog: offlineCatalog });
  const responses = await Promise.all([
    post(missingKeyUrl, requestBody()), post(url, requestBody({ modelId: 'openrouter/unknown' })), post(offlineUrl, requestBody()), post(url, requestBody({ context: {} })),
  ]);
  const bodies = await Promise.all(responses.map(response => response.json()));
  assert.deepEqual(bodies.map(({ code }) => code), ['missing_key', 'unknown_model', 'models_unavailable', undefined]);
  assert.doesNotMatch(JSON.stringify(bodies), /openrouter-secret/);
});

test('canvas agent stream writes text from one instruction and its images, without tools', async (t) => {
  const { streamImpl, contexts } = fauxStream([fauxAssistantMessage('A fox runs.')]);
  const url = await startServer(t, { streamImpl });
  const image = { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' };
  const response = await post(url, requestBody({
    context: { messages: [{ role: 'system', content: 'Write prompts.', timestamp: 1 }, userMessage([{ type: 'text', text: 'Describe these' }, image, image, image, image])] },
  }));
  assert.equal(response.status, 200);
  const text = parseEvents(await response.text()).filter(({ type }) => type === 'text_delta').map(({ delta }) => delta).join('');
  assert.equal(text, 'A fox runs.');
  assert.equal(contexts[0].context.messages.some(message => message.toolsAdded), false);
});

test('Pi streams Flash directly with the DeepSeek key, images and tools without requesting the OpenRouter catalog', async (t) => {
  const models = fakeCatalog();
  const url = await startServer(t, { env: { OPENROUTER_API_KEY: '', DEEPSEEK_API_KEY: 'direct-test' }, catalog: models.catalog });
  const localFetch = globalThis.fetch;
  const outgoing = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    if (input === url) return localFetch(input, init);
    const request = new Request(input, init);
    outgoing.push({ url: request.url, auth: request.headers.get('authorization'), body: await request.json() });
    return completionResponse('Direct reply.');
  });
  const image = { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' };
  const result = await post(url, requestBody({
    modelId: 'deepseek:deepseek-flash',
    context: { messages: [systemMessage, userMessage([{ type: 'text', text: 'Describe this' }, image])] },
  }));
  const events = parseEvents(await result.text());
  assert.equal(models.loads(), 0);
  assert.equal(outgoing.length, 1);
  assert.equal(outgoing[0].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(outgoing[0].auth, 'Bearer direct-test');
  assert.equal(outgoing[0].body.model, 'deepseek-flash');
  assert.equal(outgoing[0].body.tools[0].function.name, 'inspect_canvas');
  assert.match(JSON.stringify(outgoing[0].body.messages), /data:image\/jpeg;base64,AAAA/);
  assert.equal(events.at(-1).type, 'done');
  assert.doesNotMatch(JSON.stringify(events), /direct-test/);
});

test('DeepSeek routes stay separate even if both keys are set, and never fall back on missing credentials', async (t) => {
  const { streamImpl, contexts } = fauxStream([fauxAssistantMessage('direct'), fauxAssistantMessage('routed')]);
  const models = fakeCatalog();
  const direct = requestBody({ modelId: 'deepseek:deepseek-flash' });
  const url = await startServer(t, { env: { DEEPSEEK_API_KEY: 'direct-test' }, streamImpl, catalog: models.catalog });
  await (await post(url, direct)).text();
  assert.equal(models.loads(), 0);
  await (await post(url, requestBody())).text();
  assert.equal(models.loads(), 1);
  assert.deepEqual(contexts.map(({ model, options }) => [model.provider, model.id, options.apiKey]), [
    ['deepseek', 'deepseek-flash', 'direct-test'],
    ['openrouter', MODEL_ID, 'openrouter-secret'],
  ]);
  for (const modelId of ['deepseek:deepseek-v4-pro', 'deepseek:unknown']) {
    assert.equal((await post(url, requestBody({ modelId }))).status, 400);
  }
  const missing = await startServer(t, { streamImpl });
  assert.equal((await (await post(missing, direct)).json()).code, 'missing_key');
  assert.equal(contexts.length, 2);
});

test('forwards sessionId to OpenRouter x-session-id, omits cache headers on direct DeepSeek, preserves multi-turn prefix stability, and rejects invalid sessionIds', async (t) => {
  const models = fakeCatalog();
  const url = await startServer(t, { env: { OPENROUTER_API_KEY: 'or-key', DEEPSEEK_API_KEY: 'ds-key' }, catalog: models.catalog });
  const localFetch = globalThis.fetch;
  const outgoing = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    if (input === url) return localFetch(input, init);
    const request = new Request(input, init);
    outgoing.push({
      url: request.url,
      sessionHeader: request.headers.get('x-session-id'),
      body: await request.json(),
    });
    return completionResponse('Reply.');
  });
  const sessionId = '550e8400-e29b-41d4-a716-446655440000';
  await (await post(url, requestBody({ sessionId }))).text();

  const dsTurn1 = { messages: [systemMessage, userMessage('First question')] };
  const emptyUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  const dsTurn2 = {
    messages: [
      systemMessage,
      userMessage('First question'),
      { role: 'assistant', api: 'openai-completions', provider: 'deepseek', model: 'deepseek-flash', usage: emptyUsage, timestamp: 2, stopReason: 'stop', content: [{ type: 'text', text: 'Reply.' }] },
      userMessage('Second question'),
    ],
  };
  await (await post(url, requestBody({ modelId: 'deepseek:deepseek-flash', context: dsTurn1, sessionId }))).text();
  await (await post(url, requestBody({ modelId: 'deepseek:deepseek-flash', context: dsTurn2, sessionId }))).text();

  const invalid = await post(url, requestBody({ sessionId: 'bad session\r\nid' }));
  assert.equal(invalid.status, 400);

  assert.equal(outgoing.length, 3);
  assert.equal(outgoing[0].sessionHeader, sessionId);

  assert.equal(outgoing[1].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(outgoing[1].sessionHeader, null);
  assert.equal(outgoing[1].body.prompt_cache_key, undefined);
  assert.equal(outgoing[1].body.prompt_cache_retention, undefined);
  assert.deepEqual(outgoing[2].body.tools, outgoing[1].body.tools);
  assert.deepEqual(outgoing[2].body.messages.slice(0, outgoing[1].body.messages.length), outgoing[1].body.messages);
});
