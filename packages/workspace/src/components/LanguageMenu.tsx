import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { localeOptions, type Locale } from '../../../localization/index.mjs';
import { useLocale } from '../localization/LocaleProvider';
import { focusMenuOption } from './focusMenuOption';

export function LanguageMenu({ select, close }: { select: (locale: Locale) => void; close: () => void }) {
  const { locale, t } = useLocale();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const submenuId = useId();

  useLayoutEffect(() => {
    if (open) listRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  const handleOptionsKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' || event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    focusMenuOption(event, Array.from(event.currentTarget.querySelectorAll('button')));
  };

  return (
    <>
      <button ref={triggerRef} type="button" role="menuitem" aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? submenuId : undefined}
        onClick={() => setOpen(value => !value)}
        onKeyDown={event => {
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="flex items-center justify-between gap-4 px-4 py-2 text-left text-sm hover:bg-gray-700 focus-visible:bg-gray-700"
      >
        {t('menu.languages')}<span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div id={submenuId} ref={listRef} role="menu" aria-label={t('menu.languages')} onKeyDown={handleOptionsKeyDown}
          className="flex flex-col border-y border-gray-700 bg-gray-950/80">
          {localeOptions.map(option => (
            <button key={option.id} type="button" role="menuitemradio" lang={option.id} aria-checked={locale === option.id}
              onClick={() => { select(option.id); close(); }}
              className="flex items-center gap-2 py-2 pe-4 ps-6 text-start text-sm hover:bg-gray-700 focus-visible:bg-gray-700">
              <span className="w-4" aria-hidden="true">{locale === option.id ? '✓' : ''}</span>{option.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
