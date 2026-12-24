import { cancelFluxBatch, getFluxBatch, getFluxBatchRow, readFluxBatchImage, type FluxBatchPage, type FluxBatchRow } from '../../services/fluxBatchService';
import type { CanvasAgentHost } from '../../services/canvasAgent/types';

export type BatchCardActions = {
  available: boolean;
  getBatch: (batchId: string) => Promise<FluxBatchPage>;
  getRow: (batchId: string, rowId: string) => Promise<FluxBatchRow>;
  readImage: (batchId: string, row: Pick<FluxBatchRow, 'id' | 'sourceRow'>) => Promise<File>;
  cancel: (batchId: string) => Promise<void>;
  place: (batchId: string, row: FluxBatchRow) => Promise<boolean>;
};

export const createBatchCardActions = (host: CanvasAgentHost): BatchCardActions => ({
  available: host.getBatchCapabilities().batches,
  getBatch: batchId => getFluxBatch(batchId, { limit: 1 }),
  getRow: getFluxBatchRow,
  readImage: readFluxBatchImage,
  cancel: cancelFluxBatch,
  place: (batchId, row) => host.placeBatchImage(batchId, { id: row.id, sourceRow: row.sourceRow, input: { prompt: row.input.prompt } }),
});
