import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { defaultLocale, formatMessage, normalizeLocale, type Locale, type Translate } from '../../../localization/index.mjs';
import type { DesktopBridge } from '../services/runtimeConfig';

const storageKey = 'canva-banana:locale';

const readBrowserLocale = () => {
  try {
    return normalizeLocale(window.localStorage.getItem(storageKey));
  } catch {
    return defaultLocale;
  }
};

const LocaleContext = createContext<{
  locale: Locale;
  t: Translate;
  setBrowserLocale?: (locale: Locale) => void;
}>({ locale: defaultLocale, t: (key, values) => formatMessage(defaultLocale, key, values) });

export const useLocale = () => useContext(LocaleContext);

export function LocaleProvider({ desktopLocale, standalone, hasDesktopBridge, children }: {
  desktopLocale?: DesktopBridge['locale'];
  standalone: boolean;
  hasDesktopBridge: boolean;
  children: ReactNode;
}) {
  const useBrowserPreference = standalone && !hasDesktopBridge;
  const [locale, setLocale] = useState<Locale | null>(() => (
    desktopLocale ? null : useBrowserPreference ? readBrowserLocale() : defaultLocale
  ));

  useEffect(() => {
    if (!desktopLocale) return;
    let active = true;
    let receivedChange = false;
    const unsubscribe = desktopLocale.onChange(value => {
      receivedChange = true;
      setLocale(normalizeLocale(value));
    });
    void desktopLocale.get().then(value => {
      if (active && !receivedChange) setLocale(normalizeLocale(value));
    }, () => {
      if (active && !receivedChange) setLocale(defaultLocale);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [desktopLocale]);

  useLayoutEffect(() => {
    if (!standalone || !locale) return;
    const previousLanguage = document.documentElement.lang;
    document.documentElement.lang = locale;
    return () => { document.documentElement.lang = previousLanguage; };
  }, [locale, standalone]);

  const setBrowserLocale = useCallback((nextLocale: Locale) => {
    setLocale(nextLocale);
    try {
      window.localStorage.setItem(storageKey, nextLocale);
    } catch {
      return;
    }
  }, []);

  const t = useCallback<Translate>((key, values) => formatMessage(locale ?? defaultLocale, key, values), [locale]);

  return locale && (
    <LocaleContext.Provider value={{ locale, t, setBrowserLocale: useBrowserPreference ? setBrowserLocale : undefined }}>
      {children}
    </LocaleContext.Provider>
  );
}
