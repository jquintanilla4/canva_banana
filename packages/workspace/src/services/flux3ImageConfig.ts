import type { Flux3ImageAspectRatio, Flux3ImageResolution, FluxImageBoundingBox } from '../types';

export const FLUX_3_TEXT_TO_IMAGE_MODEL_ID = 'blackforestlabs/flux-3.1/text-to-image' as const;
export const FLUX_3_EDIT_IMAGE_MODEL_ID = 'blackforestlabs/flux-3.1/edit-image' as const;
export const FLUX3_IMAGE_MAX_INPUTS = 10;

export const FLUX3_IMAGE_ASPECT_RATIO_OPTIONS: ReadonlyArray<{ value: Flux3ImageAspectRatio; label: string }> = ([
  'auto', '21:9', '2:1', '16:9', '3:2', '7:5', '4:3', '5:4', '1:1', '4:5', '3:4', '5:7', '2:3', '9:16', '1:2',
] as const).map(value => ({ value, label: value === 'auto' ? 'Auto' : value }));

export const FLUX3_IMAGE_RESOLUTION_OPTIONS: ReadonlyArray<{ value: Flux3ImageResolution; label: string }> = [
  { value: '1k', label: '1K' },
  { value: '2k', label: '2K' },
  { value: '4k', label: '4K' },
];

export const isFlux3ImageAspectRatio = (value: unknown): value is Flux3ImageAspectRatio =>
  FLUX3_IMAGE_ASPECT_RATIO_OPTIONS.some(option => option.value === value);
export const isFlux3ImageResolution = (value: unknown): value is Flux3ImageResolution =>
  FLUX3_IMAGE_RESOLUTION_OPTIONS.some(option => option.value === value);

const FLUX3_IMAGE_EQUIVALENT_SQUARE_SIDES: Record<Flux3ImageResolution, number> = {
  '1k': 1024,
  '2k': 2048,
  '4k': 4096,
};

export const getFlux3ImageLayoutWidthLimit = (resolution: Flux3ImageResolution, aspectRatio: number): number =>
  FLUX3_IMAGE_EQUIVALENT_SQUARE_SIDES[resolution] * Math.sqrt(aspectRatio);

export const getFlux3ImageSelectorModelId = (value: string | undefined): typeof FLUX_3_TEXT_TO_IMAGE_MODEL_ID | undefined =>
  value === FLUX_3_TEXT_TO_IMAGE_MODEL_ID || value === FLUX_3_EDIT_IMAGE_MODEL_ID
    || value === 'blackforestlabs/flux-3/text-to-image' || value === 'blackforestlabs/flux-3/edit-image'
    || value === 'fal-ai/flux-2-max' || value === 'fal-ai/flux-2-max/edit'
    ? FLUX_3_TEXT_TO_IMAGE_MODEL_ID : undefined;

const LEGACY_SIZE_ASPECT_RATIOS = {
  landscape_4_3: '4:3',
  landscape_16_9: '16:9',
  portrait_4_3: '3:4',
  portrait_16_9: '9:16',
  square: '1:1',
  square_hd: '1:1',
} as const;

export const resolveFlux3ImageSettings = (options: {
  flux3ImageAspectRatio?: unknown;
  flux3ImageResolution?: unknown;
  flux2MaxImageSize?: unknown;
} = {}): { flux3ImageAspectRatio: Flux3ImageAspectRatio; flux3ImageResolution: Flux3ImageResolution } => {
  const legacySize = options.flux2MaxImageSize;
  const legacyAspectRatio = typeof legacySize === 'string' && Object.hasOwn(LEGACY_SIZE_ASPECT_RATIOS, legacySize)
    ? LEGACY_SIZE_ASPECT_RATIOS[legacySize as keyof typeof LEGACY_SIZE_ASPECT_RATIOS] : 'auto';
  return {
    flux3ImageAspectRatio: isFlux3ImageAspectRatio(options.flux3ImageAspectRatio) ? options.flux3ImageAspectRatio : legacyAspectRatio,
    flux3ImageResolution: normalizeFlux3ImageResolution(options.flux3ImageResolution) ?? '1k',
  };
};

export const FLUX_IMAGE_MAX_BOUNDING_BOXES = 32;
export const FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH = 500;
export const FLUX_IMAGE_BOX_LABEL_PATTERN = /^(?!image[0-9]+$)[a-z][a-z0-9_]{0,63}$/i;

export const isFluxImageBoxLabel = (value: string): boolean => FLUX_IMAGE_BOX_LABEL_PATTERN.test(value);

export const normalizeFlux3ImageResolution = (value: unknown): Flux3ImageResolution | undefined =>
  value === '768sq' ? '1k' : value === '1.5k' ? '2k' : isFlux3ImageResolution(value) ? value : undefined;

const CJK_MENTION_BOUNDARY = '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}]';
const MENTION_PREFIX_BOUNDARY = `(^|${CJK_MENTION_BOUNDARY}|[^\\p{L}\\p{N}_.+@-])`;
const MENTION_EMAIL_DOMAIN = '\\.[\\p{L}\\p{N}]';
const MENTION_SUFFIX_BOUNDARY = `(?!${MENTION_EMAIL_DOMAIN})(?=$|${CJK_MENTION_BOUNDARY}|[^\\p{L}\\p{N}_@-])`;
const MENTION_EMAIL_SUFFIX_PATTERN = new RegExp(`^[A-Za-z0-9_]*${MENTION_EMAIL_DOMAIN}`, 'u');
const ACTIVE_PROMPT_MENTION_PATTERN = new RegExp(`${MENTION_PREFIX_BOUNDARY}@([A-Za-z0-9_]*)$`, 'u');
const MENTION_PREFIX_PATTERN = new RegExp(`${MENTION_PREFIX_BOUNDARY}$`, 'u');
const MENTION_SUFFIX_PATTERN = new RegExp(`^${MENTION_SUFFIX_BOUNDARY}`, 'u');

export const isPromptMentionPrefix = (value: string): boolean => MENTION_PREFIX_PATTERN.test(value);
export const isPromptMentionSuffix = (value: string): boolean => MENTION_SUFFIX_PATTERN.test(value);

export const getActivePromptMention = (value: string, caret: number): { startIndex: number; query: string } | null => {
  if (MENTION_EMAIL_SUFFIX_PATTERN.test(value.slice(caret))) return null;
  const match = ACTIVE_PROMPT_MENTION_PATTERN.exec(value.slice(0, caret));
  return match ? { startIndex: match.index + match[1].length, query: match[2] } : null;
};

export const replaceFluxImageBoxMentions = (prompt: string, label: string, replacement: string): string => {
  if (!isFluxImageBoxLabel(label)) return prompt;
  const mention = new RegExp(`${MENTION_PREFIX_BOUNDARY}@${label}${MENTION_SUFFIX_BOUNDARY}`, 'giu');
  return prompt.replace(mention, (_match, prefix: string) => `${prefix}${replacement}`);
};

export const restoreFluxImageBoxMention = (prompt: string, label: string, before: string, after: string, renamedLabel?: string): string => {
  if (!isFluxImageBoxLabel(label) || (renamedLabel && !isFluxImageBoxLabel(renamedLabel))) return prompt;
  const originalLabel = renamedLabel ? `@(?:${label}|${renamedLabel})` : `@?${label}`;
  const changedLabel = renamedLabel ? `@${renamedLabel}` : label;
  const original = [...before.matchAll(new RegExp(`${MENTION_PREFIX_BOUNDARY}${originalLabel}${MENTION_SUFFIX_BOUNDARY}`, 'giu'))];
  const candidate = new RegExp(`${MENTION_PREFIX_BOUNDARY}${changedLabel}${MENTION_SUFFIX_BOUNDARY}`, 'giu');
  const previous = [...after.matchAll(candidate)];
  if (!previous.length || original.length !== previous.length || prompt.match(candidate)?.length !== previous.length) return prompt;
  const leadingWord = (text: string, start: number) => text.slice(0, start).toLowerCase().match(/[\p{L}\p{N}_]+[^\p{L}\p{N}_]*$/u)?.[0];
  const trailingWord = (text: string, end: number) => text.slice(end).toLowerCase().match(/^[^\p{L}\p{N}_]*[\p{L}\p{N}_]+/u)?.[0];
  let index = 0;
  return prompt.replace(candidate, (match, prefix: string, offset: number) => {
    const { 0: token, 1: originalPrefix } = original[index];
    const old = previous[index++];
    const mention = token.slice(originalPrefix.length);
    if (mention.toLowerCase() !== `@${label.toLowerCase()}`) return match;
    const leading = leadingWord(after, old.index + old[1].length);
    const trailing = trailingWord(after, old.index + old[0].length);
    return (leading && leading === leadingWord(prompt, offset + prefix.length))
      || (trailing && trailing === trailingWord(prompt, offset + match.length)) ? prefix + mention : match;
  });
};

export const normalizeFluxImageBoundingBoxes = (value: unknown): FluxImageBoundingBox[] => {
  if (!Array.isArray(value)) return [];
  const boxes: FluxImageBoundingBox[] = [];
  const labels = new Set<string>();
  for (const entry of value) {
    if (boxes.length >= FLUX_IMAGE_MAX_BOUNDING_BOXES) break;
    if (!entry || typeof entry !== 'object' || !('label' in entry) || typeof entry.label !== 'string'
      || !isFluxImageBoxLabel(entry.label) || labels.has(entry.label.toLowerCase())
      || !('description' in entry) || typeof entry.description !== 'string' || !entry.description.trim()
      || Array.from(entry.description).length > FLUX_IMAGE_BOX_DESCRIPTION_MAX_LENGTH
      || !('box' in entry) || !entry.box || typeof entry.box !== 'object') continue;
    const { box } = entry;
    if (!('xMin' in box) || !('yMin' in box) || !('xMax' in box) || !('yMax' in box)) continue;
    const { xMin, yMin, xMax, yMax } = box;
    if (typeof xMin !== 'number' || typeof yMin !== 'number' || typeof xMax !== 'number' || typeof yMax !== 'number'
      || ![xMin, yMin, xMax, yMax].every(Number.isFinite)
      || xMin < 0 || yMin < 0 || xMax > 1 || yMax > 1 || xMin >= xMax || yMin >= yMax) continue;
    labels.add(entry.label.toLowerCase());
    boxes.push({ label: entry.label, description: entry.description, box: { xMin, yMin, xMax, yMax } });
  }
  return boxes;
};
