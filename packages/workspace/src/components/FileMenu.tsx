import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { HamburgerIcon } from './Icons';
import { LanguageMenu } from './LanguageMenu';
import { appInfo } from '../../../localization/index.mjs';
import { useLocale } from '../localization/LocaleProvider';
import { focusMenuOption } from './focusMenuOption';
import { getSnapshotAriaShortcut, getSnapshotShortcutLabel, type SnapshotShortcut } from '../utils/snapshotShortcuts';

type FileMenuProps = {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onImportSnapshot: () => void;
  onSaveSnapshot: () => void;
  onExportSnapshot: () => void;
  onCloseSnapshot: () => void;
  shortcuts: Record<SnapshotShortcut, boolean>;
  onOpenBackups: () => void;
  autosaveEnabled: boolean;
  onToggleAutosave: () => void;
  showZoomLevelBadge: boolean;
  onToggleZoomLevelBadge: () => void;
  trackpadMode: boolean; // Enables continuous trackpad zoom.
  onToggleTrackpadMode: () => void; // Flips the persisted trackpad preference.
  soundCaptions: boolean;
  onToggleSoundCaptions: () => void;
  onOpenDebugLog: () => void;
  onOpenDesktopSettings?: () => void;
  onOpenJimengCanvasSetup: () => void;
  onOpenStorage: () => void;
  onOpenAbout: () => void;
};

const SnapshotMenuItem: React.FC<{ label: string; shortcut?: SnapshotShortcut; onClick: () => void }> = ({ label, shortcut, onClick }) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    aria-keyshortcuts={shortcut && getSnapshotAriaShortcut(shortcut)}
    className="flex items-center justify-between gap-[18px] px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
  >
    <span>{label}</span>
    {shortcut && <span aria-hidden="true" className="shrink-0 text-xs text-gray-400">{getSnapshotShortcutLabel(shortcut)}</span>}
  </button>
);

export const FileMenu: React.FC<FileMenuProps> = ({
  isOpen,
  onToggle,
  onClose,
  onImportSnapshot,
  onSaveSnapshot,
  onExportSnapshot,
  onCloseSnapshot,
  shortcuts,
  onOpenBackups,
  autosaveEnabled,
  onToggleAutosave,
  showZoomLevelBadge,
  onToggleZoomLevelBadge,
  trackpadMode,
  onToggleTrackpadMode,
  soundCaptions,
  onToggleSoundCaptions,
  onOpenDebugLog,
  onOpenDesktopSettings,
  onOpenJimengCanvasSetup,
  onOpenStorage,
  onOpenAbout,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusOnOpen = useRef(false);
  const { t, setBrowserLocale } = useLocale();

  useLayoutEffect(() => {
    if (isOpen && focusOnOpen.current) itemsRef.current?.querySelector('button')?.focus();
    focusOnOpen.current = false;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    // Close the menu on outside click or Escape to mirror native dropdown behavior.
    const handleMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        if (menuRef.current?.contains(document.activeElement)) triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  return (
    <div ref={menuRef} className="relative z-30 pointer-events-auto">
      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown') return;
          event.preventDefault();
          if (isOpen) {
            itemsRef.current?.querySelector('button')?.focus();
          } else {
            focusOnOpen.current = true;
            onToggle();
          }
        }}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={setBrowserLocale ? t('menu.webApplication') : t('menu.snapshot')}
        className="p-2 text-white bg-transparent hover:text-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-md transition-colors"
      >
        <HamburgerIcon className="w-6 h-6" />
      </button>
      {isOpen && (
        <div
          ref={itemsRef}
          role="menu"
          tabIndex={-1}
          onKeyDown={event => {
            const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button'));
            focusMenuOption(event, options);
          }}
          className="absolute left-0 top-full mt-2 inline-flex max-h-[calc(100dvh-4rem)] max-w-[calc(100vw-2rem)] flex-col items-stretch overflow-y-auto rounded-md border border-gray-700 bg-gray-900/95 shadow-lg"
        >
          <SnapshotMenuItem label={t('menu.importSnapshot')} shortcut={shortcuts.import ? 'import' : undefined} onClick={onImportSnapshot} />
          <SnapshotMenuItem label={t('menu.save')} shortcut={shortcuts.save ? 'save' : undefined} onClick={onSaveSnapshot} />
          <SnapshotMenuItem label={t('menu.exportSnapshot')} shortcut={shortcuts.export ? 'export' : undefined} onClick={onExportSnapshot} />
          <SnapshotMenuItem label={t('menu.closeSnapshot')} shortcut={shortcuts.close ? 'close' : undefined} onClick={onCloseSnapshot} />
          <button
            type="button"
            role="menuitem"
            onClick={onOpenBackups}
            className="px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            {t('menu.backups')}...
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={autosaveEnabled}
            onClick={onToggleAutosave}
            className="flex items-center justify-between gap-[18px] px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            {/* Toggle to opt out of autosave (default is enabled). */}
            <span>{t('menu.autosave')}</span>
            <span className="shrink-0 text-xs uppercase text-gray-400">{t(autosaveEnabled ? 'common.on' : 'common.off')}</span>
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={showZoomLevelBadge}
            onClick={onToggleZoomLevelBadge}
            className="flex items-center justify-between gap-[18px] px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            <span>{t(showZoomLevelBadge ? 'menu.hideZoom' : 'menu.showZoom')}</span>
            <span className="shrink-0 text-xs uppercase text-gray-400">{t(showZoomLevelBadge ? 'common.on' : 'common.off')}</span>
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={trackpadMode}
            onClick={onToggleTrackpadMode}
            className="flex items-center justify-between gap-[18px] px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            <span>{t('menu.trackpad')}</span>
            <span className="shrink-0 text-xs uppercase text-gray-400">{t(trackpadMode ? 'common.on' : 'common.off')}</span>
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={soundCaptions}
            onClick={onToggleSoundCaptions}
            className="flex items-center justify-between gap-[18px] px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            <span>{t('menu.soundCaptions')}</span>
            <span className="shrink-0 text-xs uppercase text-gray-400">{t(soundCaptions ? 'common.on' : 'common.off')}</span>
          </button>
          {setBrowserLocale && <LanguageMenu select={setBrowserLocale} close={() => {
            onClose();
            triggerRef.current?.focus();
          }} />}
          <button
            type="button"
            role="menuitem"
            onClick={onOpenDebugLog}
            className="px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            {t('menu.debugLog')}
          </button>
          <SnapshotMenuItem label={t('menu.storage')} onClick={onOpenStorage} />
          {onOpenDesktopSettings && (
            <button
              type="button"
              role="menuitem"
              onClick={onOpenDesktopSettings}
              className="px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
            >
              {t('menu.manageKeys')}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={onOpenJimengCanvasSetup}
            className="px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            {t('menu.jimeng')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={onOpenAbout}
            className="px-4 py-2 text-left text-sm whitespace-nowrap hover:bg-gray-700 transition-colors"
          >
            {t('menu.about', { app: appInfo.name })}
          </button>
        </div>
      )}
    </div>
  );
};
