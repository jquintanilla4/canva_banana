import { createReadStream, lstatSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { MAX_JSON_BODY_BYTES, readJsonBody, RequestBodyTooLargeError } from './http-request-body.mjs';
import { createFluxImageBatchProvider } from './flux-image-batch-provider.mjs';
import { createFluxImageBatchRunner } from './flux-image-batch-runner.mjs';
import { openFluxImageBatchStore } from './flux-image-batch-store.mjs';

const root = '/api/flux-image-batches';
const validId = /^[A-Za-z0-9_-]{1,128}$/;
const artifactFileName = /^[A-Za-z0-9_-]{1,128}\.png$/;
const partialDownload = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png\.part$/;
const resolutions = new Set(['1k', '2k', '4k']);
const aspectRatios = new Set(['auto', '21:9', '2:1', '16:9', '3:2', '7:5', '4:3', '5:4', '1:1', '4:5', '3:4', '5:7', '2:3', '9:16', '1:2']);

const publicRow = ({ id, batchId, sourceRow, input, status, attemptId, error }) => ({ id, batchId, sourceRow, input, status, attemptId, error });

export const isFluxImageBatchPath = (pathname) => pathname === root || pathname.startsWith(`${root}/`);

const normalizeBatch = (body) => {
  if (typeof body?.requestId !== 'string' || !validId.test(body.requestId)
    || !Array.isArray(body.rows) || body.rows.length === 0) {
    throw new TypeError('A batch request ID and at least one prompt are required.');
  }
  const sourceRows = new Set();
  const rows = body.rows.map((row) => {
    const input = row?.input;
    if (!Number.isSafeInteger(row?.sourceRow) || row.sourceRow < 1 || sourceRows.has(row.sourceRow)
      || typeof input?.prompt !== 'string' || !input.prompt.trim()
      || !aspectRatios.has(input.aspect_ratio) || !resolutions.has(input.resolution)
      || Object.hasOwn(input, 'bounding_boxes')) {
      throw new TypeError('A batch row is missing a prompt or has invalid FLUX settings.');
    }
    sourceRows.add(row.sourceRow);
    return {
      sourceRow: row.sourceRow,
      input: {
        prompt: input.prompt,
        aspect_ratio: input.aspect_ratio,
        resolution: input.resolution,
        safety_tolerance: 4,
        output_format: 'png',
        sync_mode: false,
      },
    };
  });
  return { requestId: body.requestId, rows };
};

const readBatch = async (request, requestUrl) => {
  if (request.headers['content-type']?.split(';')[0] !== 'application/x-ndjson') {
    return normalizeBatch(await readJsonBody(request));
  }
  const requestId = requestUrl.searchParams.get('requestId');
  if (!requestId || !validId.test(requestId)) throw new TypeError('A batch request ID is required.');
  const rows = [];
  const lines = createInterface({ input: request, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (Buffer.byteLength(line) > MAX_JSON_BODY_BYTES) throw new RequestBodyTooLargeError();
      if (line.trim()) rows.push(JSON.parse(line));
    }
  } finally {
    lines.close();
  }
  if (!request.complete) throw new TypeError('The batch upload did not finish.');
  return normalizeBatch({ rows, requestId });
};

const readPage = (searchParams) => {
  const offset = Number(searchParams.get('offset') ?? 0);
  const limit = Number(searchParams.get('limit') ?? 100);
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new TypeError('Invalid batch page.');
  }
  return { offset, limit };
};

export const createFluxImageBatchRoutes = ({ directory, fetchImpl, getApiKey, sendJson }) => {
  const artifactDirectory = join(directory, 'images');
  mkdirSync(artifactDirectory, { recursive: true, mode: 0o700 });
  const store = openFluxImageBatchStore(join(directory, 'batches.sqlite'));
  const provider = createFluxImageBatchProvider({ fetchImpl, getApiKey });
  const runner = createFluxImageBatchRunner({
    store, provider, artifactDirectory, fetchImpl, canRun: () => Boolean(getApiKey()?.trim()),
  });

  const cleanupStorage = () => {
    if (!lstatSync(directory).isDirectory() || !lstatSync(artifactDirectory).isDirectory()) return;
    for (const entry of readdirSync(artifactDirectory, { withFileTypes: true })) {
      if (entry.isFile() && partialDownload.test(entry.name)) {
        rmSync(join(artifactDirectory, entry.name), { force: true });
      }
    }
  };

  const getArtifact = async (batchId, rowId, response, corsHeaders) => {
    const row = store.getBatchRow(batchId, rowId);
    const fileName = row?.artifact?.fileName;
    if (row?.status !== 'ready' || typeof fileName !== 'string' || !artifactFileName.test(fileName)) {
      sendJson(response, 404, { detail: 'Batch image not found.' }, corsHeaders);
      return;
    }
    const filePath = join(artifactDirectory, fileName);
    const file = await stat(filePath).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!file?.isFile()) {
      sendJson(response, 404, { detail: 'Batch image not found.' }, corsHeaders);
      return;
    }
    response.writeHead(200, {
      ...corsHeaders,
      'Content-Type': 'image/png',
      'Content-Length': file.size,
      'Cache-Control': 'no-store',
    });
    await pipeline(createReadStream(filePath), response);
  };

  const handle = async (request, requestUrl, response, corsHeaders) => {
    const [batchId, rows, rowId, image, ...extra] = requestUrl.pathname.slice(root.length + 1).split('/');
    try {
      if (request.method === 'POST' && requestUrl.pathname === root) {
        if (!runner.active) {
          sendJson(response, 503, { detail: 'The batch worker could not start.' }, corsHeaders);
          return;
        }
        if (!getApiKey()?.trim()) {
          sendJson(response, 503, { detail: 'Fal is not configured.' }, corsHeaders);
          return;
        }
        const input = await readBatch(request, requestUrl);
        sendJson(response, 202, store.createBatch(input), corsHeaders);
        return;
      }
      if (request.method === 'GET' && requestUrl.pathname === root) {
        sendJson(response, 200, store.listBatches(readPage(requestUrl.searchParams)), corsHeaders);
        return;
      }
      if (request.method === 'POST' && validId.test(batchId)) {
        if (rows === 'cancel' && rowId === undefined) {
          const cancelled = store.cancelBatch(batchId);
          sendJson(response, cancelled ? 202 : 404, cancelled ? { cancelRequested: true } : { detail: 'Batch not found.' }, corsHeaders);
          return;
        }
        if (rows === 'rows' && validId.test(rowId) && image === 'retry' && extra.length === 0) {
          const body = await readJsonBody(request);
          if (typeof body?.expectedAttemptId !== 'string' || !validId.test(body.expectedAttemptId)) {
            throw new TypeError('A valid attempt ID is required.');
          }
          store.retryRow({ batchId, rowId, expectedAttemptId: body.expectedAttemptId, acceptUnconfirmed: body.acceptUnconfirmed === true });
          sendJson(response, 202, { queued: true }, corsHeaders);
          return;
        }
      }
      if (request.method === 'GET' && validId.test(batchId)) {
        if (rows === undefined) {
          const batch = store.getBatch(batchId, readPage(requestUrl.searchParams));
          sendJson(response, batch ? 200 : 404, batch ?? { detail: 'Batch not found.' }, corsHeaders);
          return;
        }
        if (rows === 'rows' && validId.test(rowId) && image === undefined) {
          const row = store.getBatchRow(batchId, rowId);
          sendJson(response, row ? 200 : 404, row ? publicRow(row) : { detail: 'Batch row not found.' }, corsHeaders);
          return;
        }
        if (rows === 'rows' && validId.test(rowId) && image === 'image' && extra.length === 0) {
          await getArtifact(batchId, rowId, response, corsHeaders);
          return;
        }
      }
      sendJson(response, 404, { detail: 'Not found.' }, corsHeaders);
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      if (error instanceof RequestBodyTooLargeError) {
        sendJson(response, 413, { detail: error.message }, corsHeaders);
        return;
      }
      if (error instanceof SyntaxError || error instanceof TypeError) {
        sendJson(response, 400, { detail: error.message }, corsHeaders);
        return;
      }
      if (error.code === 'FLUX_IMAGE_BATCH_REQUEST_CONFLICT' || error.code === 'FLUX_IMAGE_BATCH_STATE_CONFLICT') {
        sendJson(response, 409, { detail: error.message }, corsHeaders);
        return;
      }
      throw error;
    }
  };

  return {
    handle,
    listBatches: store.listBatches,
    getBatch: store.getBatch,
    getSourceRow: store.getSourceRow,
    start() {
      try {
        cleanupStorage();
      } catch (error) {
        console.warn('Could not clean up FLUX batch files.', error);
      }
      runner.start();
    },
    async stop() {
      await runner.stop();
      store.close();
    },
  };
};
