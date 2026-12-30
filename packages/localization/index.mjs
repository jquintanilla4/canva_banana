import en from './en.json' with { type: 'json' };
import ja from './ja.json' with { type: 'json' };
import zhCN from './zh-CN.json' with { type: 'json' };
import koKR from './ko-KR.json' with { type: 'json' };

export const defaultLocale = 'en';
export const localeOptions = Object.freeze([
  Object.freeze({ id: 'en', name: 'English' }),
  Object.freeze({ id: 'ja', name: '日本語' }),
  Object.freeze({ id: 'zh-CN', name: '简体中文' }),
  Object.freeze({ id: 'ko-KR', name: '한국어' }),
]);
export const titleBarMenuIds = Object.freeze(['file', 'edit', 'view', 'history', 'window', 'help']);

export const appInfo = Object.freeze({
  name: 'The Institute',
  publisher: 'The Institute',
  openSource: Object.freeze([
    Object.freeze({ name: 'React Flow', author: 'xyflow', url: 'https://reactflow.dev' }),
  ]),
});

const catalogs = { en, ja, 'zh-CN': zhCN, 'ko-KR': koKR };

export const normalizeLocale = value => (
  typeof value === 'string' && Object.hasOwn(catalogs, value) ? value : defaultLocale
);

export const formatMessage = (locale, key, values = {}) => {
  const message = catalogs[normalizeLocale(locale)][key] ?? en[key];
  return message.replace(/\{(\w+)\}/g, (placeholder, name) => (
    Object.hasOwn(values, name) ? String(values[name]) : placeholder
  ));
};
