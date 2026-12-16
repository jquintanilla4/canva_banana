import { useEffect, useId, useRef } from 'react';
import { appInfo } from '../../../localization/index.mjs';
import { version } from '../../package.json';
import { useLocale } from '../localization/LocaleProvider';
import { OVERLAY_LAYER_CLASS_NAMES } from '../utils/overlayLayers';

interface AboutDialogProps {
  onClose: () => void;
}

export function AboutDialog({ onClose }: AboutDialogProps) {
  const { t } = useLocale();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('a, button') ?? []);
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  return (
    <div className={`fixed inset-0 ${OVERLAY_LAYER_CLASS_NAMES.blockingModal} flex items-center justify-center px-4`}>
      <div aria-hidden="true" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-xs rounded-xl border border-white/10 bg-gray-900 px-6 py-7 text-center text-white shadow-2xl"
      >
        <h2 id={titleId} className="text-lg font-semibold">{appInfo.name}</h2>
        <p className="mt-1 text-xs text-gray-400">{t('about.version', { version })}</p>
        <p className="mt-4 text-sm text-gray-200">{t('about.madeBy', { publisher: appInfo.publisher })}</p>
        <h3 className="mt-5 text-xs text-gray-400">{t('about.openSource')}</h3>
        <ul className="mt-1 text-sm">
          {appInfo.openSource.map(({ name, author, url }) => (
            <li key={name}>
              <a href={url} target="_blank" rel="noreferrer" className="rounded text-sky-300 hover:underline focus-visible:outline-2 focus-visible:outline-sky-300">
                {name} ({author})
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-xs text-gray-400">© {new Date().getFullYear()} {appInfo.publisher}</p>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="mt-5 rounded-md bg-gray-800 px-4 py-2 text-sm hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-sky-300"
        >
          {t('menu.close')}
        </button>
      </div>
    </div>
  );
}
