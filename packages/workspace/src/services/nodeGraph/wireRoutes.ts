import type { CanvasRect, Point } from '../../types';

export type WireLane = { fromX: number; toX: number; y: number };
export type WireEnds = { source: Point; target: Point };
export type WireBox = CanvasRect & { id: string };

const CLEARANCE = 12;
const LANE_SPACING = 8;
const MIN_REACH = 40;
const CURVE_SAMPLES = 24;

type Band = { fromX: number; toX: number; boxes: WireBox[] };

const getCurvePoint = ({ source, target }: WireEnds, step: number): Point => {
  const rest = 1 - step;
  const middle = (source.x + target.x) / 2;
  return {
    x: rest ** 3 * source.x + 3 * rest ** 2 * step * middle + 3 * rest * step ** 2 * middle + step ** 3 * target.x,
    y: (rest ** 3 + 3 * rest ** 2 * step) * source.y + (3 * rest * step ** 2 + step ** 3) * target.y,
  };
};

const crossesBox = (ends: WireEnds, { x, y, width, height }: WireBox): boolean => {
  if (Math.max(ends.source.y, ends.target.y) < y - CLEARANCE / 2 || Math.min(ends.source.y, ends.target.y) > y + height + CLEARANCE / 2) return false;
  for (let sample = 0; sample <= CURVE_SAMPLES; sample += 1) {
    const point = getCurvePoint(ends, sample / CURVE_SAMPLES);
    if (point.x > x && point.x < x + width && point.y > y - CLEARANCE / 2 && point.y < y + height + CLEARANCE / 2) return true;
  }
  return false;
};

const groupIntoBands = (boxes: readonly WireBox[]): Band[] => {
  const bands: Band[] = [];
  [...boxes].sort((left, right) => left.x - right.x).forEach(box => {
    const last = bands[bands.length - 1];
    const toX = box.x + box.width;
    if (last && box.x <= last.toX) {
      last.toX = Math.max(last.toX, toX);
      last.boxes.push(box);
    } else {
      bands.push({ fromX: box.x, toX, boxes: [box] });
    }
  });
  return bands;
};

const isFree = (y: number, boxes: readonly WireBox[]): boolean => (
  boxes.every(box => y <= box.y - CLEARANCE || y >= box.y + box.height + CLEARANCE)
);

const findLane = (boxes: readonly WireBox[], fromY: number, toY: number): number => {
  const candidates = [fromY, toY, ...boxes.flatMap(box => [box.y - CLEARANCE, box.y + box.height + CLEARANCE])].filter(y => isFree(y, boxes));
  const detourOf = (y: number) => Math.abs(y - fromY) + Math.abs(y - toY);
  return candidates.reduce((best, y) => (detourOf(y) < detourOf(best) ? y : best), candidates[0]);
};

const isSameLane = (left: WireLane, right: WireLane): boolean => (
  left.fromX < right.toX && right.fromX < left.toX && Math.abs(left.y - right.y) < LANE_SPACING / 2
);

const spreadLane = (lane: WireLane, used: readonly WireLane[], boxes: readonly WireBox[]): WireLane => {
  const offsets = [0, LANE_SPACING, -LANE_SPACING];
  const hasRoom = (y: number) => boxes.every(box => y < box.y - 2 || y > box.y + box.height + 2);
  const free = offsets.map(offset => ({ ...lane, y: lane.y + offset }))
    .find(candidate => hasRoom(candidate.y) && !used.some(other => isSameLane(candidate, other)));
  return free ?? lane;
};

export const findWireLanes = (ends: WireEnds, boxes: readonly WireBox[], usedLanes: readonly WireLane[] = []): WireLane[] => {
  const { source, target } = ends;
  if (target.x - source.x < MIN_REACH) return [];
  const between = boxes.filter(box => box.x < target.x && box.x + box.width > source.x);
  if (!between.some(box => crossesBox(ends, box))) return [];
  let y = source.y;
  return groupIntoBands(between).map(band => {
    const wanted = { fromX: Math.max(source.x, band.fromX), toX: Math.min(target.x, band.toX), y: findLane(band.boxes, y, target.y) };
    const isOwnRow = wanted.y === source.y || wanted.y === target.y;
    const lane = isOwnRow ? wanted : spreadLane(wanted, usedLanes, band.boxes);
    y = lane.y;
    return lane;
  });
};

export const getLanePath = ({ source, target }: WireEnds, lanes: readonly WireLane[]): string => {
  const start = { path: `M${source.x},${source.y}`, x: source.x, y: source.y };
  const curveTo = (from: typeof start, x: number, y: number): string => {
    if (from.y === y) return `${from.path} L${x},${y}`;
    const middle = (from.x + x) / 2;
    return `${from.path} C${middle},${from.y} ${middle},${y} ${x},${y}`;
  };
  const end = lanes.reduce((from, lane) => ({
    path: `${curveTo(from, lane.fromX, lane.y)} L${lane.toX},${lane.y}`, x: lane.toX, y: lane.y,
  }), start);
  return curveTo(end, target.x, target.y);
};
