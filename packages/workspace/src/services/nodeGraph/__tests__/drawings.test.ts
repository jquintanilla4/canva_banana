import { describe, expect, it } from 'vitest';
import { formatMessage, localeOptions, type Locale, type Translate } from '../../../../../localization/index.mjs';
import { Tool, type CanvasImage, type Path } from '../../../types';
import type { CameraSettingsSelection } from '../../../utils/cameraSettings';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID } from '../../flux3ImageConfig';
import { IDEOGRAM_46_MODEL_ID } from '../../ideogram46Config';
import { FAL_SEEDANCE_2_VIDEO_MODEL_ID, GPT_IMAGE_26_MODEL_ID, MUSE_VIDEO_2_MODEL_ID, NANO_BANANA_PRO_EDIT_MODEL_ID } from '../../modelConfig';
import { deriveGraphView } from '../deriveGraph';
import {
  addStrokes, captureContextWindow, captureRegions, captureStrokes, clearDrawings, getMisplacedDrawings, listDrawings, moveDrawingsTo, readStrokes,
} from '../drawings';
import { findFrameTarget, getRegionGuide } from '../editTargets';
import { listMentionOptions } from '../mentions';
import { clearChip, describeNodeChip, listNodeChips, setCamera } from '../nodeChips';
import { NODE_PARTS } from '../nodeMetrics';
import { mediaNodeId } from '../nodeIds';
import { buildNodeRunInputs } from '../recipe';
import { EMPTY_NODE_GRAPH, type NodeRecipe } from '../types';
import { frameOf, generateNode, graphOf, imageRecipe, item, klingNode, made, nodeOf, producing, videoRecipe, wire } from './fixtures';

const recipe = (modelId = GPT_IMAGE_26_MODEL_ID, overrides: Partial<NodeRecipe> = {}): NodeRecipe => ({
  provider: 'fal', modelId, modelMode: 'image', prompt: 'Edited', options: {}, ...overrides,
});
const stroke = (x: number, tool: Path['tool'] = Tool.BRUSH): Path => ({ points: [{ x, y: 10 }], color: '#f00', size: 4, tool });
const sized = (id: string, naturalWidth: number, naturalHeight: number): CanvasImage => ({ ...item(id), naturalWidth, naturalHeight });
const LOCALES = localeOptions.map(({ id }) => id);
const CAMERA: CameraSettingsSelection = { cameraId: 'imax-camera', lensId: null, focalLengthIds: ['35mm'] };
const PHOTO = item('photo');
const OTHER = item('other');
const BOAT = { label: 'boat', description: 'A boat', box: { xMin: 0, yMin: 0, xMax: 0.5, yMax: 0.5 } };

const planWith = (current: NodeRecipe, source: CanvasImage | null, images: CanvasImage[] = [PHOTO, OTHER]) => {
  const graph = graphOf({
    nodes: [{ ...generateNode('n'), recipe: current }],
    edges: source ? [wire('w', { nodeId: mediaNodeId(source.id) }, 'n', 'source')] : [],
  });
  return buildNodeRunInputs(deriveGraphView(images, graph), 'n', images);
};

describe('the prompt with camera settings', () => {
  it('puts the camera in front of what was written, only for models that read it', () => {
    const plan = planWith(setCamera(recipe(NANO_BANANA_PRO_EDIT_MODEL_ID), CAMERA), PHOTO);
    expect(plan.ok && plan.inputs.prompt).toMatch(/IMAX Camera.*Edited/s);
    const other = planWith(setCamera(recipe(IDEOGRAM_46_MODEL_ID), CAMERA), PHOTO);
    expect(other.ok && other.inputs.prompt).toBe('Edited');
  });
});

describe('drawings of a node', () => {
  it('keeps strokes in the space of the image, wherever the image lies', () => {
    const placed = { ...PHOTO, x: 100, y: 100, width: 50, height: 50 };
    const drawn = captureStrokes(recipe(), [{ ...stroke(0), points: [{ x: 125, y: 110 }] }], placed);
    expect(drawn.extras?.editPaths).toMatchObject([{ points: [{ x: 50, y: 20 }], size: 8 }]);
    const moved = { ...PHOTO, x: 0, y: 0, width: 200, height: 200 };
    expect(readStrokes(drawn, moved)).toMatchObject([{ points: [{ x: 100, y: 40 }], size: 16 }]);
  });

  it('adds strokes, and an eraser alone is no drawing', () => {
    const drawn = addStrokes(addStrokes(recipe(), [stroke(1)], PHOTO), [stroke(2), stroke(3, Tool.ERASE)], PHOTO);
    expect(listDrawings(drawn)).toEqual([{ kind: 'strokes', count: 2, itemId: 'photo', isUsed: true }]);
    expect(listDrawings(captureStrokes(recipe(), [stroke(3, Tool.ERASE)], PHOTO))).toEqual([]);
  });

  it('sends the strokes of the node with the image they were made on', () => {
    const plan = planWith(captureStrokes(recipe(), [stroke(1)], PHOTO), PHOTO);
    expect(plan).toMatchObject({ ok: true, inputs: { primaryImageId: 'photo', editTool: Tool.ANNOTATE, editPathSpace: 'picture' } });
    expect(plan.ok && plan.inputs.editPaths).toHaveLength(1);
  });

  it.each([
    ['strokes', captureStrokes(recipe(), [stroke(1)], PHOTO)],
    ['regions', captureRegions(recipe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID), [BOAT], PHOTO)],
    ['contextWindow', captureContextWindow(recipe(IDEOGRAM_46_MODEL_ID), { xMin: 0, yMin: 0, xMax: 64, yMax: 64 }, PHOTO)],
  ] as const)('blocks a run when %s were made on another image', (kind, drawn) => {
    expect(planWith(drawn, OTHER)).toMatchObject({ ok: false, reason: { code: 'drawing_mismatch', port: 'source', drawings: [kind], sourceId: 'other' } });
  });

  it('blocks a run when the same item now has another size', () => {
    const drawn = captureStrokes(recipe(), [stroke(1)], PHOTO);
    const cropped = sized('photo', 60, 40);
    expect(getMisplacedDrawings(drawn, cropped)).toEqual(['strokes']);
    expect(planWith(drawn, cropped, [cropped])).toMatchObject({ ok: false, reason: { code: 'drawing_mismatch' } });
  });

  it('blocks strokes without any image instead of dropping them', () => {
    expect(planWith(captureStrokes(recipe(), [stroke(1)], PHOTO), null)).toMatchObject({ ok: false, reason: { code: 'drawing_without_source', drawings: ['strokes'] } });
  });

  it('keeps a drawing the model cannot use and runs without it', () => {
    const drawn = captureRegions(recipe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID), [BOAT], PHOTO);
    const switched = { ...drawn, modelId: GPT_IMAGE_26_MODEL_ID };
    expect(listDrawings(switched)).toEqual([{ kind: 'regions', count: 1, itemId: 'photo', isUsed: false }]);
    expect(getMisplacedDrawings(switched, OTHER)).toEqual([]);
  });

  it('moves a drawing to another image in proportion', () => {
    const large = sized('large', 200, 400);
    const drawn = captureStrokes(recipe(), [{ ...stroke(0), points: [{ x: 50, y: 50 }] }], PHOTO);
    const moved = moveDrawingsTo(drawn, ['strokes'], large, [PHOTO, large]);
    expect(moved.extras?.editPaths?.[0].points).toEqual([{ x: 100, y: 200 }]);
    expect(getMisplacedDrawings(moved, large)).toEqual([]);
    expect(getMisplacedDrawings(moveDrawingsTo(drawn, ['strokes'], large, [large]), large)).toEqual([]);
  });

  it('clears a drawing without touching the rest', () => {
    const drawn = captureStrokes(setCamera(recipe(), CAMERA), [stroke(1)], PHOTO);
    const cleared = clearDrawings(drawn, ['strokes']);
    expect(listDrawings(cleared)).toEqual([]);
    expect(cleared.extras).toEqual({ cameraSettings: CAMERA });
  });

  it('keeps the words of a removed region in the prompt', () => {
    const drawn = captureRegions(recipe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID, { prompt: 'A @boat at sea' }), [BOAT], PHOTO);
    expect(captureRegions(drawn, [], PHOTO, { remove: ['boat'] }).prompt).toBe('A boat at sea');
  });

  it('knows which image a saved run was drawn on', () => {
    const images = [PHOTO, OTHER, made('edit', imageRecipe({
      kind: 'image_edit', primaryImageId: 'photo', editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPaths: [stroke(1)], editPathSpace: 'picture',
    }))];
    const view = deriveGraphView(images, EMPTY_NODE_GRAPH);
    const nodeId = nodeOf(view, 'edit');
    const { recipe: saved } = producing(view, nodeId).node;
    expect(saved?.extras?.drawnOn?.strokes?.itemId).toBe('photo');
    expect(buildNodeRunInputs(view, nodeId, images)).toMatchObject({ ok: true });
  });
});

describe('chips', () => {
  const translate = (locale: Locale): Translate => (key, values) => formatMessage(locale, key, values);

  it('lists what the model takes and what is already set', () => {
    expect(listNodeChips(recipe()).filter(({ kind }) => kind !== 'camera')).toEqual([{ kind: 'strokes', count: 0, isUsed: true }]);
    expect(listNodeChips(recipe(FAL_SEEDANCE_2_VIDEO_MODEL_ID, { modelMode: 'video' })).some(({ kind }) => kind === 'strokes')).toBe(false);
  });

  it.each(LOCALES)('counts in %s', locale => {
    const t = translate(locale);
    const [one, many] = [1, 3].map(count => describeNodeChip({ kind: 'strokes', count }, t));
    expect(one).toContain('1');
    expect(many).toContain('3');
    expect(describeNodeChip({ kind: 'strokes', count: 0 }, t)).not.toMatch(/\d/);
  });

  it('removes one chip at a time', () => {
    const drawn = captureStrokes(setCamera(recipe(), CAMERA), [stroke(1)], PHOTO);
    expect(listNodeChips(clearChip(drawn, 'camera')).find(({ kind }) => kind === 'strokes')?.count).toBe(1);
    expect(clearChip(drawn, 'camera').extras?.cameraSettings).toBeUndefined();
  });

  it('reserves room for the chips and for the notice', () => {
    const height = (current: NodeRecipe, sourceId: string) => deriveGraphView([PHOTO, OTHER], graphOf({
      nodes: [{ ...generateNode('n'), recipe: current }], edges: [wire('w', { nodeId: mediaNodeId(sourceId) }, 'n', 'source')],
    })).sizes.n.height;
    const drawn = captureStrokes(recipe(), [stroke(1)], PHOTO);
    expect(height(drawn, 'photo')).toBe(height(recipe(), 'photo'));
    expect(height(drawn, 'other') - height(drawn, 'photo')).toBe(NODE_PARTS.drawingNotice);
  });
});

describe('what an edit works on', () => {
  it('shapes the region frame like the output and centres it on the image', () => {
    const guide = getRegionGuide(recipe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID, { options: { flux3ImageAspectRatio: '16:9' } }), { ...PHOTO, x: 10, y: 10 });
    expect(guide.ratio).toBeCloseTo(16 / 9);
    expect(guide.frame).toMatchObject({ x: 10, width: 100 });
    expect(getRegionGuide(recipe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID), undefined)).toMatchObject({ ratio: 1, ratioLabel: '1:1' });
  });

  it('offers the frame ports of the node that made or uses the clip', () => {
    const clip = item('clip', { mediaType: 'video' });
    const view = deriveGraphView([clip], graphOf({ nodes: [klingNode('k')], edges: [wire('w', { nodeId: mediaNodeId('clip') }, 'k', 'references')] }));
    expect(findFrameTarget(view, mediaNodeId('clip'))).toMatchObject({ nodeId: 'k', roles: expect.arrayContaining(['start', 'end']) });
    expect(findFrameTarget(deriveGraphView([clip], EMPTY_NODE_GRAPH), mediaNodeId('clip'))).toBeNull();
  });

  it('lets a captured frame feed the node its video came from', () => {
    const video = made('clip', videoRecipe(), { mediaType: 'video' });
    const images = [video, frameOf('frame', video)];
    const view = deriveGraphView(images, EMPTY_NODE_GRAPH);
    expect(view.edges.some(({ to }) => to.nodeId === nodeOf(view, 'frame'))).toBe(true);
    expect(findFrameTarget(view, nodeOf(view, 'clip'))?.roles).toContain('start');
  });

  it('names the wired references for mentions', () => {
    const ids = { referenceImageIds: ['a', 'b'], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [] };
    const mentions = listMentionOptions(recipe(FAL_SEEDANCE_2_VIDEO_MODEL_ID, { modelMode: 'video', options: { seedance2Variant: 'reference' } }), 'A fox', ids);
    expect(mentions).toHaveLength(2);
    expect(listMentionOptions(recipe(), 'A fox', ids)).toEqual([]);
    expect(listMentionOptions(captureRegions(recipe(FLUX_3_TEXT_TO_IMAGE_MODEL_ID), [BOAT], undefined), 'A fox', { ...ids, referenceImageIds: [] })).toContain('@boat');
    expect(listMentionOptions(
      recipe(MUSE_VIDEO_2_MODEL_ID, { modelMode: 'video', options: { museVideo2Variant: 'generate' } }),
      'A fox',
      { primaryImageId: 'a', referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [] },
    )).toEqual([]);
    expect(listMentionOptions(
      recipe(MUSE_VIDEO_2_MODEL_ID, { modelMode: 'video', options: { museVideo2Variant: 'generate' } }),
      'A fox',
      { referenceImageIds: ['a'], referenceVideoIds: [], referenceAudioIds: ['voice'], elementImageIds: [] },
    )).toEqual(['@Image1', '@Audio1']);
    expect(listMentionOptions(
      recipe(MUSE_VIDEO_2_MODEL_ID, { modelMode: 'video', options: { museVideo2Variant: 'continue' } }),
      'A fox',
      { sourceVideoId: 'clip', referenceImageIds: ['a'], referenceVideoIds: [], referenceAudioIds: ['voice'], elementImageIds: [] },
    )).toEqual(['@Image1', '@Audio1', '@Video1']);
  });
});
