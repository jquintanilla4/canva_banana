import { useLayoutEffect, useRef, useState } from 'react';
import { LuTrash2 } from 'react-icons/lu';
import { BackupDeleteConfirmation, BackupName } from './BackupDeleteConfirmation';
import { StoragePanel } from './StoragePanel';
import { backupBytes, matchesBackupSelection } from '../services/backupSelection';
import { useLocale } from '../localization/LocaleProvider';
import type { BackupSessionSummary } from '../services/backupService';
import { formatBytes } from '../utils/formatBytes';

type BackupsModalProps = {
  isOpen: boolean;
  isLoading: boolean;
  isRestoring?: boolean;
  isDeleting?: boolean;
  backupError?: string | null;
  sessions: BackupSessionSummary[];
  onClose: () => void;
  onBack?: () => void;
  onRestore: (sessionId: string) => void;
  onDelete: (sessions: BackupSessionSummary[]) => void;
};

function BackupList({ isLoading, isRestoring, isDeleting, backupError, sessions, onClose, onBack, onRestore, onDelete }: BackupsModalProps) {
  const { locale, t } = useLocale();
  const [pending, setPending] = useState<BackupSessionSummary[] | null>(null);
  const [selection, setSelection] = useState<BackupSessionSummary[]>([]);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const selected = sessions.filter(session => selection.some(item => matchesBackupSelection(item, session)));
  const allSelected = selected.length > 0 && selected.length === sessions.length;
  const busy = isRestoring || isDeleting || isLoading;
  const review = (button: HTMLButtonElement, items: BackupSessionSummary[]) => {
    trigger.current = button;
    setPending(items);
  };
  const cancel = () => setPending(null);
  useLayoutEffect(() => {
    if (!pending) {
      trigger.current?.focus({ preventScroll: true });
      trigger.current = null;
    }
  }, [pending]);
  const confirmation = pending && (
    <BackupDeleteConfirmation backups={pending} cancel={cancel} confirm={() => {
      setPending(null);
      setSelection(selected.filter(item => !pending.some(backup => item.id === backup.id)));
      onDelete(pending);
    }} />
  );

  return (
    <StoragePanel title={t('storage.manage')} closeLabel={t('backups.close')} onClose={pending ? cancel : onClose}
      closeDisabled={Boolean(isRestoring || isDeleting)}
      onBack={isRestoring || isDeleting ? undefined : onBack} confirmation={confirmation}>
      {backupError && <p role="alert" className="storage-note" data-warning="true">{backupError}</p>}
      {(isLoading || isDeleting) && <p role="status" className="storage-note">{t(isDeleting ? 'backups.deleting' : 'backups.loading')}</p>}
      {!isLoading && !isDeleting && !backupError && sessions.length === 0 && <p className="storage-note">{t('backups.empty')}</p>}
      {!isLoading && sessions.length > 0 && (
        <>
          <div className="backup-toolbar">
            <label>
              <input type="checkbox" checked={allSelected} disabled={busy}
                ref={input => { if (input) input.indeterminate = selected.length > 0 && !allSelected; }}
                onChange={() => setSelection(allSelected ? [] : sessions)} />
              {t('backups.selectAll')}
            </label>
            <span>{t(sessions.length === 1 ? 'backups.totalOne' : 'backups.totalMany', {
              count: sessions.length, size: formatBytes(backupBytes(sessions), locale),
            })}</span>
          </div>
          <ul className="backup-list">
            {sessions.map(session => {
              const label = { name: session.fileName, date: new Date(session.updatedAt).toLocaleString(locale) };
              return (
                <li key={session.id}>
                  <label>
                    <input type="checkbox" disabled={busy} checked={selected.includes(session)}
                      aria-label={t('backups.selectLabel', label)}
                      onChange={event => setSelection(event.target.checked ? [...selected, session] : selected.filter(item => item.id !== session.id))} />
                    <BackupName session={session} />
                  </label>
                  <span className="backup-size">{formatBytes(session.size, locale)}</span>
                  <div className="backup-actions">
                    <button type="button" onClick={() => onRestore(session.id)} disabled={busy}>{t('common.load')}</button>
                    <button type="button" onClick={event => review(event.currentTarget, [session])} disabled={busy}
                      aria-label={t('backups.deleteLabel', label)} title={t('backups.deleteLabel', label)}>
                      <LuTrash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <footer className="backup-footer">
            <span role="status">{t('backups.selection', { count: selected.length, size: formatBytes(backupBytes(selected), locale) })}</span>
            <button type="button" disabled={busy || !selected.length} onClick={event => review(event.currentTarget, selected)}>
              <LuTrash2 size={15} aria-hidden="true" />{t('backups.deleteSelected')}
            </button>
          </footer>
        </>
      )}
    </StoragePanel>
  );
}

export function BackupsModal(props: BackupsModalProps) {
  return props.isOpen ? <BackupList {...props} /> : null;
}
