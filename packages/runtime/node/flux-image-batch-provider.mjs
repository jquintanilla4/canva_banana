const model = 'blackforestlabs/flux-3.1';
export const FLUX_IMAGE_BATCH_ENDPOINT = `${model}/text-to-image`;
const queueUrl = 'https://queue.fal.run';
const safeRequestId = /^[A-Za-z0-9_-]{1,128}$/;
const rejectedSubmissionStatuses = new Set([400, 401, 403, 404, 422, 429]);

export class FluxImageProviderError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'FluxImageProviderError';
    this.kind = kind;
  }
}

const requestUrl = (receipt) => {
  if (receipt?.endpoint !== FLUX_IMAGE_BATCH_ENDPOINT
    || typeof receipt.requestId !== 'string' || !safeRequestId.test(receipt.requestId)) {
    throw new FluxImageProviderError('failed', 'Invalid Fal request receipt.');
  }
  return `${queueUrl}/${model}/requests/${receipt.requestId}`;
};

const providerMessage = (payload, fallback) => {
  const message = payload?.error ?? payload?.detail;
  return typeof message === 'string' && message.trim() ? message.slice(0, 600) : fallback;
};

const parseJson = (response) => response.json().catch(() => null);

export const createFluxImageBatchProvider = ({ fetchImpl = fetch, getApiKey }) => {
  const request = async (url, init, failureKind) => {
    const key = getApiKey()?.trim();
    if (!key) throw new FluxImageProviderError('unavailable', 'Fal is not configured.');
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Key ${key}`);
    const timeout = AbortSignal.timeout(30_000);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    try {
      return await fetchImpl(url, { ...init, headers, signal, redirect: 'error' });
    } catch {
      init.signal?.throwIfAborted();
      throw new FluxImageProviderError(failureKind, 'Fal could not be reached.');
    }
  };

  return {
    async submit(input, signal) {
      signal?.throwIfAborted();
      const response = await request(`${queueUrl}/${FLUX_IMAGE_BATCH_ENDPOINT}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal,
      }, 'submission_unknown');
      const payload = await parseJson(response);
      if (response.ok && typeof payload?.request_id === 'string' && safeRequestId.test(payload.request_id)) {
        return { endpoint: FLUX_IMAGE_BATCH_ENDPOINT, requestId: payload.request_id };
      }
      const kind = rejectedSubmissionStatuses.has(response.status) ? 'rejected' : 'submission_unknown';
      throw new FluxImageProviderError(kind, providerMessage(payload, `Fal submission returned HTTP ${response.status} without a receipt.`));
    },

    async status(receipt, signal) {
      const response = await request(`${requestUrl(receipt)}/status`, { signal }, 'unavailable');
      const payload = await parseJson(response);
      if (!response.ok) {
        const kind = response.status === 404 || response.status === 410 ? 'expired' : 'unavailable';
        throw new FluxImageProviderError(kind, providerMessage(payload, `Fal status returned HTTP ${response.status}.`));
      }
      switch (payload?.status) {
        case 'IN_QUEUE':
        case 'IN_PROGRESS':
          return 'pending';
        case 'COMPLETED':
          if (payload.error_type === 'request_cancelled' || payload.error_type === 'request_canceled') return 'cancelled';
          if (payload.error || payload.error_type) {
            throw new FluxImageProviderError('failed', providerMessage(payload, 'Fal generation failed.'));
          }
          return 'complete';
        default:
          throw new FluxImageProviderError('unavailable', 'Fal returned an unfamiliar queue status.');
      }
    },

    async result(receipt, signal) {
      const response = await request(requestUrl(receipt), { signal }, 'unavailable');
      const payload = await parseJson(response);
      if (!response.ok) {
        const kind = response.status === 404 || response.status === 410 ? 'expired'
          : response.status === 422 ? 'failed' : 'unavailable';
        throw new FluxImageProviderError(kind, providerMessage(payload, `Fal result returned HTTP ${response.status}.`));
      }
      const image = Array.isArray(payload?.images) ? payload.images[0] : undefined;
      if (typeof image?.url !== 'string' || !URL.canParse(image.url)) {
        throw new FluxImageProviderError('failed', 'Fal did not return an image.');
      }
      const url = new URL(image.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port
        || (url.hostname !== 'fal.media' && !url.hostname.endsWith('.fal.media'))) {
        throw new FluxImageProviderError('failed', 'Fal returned an unrecognized image URL.');
      }
      return url.href;
    },

    async cancel(receipt, signal) {
      const response = await request(`${requestUrl(receipt)}/cancel`, { method: 'PUT', signal }, 'unavailable');
      const payload = await parseJson(response);
      if (response.status === 200 && payload?.status === 'OK') return 'cancelled';
      if (response.status === 202 && payload?.status === 'CANCELLATION_REQUESTED') return 'requested';
      if (response.status === 400 && payload?.status === 'ALREADY_COMPLETED') return 'complete';
      if (response.status === 404 && payload?.status === 'NOT_FOUND') return 'missing';
      throw new FluxImageProviderError('unavailable', providerMessage(payload, `Fal cancellation returned HTTP ${response.status}.`));
    },
  };
};
