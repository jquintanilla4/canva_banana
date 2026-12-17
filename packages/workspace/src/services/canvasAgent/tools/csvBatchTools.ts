import { Type } from '@earendil-works/pi-ai';
import { buildFluxBatchUpload, pickAgentCsv, previewFluxBatchCsv } from '../../fluxBatchCsv';
import {
  FLUX3_IMAGE_ASPECT_RATIO_OPTIONS, FLUX3_IMAGE_RESOLUTION_OPTIONS, isFlux3ImageAspectRatio, isFlux3ImageResolution,
} from '../../flux3ImageConfig';
import { resolveFlux3ImageRunSettings } from '../../flux3ImageRunSettings';
import {
  cancelFluxBatch, getFluxBatch, getFluxBatchRow, listFluxBatches, retryFluxBatchRow, submitFluxBatch,
} from '../../fluxBatchService';
import { clampColumnName, describeCsv, type AttachedCsv } from '../csvAttachment';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool, type AgentToolContext } from './defineTool';

const PREVIEW_CELL_CHARS = 200;
const MAX_PREVIEW_ROWS = 3;
const BATCH_PAGE = 50;
const BATCH_MODEL_LABEL = 'FLUX 3.1';
const idParameter = Type.String({ maxLength: 128 });

const requireBatches = (host: CanvasAgentHost) => {
  if (!host.getBatchCapabilities().batches) {
    throw new AgentToolError('unavailable', 'CSV batches run only in the desktop app.');
  }
};

const requireCsv = ({ csv }: AgentToolContext): AttachedCsv => {
  const attached = csv.get();
  if (!attached) throw new AgentToolError('no_csv', 'No CSV is attached. Ask the user to attach one, or call open_csv_file in the desktop app.');
  return attached;
};

const resolveColumn = (attached: AttachedCsv, column: string | number) => {
  const columns = attached.preview.columns;
  const wanted = typeof column === 'string' ? column.trim().toLowerCase() : '';
  const index = typeof column === 'number' ? column : columns.findIndex(candidate => {
    const name = candidate.name.trim().toLowerCase();
    return name === wanted || clampColumnName(name) === wanted;
  });
  const found = columns[index];
  if (!found) throw new AgentToolError('unknown_column', 'That column is not in the CSV. Call inspect_csv for the column list.');
  return { index, ...found, name: clampColumnName(found.name) };
};

const columnParameter = Type.Union([Type.Integer({ minimum: 0, maximum: 500 }), Type.String({ minLength: 1, maxLength: 200 })]);

export const openCsvFileTool = defineTool({
  name: 'open_csv_file',
  toolClass: 'free',
  description: 'Ask the user to pick a CSV file in the desktop app and attach it to this chat. Returns its columns and how many rows have text in each.',
  parameters: Type.Object({}),
  run: async (_args, { host, csv, signal }) => {
    if (!host.getBatchCapabilities().pickCsv) throw new AgentToolError('unavailable', 'Picking files works only in the desktop app. Ask the user to attach a CSV to the chat instead.');
    const file = await pickAgentCsv();
    if (!file) return { result: { canceled: true } };
    try {
      const preview = await previewFluxBatchCsv(file, signal);
      const attached = { name: file.name, file, preview };
      csv.set(attached);
      return { result: describeCsv(attached) };
    } catch (error) {
      await file.close?.();
      throw error;
    }
  },
});

export const inspectCsvTool = defineTool({
  name: 'inspect_csv',
  toolClass: 'read',
  description: 'Describe the CSV attached to this chat: file name, row count, and each column with how many rows have text.',
  parameters: Type.Object({}),
  run: (_args, context) => ({ result: describeCsv(requireCsv(context)) }),
});

export const previewCsvRowsTool = defineTool({
  name: 'preview_csv_rows',
  toolClass: 'read',
  description: 'Read up to three cells from one column of the attached CSV, to check what the prompts look like. Pass the column name or index.',
  parameters: Type.Object({
    column: columnParameter,
    count: Type.Optional(Type.Integer({ minimum: 1, maximum: MAX_PREVIEW_ROWS })),
  }),
  run: ({ column, count = MAX_PREVIEW_ROWS }, context) => {
    const found = resolveColumn(requireCsv(context), column);
    return {
      result: {
        column: found.name,
        rows: found.examples.slice(0, count).map(example => ({ row: example.row, text: example.prompt.slice(0, PREVIEW_CELL_CHARS) })),
        ...(found.missing.length ? { emptyRows: found.missing } : {}),
      },
    };
  },
});

export const startCsvBatchTool = defineTool({
  name: 'start_csv_batch',
  toolClass: 'paid',
  description: 'Generate one FLUX 3.1 image for every row of a CSV column, using each cell as the prompt. Runs in the background on the desktop app and survives restarts. The user approves the cost first.',
  parameters: Type.Object({
    column: columnParameter,
    aspectRatio: Type.Optional(Type.String({ enum: FLUX3_IMAGE_ASPECT_RATIO_OPTIONS.map(option => option.value) })),
    resolution: Type.Optional(Type.String({ enum: FLUX3_IMAGE_RESOLUTION_OPTIONS.map(option => option.value) })),
  }),
  run: async ({ column, aspectRatio, resolution }, context) => {
    const { host, signal, requestApproval } = context;
    requireBatches(host);
    const attached = requireCsv(context);
    const found = resolveColumn(attached, column);
    if (found.count === 0) throw new AgentToolError('empty_column', 'That column has no text to use as prompts.');
    if (aspectRatio !== undefined && !isFlux3ImageAspectRatio(aspectRatio)) throw new AgentToolError('invalid_setting', 'Unknown aspect ratio.');
    if (resolution !== undefined && !isFlux3ImageResolution(resolution)) throw new AgentToolError('invalid_setting', 'Unknown resolution.');
    const settings = resolveFlux3ImageRunSettings({
      kind: 'text_to_image',
      ...(aspectRatio ? { flux3ImageAspectRatio: aspectRatio } : {}),
      ...(resolution ? { flux3ImageResolution: resolution } : {}),
    });
    const decision = await requestApproval({
      tool: 'start_csv_batch',
      toolClass: 'paid',
      modelLabel: BATCH_MODEL_LABEL,
      mode: 'image',
      inputIds: [],
      outputCount: found.count,
      details: [],
      batch: { fileName: attached.name, column: found.name, rows: found.count, aspectRatio: settings.aspectRatio, resolution: settings.resolution },
    });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') return { result: { denied: true, message: 'The user declined this batch. Do not retry unless they ask again.' }, denied: true };
    if (context.csv.get() !== attached) throw new AgentToolError('inputs_changed', 'The attached CSV changed while waiting for approval. Prepare the batch again.');
    const upload = await buildFluxBatchUpload(attached.file, found.index, settings, signal);
    const batchId = await submitFluxBatch(crypto.randomUUID(), upload, signal);
    return {
      result: { batchId, total: found.count, message: 'The batch runs in the background. Use inspect_csv_batch to check progress.' },
      card: { kind: 'batch', batchId, total: found.count },
    };
  },
});

export const listCsvBatchesTool = defineTool({
  name: 'list_csv_batches',
  toolClass: 'read',
  description: 'List recent CSV batches with their row counts by status.',
  parameters: Type.Object({}),
  run: async (_args, { host }) => {
    requireBatches(host);
    const batches = await listFluxBatches({ limit: 10 });
    return { result: { batches: batches.map(batch => ({ batchId: batch.id, total: batch.total, counts: batch.counts, cancelRequested: batch.cancelRequested })) } };
  },
});

export const inspectCsvBatchTool = defineTool({
  name: 'inspect_csv_batch',
  toolClass: 'read',
  description: 'Show a CSV batch: counts by status and a page of rows with their row ids, CSV row numbers, and status.',
  parameters: Type.Object({
    batchId: idParameter,
    offset: Type.Optional(Type.Integer({ minimum: 0 })),
  }),
  run: async ({ batchId, offset = 0 }, { host }) => {
    requireBatches(host);
    const batch = await getFluxBatch(batchId, { offset, limit: BATCH_PAGE });
    const nextOffset = offset + batch.rows.length < batch.total ? offset + batch.rows.length : null;
    return {
      result: {
        batchId: batch.id,
        total: batch.total,
        counts: batch.counts,
        cancelRequested: batch.cancelRequested,
        rows: batch.rows.map(row => ({ rowId: row.id, sourceRow: row.sourceRow, status: row.status })),
        nextOffset,
      },
    };
  },
});

export const cancelCsvBatchTool = defineTool({
  name: 'cancel_csv_batch',
  toolClass: 'destructive',
  description: 'Stop a CSV batch. Rows already generated stay available. The user always confirms first.',
  parameters: Type.Object({ batchId: idParameter }),
  run: async ({ batchId }, { host, signal, requestApproval }) => {
    requireBatches(host);
    const batch = await getFluxBatch(batchId, { limit: 1 });
    const decision = await requestApproval({
      tool: 'cancel_csv_batch',
      toolClass: 'destructive',
      modelLabel: BATCH_MODEL_LABEL,
      inputIds: [],
      outputCount: batch.total,
      details: [],
    });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') return { result: { denied: true, message: 'The user kept the batch running.' }, denied: true };
    await cancelFluxBatch(batchId);
    return { result: { cancelRequested: true } };
  },
});

export const retryCsvRowTool = defineTool({
  name: 'retry_csv_row',
  toolClass: 'paid',
  description: 'Run one failed or needs-review CSV batch row again. A needs-review row may already have been charged once, so the card warns the user. The user approves the cost first.',
  parameters: Type.Object({ batchId: idParameter, rowId: idParameter }),
  run: async ({ batchId, rowId }, { host, signal, requestApproval }) => {
    requireBatches(host);
    const row = await getFluxBatchRow(batchId, rowId);
    if (row.status !== 'failed' && row.status !== 'needs_review') {
      throw new AgentToolError('not_retryable', 'Only failed or needs-review rows can be retried.', { status: row.status });
    }
    const decision = await requestApproval({
      tool: 'retry_csv_row',
      toolClass: 'paid',
      modelLabel: BATCH_MODEL_LABEL,
      mode: 'image',
      prompt: row.input.prompt,
      inputIds: [],
      outputCount: 1,
      details: [],
      ...(row.status === 'needs_review' ? { warning: 'may_be_charged_twice' as const } : {}),
    });
    if (signal?.aborted) throw new AgentToolError('aborted', 'The turn was stopped.');
    if (decision !== 'approved') return { result: { denied: true, message: 'The user declined this retry.' }, denied: true };
    const current = await getFluxBatchRow(batchId, rowId);
    if (current.status !== row.status || current.attemptId !== row.attemptId) {
      throw new AgentToolError('inputs_changed', 'The row changed while waiting for approval. Check it again before retrying.', { status: current.status });
    }
    await retryFluxBatchRow(batchId, row);
    return { result: { queued: true, sourceRow: row.sourceRow } };
  },
});

export const showCsvResultTool = defineTool({
  name: 'show_csv_result',
  toolClass: 'free',
  description: 'Show a finished CSV batch row in the chat with buttons to add it to the canvas or download it.',
  parameters: Type.Object({ batchId: idParameter, rowId: idParameter }),
  run: async ({ batchId, rowId }, { host }) => {
    requireBatches(host);
    const row = await getFluxBatchRow(batchId, rowId);
    if (row.status !== 'ready') throw new AgentToolError('not_ready', 'That row has no image yet.', { status: row.status });
    return {
      result: { shown: true, sourceRow: row.sourceRow },
      card: { kind: 'batchRow', batchId, rowId, sourceRow: row.sourceRow },
    };
  },
});

export const csvBatchTools = [
  openCsvFileTool, inspectCsvTool, previewCsvRowsTool, startCsvBatchTool, listCsvBatchesTool,
  inspectCsvBatchTool, cancelCsvBatchTool, retryCsvRowTool, showCsvResultTool,
];
