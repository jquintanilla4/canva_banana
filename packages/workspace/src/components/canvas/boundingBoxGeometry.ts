import type { CanvasRect, FluxImageBoundingBox, Point } from '../../types';

export const getBoundingBoxLayoutViewport = (width: number, height: number): CanvasRect => {
  const side = Math.min(24, width * 0.08);
  const top = Math.min(72, height * 0.12);
  const bottom = Math.min(192, height * 0.3);
  return { x: side, y: top, width: width - side * 2, height: height - bottom - top };
};

export type BoundingBoxAdjustment =
  | { kind: 'move' }
  | { kind: 'resize'; horizontal: 'left' | 'right'; vertical: 'top' | 'bottom' };

const clamp = (value: number, minimum: number, maximum: number): number => Math.max(minimum, Math.min(maximum, value));

export const adjustBoundingBox = (
  box: FluxImageBoundingBox['box'],
  adjustment: BoundingBoxAdjustment,
  delta: Point,
  minimumSize: Point,
): FluxImageBoundingBox['box'] => {
  const width = box.xMax - box.xMin;
  const height = box.yMax - box.yMin;
  if (adjustment.kind === 'move') {
    const x = clamp(delta.x, -box.xMin, 1 - box.xMax);
    const y = clamp(delta.y, -box.yMin, 1 - box.yMax);
    return { xMin: box.xMin + x, yMin: box.yMin + y, xMax: box.xMax + x, yMax: box.yMax + y };
  }

  const minimumWidth = clamp(minimumSize.x, 0, width);
  const minimumHeight = clamp(minimumSize.y, 0, height);
  return {
    xMin: adjustment.horizontal === 'left' ? clamp(box.xMin + delta.x, 0, box.xMax - minimumWidth) : box.xMin,
    yMin: adjustment.vertical === 'top' ? clamp(box.yMin + delta.y, 0, box.yMax - minimumHeight) : box.yMin,
    xMax: adjustment.horizontal === 'right' ? clamp(box.xMax + delta.x, box.xMin + minimumWidth, 1) : box.xMax,
    yMax: adjustment.vertical === 'bottom' ? clamp(box.yMax + delta.y, box.yMin + minimumHeight, 1) : box.yMax,
  };
};

const overlaps = (a: CanvasRect, b: CanvasRect) => (
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
);

export const resizeBoundingBoxFrameWidth = ({ width, ratio, delta, maxWidth }: {
  width: number;
  ratio: number;
  delta: Point;
  maxWidth: number;
}): number => {
  const minimumWidth = Math.min(width, 64 * Math.max(1, ratio), maxWidth);
  const projectedWidth = (delta.x + delta.y / ratio) / (1 + 1 / (ratio * ratio));
  return clamp(width + projectedWidth, minimumWidth, maxWidth);
};

export const getBoundingBoxFrame = (viewport: CanvasRect, ratio: number, occupied: readonly CanvasRect[], maxWidth = Infinity): CanvasRect => {
  const obstacles = occupied.map(rect => ({
    x: rect.x - 12,
    y: rect.y - 12,
    width: rect.width + 24,
    height: rect.height + 24,
  })).filter(rect => overlaps(viewport, rect)).sort((a, b) => a.y - b.y);
  const preferredWidth = Math.min(viewport.width, viewport.height * ratio, 560, 420 * ratio, maxWidth);
  const centeredFrame = (width: number): CanvasRect => ({
    x: viewport.x + (viewport.width - width) / 2,
    y: viewport.y + (viewport.height - width / ratio) / 2,
    width,
    height: width / ratio,
  });

  for (const fraction of [1, 0.8, 0.6, 0.45]) {
    const centered = centeredFrame(preferredWidth * fraction);
    if (!obstacles.some(rect => overlaps(centered, rect))) return centered;
    const maxX = viewport.x + viewport.width - centered.width;
    const maxY = viewport.y + viewport.height - centered.height;
    const positions = [viewport.x, maxX, centered.x, ...obstacles.flatMap(rect => [
      rect.x - centered.width,
      rect.x + rect.width,
    ])].filter(x => x >= viewport.x && x <= maxX);
    let best: { frame: CanvasRect; distance: number } | undefined;

    for (const x of new Set(positions)) {
      let gapTop = viewport.y;
      const considerGap = (gapBottom: number) => {
        const lastY = gapBottom - centered.height;
        if (lastY < gapTop) return;
        const y = Math.max(gapTop, Math.min(centered.y, lastY));
        const distance = Math.hypot(x - centered.x, y - centered.y);
        if (!best || distance < best.distance) best = { frame: { ...centered, x, y }, distance };
      };
      for (const rect of obstacles) {
        if (x >= rect.x + rect.width || x + centered.width <= rect.x) continue;
        considerGap(Math.min(rect.y, viewport.y + viewport.height));
        gapTop = Math.max(gapTop, rect.y + rect.height);
        if (gapTop > maxY) break;
      }
      considerGap(viewport.y + viewport.height);
    }
    if (best) return best.frame;
  }

  return centeredFrame(preferredWidth);
};

export const getBoundingBoxEdges = (start: Point, end: Point): FluxImageBoundingBox['box'] => ({
  xMin: Math.min(start.x, end.x),
  yMin: Math.min(start.y, end.y),
  xMax: Math.max(start.x, end.x),
  yMax: Math.max(start.y, end.y),
});

export const getBoundingBoxPoint = (point: Point, rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): Point => ({
  x: Math.max(0, Math.min(1, (point.x - rect.left) / rect.width)),
  y: Math.max(0, Math.min(1, (point.y - rect.top) / rect.height)),
});
