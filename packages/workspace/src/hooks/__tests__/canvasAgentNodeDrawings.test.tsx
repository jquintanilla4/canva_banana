import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { appChromeTool } from '../../services/canvasAgent/tools/chromeTools';
import { editNodesTool, nodeGraphTool, runNodeTool } from '../../services/canvasAgent/tools/nodeTools';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID } from '../../services/flux3ImageConfig';
import { NANO_BANANA_3_MODEL_ID } from '../../services/nanoBanana3Config';
import { GPT_IMAGE_26_MODEL_ID } from '../../services/modelConfig';
import { generateNode, graphOf, item, videoNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { mediaNodeId } from '../../services/nodeGraph/nodeIds';
import type { NodeGraphState, NodeRecipe } from '../../services/nodeGraph/types';
import { openNodeAgent } from '../../test/nodeAgentHarness';
import { Tool, type Path } from '../../types';

const PHOTO = item('photo', { addedAt: 1 });
const OTHER = { ...item('other', { addedAt: 2 }), x: 300 };
const stroke = (x: number): Path => ({ points: [{ x, y: 10 }, { x: x + 10, y: 20 }], color: '#f00', size: 4, tool: Tool.BRUSH });
const REGION = { label: 'fox', description: 'A fox', box: { xMin: 10, yMin: 10, xMax: 400, yMax: 400 } };
const CAMERA_MODEL = { modelId: NANO_BANANA_3_MODEL_ID };

const graphWith = (recipe: Partial<NodeRecipe> = {}, isWired = true): NodeGraphState => graphOf({
  nodes: [{ ...generateNode('draft'), recipe: { provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image', prompt: 'Edited', options: {}, ...recipe } }],
  edges: isWired ? [wire('w', { nodeId: mediaNodeId('photo') }, 'draft', 'source')] : [],
});

type Options = { paths?: Path[]; recipe?: Partial<NodeRecipe>; isWired?: boolean } & Omit<NonNullable<Parameters<typeof openNodeAgent>[0]>, 'paths'>;

const open = ({ paths = [stroke(5)], recipe, isWired, ...options }: Options = {}) => {
  const app = openNodeAgent({ images: [PHOTO, OTHER], nodeGraph: graphWith(recipe, isWired), paths, ...options });
  const { context } = app.tools();
  const set = (changes: object) => app.run(() => editNodesTool.run({ action: 'set', nodeId: 'draft', ...changes }, context));
  const get = async () => (await app.run(() => nodeGraphTool.run({ action: 'get', nodeId: 'draft' }, context))).result as Record<string, unknown>;
  const swapSource = async () => {
    await app.run(() => editNodesTool.run({ action: 'connect', from: 'other', to: 'draft', port: 'source' }, context));
  };
  const recipeNow = (): NodeRecipe => {
    const node = app.state().nodeGraph.nodes.find(({ id }) => id === 'draft');
    if (node?.kind !== 'generate') throw new Error('No node');
    return node.recipe;
  };
  return { ...app, context, set, get, swapSource, recipeNow };
};

beforeEach(() => window.localStorage.clear());

describe('canvas strokes on a node, by the assistant', () => {
  it('puts the canvas strokes on the node in one undo step and leaves the canvas alone', async () => {
    const app = open();
    const before = app.state();
    const outcome = await app.set({ useCanvasStrokes: true });
    expect(outcome.result).toMatchObject({ changed: true, applied: [{ field: 'useCanvasStrokes', kind: 'strokes', count: 1 }], node: { drawings: [{ kind: 'strokes', count: 1, drawnOnItemId: 'photo' }] } });
    expect(app.recipeNow().extras).toMatchObject({ editTool: Tool.ANNOTATE, editPathSpace: 'picture', drawnOn: { strokes: { itemId: 'photo' } } });
    expect(app.state().paths).toEqual(before.paths);
    expect((await app.set({ useCanvasStrokes: true })).result).toMatchObject({ changed: false });
    act(() => app.history().undo());
    expect(app.state().nodeGraph).toEqual(before.nodeGraph);
  });

  it('takes only the strokes over the source image, and says how many it left', async () => {
    const app = open({ paths: [stroke(5), stroke(320)] });
    expect((await app.set({ useCanvasStrokes: true })).result).toMatchObject({ applied: [{ count: 1, leftOut: 1 }] });
    expect(app.recipeNow().extras?.editPaths).toHaveLength(1);
  });

  it('takes a stroke that only crosses the image', async () => {
    const line: Path = { ...stroke(0), points: [{ x: -50, y: 50 }, { x: 150, y: 50 }] };
    expect((await open({ paths: [line] }).set({ useCanvasStrokes: true })).result).toMatchObject({ applied: [{ count: 1 }] });
  });

  it.each<[string, Options, object]>([
    ['nothing is drawn', { paths: [] }, { reason: 'nothing_drawn' }],
    ['the node has no source image', { isWired: false }, { reason: 'no_source_image' }],
    ['the strokes are on another image', { paths: [stroke(320)] }, { reason: 'strokes_on_another_image', itemIds: ['other'] }],
  ])('refuses when %s', async (_name, options, refusal) => {
    const app = open(options);
    const before = app.state();
    expect((await app.set({ useCanvasStrokes: true })).result).toMatchObject({ changed: false, refused: [{ field: 'useCanvasStrokes', ...refusal }] });
    expect(app.state()).toBe(before);
  });

  it('refuses for a model that cannot use strokes', async () => {
    const app = openNodeAgent({ images: [PHOTO], nodeGraph: graphOf({ nodes: [videoNode('clip')] }), paths: [stroke(5)] });
    const outcome = await app.run(() => editNodesTool.run({ action: 'set', nodeId: 'clip', useCanvasStrokes: true, camera: { cameraId: 'imax-camera' } }, app.tools().context));
    expect(outcome.result).toMatchObject({ changed: false, refused: expect.arrayContaining([expect.objectContaining({ field: 'useCanvasStrokes', reason: 'not_used_by_model' })]) });
  });

  it('takes bounding boxes where the model uses them', async () => {
    const app = open({ paths: [], regions: [REGION], recipe: { modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID } });
    expect((await app.set({ useCanvasStrokes: true })).result).toMatchObject({ applied: [{ kind: 'regions', count: 1 }], node: { drawings: [{ kind: 'regions', count: 1 }] } });
    expect(app.recipeNow().options.fluxImageBoundingBoxes).toEqual([REGION]);
  });

  it('adds a node with the strokes in the same step', async () => {
    const app = open();
    const before = app.state().nodeGraph;
    const outcome = await app.run(() => editNodesTool.run({ action: 'add', kind: 'image', itemId: 'photo', prompt: 'Make it red', useCanvasStrokes: true }, app.context));
    expect(outcome.result).toMatchObject({ node: { drawings: [{ kind: 'strokes', count: 1, drawnOnItemId: 'photo' }] } });
    act(() => app.history().undo());
    expect(app.state().nodeGraph).toEqual(before);
  });
});

describe('a drawing made on another image', () => {
  const openMismatched = async () => {
    const app = open();
    await app.set({ useCanvasStrokes: true });
    await app.swapSource();
    return app;
  };

  it('is a blocked reason with the three choices, in list, get and run_node', async () => {
    const app = await openMismatched();
    const mismatch = { code: 'drawing_mismatch', drawings: ['strokes'], currentImageId: 'other', choices: [{ choice: 'use_on_this_image' }, { choice: 'draw_again' }, { choice: 'clear' }] };
    expect(await app.get()).toMatchObject({ state: 'blocked', blockedReason: expect.stringContaining('another image'), drawingMismatch: mismatch });
    const listed = (await app.run(() => nodeGraphTool.run({ action: 'list' }, app.context))).result as { nodes: { id: string }[] };
    expect(listed.nodes.find(({ id }) => id === 'draft')).toMatchObject({ drawings: [{ count: 1 }], drawingMismatch: mismatch });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'draft' }, app.context))).rejects.toMatchObject({ code: 'not_ready', extra: { reason: 'drawing_mismatch' } });
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });

  it('moves to the new image', async () => {
    const app = await openMismatched();
    expect((await app.set({ moveDrawings: true })).result).toMatchObject({ applied: [{ field: 'moveDrawings', value: 'other' }], node: { state: 'ready', drawings: [{ drawnOnItemId: 'other' }] } });
    expect((await app.set({ moveDrawings: true })).result).toMatchObject({ changed: false, refused: [{ reason: 'already_on_this_image' }] });
  });

  it('is cleared', async () => {
    const app = await openMismatched();
    const outcome = await app.set({ clear: ['strokes', 'regions'] });
    expect(outcome.result).toMatchObject({ applied: [{ field: 'clear', kind: 'strokes' }], refused: [{ field: 'clear', kind: 'regions', reason: 'nothing_to_clear' }], node: { state: 'ready' } });
    expect((outcome.result as { node: object }).node).not.toHaveProperty('drawings');
  });

  it('is drawn again by opening the tool for the user', async () => {
    const app = await openMismatched();
    const outcome = await app.run(() => appChromeTool.run({ action: 'start_node_edit', nodeId: 'draft', nodeTool: 'mask', drawAgain: true }, app.context));
    expect(outcome.result).toMatchObject({ editing: { nodeId: 'draft', tool: 'mask' }, activePane: 'canvas' });
    expect(app.recipeNow().extras?.editPaths).toBeUndefined();
    expect(app.session().tool).toBe(Tool.BRUSH);
  });
});

describe('the camera of a node, by the assistant', () => {
  it('sets, reports and clears it', async () => {
    const app = open({ recipe: CAMERA_MODEL });
    await app.set({ camera: { cameraId: 'imax-camera', focalLengthIds: ['50mm', '35mm'] } });
    expect(await app.get()).toMatchObject({ camera: { cameraId: 'imax-camera', lensId: null, focalLengthIds: ['35mm', '50mm'] }, canUse: expect.arrayContaining(['strokes', 'camera']) });
    await app.set({ camera: { lensId: 'canon-k35' } });
    expect(app.recipeNow().extras?.cameraSettings).toMatchObject({ cameraId: 'imax-camera', lensId: 'canon-k35' });
    expect((await app.set({ camera: null })).result).toMatchObject({ changed: true, applied: [{ field: 'clear', kind: 'camera' }] });
    expect(await app.get()).not.toHaveProperty('camera');
  });
});

describe('paid runs with a drawing', () => {
  it('shows the drawing and camera on the approval card', async () => {
    const app = open({ recipe: CAMERA_MODEL });
    await app.set({ useCanvasStrokes: true, camera: { cameraId: 'imax-camera' } });
    const shown: unknown[] = [];
    const { context } = app.tools(async summary => {
      shown.push(summary);
      return 'denied';
    });
    await app.run(() => runNodeTool.run({ nodeId: 'draft' }, context));
    expect(shown).toMatchObject([{ details: expect.arrayContaining([{ key: 'Annotation strokes', value: '1' }, { key: 'Camera', value: 'IMAX Camera' }]) }]);
  });

  it('spends nothing when a stroke changes while the card waits', async () => {
    const app = open();
    await app.set({ useCanvasStrokes: true });
    const { context } = app.tools(async () => {
      act(() => { app.session().start({ flowId: 'draft', purpose: 'mask' }); });
      act(() => app.session().canvasProps.onPathsChange?.([...(app.session().canvasProps.paths ?? []), stroke(40)]));
      act(() => app.session().canvasProps.onCommit?.());
      return 'approved';
    });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'draft' }, context))).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(app.recipeNow().extras?.editPaths).toHaveLength(2);
    expect(app.handleGenerate).not.toHaveBeenCalled();
  });

  it('sends the strokes when nothing changed', async () => {
    const app = open();
    await app.set({ useCanvasStrokes: true });
    app.placeResults(item('result', { addedAt: 9 }));
    await app.run(() => runNodeTool.run({ nodeId: 'draft' }, app.tools('approved').context));
    expect(app.handleGenerate.mock.calls[0][0].editPaths).toHaveLength(1);
  });
});

describe('editing tools for a node, opened by the assistant', () => {
  const chrome = (app: ReturnType<typeof open>, parameters: object) => app.run(() => appChromeTool.run({ action: 'start_node_edit', ...parameters }, app.context));

  it('opens and finishes the same session as the button', async () => {
    const app = open();
    expect((await chrome(app, { nodeId: 'draft', nodeTool: 'mask' })).result).toMatchObject({ editing: { nodeId: 'draft', tool: 'mask' }, viewMode: 'split' });
    expect(app.session().isDrawing).toBe(true);
    expect((await app.run(() => appChromeTool.run({ action: 'status' }, app.context))).result).toMatchObject({ nodeEdit: { nodeId: 'draft' } });
    const done = await app.run(() => appChromeTool.run({ action: 'finish_node_edit' }, app.context));
    expect(done.result).toMatchObject({ changed: true, editing: null, viewMode: 'canvas', node: { id: 'draft', drawings: [] } });
    expect((await app.run(() => appChromeTool.run({ action: 'finish_node_edit' }, app.context))).result).toMatchObject({ changed: false });
  });

  it.each([
    [{ nodeId: 'ghost', nodeTool: 'mask' }, 'unknown_node'],
    [{ nodeId: 'draft' }, 'missing_node_edit'],
    [{ nodeId: 'draft', nodeTool: 'contextWindow' }, 'not_available'],
    [{ nodeId: 'draft', nodeTool: 'crop' }, 'not_an_item_of_this_node'],
    [{ nodeId: 'photo', nodeTool: 'timeline' }, 'not_available'],
  ])('refuses %o with %s', async (parameters, code) => {
    const app = open();
    await expect(chrome(app, parameters)).rejects.toMatchObject({ code });
    expect(app.session().activeFlowId).toBeNull();
  });

  it('refuses to draw when there is no source image', async () => {
    const app = open({ isWired: false });
    await expect(chrome(app, { nodeId: 'draft', nodeTool: 'mask' })).rejects.toMatchObject({ code: 'no_source_image' });
  });
});
