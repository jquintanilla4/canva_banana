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

export const describeCsv = (csv: AttachedCsv) => ({
  name: csv.name,
  rowCount: csv.preview.rowCount,
  columns: csv.preview.columns.map((column, index) => ({ index, name: column.name, count: column.count })),
});
