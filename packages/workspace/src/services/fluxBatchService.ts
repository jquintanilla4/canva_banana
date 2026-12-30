import { getSecureBackendApiBaseUrl, getSecureBackendAuthHeadersForUrl } from './secureBackendService';
import { workspaceFetch } from './workspaceSession';

export type FluxBatchResultRow = {
  id: string;
  sourceRow: number;
  input: { prompt: string };
};
export type FluxBatchRowStatus = 'queued' | 'submitting' | 'submitted' | 'needs_review' | 'failed' | 'ready' | 'cancelled';

export type FluxBatchRow = {
  id: string;
  batchId: string;
  sourceRow: number;
  input: { prompt: string };
  status: FluxBatchRowStatus;
  attemptId: string | null;
  error: unknown;
};

export type FluxBatchSummary = {
  id: string;
  createdAt: number;
  updatedAt: number;
  cancelRequested: boolean;
  total: number;
  counts: Partial<Record<FluxBatchRowStatus, number>>;
};

export type FluxBatchPage = FluxBatchSummary & { offset: number; limit: number; rows: FluxBatchRow[] };

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';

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

export const retryFluxBatchRow = async (id: string, row: Pick<FluxBatchRow, 'id' | 'attemptId' | 'status'>) => {
  await request(`${rowPath(id, row.id)}/retry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedAttemptId: row.attemptId, acceptUnconfirmed: row.status === 'needs_review' }),
  });
};

const pageQuery = ({ offset, limit }: { offset?: number; limit?: number }) => {
  const params = new URLSearchParams();
  if (offset !== undefined) params.set('offset', String(offset));
  if (limit !== undefined) params.set('limit', String(limit));
  const query = params.toString();
  return query ? `?${query}` : '';
};

export const listFluxBatches = async (page: { offset?: number; limit?: number } = {}): Promise<FluxBatchSummary[]> => {
  const value: unknown = await (await request(pageQuery(page))).json();
  return Array.isArray(value) ? value.filter(isRecord) as FluxBatchSummary[] : [];
};

export const getFluxBatch = async (id: string, page: { offset?: number; limit?: number } = {}): Promise<FluxBatchPage> => (
  await (await request(`${batchPath(id)}${pageQuery(page)}`)).json()
) as FluxBatchPage;

export const getFluxBatchRow = async (batchId: string, rowId: string): Promise<FluxBatchRow> => (
  await (await request(rowPath(batchId, rowId))).json()
) as FluxBatchRow;

export const readFluxBatchImage = async (id: string, row: Pick<FluxBatchResultRow, 'id' | 'sourceRow'>) => {
  const response = await request(`${rowPath(id, row.id)}/image`);
  return new File([await response.blob()], `FLUX-${id}-row-${row.sourceRow}.png`, { type: 'image/png' });
};
