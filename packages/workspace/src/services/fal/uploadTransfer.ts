import { fal } from '@fal-ai/client';
import { getFalProxyUrl, getSecureBackendAuthHeadersForUrl } from '../secureBackendService';
import { workspaceDelay, workspaceFetch } from '../workspaceSession';
import { ensureFalClientConfigured, FAL_RETRYABLE_STATUS_CODES } from './client';
import type { UploadProgressSnapshot } from './uploadCache';
import { DEFAULT_UPLOAD_STALL_TIMEOUT_MS, isXhrUploadAvailable, putBlobWithXhr, type PutBlobWithProgressOptions } from './uploadXhr';

export const FAL_MULTIPART_THRESHOLD_BYTES = 10 * 1024 * 1024;
export const FAL_MULTIPART_CHUNK_SIZE_BYTES = 5 * 1024 * 1024;
export const FAL_SDK_MULTIPART_THRESHOLD_BYTES = 90 * 1024 * 1024;
export const FAL_SINGLE_SHOT_MAX_ATTEMPTS = 4;
export const FAL_MULTIPART_PART_MAX_ATTEMPTS = 5;
export const FAL_MULTIPART_INITIATE_MAX_ATTEMPTS = 4;
export const FAL_MULTIPART_COMPLETE_MAX_ATTEMPTS = 4;
const CONTROL_REQUEST_TIMEOUT_MS = 45_000;

const FAL_UPLOAD_RETRY_BASE_DELAY_MS = 1000;
const FAL_UPLOAD_RETRY_MAX_DELAY_MS = 15_000;
const FAL_SINGLE_INITIATE_TARGET_URL = 'https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3';
const FAL_MULTIPART_INITIATE_TARGET_URL = 'https://rest.fal.ai/storage/upload/initiate-multipart?storage_type=fal-cdn-v3';
const RETRYABLE_STATUS_SET = new Set<number>(FAL_RETRYABLE_STATUS_CODES);
const MULTIPART_UNSUPPORTED_STATUSES = new Set([404, 405, 501]);
const RETRYABLE_NETWORK_CODES = new Set([
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EPIPE',
  'ETIMEDOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
]);
const RETRYABLE_MESSAGE_PATTERN = /failed to fetch|fetch failed|load failed|network ?error|timed ?out|timeout|stalled|econnreset|etimedout|socket/i;

export interface FalUploadTransferOptions {
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgressSnapshot) => void;
  onRetry?: (attempt: number, maxAttempts: number, progress?: UploadProgressSnapshot) => void;
  multipartThresholdBytes?: number;
  chunkSizeBytes?: number;
  stallTimeoutMs?: number;
  controlTimeoutMs?: number;
  singleShotMaxAttempts?: number;
  multipartPartMaxAttempts?: number;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
  delay?: (ms: number, signal?: AbortSignal) => Promise<void>;
  fetchImpl?: typeof fetch;
  putBlobImpl?: (url: string, body: Blob, options: PutBlobWithProgressOptions) => Promise<Response>;
  singleShotUploadImpl?: (blob: Blob) => Promise<string>;
}

class FalUploadHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'FalUploadHttpError';
    this.status = status;
  }
}

class FalMultipartUnsupportedError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'FalMultipartUnsupportedError';
    this.status = status;
  }
}

const isAbortError = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && 'name' in error && (error as { name?: unknown }).name === 'AbortError');

const readHttpStatus = (error: unknown): number | undefined => {
  if (!error || typeof error !== 'object') return undefined;
  const candidate = (error as { status?: unknown; statusCode?: unknown }).status
    ?? (error as { statusCode?: unknown }).statusCode;
  return typeof candidate === 'number' && Number.isInteger(candidate) ? candidate : undefined;
};

const hasRetryableErrorCode = (error: unknown): boolean => {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const record = current as { name?: unknown; code?: unknown; cause?: unknown };
    if (record.name === 'AbortError') return false;
    if (typeof record.code === 'string' && RETRYABLE_NETWORK_CODES.has(record.code)) return true;
    current = record.cause;
  }
  return false;
};

export const isRetryableFalUploadError = (error: unknown): boolean => {
  if (isAbortError(error)) return false;
  const status = readHttpStatus(error);
  if (status !== undefined) {
    return RETRYABLE_STATUS_SET.has(status);
  }
  if (hasRetryableErrorCode(error)) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return RETRYABLE_MESSAGE_PATTERN.test(message);
};

const computeBackoffDelayMs = (attemptIndex: number, baseDelayMs: number, maxDelayMs: number): number => {
  const exponential = Math.min(baseDelayMs * Math.pow(2, attemptIndex), maxDelayMs);
  const jitter = 0.25 * exponential * (Math.random() * 2 - 1);
  return Math.max(0, Math.round(exponential + jitter));
};

const getExtensionFromContentType = (contentType: string): string => {
  const [, subtype = 'bin'] = contentType.split('/');
  return subtype.split(/[-;]/)[0] || 'bin';
};

const buildNeutralUploadFileName = (contentType: string): string =>
  `upload.${getExtensionFromContentType(contentType)}`;

export const hasRealMultipartBytes = (
  blob: Blob,
  thresholdBytes = FAL_MULTIPART_THRESHOLD_BYTES,
  chunkSizeBytes = FAL_MULTIPART_CHUNK_SIZE_BYTES,
): boolean => {
  if (blob.size < thresholdBytes || typeof blob.slice !== 'function') {
    return false;
  }
  try {
    return blob.slice(chunkSizeBytes, chunkSizeBytes + 1).size > 0;
  } catch {
    return false;
  }
};

const isMockedStorageUpload = (): boolean =>
  typeof fal?.storage?.upload === 'function' && 'mock' in fal.storage.upload;

const parseResponseErrorDetail = async (response: Response): Promise<string> => {
  try {
    const text = (await response.text()).trim();
    if (!text) return `HTTP ${response.status} ${response.statusText}`.trim();
    try {
      const parsed = JSON.parse(text) as { detail?: unknown; message?: unknown };
      if (typeof parsed.detail === 'string' && parsed.detail.trim()) return parsed.detail.trim();
      if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
    } catch {
    }
    return text.slice(0, 300);
  } catch {
    return `HTTP ${response.status} ${response.statusText}`.trim();
  }
};

const runControlRequest = async <T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  readResponse: (response: Response) => Promise<T>,
): Promise<T> => {
  const callerSignal = init.signal;
  callerSignal?.throwIfAborted();
  if (timeoutMs <= 0) {
    const response = await fetchImpl(url, init);
    return readResponse(response);
  }
  const timeoutController = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);
  const combinedSignal = callerSignal
    ? AbortSignal.any([callerSignal, timeoutController.signal])
    : timeoutController.signal;
  try {
    const response = await fetchImpl(url, { ...init, signal: combinedSignal });
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      if (timeoutController.signal.aborted) {
        reject(new Error('Request timeout: Fal upload control request timed out.'));
        return;
      }
      timeoutController.signal.addEventListener('abort', () => {
        reject(new Error('Request timeout: Fal upload control request timed out.'));
      }, { once: true });
    });
    const abortPromise = callerSignal
      ? new Promise<never>((_resolve, reject) => {
          if (callerSignal.aborted) {
            reject(callerSignal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
            return;
          }
          callerSignal.addEventListener('abort', () => {
            reject(callerSignal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
          }, { once: true });
        })
      : undefined;
    const racers: Array<Promise<T>> = [readResponse(response), timeoutPromise];
    if (abortPromise) racers.push(abortPromise);
    return await Promise.race(racers);
  } catch (error) {
    if (timedOut && !callerSignal?.aborted) {
      throw new Error('Request timeout: Fal upload control request timed out.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

const runWithRetry = async <T>(
  maxAttempts: number,
  options: Pick<FalUploadTransferOptions, 'signal' | 'retryBaseDelayMs' | 'retryMaxDelayMs' | 'delay'>,
  onRetryAttempt: ((nextAttempt: number, totalAttempts: number) => void) | undefined,
  operation: () => Promise<T>,
): Promise<T> => {
  const baseDelayMs = options.retryBaseDelayMs ?? FAL_UPLOAD_RETRY_BASE_DELAY_MS;
  const maxDelayMs = options.retryMaxDelayMs ?? FAL_UPLOAD_RETRY_MAX_DELAY_MS;
  const delayImpl = options.delay ?? workspaceDelay;
  const totalAttempts = Math.max(1, maxAttempts);
  let lastError: unknown;

  for (let attempt = 1; attempt <= totalAttempts; attempt += 1) {
    options.signal?.throwIfAborted();
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      options.signal?.throwIfAborted();
      if (attempt >= totalAttempts || !isRetryableFalUploadError(error)) {
        throw error;
      }
      onRetryAttempt?.(attempt + 1, totalAttempts);
      const waitMs = computeBackoffDelayMs(attempt - 1, baseDelayMs, maxDelayMs);
      if (waitMs > 0) {
        await delayImpl(waitMs, options.signal);
      }
    }
  }

  throw lastError;
};

const initiateUploadTarget = async (
  targetUrl: string,
  contentType: string,
  options: FalUploadTransferOptions,
  treatUnsupportedAsFallback: boolean,
): Promise<{ uploadUrl: string; fileUrl: string }> => {
  const proxyUrl = getFalProxyUrl();
  const fetchImpl = options.fetchImpl ?? workspaceFetch;
  const fileName = buildNeutralUploadFileName(contentType);
  const authHeaders = getSecureBackendAuthHeadersForUrl(proxyUrl);
  const timeoutMs = options.controlTimeoutMs ?? CONTROL_REQUEST_TIMEOUT_MS;

  return runControlRequest(
    fetchImpl,
    proxyUrl,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-fal-target-url': targetUrl,
        ...authHeaders,
      },
      body: JSON.stringify({
        content_type: contentType,
        file_name: fileName,
      }),
      signal: options.signal,
    },
    timeoutMs,
    async response => {
      if (!response.ok) {
        const detail = await parseResponseErrorDetail(response);
        if (treatUnsupportedAsFallback && MULTIPART_UNSUPPORTED_STATUSES.has(response.status)) {
          throw new FalMultipartUnsupportedError(response.status, detail);
        }
        throw new FalUploadHttpError(response.status, `HTTP ${response.status}: ${detail}`);
      }
      const payload = await response.json() as { upload_url?: unknown; file_url?: unknown };
      if (typeof payload.upload_url !== 'string' || typeof payload.file_url !== 'string') {
        throw new Error('Fal upload initiation returned an invalid response.');
      }
      return { uploadUrl: payload.upload_url, fileUrl: payload.file_url };
    },
  );
};

const extractPartEtag = async (response: Response): Promise<string | undefined> => {
  const headerEtag = response.headers.get('etag')?.trim();
  try {
    const text = (await response.text()).trim();
    if (text) {
      const parsed = JSON.parse(text) as { etag?: unknown };
      if (typeof parsed.etag === 'string' && parsed.etag.trim()) {
        return parsed.etag.trim();
      }
    }
  } catch {
  }
  return headerEtag || undefined;
};

const putBlob = async (
  url: string,
  body: Blob,
  headers: HeadersInit | undefined,
  options: FalUploadTransferOptions,
  onBodyProgress: (loaded: number, total: number) => void,
): Promise<Response> => {
  const stallTimeoutMs = options.stallTimeoutMs ?? DEFAULT_UPLOAD_STALL_TIMEOUT_MS;
  if (options.putBlobImpl) {
    return options.putBlobImpl(url, body, {
      headers,
      signal: options.signal,
      stallTimeoutMs,
      onProgress: onBodyProgress,
    });
  }
  if (!options.fetchImpl && isXhrUploadAvailable()) {
    return putBlobWithXhr(url, body, {
      headers,
      signal: options.signal,
      stallTimeoutMs,
      onProgress: onBodyProgress,
    });
  }
  const fetchImpl = options.fetchImpl ?? workspaceFetch;
  const response = await fetchImpl(url, {
    method: 'PUT',
    body,
    headers,
    signal: options.signal,
  });
  if (response.ok) {
    onBodyProgress(body.size, body.size);
  }
  return response;
};

const uploadBlobMultipart = async (
  blob: Blob,
  options: FalUploadTransferOptions,
): Promise<string> => {
  const contentType = blob.type || 'application/octet-stream';
  const chunkSize = Math.max(1, options.chunkSizeBytes ?? FAL_MULTIPART_CHUNK_SIZE_BYTES);
  const totalParts = Math.ceil(blob.size / chunkSize);
  const { uploadUrl, fileUrl } = await runWithRetry(
    FAL_MULTIPART_INITIATE_MAX_ATTEMPTS,
    options,
    (nextAttempt, totalAttempts) => options.onRetry?.(nextAttempt, totalAttempts),
    () => initiateUploadTarget(FAL_MULTIPART_INITIATE_TARGET_URL, contentType, options, true),
  );
  const parsedUrl = new URL(uploadUrl);
  const completedParts: Array<{ partNumber: number; etag: string }> = [];
  const fetchImpl = options.fetchImpl ?? workspaceFetch;
  const timeoutMs = options.controlTimeoutMs ?? CONTROL_REQUEST_TIMEOUT_MS;

  for (let index = 0; index < totalParts; index += 1) {
    const partNumber = index + 1;
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, blob.size);
    const chunk = blob.slice(start, end);
    const partUrl = `${parsedUrl.origin}${parsedUrl.pathname}/${partNumber}${parsedUrl.search}`;

    const partResult = await runWithRetry(
      options.multipartPartMaxAttempts ?? FAL_MULTIPART_PART_MAX_ATTEMPTS,
      options,
      (nextAttempt, totalAttempts) => options.onRetry?.(nextAttempt, totalAttempts, {
        loaded: start,
        total: blob.size,
        partNumber,
        totalParts,
      }),
      async () => {
        const response = await putBlob(partUrl, chunk, undefined, options, loaded => {
          const partLoaded = Math.min(end - start, Math.max(0, loaded));
          options.onProgress?.({
            loaded: start + partLoaded,
            total: blob.size,
            partNumber,
            totalParts,
          });
        });
        if (!response.ok) {
          const detail = await parseResponseErrorDetail(response);
          throw new FalUploadHttpError(response.status, `HTTP ${response.status}: ${detail}`);
        }
        const etag = await extractPartEtag(response);
        if (!etag) {
          throw new Error('Request timeout: Fal multipart chunk response carried no etag.');
        }
        return { partNumber, etag };
      },
    );

    completedParts.push(partResult);
    options.onProgress?.({
      loaded: end,
      total: blob.size,
      partNumber,
      totalParts,
    });
  }

  const completeUrl = `${parsedUrl.origin}${parsedUrl.pathname}/complete${parsedUrl.search}`;
  await runWithRetry(
    FAL_MULTIPART_COMPLETE_MAX_ATTEMPTS,
    options,
    (nextAttempt, totalAttempts) => options.onRetry?.(nextAttempt, totalAttempts, {
      loaded: blob.size,
      total: blob.size,
      partNumber: totalParts,
      totalParts,
    }),
    () => runControlRequest(
      fetchImpl,
      completeUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ parts: completedParts }),
        signal: options.signal,
      },
      timeoutMs,
      async response => {
        if (!response.ok) {
          const detail = await parseResponseErrorDetail(response);
          throw new FalUploadHttpError(response.status, `HTTP ${response.status}: ${detail}`);
        }
      },
    ),
  );

  return fileUrl;
};

const uploadBlobSingleShotDirect = async (
  blob: Blob,
  options: FalUploadTransferOptions,
): Promise<string> => {
  const contentType = blob.type || 'application/octet-stream';
  return runWithRetry(
    options.singleShotMaxAttempts ?? FAL_SINGLE_SHOT_MAX_ATTEMPTS,
    options,
    (nextAttempt, totalAttempts) => options.onRetry?.(nextAttempt, totalAttempts),
    async () => {
      const { uploadUrl, fileUrl } = await initiateUploadTarget(
        FAL_SINGLE_INITIATE_TARGET_URL,
        contentType,
        options,
        false,
      );
      const response = await putBlob(
        uploadUrl,
        blob,
        { 'Content-Type': contentType },
        options,
        (loaded, total) => options.onProgress?.({ loaded, total }),
      );
      if (!response.ok) {
        const detail = await parseResponseErrorDetail(response);
        throw new FalUploadHttpError(response.status, `HTTP ${response.status}: ${detail}`);
      }
      options.onProgress?.({ loaded: blob.size, total: blob.size });
      return fileUrl;
    },
  );
};

const uploadBlobSingleShot = async (
  blob: Blob,
  options: FalUploadTransferOptions,
): Promise<string> => {
  if (options.singleShotUploadImpl) {
    return runWithRetry(
      options.singleShotMaxAttempts ?? FAL_SINGLE_SHOT_MAX_ATTEMPTS,
      options,
      (nextAttempt, totalAttempts) => options.onRetry?.(nextAttempt, totalAttempts),
      () => options.singleShotUploadImpl!(blob),
    );
  }
  if (!options.fetchImpl && !options.putBlobImpl && isMockedStorageUpload()) {
    return runWithRetry(
      options.singleShotMaxAttempts ?? FAL_SINGLE_SHOT_MAX_ATTEMPTS,
      options,
      (nextAttempt, totalAttempts) => options.onRetry?.(nextAttempt, totalAttempts),
      () => fal.storage.upload(blob),
    );
  }
  return uploadBlobSingleShotDirect(blob, options);
};

export const uploadBlobWithFalTransfer = async (
  blob: Blob,
  options: FalUploadTransferOptions = {},
): Promise<string> => {
  options.signal?.throwIfAborted();
  ensureFalClientConfigured();

  const thresholdBytes = options.multipartThresholdBytes ?? FAL_MULTIPART_THRESHOLD_BYTES;
  const chunkSizeBytes = options.chunkSizeBytes ?? FAL_MULTIPART_CHUNK_SIZE_BYTES;
  if (hasRealMultipartBytes(blob, thresholdBytes, chunkSizeBytes)) {
    try {
      return await uploadBlobMultipart(blob, {
        ...options,
        multipartThresholdBytes: thresholdBytes,
        chunkSizeBytes,
      });
    } catch (error) {
      if (!(error instanceof FalMultipartUnsupportedError) || blob.size > FAL_SDK_MULTIPART_THRESHOLD_BYTES) {
        throw error;
      }
    }
  }

  return uploadBlobSingleShot(blob, options);
};
