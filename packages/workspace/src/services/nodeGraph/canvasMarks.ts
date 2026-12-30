import { worldToImageLocal } from '../../components/canvas/geometry';
import { Tool, type CanvasImage, type FluxImageBoundingBox, type Path, type Point } from '../../types';
import { captureRegions, captureStrokes, supportsDrawing } from './drawings';
import type { DrawingKind, NodeRecipe } from './types';

export type CanvasMarks = { paths: readonly Path[]; regions: readonly FluxImageBoundingBox[] };

type MarkRefusal = {
  kind: DrawingKind;
  reason: 'nothing_drawn' | 'not_used_by_model' | 'no_source_image' | 'strokes_on_another_image';
  itemIds?: string[];
};

type CapturedMarks = { recipe: NodeRecipe; captured: { kind: DrawingKind; count: number; leftOut?: number }[]; refused: MarkRefusal[] };

const SAMPLES_PER_SIDE = 12;

const isMark = ({ tool, points }: Path): boolean => tool !== Tool.ERASE && points.length > 0;

const samplePoints = ({ points }: Path, gap: number): Point[] => points.flatMap((point, index) => {
  const next = points[index + 1];
  if (!next) return [point];
  const steps = Math.max(1, Math.ceil(Math.hypot(next.x - point.x, next.y - point.y) / gap));
  return Array.from({ length: steps }, (_, step) => ({ x: point.x + ((next.x - point.x) * step) / steps, y: point.y + ((next.y - point.y) * step) / steps }));
});

const isOnPicture = (path: Path, item: CanvasImage): boolean => {
  const reach = path.size / 2;
  const gap = Math.max(1, Math.min(item.width, item.height) / SAMPLES_PER_SIDE);
  return samplePoints(path, gap).some(point => {
    const { x, y } = worldToImageLocal(point, item);
    return x >= -reach && y >= -reach && x <= item.width + reach && y <= item.height + reach;
  });
};

const findMarkedItemIds = (paths: readonly Path[], images: readonly CanvasImage[]): string[] => (
  images.filter(item => item.mediaType !== 'audio' && paths.some(path => isOnPicture(path, item))).map(({ id }) => id)
);

const captureCanvasStrokes = (
  recipe: NodeRecipe, paths: readonly Path[], source: CanvasImage | undefined, images: readonly CanvasImage[],
): CapturedMarks => {
  const refuse = (refusal: Omit<MarkRefusal, 'kind'>): CapturedMarks => ({ recipe, captured: [], refused: [{ kind: 'strokes', ...refusal }] });
  if (!supportsDrawing(recipe, 'strokes')) return refuse({ reason: 'not_used_by_model' });
  if (!source) return refuse({ reason: 'no_source_image' });
  const own = paths.filter(path => isOnPicture(path, source));
  const marks = paths.filter(isMark);
  const ownCount = own.filter(isMark).length;
  if (ownCount === 0) return refuse({ reason: 'strokes_on_another_image', itemIds: findMarkedItemIds(marks, images) });
  const leftOut = marks.length - ownCount;
  return {
    recipe: captureStrokes(recipe, own, source), refused: [],
    captured: [{ kind: 'strokes', count: ownCount, ...(leftOut > 0 ? { leftOut } : {}) }],
  };
};

export const captureCanvasMarks = (
  recipe: NodeRecipe, { paths, regions }: CanvasMarks, source: CanvasImage | undefined, images: readonly CanvasImage[],
): CapturedMarks => {
  const hasStrokes = paths.some(isMark);
  const takesRegions = supportsDrawing(recipe, 'regions');
  if (!hasStrokes && (regions.length === 0 || !takesRegions)) {
    return { recipe, captured: [], refused: [{ kind: 'strokes', reason: 'nothing_drawn' }, ...(regions.length > 0 ? [{ kind: 'regions' as const, reason: 'not_used_by_model' as const }] : [])] };
  }
  const strokes: CapturedMarks = hasStrokes ? captureCanvasStrokes(recipe, paths, source, images) : { recipe, captured: [], refused: [] };
  if (regions.length === 0 || !takesRegions) return strokes;
  return {
    ...strokes,
    recipe: captureRegions(strokes.recipe, regions, source),
    captured: [...strokes.captured, { kind: 'regions', count: regions.length }],
  };
};
