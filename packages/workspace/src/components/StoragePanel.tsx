import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { LuChevronLeft, LuX } from 'react-icons/lu';
import { useLocale } from '../localization/LocaleProvider';

interface StoragePanelProps {
  title: string;
  closeLabel: string;
  onClose: () => void;
  closeDisabled?: boolean;
  onBack?: () => void;
  headerAction?: ReactNode;
  children: ReactNode;
  confirmation?: ReactNode;
}

export function StoragePanel({ title, closeLabel, onClose, closeDisabled = false, onBack, headerAction, children, confirmation }: StoragePanelProps) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    closeButton.current?.focus();
    return () => panel?.close();
  }, []);

  useLayoutEffect(() => {
    dialog.current?.setAttribute('closedby', closeDisabled ? 'none' : 'any');
  }, [closeDisabled]);

  return (
    <dialog ref={dialog} className="storage-panel" aria-label={title} onCancel={event => {
      event.preventDefault();
      if (!closeDisabled) onClose();
    }}>
      <div className="storage-stack">
        <div className="storage-content" inert={Boolean(confirmation)}>
          <header className="storage-header">
            {onBack && <button type="button" className="storage-icon" onClick={onBack} aria-label={t('storage.back')}>
              <LuChevronLeft size={17} />
            </button>}
            <h2>{title}</h2>
            {headerAction}
            <button ref={closeButton} type="button" className="storage-icon" disabled={closeDisabled} onClick={onClose} aria-label={closeLabel}>
              <LuX size={16} />
            </button>
          </header>
          {children}
        </div>
        {confirmation}
      </div>
    </dialog>
  );
}
