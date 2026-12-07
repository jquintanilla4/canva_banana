import React, { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { CancelIcon, PaperclipIcon } from '../Icons';
import { pickAgentCsv, previewFluxBatchCsv, type CsvFile } from '../../services/fluxBatchCsv';
import type { CsvAttachmentStore } from '../../services/canvasAgent/csvAttachment';

const isCsvFile = (file: File) => /\.csv$/i.test(file.name) || file.type === 'text/csv';

export const useCsvAttachment = (store: CsvAttachmentStore, canPick: boolean) => {
  const attached = useSyncExternalStore(store.subscribe, store.get);
  const [status, setStatus] = useState<'idle' | 'reading' | 'invalid' | 'one_file'>('idle');
  const attach = useCallback(async (file: CsvFile) => {
    setStatus('reading');
    try {
      const preview = await previewFluxBatchCsv(file);
      if (!preview.columns.some(column => column.count > 0)) throw new Error('empty');
      store.set({ name: file.name, file, preview });
      setStatus('idle');
    } catch {
      await file.close?.();
      setStatus('invalid');
    }
  }, [store]);
  const attachFiles = useCallback((files: readonly File[]) => {
    const csvFiles = files.filter(isCsvFile);
    if (csvFiles.length !== 1 || files.length !== 1) {
      setStatus(csvFiles.length > 1 || files.length > 1 ? 'one_file' : 'invalid');
      return;
    }
    void attach(csvFiles[0]);
  }, [attach]);
  const pick = useCallback(async () => {
    const file = await pickAgentCsv();
    if (file) await attach(file);
  }, [attach]);
  return { attached, status, attachFiles, pick: canPick ? pick : null, remove: () => store.set(null) };
};

export type CsvAttachmentState = ReturnType<typeof useCsvAttachment>;

export const CsvAttachButton: React.FC<{ csv: CsvAttachmentState; disabled?: boolean }> = ({ csv, disabled }) => {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => (csv.pick ? void csv.pick() : inputRef.current?.click())}
        disabled={disabled || csv.status === 'reading'}
        aria-label={t('agent.csv.attach')}
        title={t('agent.csv.attach')}
        className="absolute bottom-2.5 right-12 flex h-8 w-8 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-white/10 hover:text-gray-100 disabled:opacity-40"
      >
        <PaperclipIcon className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        data-testid="chat-csv-input"
        onChange={event => {
          csv.attachFiles(Array.from(event.target.files ?? []));
          event.target.value = '';
        }}
      />
    </>
  );
};

export const CsvChip: React.FC<{ csv: CsvAttachmentState }> = ({ csv }) => {
  const { t } = useLocale();
  const message = csv.status === 'reading' ? t('batch.reading')
    : csv.status === 'invalid' ? t('batch.csvInvalid')
      : csv.status === 'one_file' ? t('batch.dropOneCsv') : null;
  if (!csv.attached && !message) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
      {csv.attached && (
        <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md border border-cyan-200/20 bg-cyan-200/[0.06] py-1 pl-2 pr-1 text-cyan-50">
          <PaperclipIcon className="h-3 w-3 shrink-0 text-cyan-200/70" aria-hidden="true" />
          <span className="truncate">{t('agent.csv.chip', { name: csv.attached.name, count: csv.attached.preview.rowCount })}</span>
          <button type="button" onClick={csv.remove} aria-label={t('batch.remove')} title={t('batch.remove')} className="rounded p-1 text-cyan-100/70 hover:bg-white/10 hover:text-white">
            <CancelIcon className="h-2.5 w-2.5" aria-hidden="true" />
          </button>
        </span>
      )}
      {message && <span role="status" className={csv.status === 'reading' ? 'text-gray-400' : 'text-amber-200'}>{message}</span>}
    </div>
  );
};
