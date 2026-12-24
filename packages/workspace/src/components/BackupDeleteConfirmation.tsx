import { useLayoutEffect, useRef } from 'react';
import { LuFile, LuTrash2 } from 'react-icons/lu';
import { useLocale } from '../localization/LocaleProvider';
import { backupBytes } from '../services/backupSelection';
import type { BackupSessionSummary } from '../services/backupService';
import { formatBytes } from '../utils/formatBytes';

export function BackupName({ session }: { session: BackupSessionSummary }) {
  const { locale, t } = useLocale();
  const { fileName, kind } = session;
  const extension = fileName.match(/\.bcsnap$/i)?.[0];
  const date = new Date(session.updatedAt);
  const description = kind && t(kind === 'safety' ? 'backups.safetyCopy' : 'backups.originalCopy');
  return (
    <span className="backup-name">
      <span>{extension ? <>{fileName.slice(0, -extension.length)}<span className="backup-extension">{extension}</span></> : fileName}</span>
      <span className="backup-meta">
        <time dateTime={Number.isFinite(date.getTime()) ? date.toISOString() : undefined} title={date.toLocaleString(locale)}>
          {date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' })}
        </time>
        {' · '}
        <span title={description} aria-label={description}>
          {t(kind === 'safety' ? 'backups.safetyShort' : kind === 'original' ? 'backups.originalShort' : 'backups.autosave')}
        </span>
      </span>
    </span>
  );
}

export function BackupDeleteConfirmation({ backups, cancel, confirm }: {
  backups: BackupSessionSummary[];
  cancel: () => void;
  confirm: () => void;
}) {
  const { locale, t } = useLocale();
  const cancelButton = useRef<HTMLButtonElement>(null);
  const count = backups.length;
  const multiple = count > 1;
  useLayoutEffect(() => {
    cancelButton.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="backup-shade">
      <div className="backup-sheet" role="dialog" aria-modal="true" aria-labelledby="delete-backup-title" aria-describedby="delete-backup-size delete-backup-description">
        <h3 id="delete-backup-title">
          <span><LuTrash2 size={16} aria-hidden="true" /></span>
          {multiple ? t('backups.deleteManyTitle', { count }) : t('backups.deleteTitle')}
        </h3>
        <p id="delete-backup-size">{t('backups.spaceFreed', { size: formatBytes(backupBytes(backups), locale) })}</p>
        <ul>
          {backups.map(session => (
            <li key={session.id}>
              <LuFile size={16} aria-hidden="true" />
              <BackupName session={session} />
              <span className="backup-size">{formatBytes(session.size, locale)}</span>
            </li>
          ))}
        </ul>
        <p id="delete-backup-description">{t(multiple ? 'backups.deleteManyWarning' : 'backups.deleteWarning')}</p>
        <footer>
          <button ref={cancelButton} type="button" onClick={cancel}>{t('common.cancel')}</button>
          <button type="button" onClick={confirm}>{multiple ? t('backups.confirmMany', { count }) : t('backups.confirmDelete')}</button>
        </footer>
      </div>
    </div>
  );
}
