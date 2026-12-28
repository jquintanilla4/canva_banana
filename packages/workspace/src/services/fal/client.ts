import { getWorkspaceSignal, workspaceFetch } from '../workspaceSession';
import { fal } from '@fal-ai/client';
import { getFalProxyUrl, getSecureBackendAuthHeadersForUrl } from '../secureBackendService';

export const FAL_RETRYABLE_STATUS_CODES = [408, 429, 500, 502, 503, 504, 520, 522, 524] as const;

let configuredSignal: AbortSignal | undefined;
let configuredProxyUrl: string | null = null;

const combineSignals = (signals: ReadonlyArray<AbortSignal | null | undefined>): AbortSignal | undefined => {
  const active = signals.filter((candidate): candidate is AbortSignal => Boolean(candidate));
  if (active.length === 0) return undefined;
  if (active.length === 1) return active[0];
  return AbortSignal.any(active);
};

const secureBackendFetch: typeof fetch = (input, init) => {
  const requestUrl = typeof input === 'string' || input instanceof URL ? input.toString() : input.url;
  const authHeaders = getSecureBackendAuthHeadersForUrl(requestUrl);
  if (Object.keys(authHeaders).length === 0) {
    return workspaceFetch(input, init);
  }
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  for (const [name, value] of Object.entries(authHeaders)) {
    headers.set(name, value);
  }
  return workspaceFetch(input, { ...init, headers });
};

export const ensureFalClientConfigured = () => {
  const proxyUrl = getFalProxyUrl();
  const signal = getWorkspaceSignal();
  if (configuredProxyUrl !== proxyUrl || configuredSignal !== signal) {
    fal.config({
      credentials: undefined,
      fetch: (input, init) => {
        signal?.throwIfAborted();
        const requestSignal = init?.signal;
        return secureBackendFetch(input, { ...init, signal: combineSignals([signal, requestSignal]) });
      },
      proxyUrl,
      retry: {
        retryableStatusCodes: [...FAL_RETRYABLE_STATUS_CODES],
        maxRetries: 3,
        baseDelay: 1000,
        maxDelay: 15_000,
        enableJitter: true,
      },
      suppressLocalCredentialsWarning: true,
    });
    configuredSignal = signal;
    configuredProxyUrl = proxyUrl;
  }
};
