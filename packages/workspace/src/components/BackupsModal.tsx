import { useLocale } from '../localization/LocaleProvider';
import React, { useEffect } from 'react';
import type { BackupSessionSummary } from '../services/backupService';
import { OVERLAY_LAYER_CLASS_NAMES } from '../utils/overlayLayers';
import type { Locale } from '../../../localization/index.mjs';

type BackupsModalProps = {
  isOpen: boolean;
  isLoading: boolean;
  isRestoring?: boolean;
  sessions: BackupSessionSummary[];
  onClose: () => void;
  onRestore: (sessionId: string) => void;
};

const formatBytes = (bytes: number, locale: Locale): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ['KB', 'MB', 'GB'];
  let size = bytes / 1024;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(size)} ${units[unitIndex]}`;
};

export const BackupsModal: React.FC<BackupsModalProps> = ({
  isOpen,
  isLoading,
  isRestoring = false,
  sessions,
  onClose,
  onRestore,
}) => {
  const { locale, t } = useLocale();
  const handleBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      onClose();
    }
  };

  const handleBackdropKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClose();
    }
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className={`fixed inset-0 ${OVERLAY_LAYER_CLASS_NAMES.blockingModal} flex items-center justify-center bg-black/60 px-4`}
      // Close when clicking outside the modal panel.
      onClick={handleBackdropClick}
      onKeyDown={handleBackdropKeyDown}
      role="button"
      tabIndex={0}
      aria-label={t('backups.closeModal')}
    >
      <div
        className="w-full max-w-md rounded-lg border border-gray-700 bg-gray-900 text-white shadow-xl"
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between border-b border-gray-700 px-4 py-3">
          <h2 className="text-base font-semibold">{t('backups.heading')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-gray-300 hover:text-white"
            aria-label={t('backups.close')}
          >
            {t('menu.close')}
          </button>
        </div>
        <div className="px-4 py-3">
          {isLoading && (
            <p className="text-sm text-gray-400">{t('backups.loading')}</p>
          )}
          {!isLoading && sessions.length === 0 && (
            <p className="text-sm text-gray-400">
              {t('backups.empty')}
            </p>
          )}
          {!isLoading && sessions.length > 0 && (
            <div className="flex flex-col gap-3">
              {sessions.map(session => (
                <div
                  key={session.id}
                  className="rounded-md border border-gray-700 bg-gray-800/60 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">{session.fileName}</p>
                      {session.kind === 'safety' && (
                        <p className="text-xs text-amber-200">{t('backups.safetyCopy')}</p>
                      )}
                      {session.kind === 'original' && (
                        <p className="text-xs text-amber-200">{t('backups.originalCopy')}</p>
                      )}
                      <p className="text-xs text-gray-400">
                        {t('common.updated')} {new Date(session.updatedAt).toLocaleString(locale)}
                      </p>
                      <p className="text-xs text-gray-500">
                        {t('common.size')} {formatBytes(session.size, locale)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRestore(session.id)}
                      disabled={isRestoring}
                      className="disabled:cursor-wait disabled:opacity-50 rounded-md border border-gray-600 px-3 py-1 text-xs font-semibold uppercase text-gray-200 hover:border-gray-400 hover:text-white"
                    >
                      {t('common.load')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
