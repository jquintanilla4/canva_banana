import { describe, expect, it } from 'vitest';
import { Tool, type CanvasImage, type FluxImageBoundingBox, type Path } from '../../../types';
import { createFakeAgentHost, createToolContext } from '../../../test/fakeAgentHost';
import { toPicturePaths } from '../../../utils/annotationPaths';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID } from '../../flux3ImageConfig';
import { transformItemsTool } from '../tools/editTools';
import { boundingBoxesTool, drawStrokesTool, viewGridTool } from '../tools/drawTools';
import { setGenerationSettingsTool } from '../tools/settingsTools';

const picture = {
  id: 'a', mediaType: 'image', x: 1000, y: 2000, width: 400, height: 200, rotation: 0, naturalWidth: 800, naturalHeight: 400,
  file: new File(['a'], 'a.png'), element: document.createElement('img'),
} as CanvasImage;

const setup = () => {
  const fake = createFakeAgentHost({ items: [picture, { ...picture, id: 'clip', mediaType: 'video' } as CanvasImage] });
  fake.state.chrome = { ...fake.state.chrome, drawing: { ...fake.state.chrome.drawing, canAnnotate: true, brushColor: '#00FF00' } };
  const { context } = createToolContext(fake.host);
  const draw = (strokes: unknown, itemId = 'a') => Promise.resolve(drawStrokesTool.run({ itemId, strokes } as never, context));
  const boxes = (params: unknown) => Promise.resolve(boundingBoxesTool.run(params as never, context));
  return { ...fake, draw, boxes };
};

const box = (label: string): FluxImageBoundingBox => ({ label, description: `the ${label}`, box: { xMin: 0.1, yMin: 0.1, xMax: 0.4, yMax: 0.5 } });

describe('draw_strokes', () => {
  it('turns on Annotate mode and draws where the fractions say', async () => {
    const { state, draw } = setup();
    const outcome = await draw([{ shape: 'rectangle', area: { left: 0.25, top: 0.5, width: 0.5, height: 0.25 }, color: '#FF0000' }]);
    expect(state.chrome.drawing.appMode).toBe('ANNOTATE');
    expect(outcome.result).toMatchObject({ drawn: 1, strokesOnCanvas: 1, mode: expect.stringContaining('Annotate') });
    expect(outcome.card).toMatchObject({ kind: 'canvasEdit', action: 'drawStrokes', itemCount: 1 });
    const [path] = state.drawnPaths;
    expect(path).toMatchObject({ color: '#ff0000', tool: Tool.ANNOTATE, size: 2 });
    expect(path.points[0]).toEqual({ x: 1100, y: 2100 });
    expect(path.points[2]).toEqual({ x: 1300, y: 2150 });
    expect(toPicturePaths([path], picture)[0].points[0]).toEqual({ x: 200, y: 200 });
  });

  it('closes an ellipse inside its area and gives an arrow a head at the tip', async () => {
    const { state, draw } = setup();
    await draw([
      { shape: 'ellipse', area: { left: 0, top: 0, width: 0.5, height: 1 } },
      { shape: 'arrow', points: [[0, 0.5], [0.5, 0.5]], thickness: 0.02 },
    ]);
    const [ellipse, arrow] = state.drawnPaths;
    const xs = ellipse.points.map(point => point.x);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([1000, 1200]);
    expect(ellipse.points[0].y).toBeCloseTo(ellipse.points[ellipse.points.length - 1].y);
    expect(ellipse.color).toBe('#00ff00');
    expect(arrow.points).toHaveLength(5);
    expect(arrow.points[1]).toEqual({ x: 1200, y: 2100 });
    expect(arrow.points[3]).toEqual(arrow.points[1]);
    expect(arrow.points[2].x).toBeLessThan(1200);
    expect(arrow.points[2].y - 2100).toBeCloseTo(2100 - arrow.points[4].y);
  });

  it('makes a visible dot from one point and rubs out with erase', async () => {
    const { state, draw } = setup();
    await draw([{ shape: 'freehand', points: [[0.5, 0.5]] }, { shape: 'freehand', points: [[0, 0], [1, 1]], erase: true }]);
    expect(state.drawnPaths[0].points).toEqual([{ x: 1200, y: 2100 }, { x: 1200, y: 2100 }]);
    expect(state.drawnPaths[1].tool).toBe(Tool.ERASE);
  });

  it('rubs out everything inside an area, not only its outline', async () => {
    const { state, draw } = setup();
    const covers = (path: Path, x: number, y: number) => path.points.slice(1).some((end, index) => {
      const start = path.points[index];
      const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
      const along = Math.max(0, Math.min(1, ((x - start.x) * (end.x - start.x) + (y - start.y) * (end.y - start.y)) / length ** 2));
      return Math.hypot(x - start.x - along * (end.x - start.x), y - start.y - along * (end.y - start.y)) <= path.size / 2;
    });
    const area = { left: 0.25, top: 0.25, width: 0.5, height: 0.5 };
    await draw([{ shape: 'ellipse', area, erase: true }, { shape: 'rectangle', area, erase: true }]);
    const [ellipse, rectangle] = state.drawnPaths;
    for (let step = 0; step < 60; step += 1) {
      const angle = step / 60 * Math.PI * 2;
      [0, 0.5, 1].forEach(radius => expect(covers(ellipse, 1200 + 100 * radius * Math.cos(angle), 2100 + 50 * radius * Math.sin(angle))).toBe(true));
      expect(covers(rectangle, 1100 + step * 200 / 59, 2050 + (step * 7 % 60) * 100 / 59)).toBe(true);
    }
    expect(covers(ellipse, 1090, 2055)).toBe(false);
    expect(covers(rectangle, 1200, 2165)).toBe(false);
  });

  it('names the strokes an eraser cut into', async () => {
    const { draw } = setup();
    expect((await draw([
      { shape: 'ellipse', area: { left: 0.17, top: 0.24, width: 0.25, height: 0.7 }, color: '#0000ff' },
      { shape: 'ellipse', area: { left: 0.455, top: 0.05, width: 0.155, height: 0.5 }, color: '#ffff00' },
    ])).result).not.toHaveProperty('erased');
    expect((await draw([{ shape: 'rectangle', area: { left: 0.8, top: 0.8, width: 0.1, height: 0.1 }, erase: true }])).result).toMatchObject({ erased: { strokesTouched: [], message: expect.any(String) } });
    const tight = (await draw([{ shape: 'rectangle', area: { left: 0.15, top: 0.2, width: 0.28, height: 0.78 }, erase: true }])).result as { erased: object };
    expect(tight.erased).toEqual({ strokesTouched: ['#0000ff'] });
    expect((await draw([{ shape: 'rectangle', area: { left: 0.13, top: 0.16, width: 0.35, height: 0.84 }, erase: true }])).result).toMatchObject({
      erased: { strokesTouched: ['#0000ff', '#ffff00'], warning: expect.stringContaining('undo_last_change') },
    });
  });

  it('refuses before changing the mode when a stroke cannot be drawn', async () => {
    const { state, draw } = setup();
    await expect(draw([{ shape: 'rectangle', points: [[0, 0]] }])).rejects.toMatchObject({ code: 'missing_area' });
    await expect(draw([{ shape: 'arrow', points: [[0, 0]] }])).rejects.toMatchObject({ code: 'missing_points' });
    await expect(draw([{ shape: 'ellipse', area: { left: 0.8, top: 0, width: 0.5, height: 0.5 } }])).rejects.toMatchObject({ code: 'area_outside' });
    await expect(draw([{ shape: 'freehand', points: [[0, 0]], color: 'red' }])).rejects.toMatchObject({ code: 'invalid_color' });
    await expect(draw([{ shape: 'freehand', points: [[0, 0]] }], 'clip')).rejects.toMatchObject({ code: 'not_a_picture' });
    expect(state.chrome.drawing.appMode).toBe('CANVAS');
    expect(state.drawnPaths).toEqual([]);
  });

  it('shows the picture with a grid before and after drawing', async () => {
    const { host, draw } = setup();
    const { context } = createToolContext(host);
    const asked: unknown[] = [];
    host.getItemThumbnail = (id, options) => { asked.push([id, options]); return { ok: true, data: 'picture', mimeType: 'image/jpeg' }; };
    const picture = [{ type: 'image', data: 'picture', mimeType: 'image/jpeg' }];
    expect(await viewGridTool.run({ itemId: 'a' }, context)).toMatchObject({ result: { guide: expect.stringContaining('tenth') }, images: picture });
    expect(await draw([{ shape: 'freehand', points: [[0, 0]] }])).toMatchObject({ result: { check: expect.any(String) }, images: picture });
    expect(asked).toEqual([['a', { grid: true }], ['a', { grid: true }]]);
    await expect((async () => viewGridTool.run({ itemId: 'clip' }, context))()).rejects.toMatchObject({ code: 'not_a_picture' });
  });

  it('asks before turning on Annotate mode clears strokes that are still there', async () => {
    const { state, draw } = setup();
    state.strokeCount = 1;
    await expect(draw([{ shape: 'freehand', points: [[0, 0]] }])).rejects.toMatchObject({ code: 'strokes_would_be_cleared' });
    expect(state.chrome.drawing.appMode).toBe('CANVAS');
  });

  it('warns that strokes stay behind when their picture moves', async () => {
    const { host, draw } = setup();
    const { context } = createToolContext(host);
    const move = async (x: number) => (await transformItemsTool.run({ changes: [{ id: 'a', x }] }, context)).result;
    expect(await move(5)).not.toHaveProperty('strokes');
    await draw([{ shape: 'freehand', points: [[0, 0]] }]);
    expect(await move(50)).toMatchObject({ strokes: expect.stringContaining('view_items') });
  });

  it('explains when the model takes no strokes', async () => {
    const { state, draw } = setup();
    state.chrome.drawing.canAnnotate = false;
    await expect(draw([{ shape: 'freehand', points: [[0, 0]] }])).rejects.toMatchObject({ code: 'annotate_unavailable' });
  });
});

describe('drawn strokes and model changes', () => {
  it('asks before a model or mode change would clear them', async () => {
    const { state, host } = setup();
    const { context } = createToolContext(host);
    const [image, other] = state.modelOptions.image.map(option => option.value);
    const change = async (params: object) => setGenerationSettingsTool.run(params, context);
    state.modelsWithoutStrokes = [other];
    state.strokeCount = 2;
    await expect(change({ modelId: other })).rejects.toMatchObject({ code: 'strokes_would_be_cleared', extra: { strokes: 2 } });
    await expect(change({ mode: 'video' })).rejects.toMatchObject({ code: 'strokes_would_be_cleared' });
    await expect(change({ modelId: state.modelOptions.video[0].value })).rejects.toMatchObject({ code: 'strokes_would_be_cleared' });
    expect(state).toMatchObject({ mode: 'image', imageModelId: image });
    state.strokeCount = 0;
    await change({ modelId: other });
    expect(state.imageModelId).toBe(other);
  });
});

describe('bounding_boxes', () => {
  const withBoxes = (...regions: FluxImageBoundingBox[]) => {
    const fake = setup();
    fake.state.boundingBoxes = { available: true, aspectRatio: '16:9', regions };
    return fake;
  };

  it('adds new boxes and changes only what is given on an existing one', async () => {
    const { state, boxes } = withBoxes(box('fox'));
    const outcome = await boxes({ action: 'save', boxes: [
      { label: '@FOX', area: { left: 0.5, top: 0.5, width: 0.5, height: 0.5 } },
      { label: 'moon', description: ' a full moon ', area: { left: 0.7, top: 0, width: 0.2, height: 0.2 } },
    ] });
    expect(state.boundingBoxes.regions).toEqual([
      { label: 'fox', description: 'the fox', box: { xMin: 0.5, yMin: 0.5, xMax: 1, yMax: 1 } },
      { label: 'moon', description: 'a full moon', box: { xMin: 0.7, yMin: 0, xMax: 0.8999999999999999, yMax: 0.2 } },
    ]);
    expect(outcome.result).toMatchObject({ changed: 2, aspectRatio: '16:9', boxes: [{ label: 'fox' }, { label: 'moon', area: { left: 0.7, top: 0, width: 0.2, height: 0.2 } }] });
    expect(outcome.card).toMatchObject({ action: 'boundingBoxes', itemCount: 2 });
  });

  it('refuses labels, descriptions and areas the editor refuses', async () => {
    const { boxes, state } = withBoxes(box('fox'));
    const area = { left: 0, top: 0, width: 0.5, height: 0.5 };
    const save = (entry: object) => boxes({ action: 'save', boxes: [entry] });
    await expect(save({ label: '狐', description: 'fox', area })).rejects.toMatchObject({ code: 'invalid_label' });
    await expect(save({ label: 'image2', description: 'fox', area })).rejects.toMatchObject({ code: 'invalid_label' });
    await expect(save({ label: 'moon', area })).rejects.toMatchObject({ code: 'incomplete_box' });
    await expect(save({ label: 'fox', description: '  ' })).rejects.toMatchObject({ code: 'missing_description' });
    await expect(save({ label: 'fox', area: { ...area, left: 0.8 } })).rejects.toMatchObject({ code: 'area_outside' });
    expect(state.boundingBoxes.regions).toEqual([box('fox')]);
  });

  it('renames and deletes together with the prompt mentions', async () => {
    const { state, boxes } = withBoxes(box('fox'), box('moon'), box('tree'));
    await boxes({ action: 'rename', labels: ['Fox'], newLabel: 'wolf' });
    await expect(boxes({ action: 'rename', labels: ['wolf'], newLabel: 'MOON' })).rejects.toMatchObject({ code: 'label_in_use' });
    await boxes({ action: 'delete', labels: ['@moon'] });
    await expect(boxes({ action: 'delete', labels: ['moon'] })).rejects.toMatchObject({ code: 'unknown_label', extra: { labels: ['wolf', 'tree'] } });
    await boxes({ action: 'delete' });
    expect(state.boundingBoxes.regions).toEqual([]);
    expect(state.boxMentions).toEqual([{ from: 'fox', to: 'wolf' }, { remove: ['moon'] }, { remove: ['wolf', 'tree'] }]);
  });

  it('changes one label at a time and explains an automatic shape', async () => {
    const { boxes, state } = withBoxes(box('fox'), box('moon'));
    await expect(boxes({ action: 'rename', labels: ['fox', 'moon'], newLabel: 'sun' })).rejects.toMatchObject({ code: 'missing_label' });
    expect((await boxes({ action: 'list' })).result).not.toHaveProperty('shape');
    state.boundingBoxes = { ...state.boundingBoxes, aspectRatio: 'auto' };
    expect((await boxes({ action: 'list' })).result).toMatchObject({ shape: expect.stringContaining('1:1') });
  });

  it('says which model to choose, and keeps the model secret in a blind test', async () => {
    const { boxes, host } = setup();
    const save = () => boxes({ action: 'save', boxes: [{ label: 'fox', description: 'a fox', area: { left: 0, top: 0, width: 1, height: 1 } }] });
    await expect(save()).rejects.toMatchObject({ code: 'boxes_unavailable', extra: { modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID } });
    host.modelNamesHidden = () => true;
    await expect(save()).rejects.toThrow(/^The active model or mode does not use bounding boxes\.$/);
  });
});
