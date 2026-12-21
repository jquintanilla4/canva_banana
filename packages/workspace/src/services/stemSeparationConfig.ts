import type { MessageKey, Translate } from '../../../localization/index.mjs';
import { isRecord } from '../utils/isRecord';
import { formatDuration } from './audioService';
import type { ToolControl, ToolSettingsChange } from './nodeGraph/toolSettings';

export const SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID = 'bytedance/seed-audio-1.5/stem-separation';
export const SAM_AUDIO_SEPARATE_MODEL_ID = 'fal-ai/sam-audio/separate';

export type StemSeparationModelId =
  | typeof SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
  | typeof SAM_AUDIO_SEPARATE_MODEL_ID;

export const STEM_SEPARATION_MODELS = [
  { value: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, label: 'Seed Audio 1.5' },
  { value: SAM_AUDIO_SEPARATE_MODEL_ID, label: 'SAM Audio' },
] as const;

export const STEM_OUTPUT_FORMATS = ['mp3', 'wav'] as const;
export type StemOutputFormat = typeof STEM_OUTPUT_FORMATS[number];

export const SEED_AUDIO_SAMPLE_RATES = ['auto', '8000', '16000', '24000', '32000', '44100', '48000'] as const;
export type SeedAudioSampleRate = typeof SEED_AUDIO_SAMPLE_RATES[number];

export const SAM_AUDIO_ACCELERATIONS = ['fast', 'balanced', 'quality'] as const;
export type SamAudioAcceleration = typeof SAM_AUDIO_ACCELERATIONS[number];

export const SAM_AUDIO_CANDIDATE_RANGE = { min: 1, max: 7 } as const;

export const SEED_AUDIO_15_MIN_DURATION_SECONDS = 2;
export const SEED_AUDIO_15_MAX_DURATION_SECONDS = 360;
export const SEED_AUDIO_15_MAX_BYTES = 90 * 1024 * 1024;
export const SEED_AUDIO_15_MAX_PROMPT_CHARS = 10_000;
export const SEED_AUDIO_15_PRICE_PER_STEM_MINUTE_USD = 0.05;
export const SAM_AUDIO_BASE_PRICE_PER_30S_USD = 0.05;
export const SAM_AUDIO_EXTRA_CANDIDATE_PRICE_PER_30S_USD = 0.025;

export type StemSeparationSettings = {
  modelId: StemSeparationModelId;
  prompt: string;
  outputFormat: StemOutputFormat;
  sampleRate: SeedAudioSampleRate;
  acceleration: SamAudioAcceleration;
  rerankingCandidates: number;
  predictSpans: boolean;
};

export const DEFAULT_STEM_SEPARATION_SETTINGS: StemSeparationSettings = {
  modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
  prompt: '',
  outputFormat: 'mp3',
  sampleRate: 'auto',
  acceleration: 'balanced',
  rerankingCandidates: 1,
  predictSpans: false,
};

export const isStemSeparationModelId = (value: unknown): value is StemSeparationModelId => (
  value === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID || value === SAM_AUDIO_SEPARATE_MODEL_ID
);

export const getStemSeparationModelLabel = (modelId: StemSeparationModelId): string => (
  STEM_SEPARATION_MODELS.find(option => option.value === modelId)?.label ?? modelId
);

export const isStemPromptRequired = (modelId: StemSeparationModelId): boolean => modelId === SAM_AUDIO_SEPARATE_MODEL_ID;

const readChoice = <Choice extends string>(choices: readonly Choice[], value: unknown, fallback: Choice): Choice => (
  choices.find(choice => choice === value) ?? fallback
);

const readCandidates = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_STEM_SEPARATION_SETTINGS.rerankingCandidates;
  return Math.min(SAM_AUDIO_CANDIDATE_RANGE.max, Math.max(SAM_AUDIO_CANDIDATE_RANGE.min, Math.round(value)));
};

export const normalizeStemSeparationSettings = (value: unknown): StemSeparationSettings => {
  if (!isRecord(value)) return { ...DEFAULT_STEM_SEPARATION_SETTINGS };
  const modelId = isStemSeparationModelId(value.modelId) ? value.modelId : DEFAULT_STEM_SEPARATION_SETTINGS.modelId;
  const prompt = typeof value.prompt === 'string' ? value.prompt.slice(0, SEED_AUDIO_15_MAX_PROMPT_CHARS) : '';
  const outputFormat = readChoice(STEM_OUTPUT_FORMATS, value.outputFormat, DEFAULT_STEM_SEPARATION_SETTINGS.outputFormat);
  const sampleRate = readChoice(SEED_AUDIO_SAMPLE_RATES, value.sampleRate, DEFAULT_STEM_SEPARATION_SETTINGS.sampleRate);
  const acceleration = readChoice(SAM_AUDIO_ACCELERATIONS, value.acceleration, DEFAULT_STEM_SEPARATION_SETTINGS.acceleration);
  const rerankingCandidates = readCandidates(value.rerankingCandidates);
  const predictSpans = typeof value.predictSpans === 'boolean' ? value.predictSpans : DEFAULT_STEM_SEPARATION_SETTINGS.predictSpans;
  return { modelId, prompt, outputFormat, sampleRate, acceleration, rerankingCandidates, predictSpans };
};

export const createDefaultStemSettings = (modelId: StemSeparationModelId = SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID): StemSeparationSettings => ({
  ...DEFAULT_STEM_SEPARATION_SETTINGS,
  modelId,
  outputFormat: modelId === SAM_AUDIO_SEPARATE_MODEL_ID ? 'wav' : 'mp3',
});

const FORMAT_OPTIONS = [
  { value: 'mp3', labelKey: 'nodes.stems.format.mp3' },
  { value: 'wav', labelKey: 'nodes.stems.format.wav' },
] as const satisfies ReadonlyArray<{ value: StemOutputFormat; labelKey: MessageKey }>;

const SAMPLE_RATE_OPTIONS: ReadonlyArray<{ value: SeedAudioSampleRate; labelKey?: MessageKey }> = [
  { value: 'auto', labelKey: 'nodes.stems.sampleRate.auto' },
  { value: '8000' },
  { value: '16000' },
  { value: '24000' },
  { value: '32000' },
  { value: '44100' },
  { value: '48000' },
];

const ACCELERATION_OPTIONS = [
  { value: 'fast', labelKey: 'nodes.stems.acceleration.fast' },
  { value: 'balanced', labelKey: 'nodes.stems.acceleration.balanced' },
  { value: 'quality', labelKey: 'nodes.stems.acceleration.quality' },
] as const satisfies ReadonlyArray<{ value: SamAudioAcceleration; labelKey: MessageKey }>;

const CANDIDATE_OPTIONS: ReadonlyArray<{ value: string }> = ['1', '2', '3', '4', '5', '6', '7'].map(value => ({ value }));

export const listStemControls = (settings: StemSeparationSettings): ToolControl[] => {
  const formatControl: ToolControl = {
    kind: 'select',
    id: 'outputFormat',
    labelKey: 'nodes.stems.outputFormat',
    value: settings.outputFormat,
    options: FORMAT_OPTIONS,
  };
  if (settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID) {
    return [
      formatControl,
      {
        kind: 'select',
        id: 'sampleRate',
        labelKey: 'nodes.stems.sampleRate',
        value: settings.sampleRate,
        options: SAMPLE_RATE_OPTIONS,
      },
    ];
  }
  return [
    formatControl,
    {
      kind: 'select',
      id: 'acceleration',
      labelKey: 'nodes.stems.acceleration',
      value: settings.acceleration,
      options: ACCELERATION_OPTIONS,
    },
    {
      kind: 'select',
      id: 'rerankingCandidates',
      labelKey: 'nodes.stems.candidates',
      value: String(settings.rerankingCandidates),
      options: CANDIDATE_OPTIONS,
    },
    {
      kind: 'switch',
      id: 'predictSpans',
      labelKey: 'nodes.stems.predictSpans',
      value: settings.predictSpans ? 'on' : 'off',
    },
  ];
};

type StemSettingsChange = { ok: true; settings: StemSeparationSettings } | Extract<ToolSettingsChange, { ok: false }>;

export const applyStemControl = (settings: StemSeparationSettings, id: string, value: string): StemSettingsChange => {
  const control = listStemControls(settings).find(candidate => candidate.id === id);
  if (!control) return { ok: false, reason: 'unknown_control' };
  if (id === 'outputFormat') {
    const next = STEM_OUTPUT_FORMATS.find(option => option === value);
    return next ? { ok: true, settings: { ...settings, outputFormat: next } } : { ok: false, reason: 'invalid_value', allowed: [...STEM_OUTPUT_FORMATS] };
  }
  if (id === 'sampleRate') {
    const next = SEED_AUDIO_SAMPLE_RATES.find(option => option === value);
    return next ? { ok: true, settings: { ...settings, sampleRate: next } } : { ok: false, reason: 'invalid_value', allowed: [...SEED_AUDIO_SAMPLE_RATES] };
  }
  if (id === 'acceleration') {
    const next = SAM_AUDIO_ACCELERATIONS.find(option => option === value);
    return next ? { ok: true, settings: { ...settings, acceleration: next } } : { ok: false, reason: 'invalid_value', allowed: [...SAM_AUDIO_ACCELERATIONS] };
  }
  if (id === 'rerankingCandidates') {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < SAM_AUDIO_CANDIDATE_RANGE.min || parsed > SAM_AUDIO_CANDIDATE_RANGE.max) {
      return { ok: false, reason: 'invalid_value', allowed: CANDIDATE_OPTIONS.map(option => option.value) };
    }
    return { ok: true, settings: { ...settings, rerankingCandidates: parsed } };
  }
  if (id === 'predictSpans') {
    if (value !== 'on' && value !== 'off') return { ok: false, reason: 'invalid_value', allowed: ['on', 'off'] };
    return { ok: true, settings: { ...settings, predictSpans: value === 'on' } };
  }
  return { ok: false, reason: 'unknown_control' };
};

export const describeStemSettingDetails = (settings: StemSeparationSettings, t: Translate): Array<{ key: string; value: string }> => {
  const format = settings.outputFormat.toUpperCase();
  if (settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID) {
    return [
      { key: t('nodes.stems.outputFormat'), value: format },
      ...(settings.sampleRate === 'auto' ? [] : [{ key: t('nodes.stems.sampleRate'), value: `${settings.sampleRate} Hz` }]),
    ];
  }
  const accelOption = ACCELERATION_OPTIONS.find(option => option.value === settings.acceleration);
  return [
    { key: t('nodes.stems.outputFormat'), value: format },
    { key: t('nodes.stems.acceleration'), value: accelOption ? t(accelOption.labelKey) : settings.acceleration },
    ...(settings.rerankingCandidates > 1 ? [{ key: t('nodes.stems.candidates'), value: String(settings.rerankingCandidates) }] : []),
    ...(settings.predictSpans ? [{ key: t('nodes.stems.predictSpans'), value: t('common.on') }] : []),
  ];
};

export const describeStemSettings = (settings: StemSeparationSettings, t: Translate): string[] => {
  const format = settings.outputFormat.toUpperCase();
  if (settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID) {
    const rate = settings.sampleRate === 'auto' ? undefined : `${settings.sampleRate} Hz`;
    return rate ? [format, rate] : [format];
  }
  const accelOption = ACCELERATION_OPTIONS.find(option => option.value === settings.acceleration);
  const parts = [format, accelOption ? t(accelOption.labelKey) : settings.acceleration];
  if (settings.rerankingCandidates > 1) parts.push(t('nodes.stems.summary.candidates', { count: settings.rerankingCandidates }));
  if (settings.predictSpans) parts.push(t('nodes.stems.predictSpans'));
  return parts;
};

const formatUsd = (amount: number): string => `$${amount.toFixed(amount < 0.01 ? 3 : 2)}`;

export const describeStemSeparationCost = (
  settings: StemSeparationSettings,
  durationSeconds: number | undefined,
  t: Translate,
): string => {
  if (settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID) {
    const rate = formatUsd(SEED_AUDIO_15_PRICE_PER_STEM_MINUTE_USD);
    return durationSeconds === undefined
      ? t('nodes.stems.cost.seedAudio', { rate })
      : t('nodes.stems.cost.seedAudioWithLength', { rate, length: formatDuration(durationSeconds) });
  }
  const extra = Math.max(0, settings.rerankingCandidates - 1);
  const per30s = SAM_AUDIO_BASE_PRICE_PER_30S_USD + extra * SAM_AUDIO_EXTRA_CANDIDATE_PRICE_PER_30S_USD;
  const rate = formatUsd(per30s);
  if (durationSeconds === undefined) return t('nodes.stems.cost.samAudio', { rate });
  const estimate = formatUsd(Math.max(per30s * (durationSeconds / 30), 0.001));
  return t('nodes.stems.cost.samAudioWithLength', { rate, length: formatDuration(durationSeconds), estimate });
};

const KNOWN_TYPE_LABELS: Record<string, string> = {
  bgm: 'BGM',
  sfx: 'SFX',
  vocals: 'Vocals',
  vocal: 'Vocals',
  speaker: 'Speaker',
  speech: 'Speech',
  dialogue: 'Dialogue',
  music: 'Music',
  drums: 'Drums',
  bass: 'Bass',
  guitar: 'Guitar',
  piano: 'Piano',
  target: 'Target',
  residual: 'Residual',
};

const MAX_STEM_LABEL_CHARS = 32;

const capitalizeWord = (text: string): string => (
  text.length === 0 ? text : `${text[0].toUpperCase()}${text.slice(1)}`
);

export const formatStemLabel = (type: string | undefined, description: string | undefined, index: number): string => {
  const cleanType = type?.trim();
  if (cleanType) {
    const known = KNOWN_TYPE_LABELS[cleanType.toLowerCase()];
    if (known) return known;
    return capitalizeWord(cleanType.replace(/[_-]+/g, ' ')).slice(0, MAX_STEM_LABEL_CHARS).trim();
  }
  const cleanDesc = description?.trim();
  if (cleanDesc) return cleanDesc.slice(0, MAX_STEM_LABEL_CHARS).trim();
  return `Stem ${index + 1}`;
};

export const disambiguateStemLabels = <Item extends { label: string }>(items: readonly Item[]): Item[] => {
  const totals = new Map<string, number>();
  items.forEach(({ label }) => {
    const key = label.toLowerCase();
    totals.set(key, (totals.get(key) ?? 0) + 1);
  });
  const seen = new Map<string, number>();
  return items.map(item => {
    const key = item.label.toLowerCase();
    if ((totals.get(key) ?? 0) <= 1) return item;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return { ...item, label: `${item.label} ${count}` };
  });
};

export const buildStemFileName = (sourceName: string, stemLabel: string, extension: StemOutputFormat): string => {
  const base = sourceName.replace(/\.[^.]+$/, '').trim() || 'audio';
  const slug = stemLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'stem';
  return `${base}-${slug}.${extension}`;
};
