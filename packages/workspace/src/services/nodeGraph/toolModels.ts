import { CRYSTAL_UPSCALER_MODEL_ID, SEEDVR_UPSCALER_MODEL_ID, type FalModelId } from '../modelConfig';
import { isNanoBanana3Model, NANO_BANANA_3_MODEL_ID, resolveNanoBanana3Settings } from '../nanoBanana3Config';
import { SEEDREAM_55_MODEL_ID, SEEDREAM_55_VOLCENGINE_MODEL_ID } from '../seedream55Config';
import type { ImageToolKind, NodeRecipe } from './types';

const TOOL_MODEL_IDS: Record<ImageToolKind, readonly FalModelId[]> = {
  upscale: [SEEDVR_UPSCALER_MODEL_ID, CRYSTAL_UPSCALER_MODEL_ID, NANO_BANANA_3_MODEL_ID],
  layerize: [SEEDREAM_55_MODEL_ID, SEEDREAM_55_VOLCENGINE_MODEL_ID, NANO_BANANA_3_MODEL_ID],
  removeBackground: [],
};

export const IMAGE_TOOLS: readonly ImageToolKind[] = ['upscale', 'removeBackground', 'layerize'];

export const getToolModelIds = (tool: ImageToolKind): readonly FalModelId[] => TOOL_MODEL_IDS[tool];

export const getToolOptions = (tool: ImageToolKind, modelId: string, options: NodeRecipe['options']): NodeRecipe['options'] => (
  isNanoBanana3Model(modelId)
    ? { ...options, nanoBanana3: { ...resolveNanoBanana3Settings(options.nanoBanana3), mode: tool === 'layerize' ? 'layers' : 'upsample' } } : options
);

export const getUpscaleLabel = ({ modelId, options }: NodeRecipe): string | undefined => (
  modelId === NANO_BANANA_3_MODEL_ID || options.scaleFactor === undefined ? undefined : `${options.scaleFactor}×`
);
