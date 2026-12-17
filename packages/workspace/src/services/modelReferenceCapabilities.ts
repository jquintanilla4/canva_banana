import { getSeedream55ModelProvider } from './seedream55Config';
import { Tool } from '../types';
import {
  getMaxReferenceImages,
  isGptImage25Model,
  normalizeFalModelId,
} from './modelConfig';
import { isIdeogram46Model } from './ideogram46Config';
import { isNanoBanana3Model } from './nanoBanana3Config';
import { GROK_IMAGINE_IMAGE_MODEL_ID } from './grokImageConfig';
import { isKrea3Model } from './krea3Config';

export interface ModelReferenceCapabilities {
  referenceCapacity: number; // Source image is already excluded from this count.
  annotationSlots: number;
  availableReferenceSlots: number;
}

export const getModelReferenceCapabilities = (
  modelId: string | undefined,
  tool: Tool = Tool.SELECTION,
): ModelReferenceCapabilities => {
  const normalizedModelId = normalizeFalModelId(modelId);
  const referenceCapacity = getMaxReferenceImages(normalizedModelId);
  const annotationUsesReferenceSlot = getSeedream55ModelProvider(normalizedModelId)
    || isGptImage25Model(normalizedModelId)
    || isKrea3Model(normalizedModelId)
    || isIdeogram46Model(normalizedModelId)
    || isNanoBanana3Model(normalizedModelId)
    || normalizedModelId === GROK_IMAGINE_IMAGE_MODEL_ID;
  const annotationSlots = annotationUsesReferenceSlot && tool === Tool.ANNOTATE ? 1 : 0;
  return {
    referenceCapacity,
    annotationSlots,
    availableReferenceSlots: Math.max(0, referenceCapacity - annotationSlots),
  };
};
