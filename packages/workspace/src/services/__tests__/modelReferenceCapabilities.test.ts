import { describe, expect, it } from 'vitest';
import { Tool } from '../../types';
import { getModelReferenceCapabilities } from '../modelReferenceCapabilities';
import { getModelUiCapabilities } from '../modelCapabilities';
import {
  GPT_IMAGE_25_MODEL_ID,
  GROK_IMAGINE_IMAGE_MODEL_ID,
  GROK_IMAGINE_IMAGE_EDIT_MODEL_ID,
  IDEOGRAM_46_MODEL_ID,
  IDEOGRAM_46_EDIT_MODEL_ID,
  NANO_BANANA_3_MODEL_ID,
  NANO_BANANA_3_ENDPOINTS,
  GPT_IMAGE_26_MODEL_ID,
  MINIMAX_H3_VIDEO_MODEL_ID,
  getGptImage25Endpoint,
  getMaxReferenceImages,
} from '../modelConfig';

describe('model annotation reference capabilities', () => {
  it.each([
    { modelId: IDEOGRAM_46_MODEL_ID, capacity: 4 },
    { modelId: IDEOGRAM_46_EDIT_MODEL_ID, capacity: 4 },
    { modelId: NANO_BANANA_3_MODEL_ID, capacity: 13 },
    { modelId: NANO_BANANA_3_ENDPOINTS.edit, capacity: 13 },
    { modelId: 'ideogram/v4.5', capacity: 4 },
    { modelId: 'ideogram/v4.5/edit', capacity: 4 },
    { modelId: GROK_IMAGINE_IMAGE_MODEL_ID, capacity: 4 },
    { modelId: GROK_IMAGINE_IMAGE_EDIT_MODEL_ID, capacity: 4 },
    { modelId: GPT_IMAGE_25_MODEL_ID, capacity: 15 },
    { modelId: getGptImage25Endpoint('flare', 'edit'), capacity: 15 },
    { modelId: getGptImage25Endpoint('sunburst', 'text-to-image'), capacity: 15 },
  ])('reserves annotation without counting the source twice for $modelId', ({ modelId, capacity }) => {
    expect(getModelReferenceCapabilities(modelId)).toEqual({
      referenceCapacity: capacity, annotationSlots: 0, availableReferenceSlots: capacity,
    });
    expect(getModelReferenceCapabilities(modelId, Tool.ANNOTATE)).toEqual({
      referenceCapacity: capacity, annotationSlots: 1, availableReferenceSlots: capacity - 1,
    });
    if (modelId !== GROK_IMAGINE_IMAGE_EDIT_MODEL_ID) {
      const capabilities = getModelUiCapabilities(modelId);
      expect(capabilities.maxReferenceImages).toBe(capacity);
      expect(capabilities.referenceLimitToast?.(capacity - 1)?.message).toContain(`up to ${capacity - 1} references`);
    }
  });

  it.each([GPT_IMAGE_26_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID, undefined] as const)('leaves other model accounting unchanged for %s', modelId => {
    const capacity = getMaxReferenceImages(modelId);
    expect(getModelReferenceCapabilities(modelId, Tool.ANNOTATE)).toEqual({
      referenceCapacity: capacity, annotationSlots: 0, availableReferenceSlots: capacity,
    });
  });
});
