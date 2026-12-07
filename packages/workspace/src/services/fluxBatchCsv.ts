import { serializeFlux3ImageInput } from './fal/flux3Image';
import type { Flux3ImageRunSettings } from './flux3ImageRunSettings';
import { createDesktopSnapshotSource } from './desktopSnapshotSource';
import { getDesktopBridge } from './runtimeConfig';

type ColumnPreview = {
  name: string;
  count: number;
  examples: { row: number; prompt: string }[];
  missing: number[];
};

export type CsvPreview = { columns: ColumnPreview[]; rowCount: number };
export type CsvFile = Pick<File, 'name' | 'stream'> & { close?: () => Promise<void> };

export const pickAgentCsv = async (): Promise<CsvFile | null> => {
  const bridge = getDesktopBridge();
  const selected = await bridge?.canvasAgent?.openCsv?.();
  if (selected?.canceled !== false) return null;
  const source = createDesktopSnapshotSource(selected, bridge?.fileMenu);
  return {
    name: selected.fileName,
    stream: () => {
      let offset = 0;
      return new ReadableStream<Uint8Array<ArrayBuffer>>({
        async pull(controller) {
          const length = Math.min(256 * 1024, selected.size - offset);
          if (length === 0) {
            controller.close();
            return;
          }
          const bytes = await source.readRange(offset, length);
          offset += bytes.byteLength;
          controller.enqueue(new Uint8Array(bytes));
        },
      });
    },
    close: source.close,
  };
};

const readRows = async (file: Pick<Blob, 'stream'>, visit: (record: string[], row: number) => void, signal?: AbortSignal) => {
  const { parse } = await import('csv-parse/browser/esm');
  signal?.throwIfAborted();
  const reader = file.stream().getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let row = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      const parser = parse({
        bom: true,
        relax_column_count: true,
        on_record: (record: string[]) => {
          row += 1;
          if (record.some(cell => cell.trim())) visit(record, row);
          return null;
        },
      });
      const onAbort = () => parser.destroy(new DOMException('Import stopped.', 'AbortError'));
      signal?.addEventListener('abort', onAbort, { once: true });
      parser.on('error', (error) => {
        signal?.removeEventListener('abort', onAbort);
        reject(error);
      });
      parser.on('end', () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      });
      parser.resume();
      const feed = async () => {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          signal?.throwIfAborted();
          await new Promise<void>((next, fail) => {
            parser.write(decoder.decode(chunk.value, { stream: true }), error => error ? fail(error) : next());
          });
        }
        parser.end(decoder.decode());
      };
      void feed().catch((error: unknown) => {
        parser.destroy(error instanceof Error ? error : new Error(String(error)));
      });
    });
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
};

export const previewFluxBatchCsv = async (file: Pick<Blob, 'stream'>, signal?: AbortSignal): Promise<CsvPreview> => {
  const columns: ColumnPreview[] = [];
  let rowCount = 0;
  await readRows(file, (record, row) => {
    if (!columns.length) {
      columns.push(...record.map(name => ({ name: name.trim(), count: 0, examples: [], missing: [] })));
      return;
    }
    rowCount += 1;
    columns.forEach((column, index) => {
      const prompt = record[index]?.trim();
      if (prompt) {
        column.count += 1;
        if (column.examples.length < 5) column.examples.push({ row, prompt });
      } else if (column.missing.length < 5) {
        column.missing.push(row);
      }
    });
  }, signal);
  return { columns, rowCount };
};

export const buildFluxBatchUpload = async (
  file: Pick<Blob, 'stream'>, column: number, settings: Flux3ImageRunSettings<'text_to_image'>, signal?: AbortSignal,
) => {
  const records: string[] = [];
  let headerRead = false;
  await readRows(file, (record, sourceRow) => {
    if (!headerRead) {
      headerRead = true;
      return;
    }
    const prompt = record[column]?.trim();
    if (prompt) {
      const input = serializeFlux3ImageInput(prompt, settings);
      records.push(`${JSON.stringify({ sourceRow, input })}\n`);
    }
  }, signal);
  return new Blob(records, { type: 'application/x-ndjson' });
};
