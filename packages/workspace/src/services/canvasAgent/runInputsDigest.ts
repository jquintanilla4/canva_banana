import type { CanvasImage, GenerationInputs, Path } from '../../types';
import { toPicturePaths } from '../../utils/annotationPaths';
import { getDrawnGeometry } from '../drawnGeometry';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const hashText = (text: string, seed = FNV_OFFSET) => {
  let hash = seed;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash;
};

export type PathsDigest = { count: number; hash: string };

export const digestPaths = (paths: readonly Path[]): PathsDigest => {
  const hash = paths.reduce((seed, path) => hashText(
    `${path.tool}|${path.color}|${path.size}|${path.points.map(point => `${point.x},${point.y}`).join(';')}/`,
    seed,
  ), FNV_OFFSET);
  return { count: paths.length, hash: hash.toString(16) };
};

export const digestSentStrokes = (paths: readonly Path[], picture: CanvasImage | null | undefined): PathsDigest => (
  digestPaths(picture ? toPicturePaths(paths, picture) : paths)
);

export const createIdentityTokens = () => {
  const tokens = new WeakMap<object, number>();
  let next = 0;
  return (value: object | undefined | null) => {
    if (!value) return null;
    const existing = tokens.get(value);
    if (existing !== undefined) return existing;
    next += 1;
    tokens.set(value, next);
    return next;
  };
};

export const describeItemContent = (
  items: readonly CanvasImage[],
  ids: readonly string[],
  tokenOf: ReturnType<typeof createIdentityTokens>,
) => [...new Set(ids)].sort().map(id => {
  const item = items.find(candidate => candidate.id === id);
  return item ? [id, item.mediaType, item.rotation, item.naturalWidth, item.naturalHeight, tokenOf(item.file), getDrawnGeometry(item)] : [id, null];
});

export const collectGenerationInputIds = (inputs: GenerationInputs | undefined): string[] => {
  if (!inputs) return [];
  const single = [inputs.primaryImageId, inputs.videoLastFrameImageId, inputs.sourceVideoId, inputs.sourceAudioId];
  const lists = [inputs.referenceImageIds, inputs.referenceVideoIds, inputs.referenceAudioIds, inputs.elementImageIds];
  return [...single, ...lists.flat()].filter((id): id is string => typeof id === 'string' && id.length > 0);
};
