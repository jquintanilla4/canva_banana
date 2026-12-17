import { imageLocalToWorld } from '../../components/canvas/geometry';
import { Tool, type CanvasImage, type Path, type Point } from '../../types';

export type StrokeShape = 'freehand' | 'arrow' | 'rectangle' | 'ellipse';

export type FractionArea = { left: number; top: number; width: number; height: number };

export type StrokeRequest = {
  shape: StrokeShape;
  points?: ReadonlyArray<readonly number[]>;
  area?: FractionArea;
  color?: string;
  thickness?: number;
  erase?: boolean;
};

export const DEFAULT_STROKE_THICKNESS = 0.01;

const ELLIPSE_STEPS = 48;
const ARROW_HEAD_ANGLE = Math.PI / 7;
const ARROW_HEAD_THICKNESSES = 5;
const ARROW_HEAD_MAX_SHARE = 0.5;
const RUB_OUT_ROWS = 10;
const RUB_OUT_OVERLAP = 2;
const MAX_SAMPLES_PER_SEGMENT = 200;

export const usesArea = (shape: StrokeShape) => shape === 'rectangle' || shape === 'ellipse';

const rectanglePoints = ({ left, top, width, height }: FractionArea): Point[] => [
  { x: left, y: top },
  { x: left + width, y: top },
  { x: left + width, y: top + height },
  { x: left, y: top + height },
  { x: left, y: top },
];

const ellipsePoints = ({ left, top, width, height }: FractionArea): Point[] => Array.from({ length: ELLIPSE_STEPS + 1 }, (_, step) => {
  const angle = (step / ELLIPSE_STEPS) * Math.PI * 2;
  return { x: left + (width / 2) * (1 + Math.cos(angle)), y: top + (height / 2) * (1 + Math.sin(angle)) };
});

const withArrowHead = (points: Point[], size: number): Point[] => {
  const tip = points[points.length - 1];
  const tail = [...points].reverse().find(point => point.x !== tip.x || point.y !== tip.y);
  if (!tail) return points;
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
  const start = points[0];
  const reach = Math.max(Math.hypot(tip.x - start.x, tip.y - start.y), Math.hypot(tip.x - tail.x, tip.y - tail.y));
  const length = Math.min(size * ARROW_HEAD_THICKNESSES, reach * ARROW_HEAD_MAX_SHARE);
  const wing = (turn: number): Point => ({ x: tip.x - length * Math.cos(angle + turn), y: tip.y - length * Math.sin(angle + turn) });
  return [...points, wing(ARROW_HEAD_ANGLE), tip, wing(-ARROW_HEAD_ANGLE)];
};

const fractionPoints = ({ shape, points = [], area }: StrokeRequest): Point[] => {
  if (area && shape === 'rectangle') return rectanglePoints(area);
  if (area && shape === 'ellipse') return ellipsePoints(area);
  const listed = points.map(([x, y]) => ({ x, y }));
  return listed.length === 1 ? [listed[0], listed[0]] : listed;
};

const rubOutArea = ({ left, top, width, height }: FractionArea, shape: StrokeShape, image: CanvasImage) => {
  const area = { x: left * image.width, y: top * image.height, width: width * image.width, height: height * image.height };
  const steps = RUB_OUT_ROWS * RUB_OUT_OVERLAP;
  const points = Array.from({ length: steps + 1 }, (_, step) => {
    const share = step / steps;
    const reach = shape === 'ellipse' ? Math.sqrt(1 - (2 * share - 1) ** 2) : 1;
    const centre = area.x + area.width / 2;
    const y = area.y + share * area.height;
    const ends = [{ x: centre - (reach * area.width) / 2, y }, { x: centre + (reach * area.width) / 2, y }];
    return step % 2 === 0 ? ends : ends.reverse();
  }).flat();
  return { points, size: area.height / RUB_OUT_ROWS };
};

const outline = (request: StrokeRequest, image: CanvasImage) => {
  const size = (request.thickness ?? DEFAULT_STROKE_THICKNESS) * Math.min(image.width, image.height);
  const local = fractionPoints(request).map(point => ({ x: point.x * image.width, y: point.y * image.height }));
  return { points: request.shape === 'arrow' ? withArrowHead(local, size) : local, size };
};

export const buildStrokePath = (request: StrokeRequest, image: CanvasImage, defaultColor: string): Path => {
  const { points, size } = request.erase && request.area && usesArea(request.shape) ? rubOutArea(request.area, request.shape, image) : outline(request, image);
  return {
    points: points.map(point => imageLocalToWorld(point, image)),
    color: (request.color ?? defaultColor).toLowerCase(),
    size,
    tool: request.erase ? Tool.ERASE : Tool.ANNOTATE,
  };
};

const distanceToSegment = (point: Point, start: Point, end: Point) => {
  const run = { x: end.x - start.x, y: end.y - start.y };
  const lengthSquared = run.x ** 2 + run.y ** 2;
  const along = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - start.x) * run.x + (point.y - start.y) * run.y) / lengthSquared));
  return Math.hypot(point.x - start.x - along * run.x, point.y - start.y - along * run.y);
};

const pointsAlong = ({ points }: Path, spacing: number): Point[] => points.flatMap((point, index) => {
  const previous = points[index - 1];
  if (!previous) return [point];
  const steps = Math.max(1, Math.min(MAX_SAMPLES_PER_SEGMENT, Math.ceil(Math.hypot(point.x - previous.x, point.y - previous.y) / spacing)));
  return Array.from({ length: steps }, (_, step) => {
    const share = (step + 1) / steps;
    return { x: previous.x + (point.x - previous.x) * share, y: previous.y + (point.y - previous.y) * share };
  });
});

export const eraserTouches = (eraser: Path, stroke: Path) => {
  const reach = (eraser.size + stroke.size) / 2;
  return pointsAlong(stroke, Math.max(reach / 2, 1)).some(point => (
    eraser.points.some((end, index) => distanceToSegment(point, eraser.points[Math.max(0, index - 1)], end) < reach)
  ));
};
