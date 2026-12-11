import { describe, expect, it } from 'vitest';
import { imageLocalToWorld } from '../../components/canvas/geometry';
import { Tool, type CanvasImage, type Path } from '../../types';
import { toPicturePaths } from '../annotationPaths';

const picture = (changes: Partial<CanvasImage> = {}) => ({
  id: 'a', mediaType: 'image', x: 500, y: 300, width: 400, height: 200, rotation: 0, naturalWidth: 1600, naturalHeight: 800, ...changes,
}) as CanvasImage;

const stroke = (points: Path['points'], size = 10): Path => ({ points, size, color: '#ff0000', tool: Tool.ANNOTATE });

describe('toPicturePaths', () => {
  it('moves and scales strokes from the canvas to picture pixels', () => {
    const [path] = toPicturePaths([stroke([{ x: 500, y: 300 }, { x: 700, y: 400 }, { x: 900, y: 500 }])], picture());
    expect(path.points).toEqual([{ x: 0, y: 0 }, { x: 800, y: 400 }, { x: 1600, y: 800 }]);
    expect(path.size).toBe(40);
  });

  it('follows a rotated picture', () => {
    const rotated = picture({ rotation: Math.PI / 2 });
    const [path] = toPicturePaths([stroke([imageLocalToWorld({ x: 100, y: 50 }, rotated)])], rotated);
    expect(path.points[0].x).toBeCloseTo(400);
    expect(path.points[0].y).toBeCloseTo(200);
  });

  it('leaves the canvas strokes untouched', () => {
    const original = stroke([{ x: 500, y: 300 }]);
    toPicturePaths([original], picture());
    expect(original).toEqual(stroke([{ x: 500, y: 300 }]));
  });
});
