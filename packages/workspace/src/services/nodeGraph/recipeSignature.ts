import type { GenerationInputs } from '../../types';
import { normalizeSnapshotImageMetadata } from '../snapshotService';
import type { NodeGraphState } from './types';

export type SavedRecipe = { generation: GenerationInputs; signature: string };

const sortObjectKeys = (_key: string, value: unknown): unknown => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)))
    : value
);

export const stableJson = (value: unknown): string => JSON.stringify(value, sortObjectKeys);

const signRecipe = (generation: GenerationInputs): string => stableJson({
  ...generation,
  seedanceDraft: undefined,
  seedanceFinal: undefined,
  fluxImageRetryPlacement: undefined,
  modelLabel: undefined,
  url: undefined,
});

const savedRecipes = new WeakMap<GenerationInputs, SavedRecipe | null>();

const readRecipe = (saved: GenerationInputs): SavedRecipe | null => {
  const generation = normalizeSnapshotImageMetadata({ source: 'generated', generation: saved })?.generation;
  return generation ? { generation, signature: signRecipe(generation) } : null;
};

export const getSavedRecipe = (saved: GenerationInputs): SavedRecipe | null => {
  const known = savedRecipes.get(saved);
  if (known !== undefined) return known;
  const recipe = readRecipe(saved);
  savedRecipes.set(saved, recipe);
  return recipe;
};

const toHex16 = (value: number): string => value.toString(16).padStart(4, '0');

export const hashRecipeSignature = (signature: string): string => {
  let low = 0x2325;
  let middle = 0x8422;
  let high = 0x9ce4;
  for (let index = 0; index < signature.length; index += 1) {
    low ^= signature.charCodeAt(index);
    const nextLow = low * 0x1b3;
    const nextMiddle = middle * 0x1b3 + (nextLow >>> 16);
    const nextHigh = high * 0x1b3 + (nextMiddle >>> 16) + ((low & 0xff) << 8);
    low = nextLow & 0xffff;
    middle = nextMiddle & 0xffff;
    high = nextHigh & 0xffff;
  }
  return `${toHex16(high)}${toHex16(middle)}${toHex16(low)}`;
};

export const assignGroupKeys = (
  signatures: Iterable<string>,
  hash: (signature: string) => string = hashRecipeSignature,
): ReadonlyMap<string, string> => {
  const uses = new Map<string, number>();
  return new Map([...new Set(signatures)].sort().map(signature => {
    const key = hash(signature);
    const use = (uses.get(key) ?? 0) + 1;
    uses.set(key, use);
    return [signature, use === 1 ? key : `${key}-${use}`];
  }));
};

const graphSignatures = new WeakMap<NodeGraphState, string>();

export const graphSignature = (graph: NodeGraphState): string => {
  const known = graphSignatures.get(graph);
  if (known !== undefined) return known;
  const signature = JSON.stringify(graph);
  graphSignatures.set(graph, signature);
  return signature;
};
