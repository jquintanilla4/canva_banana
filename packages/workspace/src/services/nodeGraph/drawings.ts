import { Tool, type CanvasImage, type FluxImageBoundingBox, type Ideogram46ContextWindowBox, type Path } from '../../types';
import { toCanvasPaths, toPicturePaths } from '../../utils/annotationPaths';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID, getFlux3ImageSelectorModelId, replaceFluxImageBoxMentions } from '../flux3ImageConfig';
import { clampIdeogram46ContextWindowBox, isIdeogram46Model } from '../ideogram46Config';
import { getRecipeCapabilities } from './nodeCapabilities';
import type { DrawingKind, DrawingOwner, NodeRecipe, NodeRecipeExtras } from './types';

export type NodeDrawing = { kind: DrawingKind; count: number; itemId?: string; isUsed: boolean };

export type RegionMentions = { remove?: readonly string[]; rename?: { from: string; to: string } };

type Size = { width: number; height: number };
type SizedItem = Pick<CanvasImage, 'id' | 'width' | 'height' | 'naturalWidth' | 'naturalHeight'>;

const NO_PATHS: readonly Path[] = [];
const NO_REGIONS: readonly FluxImageBoundingBox[] = [];

export const getPictureSize = ({ naturalWidth, naturalHeight, width, height }: Omit<SizedItem, 'id'>): Size => ({
  width: naturalWidth || width, height: naturalHeight || height,
});

const getOwner = (item: SizedItem): DrawingOwner => ({ itemId: item.id, ...getPictureSize(item) });

const isFlux3Image = ({ provider, modelId }: NodeRecipe): boolean => (
  provider !== 'google' && getFlux3ImageSelectorModelId(modelId) === FLUX_3_TEXT_TO_IMAGE_MODEL_ID
);

export const supportsDrawing = (recipe: NodeRecipe, kind: DrawingKind): boolean => {
  switch (kind) {
    case 'strokes': return recipe.modelMode === 'image' && getRecipeCapabilities(recipe).supportsAnnotate;
    case 'regions': return isFlux3Image(recipe);
    default: return recipe.provider !== 'google' && isIdeogram46Model(recipe.modelId);
  }
};

export const getRegions = ({ options }: NodeRecipe): readonly FluxImageBoundingBox[] => options.fluxImageBoundingBoxes ?? NO_REGIONS;

const isBoxInUse = ({ options }: NodeRecipe): boolean => (
  options.ideogram46EditPrecision === 'high' && options.ideogram46ContextWindow === 'box' && Boolean(options.ideogram46ContextWindowBox)
);

const isMark = ({ tool, points }: Path): boolean => tool !== Tool.ERASE && points.length > 0;

const countDrawing = (recipe: NodeRecipe, kind: DrawingKind): number => {
  switch (kind) {
    case 'strokes': return recipe.extras?.editTool === Tool.ANNOTATE ? (recipe.extras.editPaths ?? NO_PATHS).filter(isMark).length : 0;
    case 'regions': return getRegions(recipe).length;
    default: return isBoxInUse(recipe) ? 1 : 0;
  }
};

const DRAWING_KINDS: readonly DrawingKind[] = ['strokes', 'regions', 'contextWindow'];

export const listDrawings = (recipe: NodeRecipe): NodeDrawing[] => DRAWING_KINDS.flatMap(kind => {
  const count = countDrawing(recipe, kind);
  if (count === 0) return [];
  const itemId = recipe.extras?.drawnOn?.[kind]?.itemId;
  return [{ kind, count, ...(itemId ? { itemId } : {}), isUsed: supportsDrawing(recipe, kind) }];
});

const isMadeOn = (owner: DrawingOwner | undefined, item: SizedItem): boolean => {
  if (owner?.itemId !== item.id) return false;
  const { width, height } = getPictureSize(item);
  return owner.width === undefined || (owner.width === width && owner.height === height);
};

const NEEDS_OWNER: Record<DrawingKind, boolean> = { strokes: true, regions: false, contextWindow: false };

export const getMisplacedDrawings = (recipe: NodeRecipe, source: SizedItem | undefined): DrawingKind[] => (
  listDrawings(recipe).filter(({ kind, isUsed }) => {
    if (!isUsed) return false;
    const owner = recipe.extras?.drawnOn?.[kind];
    if (!source) return kind === 'strokes';
    return owner || NEEDS_OWNER[kind] ? !isMadeOn(owner, source) : false;
  }).map(({ kind }) => kind)
);

export const withExtras = (recipe: NodeRecipe, extras: NodeRecipeExtras): NodeRecipe => {
  const { extras: _previous, ...rest } = recipe;
  const kept = Object.entries(extras).filter(([, value]) => value !== undefined);
  return kept.length > 0 ? { ...rest, extras: Object.fromEntries(kept) } : rest;
};

const withOwner = (recipe: NodeRecipe, kind: DrawingKind, owner: DrawingOwner | undefined): NodeRecipe => {
  const owners = Object.entries({ ...recipe.extras?.drawnOn, [kind]: owner }).filter(([, value]) => value);
  return withExtras(recipe, { ...recipe.extras, drawnOn: owners.length > 0 ? Object.fromEntries(owners) : undefined });
};

const withoutOption = (recipe: NodeRecipe, key: 'fluxImageBoundingBoxes' | 'ideogram46ContextWindowBox'): NodeRecipe => {
  const { [key]: _removed, ...options } = recipe.options;
  return { ...recipe, options };
};

const dropMentions = (recipe: NodeRecipe, { remove = [], rename }: RegionMentions): NodeRecipe => {
  const cleared = remove.reduce((text, label) => replaceFluxImageBoxMentions(text, label, label), recipe.prompt);
  const prompt = rename ? replaceFluxImageBoxMentions(cleared, rename.from, `@${rename.to}`) : cleared;
  return prompt === recipe.prompt ? recipe : { ...recipe, prompt };
};

export const clearDrawing = (recipe: NodeRecipe, kind: DrawingKind): NodeRecipe => {
  if (kind === 'strokes') {
    const { editAppMode: _mode, editTool: _tool, editPaths: _paths, editPathSpace: _space, ...extras } = recipe.extras ?? {};
    return withOwner(withExtras(recipe, extras), kind, undefined);
  }
  if (kind === 'regions') {
    const labels = getRegions(recipe).map(({ label }) => label);
    return withOwner(withoutOption(dropMentions(recipe, { remove: labels }), 'fluxImageBoundingBoxes'), kind, undefined);
  }
  const cleared = withOwner(withoutOption(recipe, 'ideogram46ContextWindowBox'), kind, undefined);
  return { ...cleared, options: { ...cleared.options, ideogram46ContextWindow: 'auto' } };
};

export const clearDrawings = (recipe: NodeRecipe, kinds: readonly DrawingKind[]): NodeRecipe => kinds.reduce(clearDrawing, recipe);

export const getPicturePaths = ({ extras }: NodeRecipe, item: CanvasImage): readonly Path[] => {
  if (extras?.editTool !== Tool.ANNOTATE || !extras.editPaths) return NO_PATHS;
  return extras.editPathSpace === 'picture' ? extras.editPaths : toPicturePaths(extras.editPaths, item);
};

export const readStrokes = (recipe: NodeRecipe, item: CanvasImage): Path[] => toCanvasPaths(getPicturePaths(recipe, item), item);

const setStrokes = (recipe: NodeRecipe, picturePaths: readonly Path[], item: CanvasImage): NodeRecipe => (
  !picturePaths.some(isMark) ? clearDrawing(recipe, 'strokes') : withOwner(withExtras(recipe, {
    ...recipe.extras, editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPaths: [...picturePaths], editPathSpace: 'picture',
  }), 'strokes', getOwner(item))
);

export const captureStrokes = (recipe: NodeRecipe, canvasPaths: readonly Path[], item: CanvasImage): NodeRecipe => (
  setStrokes(recipe, toPicturePaths(canvasPaths, item), item)
);

export const addStrokes = (recipe: NodeRecipe, canvasPaths: readonly Path[], item: CanvasImage): NodeRecipe => (
  canvasPaths.length === 0 ? recipe : setStrokes(recipe, [...getPicturePaths(recipe, item), ...toPicturePaths(canvasPaths, item)], item)
);

export const captureRegions = (
  recipe: NodeRecipe,
  regions: readonly FluxImageBoundingBox[],
  item: CanvasImage | undefined,
  mentions: RegionMentions = {},
): NodeRecipe => {
  const renamed = dropMentions(recipe, mentions);
  if (regions.length === 0) return withOwner(withoutOption(renamed, 'fluxImageBoundingBoxes'), 'regions', undefined);
  return withOwner({ ...renamed, options: { ...renamed.options, fluxImageBoundingBoxes: regions } }, 'regions', item && getOwner(item));
};

export const captureContextWindow = (recipe: NodeRecipe, box: Ideogram46ContextWindowBox, item: CanvasImage): NodeRecipe => withOwner({
  ...recipe,
  options: { ...recipe.options, ideogram46EditPrecision: 'high', ideogram46ContextWindow: 'box', ideogram46ContextWindowBox: box },
}, 'contextWindow', getOwner(item));

const getOwnerSize = (recipe: NodeRecipe, kind: DrawingKind, images: readonly CanvasImage[]): Size | undefined => {
  const owner = recipe.extras?.drawnOn?.[kind];
  if (owner?.width && owner.height) return { width: owner.width, height: owner.height };
  const item = images.find(({ id }) => id === owner?.itemId);
  return item && getPictureSize(item);
};

const scalePath = (path: Path, x: number, y: number): Path => ({
  ...path, size: path.size * Math.sqrt(x * y), points: path.points.map(point => ({ x: point.x * x, y: point.y * y })),
});

export const moveDrawingsTo = (recipe: NodeRecipe, kinds: readonly DrawingKind[], item: CanvasImage, images: readonly CanvasImage[]): NodeRecipe => (
  kinds.reduce((current, kind) => {
    const from = getOwnerSize(recipe, kind, images);
    const to = getPictureSize(item);
    const x = from ? to.width / from.width : 1;
    const y = from ? to.height / from.height : 1;
    if (kind === 'strokes') return setStrokes(current, getPicturePaths(current, item).map(path => scalePath(path, x, y)), item);
    if (kind === 'regions') return withOwner(current, kind, getOwner(item));
    const box = current.options.ideogram46ContextWindowBox;
    const moved = box && clampIdeogram46ContextWindowBox({ xMin: box.xMin * x, yMin: box.yMin * y, xMax: box.xMax * x, yMax: box.yMax * y }, to);
    return moved ? captureContextWindow(current, moved, item) : clearDrawing(current, kind);
  }, recipe)
);
