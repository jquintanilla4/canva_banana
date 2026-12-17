import en from './en.json';

export type Locale = 'en' | 'ja' | 'zh-CN' | 'ko-KR';
export type MessageKey = keyof typeof en;
export type MessageValues = Readonly<Record<string, string | number>>;
export type Translate = (key: MessageKey, values?: MessageValues) => string;
export type TitleBarMenuId = 'file' | 'edit' | 'view' | 'history' | 'window' | 'help';

export const defaultLocale: Locale;
export const localeOptions: readonly Readonly<{ id: Locale; name: string }>[];
export const titleBarMenuIds: readonly TitleBarMenuId[];
export const appInfo: Readonly<{
  name: string;
  publisher: string;
  openSource: readonly Readonly<{ name: string; author: string; url: string }>[];
}>;
export function normalizeLocale(value: unknown): Locale;
export function formatMessage(locale: Locale, key: MessageKey, values?: MessageValues): string;
