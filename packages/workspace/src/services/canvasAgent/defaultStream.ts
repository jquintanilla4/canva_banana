import type { StreamFn } from '@earendil-works/pi-agent-core';
import { getSecureBackendApiBaseUrl, getSecureBackendAuthHeaders } from '../secureBackendService';
import { workspaceFetch } from '../workspaceSession';
import { createCanvasAgentStreamFn } from './proxyStream';

export const createDefaultCanvasAgentStreamFn = (): StreamFn => createCanvasAgentStreamFn({
  getBaseUrl: getSecureBackendApiBaseUrl,
  getHeaders: getSecureBackendAuthHeaders,
  fetchImpl: workspaceFetch,
});
