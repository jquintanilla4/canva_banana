import { createWriteStream } from 'node:fs';
import { rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { FluxImageProviderError } from './flux-image-batch-provider.mjs';

const terminalResultErrors = new Set(['failed', 'expired']);

const isSavedImage = async (filePath) => {
  try {
    const file = await stat(filePath);
    return file.isFile() && file.size > 0;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
};

const saveImage = async (imageUrl, filePath, fetchImpl, signal) => {
  const response = await fetchImpl(imageUrl, { signal, redirect: 'error' });
  if (response.status === 403 || response.status === 404 || response.status === 410) {
    await response.body?.cancel();
    throw new FluxImageProviderError('expired', 'The generated image is no longer available from Fal.');
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new FluxImageProviderError('unavailable', `Downloading the Fal image returned HTTP ${response.status}.`);
  }
  const contentType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'image/png' && contentType !== 'application/octet-stream') {
    await response.body.cancel();
    throw new FluxImageProviderError('failed', 'Fal did not return a PNG image.');
  }
  const tempPath = `${filePath}.part`;
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(tempPath), { signal });
    if (!(await isSavedImage(tempPath))) {
      throw new FluxImageProviderError('failed', 'Fal returned an empty image.');
    }
    await rename(tempPath, filePath);
  } finally {
    await rm(tempPath, { force: true });
  }
};

export const createFluxImageBatchRunner = ({
  store, provider, artifactDirectory, fetchImpl = fetch, canRun, concurrency = 3, pollInterval = 2000,
}) => {
  const controller = new AbortController();
  const { signal } = controller;
  let running;

  const processRow = async (row) => {
    let receipt = row.receipt;
    if (!receipt) {
      if (store.isCancelled(row.batchId)) {
        store.markCancelled(row.id, row.attemptId);
        return;
      }
      try {
        receipt = await provider.submit(row.input, signal);
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof FluxImageProviderError && error.kind === 'rejected') {
          store.markFailed(row.id, row.attemptId, error.message);
        } else {
          store.markNeedsReview(row.id, row.attemptId, 'Fal submission could not be confirmed.');
        }
        return;
      }
      store.recordReceipt(row.id, row.attemptId, receipt);
    }

    const fileName = `${row.attemptId}.png`;
    const filePath = join(artifactDirectory, fileName);
    let cancellationSent = false;
    while (!signal.aborted) {
      let saved;
      try {
        saved = await isSavedImage(filePath);
        if (!saved) {
          if (!cancellationSent && store.isCancelled(row.batchId)) {
            const cancellation = await provider.cancel(receipt, signal).catch(() => undefined);
            signal.throwIfAborted();
            cancellationSent = cancellation !== undefined;
            if (cancellation === 'cancelled') {
              store.markCancelled(row.id, row.attemptId);
              return;
            }
          }
          const status = await provider.status(receipt, signal);
          if (status === 'cancelled') {
            store.markCancelled(row.id, row.attemptId);
            return;
          }
          if (status === 'complete') {
            const imageUrl = await provider.result(receipt, signal);
            await saveImage(imageUrl, filePath, fetchImpl, signal);
            saved = true;
          }
        }
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof FluxImageProviderError && terminalResultErrors.has(error.kind)) {
          store.markFailed(row.id, row.attemptId, error.message);
          return;
        }
      }
      if (saved) {
        store.markReady(row.id, row.attemptId, { fileName, contentType: 'image/png' });
        return;
      }
      await delay(pollInterval, undefined, { signal });
    }
  };

  const start = () => {
    if (running) return;
    let submitted;
    try {
      ({ submitted } = store.recoverInterrupted());
    } catch {
      controller.abort();
      return;
    }
    const worker = async () => {
      while (!signal.aborted) {
        const row = canRun() ? submitted.shift() ?? store.claimNext() : null;
        if (row) await processRow(row);
        else await delay(pollInterval, undefined, { signal });
      }
    };
    running = Promise.allSettled(Array.from({ length: concurrency }, () => worker().catch(() => {
      controller.abort();
    })));
  };

  return {
    start,
    get active() {
      return !signal.aborted;
    },
    async stop() {
      controller.abort();
      await running;
    },
  };
};
