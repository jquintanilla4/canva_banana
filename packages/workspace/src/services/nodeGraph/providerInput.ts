import type { GenerationInputs, GenerationProviderId } from '../../types';
import type { GenerationTransferOptions } from '../../utils/generationTransferSettings';
import { getModelUiCapabilities } from '../modelCapabilities';
import { isFalVideoModelId } from '../modelConfig';
import type { NodeRecipe } from './types';

type NodeProviderInput = Pick<GenerationInputs, 'provider' | 'falOptions' | 'volcengineOptions' | 'jimengOptions'>;

export const getRecipeProvider = ({ provider, modelId }: Pick<NodeRecipe, 'provider' | 'modelId'>): GenerationProviderId => (
  provider === 'google' ? 'google' : getModelUiCapabilities(modelId).provider
);

export const buildNodeProviderInput = (
  recipe: Pick<NodeRecipe, 'provider' | 'modelId'>,
  options: GenerationTransferOptions,
): NodeProviderInput => {
  const provider = getRecipeProvider(recipe);
  if (isFalVideoModelId(recipe.modelId)) {
    if (provider === 'volcengine') return { provider, volcengineOptions: options };
    if (provider === 'jimeng') return { provider, jimengOptions: options };
  }
  return { provider, falOptions: options };
};
