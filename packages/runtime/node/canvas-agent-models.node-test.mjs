import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvasAgentModelCatalog, DEFAULT_CANVAS_AGENT_MODEL_ID, isAgentCapableModel, RECOMMENDED_CANVAS_AGENT_MODEL_IDS, toGenericPiModel } from './canvas-agent-models.mjs';

const HOUR_MS = 60 * 60 * 1000;
const entry = (id, overrides = {}) => ({
  id,
  name: id,
  architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
  supported_parameters: ['tools'],
  pricing: { prompt: '0.000001', completion: '0.000002' },
  ...overrides,
});

const scriptedFetch = (responses) => {
  const keys = [];
  const fetchImpl = async (_url, options) => {
    keys.push(options.headers.authorization);
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return new Response(JSON.stringify({ data: next }), { status: 200 });
  };
  return { fetchImpl, keys };
};

test('needs text and image input, text output, tool calling, and a chat endpoint', () => {
  assert.equal(isAgentCapableModel(entry('a/b')), true);
  assert.equal(isAgentCapableModel(entry('a/b', { supported_parameters: [] })), false);
  assert.equal(isAgentCapableModel(entry('a/b', { architecture: { input_modalities: ['image'], output_modalities: ['text'] } })), false);
  assert.equal(isAgentCapableModel(entry('a/b', { architecture: { input_modalities: ['text', 'image'], output_modalities: ['image'] } })), false);
  assert.equal(isAgentCapableModel(entry('a/b:batch', { endpoints: ['/api/v1/batches'] })), false);
  assert.equal(isAgentCapableModel(entry('not an id')), false);
});

const settle = () => new Promise(resolve => setImmediate(resolve));

test('serves the cached list for an hour, then refreshes in the background and keeps it when a refresh fails', async () => {
  let clock = 0;
  const { fetchImpl, keys } = scriptedFetch([[entry('a/one')], new Error('offline'), [entry('a/two')], [entry('a/three')]]);
  const catalog = createCanvasAgentModelCatalog({ fetchImpl, now: () => clock });

  assert.deepEqual((await catalog.list('key-1')).models.map(model => model.id), ['a/one']);
  clock = HOUR_MS / 2;
  assert.ok(await catalog.find('key-1', 'a/one'));
  assert.equal(keys.length, 1);

  clock = HOUR_MS + 1;
  assert.deepEqual((await catalog.list('key-1')).models.map(model => model.id), ['a/one']);
  await settle();
  assert.equal(keys.length, 2);
  assert.deepEqual((await catalog.list('key-1')).models.map(model => model.id), ['a/one']);
  assert.equal(keys.length, 2);

  clock += 61_000;
  assert.deepEqual((await catalog.list('key-1')).models.map(model => model.id), ['a/one']);
  await settle();
  assert.deepEqual((await catalog.list('key-1')).models.map(model => model.id), ['a/two']);
  assert.equal(await catalog.find('key-1', 'a/one'), null);

  assert.deepEqual((await catalog.list('key-2')).models.map(model => model.id), ['a/three']);
  assert.deepEqual(keys, ['Bearer key-1', 'Bearer key-1', 'Bearer key-1', 'Bearer key-2']);
});

test('waits a minute before retrying a key whose first load failed', async () => {
  let clock = 0;
  const { fetchImpl, keys } = scriptedFetch([new Error('offline'), [entry('a/one')]]);
  const catalog = createCanvasAgentModelCatalog({ fetchImpl, now: () => clock });
  await assert.rejects(catalog.list('k'), /unavailable/);
  await assert.rejects(catalog.list('k'), /unavailable/);
  assert.equal(keys.length, 1);
  clock = 61_000;
  assert.deepEqual((await catalog.list('k')).models.map(model => model.id), ['a/one']);
});

test('treats a list with no capable models as unavailable', async () => {
  const catalog = createCanvasAgentModelCatalog(scriptedFetch([[entry('a/text', { supported_parameters: [] })]]));
  await assert.rejects(catalog.list('k'), /unavailable|no vision/);
});

test('maps OpenRouter reasoning efforts so mandatory reasoning is never turned off', () => {
  const mandatory = toGenericPiModel(entry('a/thinker', {
    supported_parameters: ['tools', 'reasoning'],
    reasoning: { mandatory: true, supported_efforts: ['max', 'high', 'low'] },
  }));
  assert.equal(mandatory.reasoning, true);
  assert.deepEqual(mandatory.thinkingLevelMap, { off: null, minimal: null, low: 'low', medium: null, high: 'high', xhigh: null, max: 'max' });

  const optional = toGenericPiModel(entry('a/optional', {
    supported_parameters: ['tools', 'reasoning'],
    reasoning: { mandatory: false, supported_efforts: ['high', 'low', 'none'] },
  }));
  assert.equal(optional.thinkingLevelMap.off, 'none');

  const unspecified = toGenericPiModel(entry('a/mandatory-only', { reasoning: { mandatory: true } }));
  assert.equal(unspecified.reasoning, true);
  assert.deepEqual(unspecified.thinkingLevelMap, { off: null, minimal: 'minimal', low: 'low', medium: 'medium', high: 'high' });

  const plain = toGenericPiModel(entry('a/plain'));
  assert.equal(plain.reasoning, false);
  assert.equal(plain.thinkingLevelMap, undefined);
  assert.equal(plain.compat.requiresReasoningContentOnAssistantMessages, undefined);
  assert.equal(optional.compat.requiresReasoningContentOnAssistantMessages, undefined);

  const deepseek = toGenericPiModel(entry(DEFAULT_CANVAS_AGENT_MODEL_ID, {
    supported_parameters: ['tools', 'reasoning'],
    reasoning: { mandatory: false, supported_efforts: ['max', 'high', 'low', 'none'] },
  }));
  assert.equal(deepseek.compat.requiresReasoningContentOnAssistantMessages, true);

  const deepseekPlain = toGenericPiModel(entry('deepseek/deepseek-chat-plain'));
  assert.equal(deepseekPlain.compat.requiresReasoningContentOnAssistantMessages, undefined);
});

test('prefers DeepSeek V4.1 Flash 1214 as the default and falls back to the first model', async () => {
  const withDefault = createCanvasAgentModelCatalog(scriptedFetch([[entry('z/last'), entry(DEFAULT_CANVAS_AGENT_MODEL_ID)]]));
  assert.equal((await withDefault.list('k')).defaultModelId, DEFAULT_CANVAS_AGENT_MODEL_ID);
  const without = createCanvasAgentModelCatalog(scriptedFetch([[entry('z/last'), entry('b/first', { name: 'Alpha' })]]));
  const listed = await without.list('k');
  assert.equal(listed.defaultModelId, 'b/first');
  assert.deepEqual(listed.models.map(model => model.name), ['Alpha', 'z/last']);
});

test('lists recommended models first in their recommended order, then the rest by name', async () => {
  const catalog = createCanvasAgentModelCatalog(scriptedFetch([[
    entry('a/zeta', { name: 'Zeta' }),
    entry('google/gemini-4-hydrogen', { name: 'Google: Gemini 4 Hydrogen' }),
    entry('a/alpha', { name: 'Alpha' }),
    entry('tencent/hy4-flash', { name: 'Tencent: Hy4 Flash' }),
    entry(DEFAULT_CANVAS_AGENT_MODEL_ID, { name: 'DeepSeek: DeepSeek V4.1 Flash 1214' }),
  ]]));
  const { models } = await catalog.list('k');
  assert.deepEqual(models.map(model => [model.id, model.recommended]), [
    [DEFAULT_CANVAS_AGENT_MODEL_ID, true],
    ['tencent/hy4-flash', true],
    ['google/gemini-4-hydrogen', true],
    ['a/alpha', false],
    ['a/zeta', false],
  ]);
  assert.equal(RECOMMENDED_CANVAS_AGENT_MODEL_IDS.length, 5);
});

test('fails clearly when the first load fails', async () => {
  const catalog = createCanvasAgentModelCatalog(scriptedFetch([new Error('offline')]));
  await assert.rejects(catalog.list('k'), /unavailable/);
});
