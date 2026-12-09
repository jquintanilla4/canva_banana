import type { MessageKey } from '../../../localization/index.mjs';
import type { FalImageSizeOption, GenerationFalOptions, GptImage25Background, GptImage25Quality, GptImage25Variant } from '../types';

export const GPT_IMAGE_25_MODEL_ID = 'openai/gpt-image-2.5' as const;
export const GPT_IMAGE_25_MAX_OUTPUT_IMAGES = 4;
export const GPT_IMAGE_25_NUM_IMAGE_OPTIONS = Array.from({ length: GPT_IMAGE_25_MAX_OUTPUT_IMAGES }, (_, index) => index + 1);
export const GPT_IMAGE_25_DEFAULTS = {
  gptImage25Variant: 'sunburst',
  gptImage25Quality: 'high',
  gptImage25Background: 'auto',
  imageSizeSelection: 'auto',
  numImages: 1,
} as const satisfies GenerationFalOptions;
export const isGptImage25Model = (modelId: string | undefined): boolean =>
  modelId === GPT_IMAGE_25_MODEL_ID || /^openai\/gpt-image-2\.5\/(flare|sunburst)\/(edit|text-to-image)$/.test(modelId ?? '');
export const getGptImage25Endpoint = <Variant extends GptImage25Variant, Mode extends 'edit' | 'text-to-image'>(variant: Variant, mode: Mode): `${typeof GPT_IMAGE_25_MODEL_ID}/${Variant}/${Mode}` =>
  `${GPT_IMAGE_25_MODEL_ID}/${variant}/${mode}`;
export const getGptImage25EndpointVariant = (modelId: string | undefined): GptImage25Variant | undefined =>
  modelId !== GPT_IMAGE_25_MODEL_ID && isGptImage25Model(modelId)
    ? modelId?.includes('/flare/') ? 'flare' : 'sunburst' : undefined;
export const GPT_IMAGE_25_IMAGE_SIZE_OPTIONS = [
  { value: 'auto', label: 'Auto (default)', labelKey: 'picker.autoDefault' },
  { value: 'landscape_16_9', label: 'Landscape 16:9 (1024x576)', labelKey: 'model.imageSize.landscape16x9' },
  { value: '2048x1152', label: 'HD Landscape 16:9 (2048x1152)', labelKey: 'model.imageSize.landscape16x9Hd' },
  { value: '2560x1440', label: '2K Landscape 16:9 (2560x1440)', labelKey: 'model.imageSize.landscape16x9_2k' },
  { value: '2048x2048', label: '2K Square (2048x2048)', labelKey: 'model.imageSize.square2k' },
  { value: '1440x2560', label: '2K Portrait (1440x2560)', labelKey: 'model.imageSize.portrait2k' },
  { value: '2688x1152', label: '2K Cinematic 21:9 (2688x1152)', labelKey: 'model.imageSize.cinematic2k' },
  { value: '1152x2048', label: 'HD Portrait (1152x2048)', labelKey: 'model.imageSize.portraitHd' },
  { value: '2016x864', label: 'HD Cinematic 21:9 (2016x864)', labelKey: 'model.imageSize.cinematicHd' },
  { value: 'landscape_4_3', label: 'Landscape 4:3 (1024x768)', labelKey: 'model.imageSize.landscape4x3' },
  { value: 'portrait_4_3', label: 'Portrait 3:4 (768x1024)', labelKey: 'model.imageSize.portrait3x4' },
  { value: 'square_hd', label: 'Square HD (1024x1024)', labelKey: 'model.imageSize.squareHd' },
  { value: '1344x576', label: 'Cinematic 21:9 (1344x576)', labelKey: 'model.imageSize.cinematic' },
] as const satisfies ReadonlyArray<{ value: FalImageSizeOption; label: string; labelKey: MessageKey }>;
export type GptImage25ImageSize = (typeof GPT_IMAGE_25_IMAGE_SIZE_OPTIONS)[number]['value'];
export const GPT_IMAGE_25_VARIANT_OPTIONS = [
  { value: 'flare', label: 'Flare' },
  { value: 'sunburst', label: 'Sunburst' },
] as const satisfies ReadonlyArray<{ value: GptImage25Variant; label: string }>;
export const isGptImage25Variant = (value: unknown): value is GptImage25Variant =>
  GPT_IMAGE_25_VARIANT_OPTIONS.some(option => option.value === value);
export const GPT_IMAGE_25_BACKGROUND_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'transparent', label: 'Transparent' },
  { value: 'opaque', label: 'Opaque' },
] as const satisfies ReadonlyArray<{ value: GptImage25Background; label: string }>;
export const isGptImage25Background = (value: unknown): value is GptImage25Background =>
  GPT_IMAGE_25_BACKGROUND_OPTIONS.some(option => option.value === value);
export const GPT_IMAGE_25_QUALITY_OPTIONS = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'XHigh' },
  { value: 'max', label: 'Max' },
] as const satisfies ReadonlyArray<{ value: GptImage25Quality; label: string }>;
export const isGptImage25Quality = (value: unknown): value is GptImage25Quality =>
  GPT_IMAGE_25_QUALITY_OPTIONS.some(option => option.value === value);
