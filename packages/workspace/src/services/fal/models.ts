import { normalizeNanoBananaEndpoint } from '../nanoBananaConfig';
import { getNanoBanana3SelectorModelId } from '../nanoBanana3Config';
import { getFlux3ImageSelectorModelId } from '../flux3ImageConfig';
import { getIdeogram46SelectorModelId } from '../ideogram46Config';
import { getKrea3SelectorModelId } from '../krea3Config';
import {
  GROK_IMAGINE_IMAGE_MODEL_ID,
  NANO_BANANA_PRO_EDIT_MODEL_ID,
  normalizeFalModelId,
  RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID,
} from '../modelConfig'; // Canonical model IDs.
import { getRuntimeConfig } from '../runtimeConfig'; // Shared web/desktop config.

export const RETIRED_SEEDREAM_5_MODEL_IDS: ReadonlySet<string> = new Set([
  'fal-ai/bytedance/seedream/v5/lite/text-to-image',
  'fal-ai/bytedance/seedream/v5/lite/edit',
  'bytedance/seedream/v5/pro/text-to-image',
  'bytedance/seedream/v5/pro/edit',
]);

const RETIRED_IMAGE_MODEL_IDS = new Set([
  'krea/v2/large/text-to-image',
  'openai/gpt-image-2',
  'openai/gpt-image-2/edit',
  ...RETIRED_SEEDREAM_5_MODEL_IDS,
  'fal-ai/bytedance/seedream/v4/edit',
  'fal-ai/bytedance/seedream/v4/text-to-image',
  'fal-ai/bytedance/seedream/v4.5/edit',
  'fal-ai/bytedance/seedream/v4.5/text-to-image',
  'fal-ai/wan/v2.7/pro/text-to-image',
  'fal-ai/wan/v2.7/pro/edit',
  'wan/v2.6/text-to-image',
  'wan/v2.6/image-to-image',
]); // Saved ids remain rejectable without exposing retired models as supported exports.
export const isRetiredImageModelId = (modelId: string | undefined): boolean =>
  !!modelId && RETIRED_IMAGE_MODEL_IDS.has(modelId);

export const assertSupportedImageModelId = (modelId: string | undefined): void => {
  if (isRetiredImageModelId(modelId)) {
    throw new Error('This image model is no longer supported. Select a supported image model and create a new generation.');
  }
};

const REMOVED_KLING_O1_IMAGE_MODEL_ID = 'fal-ai/kling-image/o1'; // Removed Kling image id.

export const normalizeModelId = (modelId: string | undefined): string | undefined => { // Normalize legacy ids.
  if (modelId === REMOVED_KLING_O1_IMAGE_MODEL_ID) {
    return undefined;
  }
  if (modelId === 'fal-ai/recraft/v4/pro/text-to-image') return RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID; // Upgrade legacy generation requests.
  if (normalizeFalModelId(modelId) === GROK_IMAGINE_IMAGE_MODEL_ID) return GROK_IMAGINE_IMAGE_MODEL_ID; // Share Grok selector aliases with the picker.
  return getIdeogram46SelectorModelId(modelId) ?? getKrea3SelectorModelId(modelId) ?? getFlux3ImageSelectorModelId(modelId) ?? getNanoBanana3SelectorModelId(modelId) ?? normalizeNanoBananaEndpoint(modelId);
};

export const getDefaultFalModelId = (): string => normalizeModelId(getRuntimeConfig().falModelId) || NANO_BANANA_PRO_EDIT_MODEL_ID; // Default edit model.
