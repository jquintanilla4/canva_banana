import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import { getMediaDurationSeconds } from '../../hooks/useItemTranscription';
import type { CanvasImage } from '../../types';
import { formatDuration } from '../audioService';
import { WIZPER_PRICE_PER_COMPUTE_SECOND_USD } from '../fal/transcribe';
import type { SelectToolControl } from './toolSettings';
import type { TranscribeNode } from './types';

export const AUTO_LANGUAGE = 'auto';

const LANGUAGE_LABELS = {
  en: 'nodes.transcribe.language.en',
  ja: 'nodes.transcribe.language.ja',
  ko: 'nodes.transcribe.language.ko',
  zh: 'nodes.transcribe.language.zh',
  es: 'nodes.transcribe.language.es',
  fr: 'nodes.transcribe.language.fr',
  de: 'nodes.transcribe.language.de',
} as const satisfies Record<string, MessageKey>;

const LANGUAGE_OPTIONS: SelectToolControl['options'] = [
  { value: AUTO_LANGUAGE, labelKey: 'nodes.transcribe.language.auto' },
  ...Object.entries(LANGUAGE_LABELS).map(([value, labelKey]) => ({ value, labelKey })),
];

export const getLanguageControl = ({ language = AUTO_LANGUAGE }: Pick<TranscribeNode, 'language'>): SelectToolControl => ({
  kind: 'select', id: 'language', labelKey: 'nodes.transcribe.language', value: language,
  options: LANGUAGE_OPTIONS.some(({ value }) => value === language) ? LANGUAGE_OPTIONS : [...LANGUAGE_OPTIONS, { value: language }],
});

export const withLanguage = (node: TranscribeNode, value: string | undefined): TranscribeNode => {
  const { language, ...rest } = node;
  const next = value === AUTO_LANGUAGE ? undefined : value;
  if (next === language) return node;
  return next === undefined ? rest : { ...rest, language: next };
};

export const describeTranscribeCost = (item: CanvasImage | undefined, t: Translate): string => {
  const rate = `$${WIZPER_PRICE_PER_COMPUTE_SECOND_USD}`;
  const duration = item && getMediaDurationSeconds(item);
  return duration === undefined
    ? t('nodes.preview.transcribeCost', { rate })
    : t('nodes.preview.transcribeCostWithLength', { rate, length: formatDuration(duration) });
};

export const describeLanguage = (node: Pick<TranscribeNode, 'language'>, t: Translate): string => {
  const { value, options } = getLanguageControl(node);
  const labelKey = options.find(option => option.value === value)?.labelKey;
  return labelKey ? t(labelKey) : value;
};
