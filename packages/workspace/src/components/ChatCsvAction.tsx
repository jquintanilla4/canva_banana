import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../localization/LocaleProvider';
import { buildFluxBatchUpload, type CsvFile, type CsvPreview } from '../services/fluxBatchCsv';
import {
  cancelFluxBatch, readFluxBatchImage, retryFluxBatchRow, submitFluxBatch,
  type CanvasBatchAction, type FluxBatchResultRow,
} from '../services/fluxBatchService';
import { resolveFlux3ImageRunSettings } from '../services/flux3ImageRunSettings';

export type ChatCsvAttachment = { file: CsvFile; preview: CsvPreview };
export type ChatCsvProposal = { id: string; conversationId: string; action: CanvasBatchAction; attachment: ChatCsvAttachment | null };

const button = 'rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-white/10 disabled:opacity-50';

export function ChatCsvAction({ proposal, onDismiss, onDone, onPlace, onWorkingChange }: {
  proposal: ChatCsvProposal;
  onDismiss: () => void;
  onDone: (message: string) => void;
  onPlace: (id: string, row: FluxBatchResultRow) => Promise<boolean>;
  onWorkingChange: (working: boolean) => void;
}) {
  const { t } = useLocale();
  const [error, setError] = useState(false);
  const [working, setWorking] = useState(false);
  const active = useRef<AbortController | null>(null);
  const { action, attachment } = proposal;
  const column = action.kind === 'start' ? attachment?.preview.columns[action.column] : null;
  useEffect(() => () => active.current?.abort(), []);

  const run = async (execute: (signal: AbortSignal) => Promise<string>) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    onWorkingChange(true);
    setWorking(true);
    setError(false);
    try {
      const message = await execute(controller.signal);
      if (!controller.signal.aborted) onDone(message);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      active.current = null;
      onWorkingChange(false);
      if (!controller.signal.aborted) setWorking(false);
    }
  };

  const confirm = async (signal: AbortSignal): Promise<string> => {
    switch (action.kind) {
      case 'start': {
        if (!attachment || !column?.count) throw new Error('The CSV attachment is missing');
        const settings = resolveFlux3ImageRunSettings({
          kind: 'text_to_image', flux3ImageAspectRatio: action.aspectRatio, flux3ImageResolution: action.resolution,
        });
        const file = await buildFluxBatchUpload(attachment.file, action.column, settings, signal);
        const id = await submitFluxBatch(proposal.id, file, signal);
        return t('batch.started', { id, count: column.count });
      }
      case 'cancel':
        await cancelFluxBatch(action.batchId);
        return t('batch.cancelRequested');
      case 'retry':
        await retryFluxBatchRow(action.batchId, action.row);
        return t('batch.retryRequested', { count: action.row.sourceRow });
      case 'result':
        return await onPlace(action.batchId, action.row) ? t('batch.added') : t('batch.canvasChanged');
    }
  };

  const download = async () => {
    if (action.kind !== 'result') return '';
    const file = await readFluxBatchImage(action.batchId, action.row);
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return t('batch.downloaded');
  };

  if (action.kind === 'start' && !column?.count) return null;
  return (
    <div className="mb-2 space-y-2 rounded-md border border-white/10 p-2.5 text-xs text-gray-300">
      {action.kind === 'start' && column && attachment && (
        <>
          <p className="break-words font-medium text-gray-100">{attachment.file.name} · {column.name || t('batch.column', { count: action.column + 1 })}</p>
          <p>FLUX 3.1 · {action.aspectRatio === 'auto' ? t('batch.auto') : action.aspectRatio} · {action.resolution.toUpperCase()}</p>
          {column.count < attachment.preview.rowCount && <p className="text-amber-200">{t('batch.skipped', { count: attachment.preview.rowCount - column.count, rows: column.missing.join(', ') })}</p>}
        </>
      )}
      {(action.kind === 'retry' || action.kind === 'result') && <p>{t('batch.row', { count: action.row.sourceRow })}</p>}
      {action.kind === 'retry' && action.row.status === 'needs_review' && <p className="text-amber-200">{t('batch.unknownWarning')}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={working} onClick={() => void run(confirm)}>
          {action.kind === 'start' ? t('batch.generate', { count: column?.count ?? 0 })
            : action.kind === 'cancel' ? t('batch.cancel')
              : action.kind === 'retry' ? t(action.row.status === 'needs_review' ? 'batch.retryAnyway' : 'common.retry')
                : t('batch.add')}
        </button>
        {action.kind === 'result' && <button type="button" className={button} disabled={working} onClick={() => void run(download)}>{t('common.download')}</button>}
        <button type="button" className={button} disabled={working} onClick={onDismiss}>{t('batch.dismiss')}</button>
      </div>
      {error && <p role="alert" className="text-red-300">{t('batch.actionFailed')}</p>}
    </div>
  );
}
