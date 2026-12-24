import { useEffect, useRef, useState } from 'react';
import { LuCheck, LuLayers, LuRefreshCw, LuShieldCheck } from 'react-icons/lu';
import { StoragePanel } from './StoragePanel';
import type { MessageKey } from '../../../localization/index.mjs';
import { useLocale } from '../localization/LocaleProvider';
import { manageStorage, type StorageAction, type StorageCategory, type StorageReport } from '../services/storage';
import { formatBytes } from '../utils/formatBytes';

const categories: { id: StorageCategory; label: MessageKey; color: string; safe: boolean }[] = [
  { id: 'code', label: 'storage.code', color: '#65e2ef', safe: true },
  { id: 'http', label: 'storage.http', color: '#65aaff', safe: true },
  { id: 'gpu', label: 'storage.gpu', color: '#aa92ff', safe: true },
  { id: 'backups', label: 'storage.backups', color: '#efc16f', safe: false },
  { id: 'temporary', label: 'storage.temporary', color: '#56d6be', safe: true },
  { id: 'other', label: 'storage.other', color: '#8a99b1', safe: false },
];

interface DiskUsageProps {
  report: StorageReport;
  busy: boolean;
  run: (action: StorageAction) => void;
  openBackups: () => void;
}

function DiskUsage({ report, busy, run, openBackups }: DiskUsageProps) {
  const { locale, t } = useLocale();
  const { diskBytes, totalBytes, cacheBytes } = report;
  const rows = categories.filter(({ id }) => id in diskBytes);
  const partial = rows.some(({ id }) => diskBytes[id] == null);
  const web = report.platform === 'web';
  const safeLabel = <span className="storage-safe"><LuCheck aria-hidden="true" size={14} />{t('storage.yes')}</span>;

  return (
    <>
      <div className="storage-total">
        <span>{t(partial ? 'storage.measured' : 'storage.total')}</span>
        <strong>{formatBytes(totalBytes, locale)}</strong>
      </div>
      <div aria-hidden="true" className="storage-bar">
        {rows.map(({ id, color }) => {
          const bytes = diskBytes[id];
          return bytes ? <span key={id} style={{ width: `${100 * bytes / totalBytes}%`, backgroundColor: color }} /> : null;
        })}
      </div>
      <table className="storage-table">
        <thead>
          <tr>
            <th scope="col">{t('storage.data')}</th>
            <th scope="col">{t('common.size')}</th>
            <th scope="col">{t('storage.safe')}</th>
            <th scope="col"><span className="sr-only">{t('storage.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          <tr className="storage-cache">
            <th scope="row"><span><LuLayers aria-hidden="true" size={16} />{t(web ? 'storage.preview' : 'storage.cache')}</span></th>
            <td>{formatBytes(cacheBytes, locale)}</td>
            <td>{safeLabel}</td>
            <td>
              <button type="button" disabled={busy || !cacheBytes} onClick={() => run('clear_cache')} aria-label={t('storage.clear')}>
                {t('common.clear')}
              </button>
            </td>
          </tr>
          {rows.map(({ id, label, color, safe }) => {
            const bytes = diskBytes[id];
            const cachePart = id === 'code' || id === 'http' || id === 'gpu';
            return (
              <tr key={id} className={cachePart ? 'storage-cache-part' : undefined}>
                <th scope="row">
                  <span><i aria-hidden="true" style={{ backgroundColor: color }} />{t(label)}</span>
                </th>
                <td>{bytes == null ? '—' : formatBytes(bytes, locale)}</td>
                <td>{bytes == null ? '—' : safe ? safeLabel : t('storage.keep')}</td>
                <td>
                  {id === 'backups' && (
                    <button type="button" disabled={busy} onClick={openBackups} aria-label={t('storage.manage')}>
                      {t('storage.manageShort')}
                    </button>
                  )}
                  {id === 'temporary' && (
                    <button type="button" disabled={busy || !bytes} onClick={() => run('clean_temporary')}>{t('storage.clean')}</button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

interface StorageDialogProps {
  onClose: () => void;
  openBackups: () => void;
}

export function StorageDialog({ onClose, openBackups }: StorageDialogProps) {
  const { t } = useLocale();
  const [report, setReport] = useState<StorageReport>();
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState<MessageKey>();
  const request = useRef(0);

  const run = async (action: StorageAction) => {
    const id = ++request.current;
    setBusy(true);
    setMessage(undefined);
    try {
      const next = await manageStorage(action);
      if (id !== request.current) return;
      setReport(next);
      if (next.failed) setMessage('storage.partial');
      else if (action === 'clear_cache') setMessage('storage.cleared');
      else if (action === 'clean_temporary') setMessage('storage.cleaned');
    } catch {
      if (id === request.current) setMessage('storage.failed');
    } finally {
      if (id === request.current) setBusy(false);
    }
  };

  useEffect(() => {
    void run('inspect');
    return () => { request.current++; };
  }, []);

  const warning = message === 'storage.partial' || message === 'storage.failed';
  return (
    <StoragePanel title={t('menu.storage')} closeLabel={t('menu.close')} onClose={onClose}
      headerAction={
        <button type="button" className="storage-icon" disabled={busy} onClick={() => void run('inspect')} aria-label={t('common.refresh')}>
          <LuRefreshCw size={16} className={busy ? 'animate-spin' : ''} />
        </button>
      }>
      {report && <DiskUsage report={report} busy={busy} run={run} openBackups={openBackups} />}
      <p role="status" className="storage-note" data-warning={warning}>
        {!busy && !message && <LuShieldCheck size={14} aria-hidden="true" />}
        {busy ? t('storage.working') : message ? t(message) : t(report?.platform === 'web' ? 'storage.browserNote' : 'storage.desktopNote')}
      </p>
    </StoragePanel>
  );
}
