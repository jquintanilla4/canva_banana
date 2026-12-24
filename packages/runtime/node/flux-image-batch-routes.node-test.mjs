import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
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
  const rowUrl = `${base}${root}/${id}/rows/${batch.rows[0].id}`;
  const rowResponse = await fetch(rowUrl, { headers: auth });
  assert.equal(rowResponse.status, 200);
  const publicRow = await rowResponse.json();
  assert.deepEqual(Object.keys(publicRow).sort(), ['attemptId', 'batchId', 'error', 'id', 'input', 'sourceRow', 'status']);
  assert.equal(publicRow.status, 'ready');
  assert.equal(publicRow.input.prompt, originalPrompt);
  assert.equal((await fetch(rowUrl)).status, 403);
  assert.equal((await fetch(`${base}${root}/${id}/rows/missing-row`, { headers: auth })).status, 404);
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
  t.mock.timers.enable({ apis: ['setTimeout'] });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.timers.reset();
    syncBuiltinESMExports();
  });
  const { base, requests } = await prepareBackend(t, { acceptSubmissions: false });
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
  assert.deepEqual(requests, []);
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

test('startup keeps old paid results and request identities while cleaning partial downloads', async t => {
  const input = {
    requestId: 'old-confirmation',
    rows: [{ ...row, input: { ...row.input, safety_tolerance: 4, output_format: 'png', sync_mode: false } }],
  };
  const { base, requests, initial } = await prepareBackend(t, {
    async prepare(directory) {
      const database = join(directory, 'batches.sqlite');
      const store = openFluxImageBatchStore(database);
      const batch = store.createBatch(input);
      const claimed = store.claimNext();
      store.recordReceipt(claimed.id, claimed.attemptId, receipt);
      const fileName = `${claimed.attemptId}.png`;
      store.markReady(claimed.id, claimed.attemptId, { fileName, contentType: 'image/png' });
      store.close();
      const db = new DatabaseSync(database);
      db.prepare('UPDATE flux_image_batches SET updated_at = 0').run();
      db.close();
      const images = join(directory, 'images');
      await mkdir(images);
      for (const name of [fileName, 'poster.png', `${randomUUID()}.png.part`]) {
        await writeFile(join(images, name), png);
      }
      return { batch, images, fileName };
    },
  });
  const { batch, images, fileName } = initial;
  assert.deepEqual((await readdir(images)).sort(), [fileName, 'poster.png'].sort());
  const image = await fetch(`${base}${root}/${batch.id}/rows/${batch.rows[0].id}/image`, { headers: auth });
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  const replay = await fetch(`${base}${root}`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  });
  assert.equal((await replay.json()).id, batch.id);
  assert.deepEqual(requests, []);
});

test('startup preserves completed FLUX images when the database is missing', async t => {
  const { initial } = await prepareBackend(t, {
    async prepare(directory) {
      const images = join(directory, 'images');
      await mkdir(images);
      const image = join(images, `${randomUUID()}.png`);
      await writeFile(image, png);
      return image;
    },
  });
  assert.deepEqual(await readFile(initial), png);
});

test('startup never sweeps a linked FLUX image directory', async t => {
  const { initial } = await prepareBackend(t, {
    async prepare(directory) {
      const library = join(directory, 'library');
      await mkdir(library);
      await symlink(library, join(directory, 'images'), 'junction');
      const names = ['poster.png', `${randomUUID()}.png`, `${randomUUID()}.png.part`];
      for (const name of names) await writeFile(join(library, name), png);
      return { library, names };
    },
  });
  assert.deepEqual((await readdir(initial.library)).sort(), initial.names.sort());
});
