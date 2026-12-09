import { getBlindTestModelLabel, type BlindTestMapping } from '../blindTestService';
import { getPromptBarModelOptions } from '../promptBarConfig';

const blindTestKeys = new WeakMap<BlindTestMapping, string>();

export const blindTestKeyOf = (mapping: BlindTestMapping | undefined): string | null => {
  if (!mapping) return null;
  const existing = blindTestKeys.get(mapping);
  if (existing) return existing;
  const key = crypto.randomUUID();
  blindTestKeys.set(mapping, key);
  return key;
};

export type ModelNames = {
  hidden: boolean;
  exposeId: (modelId: string) => string;
  resolveId: (agentModelId: string) => string | null;
  describe: (modelId: string | undefined, label: string | undefined) => string | undefined;
  scrub: (text: string, replacement?: string) => string;
};

const PROVIDER_WORDS = ['Jimeng', 'Volcengine', 'TokenHub', 'Ark', 'Qianwen', 'BytePlus', 'ByteDance', 'Doubao', 'JM', 'VE', 'QW', 'FAL', 'Veo', 'Nano Banana'];
const MODEL_REPLACEMENT = 'the model';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const brandWordsOf = (labels: readonly string[]) => [...new Set([
  ...labels.map(label => label.split(/\s+/)[0]).filter(word => /[a-z]/i.test(word) && word.length >= 3),
  ...PROVIDER_WORDS,
])].sort((a, b) => b.length - a.length);

const brandPattern = (words: readonly string[], flags: string) => (words.length === 0 ? null
  : new RegExp(`(?<![A-Za-z0-9])(?:${words.map(escapeRegExp).join('|')})(?:[\\s-]*v?\\d+(?:\\.\\d+)*[a-z]*)?(?:\\s*\\([^)]*\\))?(?![A-Za-z])`, flags));

export const createModelNameScrubber = (labels: readonly string[]) => {
  const words = brandWordsOf(labels);
  const patterns = [
    brandPattern(words.filter(word => word.length >= 4), 'gi'),
    brandPattern(words.filter(word => word.length < 4), 'g'),
  ].filter((pattern): pattern is RegExp => pattern !== null);
  return (text: string, replacement = MODEL_REPLACEMENT) => {
    const scrubbed = patterns.reduce((current, pattern) => current.replace(pattern, () => replacement), text);
    const repeated = new RegExp(`${escapeRegExp(replacement)}(?:\\s+${escapeRegExp(replacement)})+`, 'g');
    return scrubbed.replace(repeated, () => replacement);
  };
};

let defaultScrubber: ((text: string, replacement?: string) => string) | null = null;

const scrubModelNames = (text: string, replacement?: string) => {
  defaultScrubber ??= createModelNameScrubber([...getPromptBarModelOptions('image', true), ...getPromptBarModelOptions('video', true)].map(option => option.label));
  return defaultScrubber(text, replacement);
};

export const PLAIN_MODEL_NAMES: ModelNames = {
  hidden: false,
  exposeId: modelId => modelId,
  resolveId: agentModelId => agentModelId,
  describe: (modelId, label) => label ?? modelId,
  scrub: text => text,
};

export const blindModelNames = (mapping: BlindTestMapping): ModelNames => ({
  hidden: true,
  exposeId: modelId => getBlindTestModelLabel(modelId, mapping),
  resolveId: agentModelId => [...mapping].find(([, codename]) => codename === agentModelId)?.[0] ?? null,
  describe: modelId => (modelId ? getBlindTestModelLabel(modelId, mapping) : undefined),
  scrub: scrubModelNames,
});
