import { describe, expect, it } from 'vitest';
import { Tool, type GenerationInputs } from '../../../types';
import { SEEDANCE_2_VIDEO_MODEL_ID, WAN_27_VIDEO_MODEL_ID } from '../../modelConfig';
import { normalizeSnapshotImageMetadata } from '../../snapshotService';
import { assignGroupKeys, getSavedRecipe, graphSignature, hashRecipeSignature, stableJson } from '../recipeSignature';
import { generateNode, graphOf, imageRecipe, videoRecipe } from './fixtures';

const signatureOf = (generation: GenerationInputs) => getSavedRecipe(generation)?.signature;

const reload = (generation: GenerationInputs): GenerationInputs => {
  const saved: GenerationInputs = JSON.parse(JSON.stringify(generation));
  const restored = normalizeSnapshotImageMetadata({ source: 'generated', generation: saved })?.generation;
  if (!restored) throw new Error('The recipe did not survive a reload');
  return restored;
};

const referenceHash = (text: string) => {
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash ^ BigInt(text.charCodeAt(index))) * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return (hash & 0xffffffffffffn).toString(16).padStart(12, '0');
};

describe('recipe signatures', () => {
  it('ignores key order and fields that describe one result', () => {
    const recipe = videoRecipe({ primaryImageId: 'a' });
    const sameRun = {
      ...Object.fromEntries(Object.entries(recipe).reverse()),
      url: 'https://example.test/result.mp4',
      modelLabel: 'Another label',
      fluxImageRetryPlacement: { anchor: { x: 1, y: 2 } },
      seedanceFinal: { draftId: 'draft', resolution: '1080p' },
    } as GenerationInputs;
    expect(signatureOf(sameRun)).toBe(signatureOf(recipe));
  });

  it.each<[string, Partial<GenerationInputs>]>([
    ['prompt', { prompt: 'A blue fox' }],
    ['model', { modelId: WAN_27_VIDEO_MODEL_ID }],
    ['setting', { falOptions: { flux3Variant: 'smart', flux3Duration: '10' } }],
    ['input', { primaryImageId: 'b' }],
    ['input role', { primaryImageId: undefined, videoLastFrameImageId: 'a' }],
  ])('changes with the %s', (_field, change) => {
    const recipe = videoRecipe({ primaryImageId: 'a' });
    expect(signatureOf({ ...recipe, ...change })).not.toBe(signatureOf(recipe));
  });

  it('keeps the order of references', () => {
    expect(signatureOf(videoRecipe({ referenceImageIds: ['a', 'b'] })))
      .not.toBe(signatureOf(videoRecipe({ referenceImageIds: ['b', 'a'] })));
  });

  it.each<[string, GenerationInputs]>([
    ['untrimmed prompt and empty fields', imageRecipe({ prompt: '  fox ', primaryImageId: undefined, referenceImageIds: [], videoLastFrameImageId: null })],
    ['image edit strokes', imageRecipe({
      kind: 'image_edit', primaryImageId: 'a', originalSourceImageId: 'a', editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPathSpace: 'picture',
      editPaths: [{ points: [{ x: 1, y: 2 }], color: '#fff', size: 4, tool: Tool.BRUSH }],
    })],
    ['options the snapshot drops', imageRecipe({ falOptions: { numImages: 2, seedance2VolcengineModel: 'fast' } })],
    ['Volcengine options', videoRecipe({
      provider: 'volcengine', modelId: SEEDANCE_2_VIDEO_MODEL_ID, falOptions: undefined,
      volcengineOptions: { seedance2VolcengineModel: 'fast', seedance2Duration: '5', seedance2OutputFormat: 'mov' },
    })],
  ])('survives saving and reopening with %s', (_case, recipe) => {
    const once = reload(recipe);
    expect(signatureOf(once)).toBe(signatureOf(recipe));
    expect(signatureOf(reload(once))).toBe(signatureOf(recipe));
  });

  it('rejects a recipe the snapshot reader would reject', () => {
    const broken: GenerationInputs = JSON.parse('{"prompt":"fox","primaryImageId":"a"}');
    expect(getSavedRecipe(broken)).toBeNull();
  });

  it.each(['', 'a', 'fox and hound', '狐と猟犬 🦊', 'x'.repeat(5000)])('hashes to the low 48 bits of FNV-1a', text => {
    expect(hashRecipeSignature(text)).toBe(referenceHash(text));
    expect(hashRecipeSignature(text)).toMatch(/^[0-9a-f]{12}$/);
  });

  it('separates colliding keys the same way for any input order', () => {
    const collide = () => 'same';
    const keys = assignGroupKeys(['b', 'c', 'a', 'b'], collide);
    expect(Object.fromEntries(keys)).toEqual({ a: 'same', b: 'same-2', c: 'same-3' });
    expect(new Map([...assignGroupKeys(['c', 'a', 'b'], collide)].sort())).toEqual(new Map([...keys].sort()));
  });

  it('sorts nested keys but not lists', () => {
    expect(stableJson({ b: [{ d: 1, c: 2 }, 0], a: undefined })).toBe('{"b":[{"c":2,"d":1},0]}');
  });

  it('tells graphs apart by content', () => {
    const graph = graphOf({ nodes: [generateNode('a')] });
    expect(graphSignature(graph)).toBe(graphSignature(graphOf({ nodes: [generateNode('a')] })));
    expect(graphSignature({ ...graph, positions: { a: { x: 1, y: 0 } } })).not.toBe(graphSignature(graph));
  });
});
