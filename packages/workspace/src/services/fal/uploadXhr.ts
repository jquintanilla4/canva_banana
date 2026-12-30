export const DEFAULT_UPLOAD_STALL_TIMEOUT_MS = 60_000;

export interface PutBlobWithProgressOptions {
  headers?: HeadersInit;
  signal?: AbortSignal;
  stallTimeoutMs?: number;
  onProgress?: (loaded: number, total: number) => void;
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

const createAbortError = (signal: AbortSignal): unknown =>
  signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');

const parseResponseHeaders = (rawHeaders: string): Headers => {
  const headers = new Headers();
  if (!rawHeaders) return headers;
  for (const line of rawHeaders.trim().split(/\r?\n/)) {
    const colonIndex = line.indexOf(':');
    if (colonIndex <= 0) continue;
    const name = line.slice(0, colonIndex).trim();
    const value = line.slice(colonIndex + 1).trim();
    if (name) {
      headers.append(name, value);
    }
  }
  return headers;
};

export const isXhrUploadAvailable = (): boolean =>
  typeof XMLHttpRequest === 'function';

export const putBlobWithXhr = (
  url: string,
  body: Blob,
  options: PutBlobWithProgressOptions = {},
): Promise<Response> => {
  const { headers, signal, stallTimeoutMs = DEFAULT_UPLOAD_STALL_TIMEOUT_MS, onProgress } = options;
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }

  return new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let stalled = false;
    let lastLoaded = -1;
    let stallTimer: ReturnType<typeof setTimeout> | undefined;

    const clearStallTimer = () => {
      if (stallTimer !== undefined) {
        clearTimeout(stallTimer);
        stallTimer = undefined;
      }
    };

    const cleanup = () => {
      clearStallTimer();
      signal?.removeEventListener('abort', onSignalAbort);
      xhr.onload = null;
      xhr.onerror = null;
      xhr.onabort = null;
      xhr.ontimeout = null;
      xhr.onreadystatechange = null;
      if (xhr.upload) {
        xhr.upload.onprogress = null;
      }
    };

    const settleResolve = (response: Response) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(response);
    };

    const settleReject = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const armStallTimer = () => {
      clearStallTimer();
      if (stallTimeoutMs <= 0 || settled) return;
      stallTimer = setTimeout(() => {
        stalled = true;
        try {
          xhr.abort();
        } catch {
        }
        settleReject(new Error('Request timeout: Fal upload stalled with no transfer progress.'));
      }, stallTimeoutMs);
    };

    const onSignalAbort = () => {
      try {
        xhr.abort();
      } catch {
      }
      settleReject(createAbortError(signal!));
    };

    signal?.addEventListener('abort', onSignalAbort, { once: true });

    try {
      xhr.open('PUT', url, true);
      if (headers) {
        const normalized = new Headers(headers);
        normalized.forEach((value, name) => {
          xhr.setRequestHeader(name, value);
        });
      }

      if (xhr.upload) {
        xhr.upload.onprogress = event => {
          if (settled) return;
          const total = event.lengthComputable && event.total > 0 ? event.total : body.size;
          const loaded = Math.min(total, event.loaded);
          if (loaded > lastLoaded) {
            lastLoaded = loaded;
            armStallTimer();
          }
          try {
            onProgress?.(loaded, total);
          } catch {
          }
        };
      }

      xhr.onreadystatechange = () => {
        if (settled) return;
        if (xhr.readyState === XMLHttpRequest.HEADERS_RECEIVED || xhr.readyState === XMLHttpRequest.LOADING) {
          armStallTimer();
        }
      };

      xhr.onload = () => {
        if (settled) return;
        if (xhr.status === 0) {
          settleReject(new TypeError('Failed to fetch'));
          return;
        }
        try {
          const responseHeaders = parseResponseHeaders(xhr.getAllResponseHeaders());
          const responseBody = NULL_BODY_STATUSES.has(xhr.status) ? null : xhr.responseText;
          settleResolve(new Response(responseBody, {
            status: xhr.status,
            statusText: xhr.statusText,
            headers: responseHeaders,
          }));
        } catch (error) {
          settleReject(error);
        }
      };

      xhr.onerror = () => {
        settleReject(new TypeError('Failed to fetch'));
      };

      xhr.ontimeout = () => {
        settleReject(new Error('Request timeout: Fal upload timed out.'));
      };

      xhr.onabort = () => {
        if (stalled) {
          settleReject(new Error('Request timeout: Fal upload stalled with no transfer progress.'));
          return;
        }
        if (signal?.aborted) {
          settleReject(createAbortError(signal));
          return;
        }
        settleReject(new TypeError('Failed to fetch'));
      };

      armStallTimer();
      xhr.send(body);
    } catch (error) {
      settleReject(error);
    }
  });
};
