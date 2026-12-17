import type { StreamFn } from '@earendil-works/pi-agent-core';
import { getSecureBackendApiBaseUrl, getSecureBackendAuthHeaders } from '../secureBackendService';
import { workspaceFetch } from '../workspaceSession';
import { createCanvasAgentStreamFn } from './proxyStream';

export const createDefaultCanvasAgentStreamFn = (fetchImpl: typeof fetch = workspaceFetch): StreamFn => createCanvasAgentStreamFn({
  getBaseUrl: getSecureBackendApiBaseUrl,
  getHeaders: getSecureBackendAuthHeaders,
  fetchImpl,
});
