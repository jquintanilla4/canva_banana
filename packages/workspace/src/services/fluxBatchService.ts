import { getSecureBackendApiBaseUrl, getSecureBackendAuthHeadersForUrl } from './secureBackendService';
import { isFlux3ImageAspectRatio, isFlux3ImageResolution } from './flux3ImageConfig';
import { workspaceFetch } from './workspaceSession';
import type { Flux3ImageAspectRatio, Flux3ImageResolution } from '../types';

export type FluxBatchResultRow = {
  id: string;
  sourceRow: number;
  input: { prompt: string };
};
export type FluxBatchRetryRow = {
  id: string;
  sourceRow: number;
  attemptId: string;
  status: 'needs_review' | 'failed';
};
export type CanvasBatchAction =
  | { kind: 'start'; column: number; aspectRatio: Flux3ImageAspectRatio; resolution: Flux3ImageResolution }
  | { kind: 'cancel'; batchId: string }
  | { kind: 'retry'; batchId: string; row: FluxBatchRetryRow }
  | { kind: 'result'; batchId: string; row: FluxBatchResultRow };

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';

export const isCanvasCsvPickerRequest = (value: unknown): boolean => isRecord(value) && value.kind === 'pickCsv';

export const parseCanvasBatchAction = (unknownAction: unknown): CanvasBatchAction | null => {
  if (!isRecord(unknownAction)) return null;
  const { kind, batchId, row, column, aspectRatio, resolution } = unknownAction;
  if (kind === 'start' && typeof column === 'number' && Number.isSafeInteger(column) && column >= 0
    && isFlux3ImageAspectRatio(aspectRatio) && isFlux3ImageResolution(resolution)) {
    return { kind, column, aspectRatio, resolution };
  }
  if (typeof batchId !== 'string') return null;
  if (kind === 'cancel') return { kind, batchId };
  if (!isRecord(row) || typeof row.id !== 'string' || typeof row.sourceRow !== 'number' || !Number.isSafeInteger(row.sourceRow) || row.sourceRow < 1) return null;
  const info = { id: row.id, sourceRow: row.sourceRow };
  if (kind === 'result' && isRecord(row.input) && typeof row.input.prompt === 'string') {
    return { kind, batchId, row: { ...info, input: { prompt: row.input.prompt } } };
  }
  if (kind === 'retry' && typeof row.attemptId === 'string' && (row.status === 'needs_review' || row.status === 'failed')) {
    return { kind, batchId, row: { ...info, attemptId: row.attemptId, status: row.status } };
  }
  return null;
};

const request = async (path: string, init?: RequestInit) => {
  const url = `${getSecureBackendApiBaseUrl()}/api/flux-image-batches${path}`;
  const headers = new Headers(init?.headers);
  for (const [key, value] of Object.entries(getSecureBackendAuthHeadersForUrl(url))) headers.set(key, value);
  const response = await workspaceFetch(url, { ...init, headers });
  if (!response.ok) throw new Error(`Batch request failed with HTTP ${response.status}`);
  return response;
};

const batchPath = (id: string) => `/${encodeURIComponent(id)}`;
const rowPath = (batchId: string, rowId: string) => `${batchPath(batchId)}/rows/${encodeURIComponent(rowId)}`;

export const submitFluxBatch = async (requestId: string, body: Blob, signal?: AbortSignal) => {
  const response = await request(`?requestId=${encodeURIComponent(requestId)}`, { method: 'POST', body, signal });
  const value: unknown = await response.json();
  if (!isRecord(value) || typeof value.id !== 'string') throw new Error('Invalid batch response');
  return value.id;
};

export const cancelFluxBatch = async (id: string) => {
  await request(`${batchPath(id)}/cancel`, { method: 'POST' });
};

export const retryFluxBatchRow = async (id: string, row: FluxBatchRetryRow) => {
  await request(`${rowPath(id, row.id)}/retry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedAttemptId: row.attemptId, acceptUnconfirmed: row.status === 'needs_review' }),
  });
};

export const readFluxBatchImage = async (id: string, row: FluxBatchResultRow) => {
  const response = await request(`${rowPath(id, row.id)}/image`);
  return new File([await response.blob()], `FLUX-${id}-row-${row.sourceRow}.png`, { type: 'image/png' });
};
