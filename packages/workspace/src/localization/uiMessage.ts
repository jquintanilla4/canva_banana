import { defaultLocale, formatMessage, type MessageKey, type MessageValues, type Translate } from '../../../localization/index.mjs';

export type UiMessage = string | { key: MessageKey; values?: MessageValues; action?: 'openNodes' };

export const englishMessage: Translate = (key, values) => formatMessage(defaultLocale, key, values);

export const renderUiMessage = (message: UiMessage, t: Translate) => (
  typeof message === 'string' ? message : t(message.key, message.values)
);
