import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { AssistantMessageEventStream } from '@earendil-works/pi-ai';
import { FLUX_IMAGE_BATCH_ENDPOINT } from './flux-image-batch-provider.mjs';
import { openFluxImageBatchStore } from './flux-image-batch-store.mjs';
import { createSecureBackendServer } from './server.mjs';

const root = '/api/flux-image-batches';
const token = 'test-desktop-token';
const originalPrompt = 'A still life in morning light';
const row = { sourceRow: 2, input: { prompt: originalPrompt, aspect_ratio: '1:1', resolution: '1k' } };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvfkAAAAASUVORK5CYII=', 'base64');
const receipt = { endpoint: FLUX_IMAGE_BATCH_ENDPOINT, requestId: 'fake-receipt' };
const artifactUrl = 'https://v3.fal.media/files/result.png';
const requestUrl = 'https://queue.fal.run/blackforestlabs/flux-3.1/requests/fake-receipt';
const auth = { 'x-canva-banana-desktop-token': token };

const prepareBackend = async (t, { prepare, acceptSubmissions = true, occupiedProfile = false, canvasAgentStream } = {}) => {
  const directory = await mkdtemp(join(tmpdir(), 'flux-image-batches-'));
  let server;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  const initial = await prepare?.(directory);
  const fluxImageBatchDirectory = occupiedProfile ? join(directory, 'occupied') : directory;
  if (occupiedProfile) await writeFile(fluxImageBatchDirectory, '');
  const requests = [];
  const unexpected = [];
  server = createSecureBackendServer({
    env: { FAL_API_KEY: 'fake-fal-key', OPENROUTER_API_KEY: 'fake-openrouter-key', CANVA_BANANA_DESKTOP_AUTH_TOKEN: token },
    fluxImageBatchDirectory,
    canvasAgentStream,
    fetchImpl: async (url, init) => {
      requests.push([url, init.method ?? 'GET']);
      if (url === `https://queue.fal.run/${FLUX_IMAGE_BATCH_ENDPOINT}` && init.method === 'POST' && acceptSubmissions) {
        assert.equal(init.headers.get('Authorization'), 'Key fake-fal-key');
        assert.equal(JSON.parse(init.body).prompt, originalPrompt);
        return Response.json({ request_id: receipt.requestId });
      }
      if (url === `${requestUrl}/status`) return Response.json({ status: 'COMPLETED' });
      if (url === requestUrl) return Response.json({ images: [{ url: artifactUrl }] });
      if (url === `${requestUrl}/cancel` && init.method === 'PUT') return Response.json({ status: 'OK' });
      if (url === artifactUrl && !new Headers(init.headers).has('Authorization')) {
        return new Response(png, { headers: { 'Content-Type': 'image/png' } });
      }
      unexpected.push(url);
      return Response.json({}, { status: 500 });
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { base: `http://127.0.0.1:${server.address().port}`, requests, unexpected, initial };
};

const waitForReady = async (base, batchId) => {
  const deadline = Date.now() + 8000;
  let batch;
  do {
    const response = await fetch(`${base}${root}/${batchId}`, { headers: auth });
    assert.equal(response.status, 200);
    batch = await response.json();
    if (batch.counts.ready === 1) return batch;
    await wait(50);
  } while (Date.now() < deadline);
  assert.fail(`Image was never ready: ${JSON.stringify(batch?.counts)}`);
};

test('authenticated desktop requests submit once and serve the saved canvas asset', async (t) => {
  const { base, requests, unexpected } = await prepareBackend(t);
  const body = JSON.stringify({ requestId: 'same-confirmation', rows: [row] });
  const headers = { ...auth, 'Content-Type': 'application/json' };
  const denied = await fetch(`${base}${root}`, { method: 'POST', body });
  assert.equal(denied.status, 403);
  const deniedOrigin = await fetch(`${base}${root}`, {
    method: 'POST', headers: { ...headers, Origin: 'https://untrusted.example' }, body,
  });
  assert.equal(deniedOrigin.status, 403);
  assert.equal(requests.length, 0);

  const submit = () => fetch(`${base}${root}`, { method: 'POST', headers, body });
  const first = await submit();
  const second = await submit();
  assert.equal(first.status, 202);
  assert.equal(second.status, 202);
  const { id } = await first.json();
  assert.equal((await second.json()).id, id);
  const conflict = await fetch(`${base}${root}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ requestId: 'same-confirmation', rows: [{ ...row, sourceRow: 3 }] }),
  });
  assert.equal(conflict.status, 409);

  const batch = await waitForReady(base, id);
  assert.deepEqual(batch.rows[0].receipt, receipt);
  const imageUrl = `${base}${root}/${id}/rows/${batch.rows[0].id}/image`;
  const image = await fetch(imageUrl, { headers: auth });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  assert.equal((await fetch(imageUrl)).status, 403);
  assert.equal(requests.filter(([, method]) => method === 'POST').length, 1);
  assert.deepEqual(unexpected, []);
});

test('the restarted desktop backend finishes the recorded job and fences the unconfirmed one', async (t) => {
  const { base, requests, unexpected, initial } = await prepareBackend(t, {
    acceptSubmissions: false,
    prepare(directory) {
      const store = openFluxImageBatchStore(join(directory, 'batches.sqlite'));
      const batch = store.createBatch({ requestId: 'interrupted', rows: [row, { ...row, sourceRow: 3 }] });
      const accepted = store.claimNext();
      store.recordReceipt(accepted.id, accepted.attemptId, receipt);
      store.claimNext();
      store.close();
      return batch;
    },
  });

  const resumed = await waitForReady(base, initial.id);
  assert.deepEqual(resumed.rows.map(({ status }) => status), ['ready', 'needs_review']);
  assert.equal(resumed.rows[1].receipt, null);
  assert.match(resumed.rows[1].error, /interrupted/);
  assert.deepEqual(requests.map(([url]) => url), [`${requestUrl}/status`, requestUrl, artifactUrl]);
  assert.deepEqual(unexpected, []);
});

test('recovery serves a file saved before the ready transition without contacting Fal', async (t) => {
  const { base, requests, initial } = await prepareBackend(t, {
    acceptSubmissions: false,
    async prepare(directory) {
      const store = openFluxImageBatchStore(join(directory, 'batches.sqlite'));
      const batch = store.createBatch({ requestId: 'image-saved', rows: [row] });
      const claimed = store.claimNext();
      store.recordReceipt(claimed.id, claimed.attemptId, receipt);
      const artifactDirectory = join(directory, 'images');
      await mkdir(artifactDirectory);
      await writeFile(join(artifactDirectory, `${claimed.attemptId}.png`), png);
      store.close();
      return batch;
    },
  });
  await waitForReady(base, initial.id);
  assert.deepEqual(requests, []);
});

test('unavailable batch storage leaves the existing desktop backend available', async (t) => {
  const { base } = await prepareBackend(t, { occupiedProfile: true });
  assert.equal((await fetch(`${base}/health`)).status, 200);
  assert.equal((await fetch(`${base}${root}`, { method: 'POST', headers: auth })).status, 503);
});

test('desktop CSV payloads can exceed the normal JSON limit and remain paged', async (t) => {
  const { base } = await prepareBackend(t, { acceptSubmissions: false });
  const source = Array.from({ length: 1000 }, (_, index) => JSON.stringify({
    sourceRow: index + 2,
    input: { ...row.input, prompt: `Row ${index + 2} ${'description '.repeat(100)}` },
  })).join('\n');
  assert.ok(Buffer.byteLength(source) > 1024 * 1024);
  const response = await fetch(`${base}${root}?requestId=large-csv`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/x-ndjson' }, body: source,
  });
  assert.equal(response.status, 202);
  const batch = await response.json();
  const listing = await fetch(`${base}${root}`, { headers: auth });
  assert.equal((await listing.json())[0].total, 1000);
  const page = await fetch(`${base}${root}/${batch.id}?offset=975&limit=25`, { headers: auth });
  const result = await page.json();
  assert.equal(result.total, 1000);
  assert.equal(result.rows.length, 25);
  assert.equal(result.rows.at(-1).sourceRow, 1001);
  const cancellation = await fetch(`${base}${root}/${batch.id}/cancel`, { method: 'POST', headers: auth });
  assert.equal(cancellation.status, 202);
  const stopped = await fetch(`${base}${root}/${batch.id}`, { headers: auth });
  assert.equal((await stopped.json()).counts.cancelled, 1000);
});

test('a cancelled batch reconciles a previously submitted request after restart', async (t) => {
  const { base, requests, initial } = await prepareBackend(t, {
    acceptSubmissions: false,
    prepare(directory) {
      const store = openFluxImageBatchStore(join(directory, 'batches.sqlite'));
      const batch = store.createBatch({ requestId: 'cancelled-before-restart', rows: [row, { ...row, sourceRow: 3 }] });
      const claimed = store.claimNext();
      store.recordReceipt(claimed.id, claimed.attemptId, receipt);
      store.cancelBatch(batch.id);
      store.close();
      return batch;
    },
  });
  const deadline = Date.now() + 8000;
  let cancelled;
  do {
    const response = await fetch(`${base}${root}/${initial.id}`, { headers: auth });
    cancelled = (await response.json()).counts.cancelled;
    if (cancelled === 2) break;
    await wait(50);
  } while (Date.now() < deadline);
  assert.equal(cancelled, 2);
  assert.deepEqual(requests, [[`${requestUrl}/cancel`, 'PUT']]);
});

test('the chat agent prepares a CSV batch through a tool without submitting it', async (t) => {
  let turns = 0;
  const { base, requests } = await prepareBackend(t, {
    canvasAgentStream(model, context) {
      const stream = new AssistantMessageEventStream();
      turns += 1;
      if (turns === 2) {
        const inspection = context.messages.find(message => message.role === 'toolResult');
        assert.match(inspection.content[0].text, /"name":"prompt","count":2/);
        assert.doesNotMatch(inspection.content[0].text, /A still life in morning light/);
      }
      const toolName = turns === 1 ? 'inspect_csv_attachment' : 'prepare_csv_batch';
      const message = {
        role: 'assistant', content: [{ type: 'toolCall', id: `test-${turns}`, name: toolName, arguments: turns === 1 ? {} : { column: 1, resolution: '2k' } }],
        api: model.api, model: model.id, provider: model.provider, timestamp: Date.now(), stopReason: 'toolUse',
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      };
      stream.push({ type: 'done', reason: 'toolUse', message });
      return stream;
    },
  });
  const response = await fetch(`${base}/api/openrouter/chat`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'google/gemini-3.5-flash', batchTools: true,
      messages: [{ role: 'user', content: 'Generate images from the prompt column at 2K.' }],
      csvAttachment: { name: 'sample.csv', rowCount: 2, columns: [{ name: 'shot', count: 2 }, { name: 'prompt', count: 2 }] },
    }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).action, { kind: 'start', column: 1, aspectRatio: 'auto', resolution: '2k' });
  assert.equal(turns, 2);
  assert.deepEqual(requests, []);
  const list = await fetch(`${base}${root}`, { headers: auth });
  assert.deepEqual(await list.json(), []);
});

test('the chat agent reads the prompt and media roles and returns separate drafts for the selected models', async (t) => {
  const targets = {
    image: { modelId: 'flux-image', modelLabel: 'FLUX Image', provider: 'fal', mode: 'image-edit', capabilities: [], promptHint: 'Describe the edit' },
    video: { modelId: 'seedance-video', modelLabel: 'Seedance Video', provider: 'fal', mode: 'image-to-video', capabilities: ['supportsTailFrame'], promptHint: 'Describe motion' },
  };
  const canvas = {
    prompt: 'An otter on a rocky shore at dusk', mode: 'video', targets, mediaCount: 2,
    media: [{ id: 'selected-still', mediaType: 'image', roles: ['primary', 'selected'], prompt: '' }],
  };
  const drafts = [
    { mode: 'image', text: 'An otter centered on a rocky shore in soft dusk light' },
    { mode: 'video', text: 'Start on the otter at dusk. The camera tracks it along the rocky shore.' },
  ];
  let turns = 0;
  let proceed;
  const draftGate = new Promise(resolve => { proceed = resolve; });
  t.after(proceed);
  const { base, requests } = await prepareBackend(t, {
    canvasAgentStream(model, context) {
      const stream = new AssistantMessageEventStream();
      turns += 1;
      const inspect = turns === 1;
      if (!inspect) {
        const inspection = context.messages.find(message => message.role === 'toolResult');
        assert.deepEqual(JSON.parse(inspection.content[0].text), canvas);
      }
      const message = {
        role: 'assistant', content: [{
          type: 'toolCall', id: `test-${turns}`,
          name: inspect ? 'inspect_canvas' : 'prepare_prompt_bar_rewrite', arguments: inspect ? {} : { drafts },
        }],
        api: model.api, model: model.id, provider: model.provider, timestamp: Date.now(), stopReason: 'toolUse',
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      };
      if (inspect) stream.push({ type: 'done', reason: 'toolUse', message });
      else void draftGate.then(() => stream.push({ type: 'done', reason: 'toolUse', message }));
      return stream;
    },
  });
  const response = await fetch(`${base}/api/openrouter/chat`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'google/gemini-3.5-flash', batchTools: true, streamTools: true, canvas,
      messages: [{ role: 'user', content: 'Improve the prompt bar for both models.' }],
    }),
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/x-ndjson/);
  const reader = response.body.getReader();
  const first = new TextDecoder().decode((await reader.read()).value);
  proceed();
  assert.deepEqual(JSON.parse(first), { type: 'progress', step: 'canvas' });
  const remaining = await new Response(new ReadableStream({
    async pull(controller) {
      const chunk = await reader.read();
      if (chunk.done) controller.close();
      else controller.enqueue(chunk.value);
    },
  })).text();
  const events = remaining.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(events[1].result.action, { kind: 'prompt', drafts });
  assert.equal(turns, 2);
  assert.deepEqual(requests, []);
});

test('the agent asks the desktop to pick a CSV when no CSV was supplied', async (t) => {
  let picker;
  const { base, requests } = await prepareBackend(t, {
    canvasAgentStream(model, context) {
      picker = context.messages.find(message => message.role === 'system')?.toolsAdded.find(candidate => candidate.name === 'open_csv_file');
      const stream = new AssistantMessageEventStream();
      const message = {
        role: 'assistant', content: [{ type: 'toolCall', id: 'pick', name: 'open_csv_file', arguments: {} }],
        api: model.api, model: model.id, provider: model.provider, timestamp: Date.now(), stopReason: 'toolUse',
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      };
      stream.push({ type: 'done', reason: 'toolUse', message });
      return stream;
    },
  });
  const response = await fetch(`${base}/api/openrouter/chat`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'google/gemini-3.5-flash', batchTools: true, canPickCsv: true,
      messages: [{ role: 'user', content: 'Use a local CSV for a batch.' }],
    }),
  });
  assert.ok(picker);
  assert.deepEqual(Object.keys(picker.parameters.properties ?? {}), []);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).action, { kind: 'pickCsv' });
  assert.deepEqual(requests, []);
});
