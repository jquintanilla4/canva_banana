import test from 'node:test';
import assert from 'node:assert/strict';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createChatGPTAssistant } from './chatgpt-assistant.mjs';

const issuer = 'https://auth.openai.com';
const context = { messages: [
  { role: 'system', timestamp: 1, content: 'Help', toolsAdded: [{ name: 'list_items', description: 'List items', parameters: { type: 'object', properties: {} } }] },
  { role: 'user', timestamp: 2, content: 'List items' },
] };
const tool = { type: 'function_call', name: 'list_items', id: 'fc_1', call_id: 'call_1', arguments: '{}' };
const output = [
  { type: 'response.output_item.added', output_index: 0, item: { ...tool, arguments: '' } },
  { type: 'response.function_call_arguments.delta', output_index: 0, item_id: tool.id, delta: '{}' },
  { type: 'response.output_item.done', output_index: 0, item: tool },
  { type: 'response.completed', response: { id: 'resp_1', status: 'completed', output: [tool] } },
];

const createFixture = async ({ badNonce, denied, failRevoke, refreshError, responseError, events = output } = {}) => {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const keys = [await exportJWK(publicKey)];
  let saved;
  let writable = true;
  let clientId = 'issued';
  let params;
  let refreshes = 0;
  const calls = [];
  const openBrowser = async url => {
    params = new URL(url).searchParams;
    const callback = new URL(params.get('redirect_uri'));
    callback.searchParams.set('code', 'code');
    if (params.get('client_id') === 'dynamic_agent_client') callback.searchParams.set('client_id', clientId);
    assert.equal((await fetch(callback)).status, 400);
    callback.searchParams.set('state', params.get('state'));
    assert.equal((await fetch(callback)).status, 200);
  };
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('openid-configuration')) return Response.json({ issuer, jwks_uri: issuer + '/keys', revocation_endpoint: issuer + '/revoke' });
    if (url.endsWith('/keys')) return Response.json({ keys });
    if (url.endsWith('/revoke')) return new Response('', { status: failRevoke ? 500 : 200 });
    if (url.endsWith('/token')) {
      const scope = denied ? 'openid' : 'openid chatgpt.tokens.use.direct';
      if (options.body.get('grant_type') === 'refresh_token') {
        refreshes++;
        if (refreshError) return Response.json({ error: refreshError }, { status: 400 });
        return Response.json({ access_token: 'renewed', refresh_token: 'rotated', expires_in: 3600, scope });
      }
      const idToken = await new SignJWT({ nonce: badNonce ? 'bad' : params.get('nonce'), email: 'user@example.com' })
        .setProtectedHeader({ alg: 'ES256' }).setIssuer(issuer).setAudience(clientId).setSubject(clientId + '-subject').setExpirationTime('5m').sign(privateKey);
      return Response.json({ id_token: idToken, access_token: 'initial', refresh_token: 'original', expires_in: 60, scope });
    }
    if (url.endsWith('/models')) return Response.json({ models: [
      { slug: 'gpt-6-luna', display_name: 'Test', visibility: 'list' },
      { slug: 'gpt-5.5', visibility: 'list' },
      { slug: 'unknown-model', visibility: 'list' },
      { slug: 'gpt-6-sol', visibility: 'hide' },
    ] });
    if (url.endsWith('/responses') && responseError) return Response.json({ error: responseError }, { status: responseError.status });
    if (url.endsWith('/responses')) return new Response(events.map(value => 'data: ' + JSON.stringify(value) + '\n\n').join(''), {
      headers: { 'Content-Type': 'text/event-stream' },
    });
    throw new Error('Unexpected request');
  };
  const start = () => createChatGPTAssistant({
    appName: 'The Institute', openBrowser, returnText: () => 'Done', fetchImpl,
    storage: {
      read: async () => saved,
      write: async next => {
        if (!writable) throw new Error('Storage unavailable');
        saved = structuredClone(next);
      },
    },
  });
  return {
    start, calls, params: () => params, refreshes: () => refreshes, saved: () => saved,
    setWritable: value => { writable = value; },
    switchClient: () => { clientId = 'other'; },
  };
};

test('validates browser login, reuses the saved profile, refreshes once and streams tools through Pi', async () => {
  const fixture = await createFixture();
  const status = await fixture.start().account('login');
  const request = { requestId: '1', accountId: status.active, modelId: 'gpt-6-luna', context };
  assert.equal(status.firstLogin, true);
  assert.ok(status.active, JSON.stringify(status));
  assert.equal(fixture.params().get('agent_name_hint'), 'The Institute');
  assert.equal(fixture.params().get('code_challenge_method'), 'S256');
  const host = fixture.params().get('ext_agent_host_id');
  assert.doesNotMatch(JSON.stringify(status), /initial|original|issued|subject/);
  const service = fixture.start();
  const [list] = await Promise.all([service.models(), service.models()]);
  assert.equal(fixture.refreshes(), 1);
  assert.deepEqual(list.models, [{ id: 'chatgpt:gpt-6-luna', name: 'Test' }]);
  assert.equal(await service.stream({ ...request, modelId: 'gpt-6-sol' }, () => {}), 'noModels');
  const events = [];
  const result = await service.stream(request, event => events.push(event));
  assert.equal(result, 'done', JSON.stringify(events));
  const response = fixture.calls.find(call => call.url.endsWith('/responses'));
  assert.equal(response.url, 'https://api.openai.com/v1/responses');
  assert.equal(new Headers(response.options.headers).get('authorization'), 'Bearer renewed');
  const body = JSON.parse(response.options.body);
  assert.equal(body.model, request.modelId);
  assert.equal(body.store, false);
  assert.equal(body.stream, true);
  assert.equal(body.max_output_tokens, undefined);
  assert.equal(body.tools, undefined);
  assert.ok(body.input.some(item => item.type === 'additional_tools'));
  assert.ok(body.input.some(item => item.role === 'developer'));
  assert.equal(events.find(event => event.type === 'toolcall_end').toolCall.name, 'list_items');
  assert.equal(events.at(-1).reason, 'toolUse');
  assert.equal(await service.stream({ ...request, modelId: 'gpt-5.5' }, () => {}), 'noModels');
  assert.equal(fixture.calls.filter(call => call.url.endsWith('/responses')).length, 1);
  assert.equal((await service.account('logout')).active, null);
  assert.equal(fixture.calls.at(-1).options.body.get('token'), 'rotated');
  assert.deepEqual(await service.models(), { error: 'reconnect' });
  assert.equal((await service.account('login', status.active)).active, status.active);
  assert.equal(fixture.params().get('client_id'), 'issued');
  assert.equal(fixture.params().get('ext_agent_host_id'), host);
  assert.equal(fixture.params().has('agent_name_hint'), false);
});

test('rejects invalid nonce and missing plan scope without saving credentials', async () => {
  for (const config of [{ badNonce: true }, { denied: true }]) {
    const service = (await createFixture(config)).start();
    assert.equal((await service.account('login')).error, 'denied');
    assert.equal((await service.account('status')).active, null);
  }
});

test('clears tokens even when remote revocation cannot be confirmed', async () => {
  const fixture = await createFixture({ failRevoke: true });
  const service = fixture.start();
  await service.account('login');
  assert.equal((await service.account('logout')).warning, 'localOnly');
  assert.equal((await fixture.start().account('status')).active, null);
});

test('rejects a continuation after switching accounts and keeps only the new grant', async () => {
  const fixture = await createFixture();
  const service = fixture.start();
  const first = await service.account('login');
  const request = { requestId: '1', accountId: first.active, modelId: 'gpt-6-luna', context };
  assert.equal(await service.stream(request, () => {}), 'done');
  fixture.switchClient();
  const second = await service.account('login');
  assert.equal(second.accounts.length, 2);
  assert.equal(fixture.calls.at(-1).options.body.get('token'), 'rotated');
  assert.equal(fixture.saved().profiles.find(item => item.id === first.active).grant, undefined);
  assert.equal(await service.stream(request, () => {}), 'reconnect');
  assert.equal(fixture.calls.filter(call => call.url.endsWith('/responses')).length, 1);
  assert.equal(await service.stream({ ...request, accountId: second.active }, () => {}), 'done');
});

test('cancels a queued login before opening the browser', async () => {
  const fixture = await createFixture();
  const service = fixture.start();
  const pending = service.account('login');
  await service.account('cancel');
  assert.equal((await pending).active, null);
  assert.equal(fixture.params(), undefined);
});

test('retries saving rotated credentials and keeps logout effective when writes fail', async () => {
  const fixture = await createFixture();
  const service = fixture.start();
  await service.account('login');
  fixture.setWritable(false);
  assert.equal((await service.models()).error, 'storage');
  fixture.setWritable(true);
  assert.ok((await service.models()).models);
  assert.equal(fixture.refreshes(), 1);
  assert.equal(fixture.saved().profiles[0].grant.refresh, 'rotated');
  fixture.setWritable(false);
  const logout = await service.account('logout');
  assert.equal(logout.error, 'storage');
  assert.equal(logout.active, null);
  fixture.setWritable(true);
  assert.equal((await service.account('logout')).active, null);
  assert.equal((await service.models()).error, 'reconnect');
  assert.equal((await fixture.start().account('status')).active, null);
});

test('requires an explicit reset for unreadable credentials and preserves locked storage', async () => {
  let saved;
  let locked = true;
  const service = createChatGPTAssistant({ storage: {
    read: async () => { throw Object.assign(new Error(), { code: locked ? 'locked' : 'CHATGPT_UNREADABLE' }); },
    write: async next => { saved = next; },
  } });
  assert.equal((await service.account('reset')).error, 'storage');
  locked = false;
  assert.equal((await service.account('login')).error, 'unreadable');
  assert.equal(saved, undefined);
  assert.equal((await service.account('reset')).active, null);
  assert.deepEqual(saved.profiles, []);
});

test('clears only terminal refresh failures and retains the saved registration', async () => {
  for (const refreshError of ['invalid_grant', { code: 'refresh_token_expired' }, 'temporarily_unavailable']) {
    const fixture = await createFixture({ refreshError });
    const service = fixture.start();
    const { active } = await service.account('login');
    const terminal = refreshError !== 'temporarily_unavailable';
    assert.equal((await service.models()).error, terminal ? 'revoked' : 'reconnect');
    const restored = fixture.start();
    const status = await restored.account('status');
    assert.equal(status.active, terminal ? null : active);
    assert.equal(status.accounts[0].id, active);
    assert.equal(Boolean(fixture.saved().profiles[0].grant), !terminal);
    await restored.models();
    assert.equal(fixture.refreshes(), terminal ? 1 : 2);
  }
});

test('reports restrictions, mid-stream plan limits and incomplete responses without sending success', async () => {
  for (const [config, expected] of [
    [{ responseError: { status: 403, code: 'subscription_sharing_user_not_eligible' } }, 'restricted'],
    [{ responseError: { status: 403, code: 'subscription_sharing_route_not_supported' } }, 'failed'],
    [{ responseError: { status: 429, code: 'rate_limit_exceeded' } }, 'failed'],
    [{ responseError: { status: 429, code: 'subscription_sharing_usage_limit_exceeded' } }, 'limit'],
    [{ events: [{ type: 'response.failed', response: { status: 'failed', error: { code: 'subscription_sharing_usage_limit_exceeded' } } }] }, 'limit'],
    [{ events: [{ type: 'response.incomplete', response: { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } } }] }, 'incomplete'],
  ]) {
    const service = (await createFixture(config)).start();
    const { active } = await service.account('login');
    const events = [];
    const result = await service.stream({ requestId: '1', accountId: active, modelId: 'gpt-6-luna', context }, event => events.push(event));
    assert.equal(result, expected);
    assert.ok(!events.some(event => event.type === 'done'));
    if (expected === 'incomplete') assert.equal(events.at(-1).type, 'incomplete');
    assert.equal((await service.account('status')).active, active);
  }
});

test('forwards sessionId as prompt_cache_key and session headers without unsupported retention fields, and keeps multi-turn prefixes stable', async () => {
  const fixture = await createFixture();
  const service = fixture.start();
  const { active } = await service.account('login');
  const sessionId = '550e8400-e29b-41d4-a716-446655440000';
  const extraTool = { name: 'edit_nodes', description: 'Edit nodes', parameters: { type: 'object', properties: {} } };
  const emptyUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
  const turn2Context = {
    messages: [
      ...context.messages,
      { role: 'assistant', api: 'openai-responses', provider: 'openai', model: 'gpt-6-luna', usage: emptyUsage, timestamp: 3, stopReason: 'toolUse', content: [{ type: 'toolCall', id: 'call_1|fc_1', name: 'list_items', arguments: {} }] },
      { role: 'toolResult', toolCallId: 'call_1|fc_1', toolName: 'list_items', isError: false, timestamp: 4, content: [{ type: 'text', text: '{"items":[]}' }] },
      { role: 'system', timestamp: 5, content: '', toolsAdded: [extraTool] },
      { role: 'user', timestamp: 6, content: 'Now add a node' },
    ],
  };

  assert.equal(await service.stream({ requestId: 'r1', accountId: active, modelId: 'gpt-6-luna', context, sessionId }, () => {}), 'done');
  assert.equal(await service.stream({ requestId: 'r2', accountId: active, modelId: 'gpt-6-luna', context: turn2Context, sessionId }, () => {}), 'done');
  assert.equal(await service.stream({ requestId: 'r3', accountId: active, modelId: 'gpt-6-luna', context }, () => {}), 'done');
  assert.equal(await service.stream({ requestId: 'r4', accountId: active, modelId: 'gpt-6-luna', context, sessionId: 'bad\r\nid' }, () => {}), 'failed');

  const responseCalls = fixture.calls.filter(call => call.url.endsWith('/responses'));
  assert.equal(responseCalls.length, 3);

  const [call1, call2, call3] = responseCalls;
  const headers1 = new Headers(call1.options.headers);
  const body1 = JSON.parse(call1.options.body);
  assert.equal(headers1.get('session-id'), sessionId);
  assert.equal(headers1.get('x-client-request-id'), sessionId);
  assert.equal(body1.prompt_cache_key, sessionId);
  assert.equal(body1.prompt_cache_retention, undefined);
  assert.equal(body1.prompt_cache_options, undefined);

  const body2 = JSON.parse(call2.options.body);
  assert.equal(body2.prompt_cache_key, sessionId);
  assert.deepEqual(body2.input.slice(0, body1.input.length), body1.input);
  assert.ok(body2.input.slice(body1.input.length).some(item => item.type === 'additional_tools'));

  const headers3 = new Headers(call3.options.headers);
  const body3 = JSON.parse(call3.options.body);
  assert.equal(headers3.get('session-id'), null);
  assert.equal(body3.prompt_cache_key, undefined);
});
