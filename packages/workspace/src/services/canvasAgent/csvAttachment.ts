import type { CsvFile, CsvPreview } from '../fluxBatchCsv';

export type AttachedCsv = { name: string; file: CsvFile; preview: CsvPreview };

export const createCsvAttachmentStore = () => {
  let current: AttachedCsv | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next: AttachedCsv | null) => {
      if (current === next) return;
      const previous = current;
      current = next;
      void previous?.file.close?.();
      listeners.forEach(listener => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
};

export type CsvAttachmentStore = ReturnType<typeof createCsvAttachmentStore>;

export const MAX_DESCRIBED_COLUMNS = 40;
export const MAX_COLUMN_NAME_CHARS = 80;

export const clampColumnName = (name: string) => name.slice(0, MAX_COLUMN_NAME_CHARS);

export const describeCsv = (csv: AttachedCsv) => ({
  name: clampColumnName(csv.name),
  rowCount: csv.preview.rowCount,
  columnCount: csv.preview.columns.length,
  columns: csv.preview.columns.slice(0, MAX_DESCRIBED_COLUMNS).map((column, index) => ({ index, name: clampColumnName(column.name), count: column.count })),
});
