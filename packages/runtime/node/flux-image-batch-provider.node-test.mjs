import assert from 'node:assert/strict';
import test from 'node:test';
import { createFluxImageBatchProvider, FLUX_IMAGE_BATCH_ENDPOINT, FluxImageProviderError } from './flux-image-batch-provider.mjs';

const receipt = { endpoint: FLUX_IMAGE_BATCH_ENDPOINT, requestId: 'fal-job-123' };
const requestRoot = 'https://queue.fal.run/blackforestlabs/flux-3.1/requests/fal-job-123';

test('FLUX submits to the model endpoint and resumes at the app-level receipt URL', async () => {
  const requests = [];
  const replies = [
    Response.json({ request_id: receipt.requestId }),
    Response.json({ status: 'IN_PROGRESS' }),
    Response.json({ status: 'COMPLETED' }),
    Response.json({ images: [{ url: 'https://v3.fal.media/files/result.png' }] }),
    Response.json({ status: 'CANCELLATION_REQUESTED' }, { status: 202 }),
  ];
  const fetchImpl = async (url, init) => {
    requests.push({ url, ...init });
    return replies.shift();
  };
  const start = createFluxImageBatchProvider({ getApiKey: () => 'test-key', fetchImpl });
  const input = { prompt: 'A still life in morning light', aspect_ratio: '1:1', resolution: '1k', sync_mode: false };
  assert.deepEqual(await start.submit(input), receipt);

  const resume = createFluxImageBatchProvider({ getApiKey: () => 'test-key', fetchImpl });
  assert.equal(await resume.status(receipt), 'pending');
  assert.equal(await resume.status(receipt), 'complete');
  assert.equal(await resume.result(receipt), 'https://v3.fal.media/files/result.png');
  assert.equal(await resume.cancel(receipt), 'requested');
  assert.deepEqual(requests.map(request => [request.method ?? 'GET', request.url]), [
    ['POST', `https://queue.fal.run/${FLUX_IMAGE_BATCH_ENDPOINT}`],
    ['GET', `${requestRoot}/status`],
    ['GET', `${requestRoot}/status`],
    ['GET', requestRoot],
    ['PUT', `${requestRoot}/cancel`],
  ]);
  assert.deepEqual(JSON.parse(requests[0].body), input);
  assert.ok(requests.every(request => request.headers.get('Authorization') === 'Key test-key'));
  assert.ok(requests.every(request => request.redirect === 'error'));
});

test('ambiguous FLUX submissions are never retried inside the adapter', async () => {
  for (const reply of [
    () => { throw new Error('connection closed after submit'); },
    () => Response.json({}, { status: 200 }),
    () => Response.json({}, { status: 502 }),
  ]) {
    let submissions = 0;
    const provider = createFluxImageBatchProvider({
      getApiKey: () => 'test-key',
      fetchImpl: async () => {
        submissions += 1;
        return reply();
      },
    });
    await assert.rejects(provider.submit({ prompt: 'A still life' }), {
      name: 'FluxImageProviderError',
      kind: 'submission_unknown',
    });
    assert.equal(submissions, 1);
  }
});

test('FLUX distinguishes a rejected submission from a lost result', async () => {
  const provider = createFluxImageBatchProvider({
    getApiKey: () => 'test-key',
    fetchImpl: async (_url, { method }) => method === 'POST'
      ? Response.json({ detail: 'Too many queued requests' }, { status: 429 })
      : Response.json({ detail: 'Request is no longer available' }, { status: 404 }),
  });
  await assert.rejects(provider.submit({ prompt: 'A still life' }), {
    kind: 'rejected', message: 'Too many queued requests',
  });
  await assert.rejects(provider.result(receipt), {
    kind: 'expired', message: 'Request is no longer available',
  });
});

test('FLUX rejects invalid receipts and image hosts', async () => {
  const provider = createFluxImageBatchProvider({
    getApiKey: () => 'test-key',
    fetchImpl: async () => Response.json({ images: [{ url: 'https://example.com/result.png' }] }),
  });
  await assert.rejects(provider.status({ ...receipt, requestId: '../unexpected' }), FluxImageProviderError);
  await assert.rejects(provider.result(receipt), {
    kind: 'failed', message: 'Fal returned an unrecognized image URL.',
  });
});
