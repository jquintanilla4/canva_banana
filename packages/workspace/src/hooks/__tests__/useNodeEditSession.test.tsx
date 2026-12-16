import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateNode, graphOf, item, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID } from '../../services/flux3ImageConfig';
import { IDEOGRAM_46_MODEL_ID } from '../../services/ideogram46Config';
import { GPT_IMAGE_26_MODEL_ID } from '../../services/modelConfig';
import type { NodeEditPurpose } from '../../services/nodeGraph/editTargets';
import { mediaNodeId } from '../../services/nodeGraph/nodeIds';
import type { NodeGraphState, NodeRecipe } from '../../services/nodeGraph/types';
import { openNodeWorkspace, type HarnessOptions } from '../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../test/reactFlowDom';
import { Tool, type CanvasImage, type Path } from '../../types';
import type { EditStart, ItemEditors } from '../useNodeEditSession';

const PHOTO = item('photo', { addedAt: 1 });
const OTHER = item('other', { addedAt: 2 });
const IMAGES = [PHOTO, OTHER];

const stroke = (x: number, tool: Path['tool'] = Tool.BRUSH): Path => ({ points: [{ x, y: 10 }, { x: x + 10, y: 20 }], color: '#f00', size: 4, tool });

const CANVAS_STROKE = stroke(60);

const graphWith = (recipe: Partial<NodeRecipe> = {}): NodeGraphState => {
  const node = generateNode('draft');
  return graphOf({
    nodes: [{ ...node, recipe: { provider: 'fal', modelId: GPT_IMAGE_26_MODEL_ID, modelMode: 'image', prompt: 'Edited', options: {}, ...recipe } }],
    edges: [wire('w', { nodeId: mediaNodeId('photo') }, 'draft', 'source')],
    positions: { draft: { x: 500, y: 0 } },
  });
};

const open = (options: HarnessOptions = {}) => {
  const workspace = openNodeWorkspace({ images: IMAGES, nodeGraph: graphWith(), paths: [CANVAS_STROKE], ...options });
  act(() => workspace.current().changeMode('nodes'));
  const start = (purpose: NodeEditPurpose = 'mask', itemId?: string, flowId = 'draft') => act(() => workspace.session().start({ flowId, purpose, itemId }));
  const draw = (path: Path) => {
    act(() => workspace.session().canvasProps.onPathsChange?.([...(workspace.session().canvasProps.paths ?? []), path]));
    act(() => workspace.session().canvasProps.onCommit?.());
  };
  const recipe = (): NodeRecipe => {
    const [node] = workspace.graph().nodes;
    if (node.kind !== 'generate') throw new Error('No generate node');
    return node.recipe;
  };
  const strokes = () => recipe().extras?.editPaths ?? [];
  const mode = () => workspace.current().view.layout.effectiveMode;
  const shownPaths = () => workspace.session().canvasProps.paths ?? workspace.history().displayedPaths;
  return { ...workspace, start, draw, recipe, strokes, mode, shownPaths };
};

const narrow = () => {
  vi.stubGlobal('innerWidth', 800);
  act(() => { window.dispatchEvent(new Event('resize')); });
};

describe('editing on the canvas for a node', () => {
  beforeEach(() => {
    installReactFlowDom();
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each<[NodeEditPurpose, Tool, Partial<NodeRecipe>]>([
    ['mask', Tool.BRUSH, {}],
    ['regions', Tool.BOUNDING_BOXES, { modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID }],
    ['contextWindow', Tool.PAN, { modelId: IDEOGRAM_46_MODEL_ID }],
    ['freeSelect', Tool.FREE_SELECTION, {}],
    ['transform', Tool.SELECTION, {}],
  ])('%s opens split view with its own tool', (purpose, tool, recipe) => {
    const large = item('photo', { addedAt: 1 });
    const images: CanvasImage[] = [{ ...large, naturalWidth: 2000, naturalHeight: 2000 }];
    const workspace = open({ images, nodeGraph: graphWith(recipe), ...(purpose === 'transform' ? { editors: { transform: { itemId: 'photo', start: vi.fn(), finish: vi.fn() } } } : {}) });
    workspace.start(purpose, 'photo');
    expect(workspace.mode()).toBe('split');
    expect(workspace.session().tool).toBe(tool);
    expect(workspace.session().activeFlowId).toBe('draft');
    expect(workspace.canvasApi.zoomToItems).toHaveBeenCalledWith(['photo']);
    expect(document.querySelector('[data-editing]')).not.toBeNull();
  });

  it.each<['crop' | 'svg', keyof ItemEditors]>([['crop', 'crop'], ['svg', 'svg']])('%s opens the canvas editor for the item', (purpose, editor) => {
    const start = vi.fn();
    const editors: Partial<ItemEditors> = purpose === 'crop'
      ? { crop: { itemId: 'photo', start, confirm: vi.fn(), cancel: vi.fn() } }
      : { svg: { itemId: 'photo', start, close: vi.fn() } };
    const workspace = open({ editors });
    workspace.start(purpose, 'photo');
    expect(start).toHaveBeenCalledTimes(1);
    expect(workspace.mode()).toBe('split');
    expect(editors[editor]).toBeDefined();
  });

  it('opens the timeline of the chosen clip', () => {
    const workspace = open({ images: [...IMAGES, item('clip', { mediaType: 'video', addedAt: 3 })] });
    workspace.start('timeline', 'clip');
    expect(workspace.canvasApi.openTimeline).toHaveBeenCalledWith('clip');
  });

  it('hides the canvas strokes while drawing and brings the same ones back with Done', () => {
    const workspace = open();
    workspace.start();
    expect(workspace.shownPaths()).toEqual([]);
    workspace.draw(stroke(5));
    expect(workspace.history().displayedPaths).toEqual([CANVAS_STROKE]);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
    expect(workspace.mode()).toBe('nodes');
    expect(workspace.strokes()).toHaveLength(1);
  });

  it('saves a stroke on pointer up, in the coordinates of the image', () => {
    const placed = { ...PHOTO, x: 100, y: 50, width: 50, height: 50 };
    const workspace = open({ images: [placed, OTHER] });
    workspace.start();
    act(() => workspace.session().canvasProps.onPathsChange?.([{ ...stroke(0), points: [{ x: 125, y: 75 }, { x: 150, y: 100 }] }]));
    expect(workspace.strokes()).toEqual([]);
    expect(workspace.shownPaths()).toHaveLength(1);
    act(() => workspace.session().canvasProps.onCommit?.());
    expect(workspace.strokes()).toMatchObject([{ points: [{ x: 50, y: 50 }, { x: 100, y: 100 }] }]);
    expect(workspace.recipe().extras).toMatchObject({ editPathSpace: 'picture', editTool: Tool.ANNOTATE, drawnOn: { strokes: { itemId: 'photo' } } });
  });

  it('runs during a session with the strokes so far, never with the strokes of the canvas', async () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    await act(async () => { await workspace.current().nodeViewProps.runNode('draft'); });
    workspace.draw(stroke(25));
    vi.spyOn(Date, 'now').mockReturnValue(90_000);
    await act(async () => { await workspace.current().nodeViewProps.runNode('draft'); });
    const sent = workspace.handlers.handleGenerate.mock.calls.map(([inputs]) => inputs.editPaths?.map(({ points }) => points[0].x));
    expect(sent).toEqual([[5], [5, 25]]);
    expect(workspace.session().activeFlowId).toBe('draft');
  });

  it('undoes and redoes one stroke at a time, in the node and on the canvas', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    workspace.draw(stroke(25));
    act(() => workspace.history().undo());
    expect(workspace.strokes()).toHaveLength(1);
    expect(workspace.shownPaths()).toHaveLength(1);
    act(() => workspace.history().redo());
    expect(workspace.strokes()).toHaveLength(2);
    act(() => workspace.history().undo());
    act(() => workspace.history().undo());
    expect(workspace.shownPaths()).toEqual([]);
    expect(workspace.session().activeFlowId).toBe('draft');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
  });

  it('adds one history entry for a stroke and none for starting or finishing', () => {
    const workspace = open();
    workspace.start();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(workspace.history().canUndo).toBe(false);
    workspace.start();
    workspace.draw(stroke(5));
    expect(workspace.history().canUndo).toBe(true);
    act(() => workspace.history().undo());
    expect(workspace.history().canUndo).toBe(false);
  });

  it('clears only what was drawn for the node', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    act(() => workspace.session().toolbarProps.onClear?.());
    expect(workspace.strokes()).toEqual([]);
    expect(workspace.history().displayedPaths).toEqual([CANVAS_STROKE]);
  });

  it('ends on Escape and keeps what was drawn', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.mode()).toBe('nodes');
    expect(workspace.strokes()).toHaveLength(1);
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
  });

  it('ends when the view changes and stays in the chosen view', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    act(() => workspace.current().view.setMode('nodes'));
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.mode()).toBe('nodes');
    expect(workspace.strokes()).toHaveLength(1);
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
  });

  it('ends when the node is deleted', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    act(() => { workspace.current().nodeViewProps.edits.remove(['draft']); });
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
    act(() => workspace.history().undo());
    expect(workspace.strokes()).toHaveLength(1);
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
  });

  it('ends when the image is deleted, and the node keeps its drawing but will not run', async () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    act(() => workspace.history().setState(state => ({ ...state, images: [OTHER] })));
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
    expect(workspace.strokes()).toHaveLength(1);
    await act(async () => { await workspace.current().nodeViewProps.runNode('draft'); });
    expect(workspace.handlers.handleGenerate).not.toHaveBeenCalled();
  });

  it('ends when another image is wired in, so no stroke can land on it', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    act(() => { workspace.current().nodeViewProps.edits.connect({ nodeId: mediaNodeId('other') }, { nodeId: 'draft', port: 'source' }); });
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.recipe().extras?.drawnOn?.strokes?.itemId).toBe('photo');
    expect(workspace.shownPaths()).toEqual([CANVAS_STROKE]);
  });

  it('ends when another project opens and writes nothing to it', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    const held = workspace.session().canvasProps;
    const projectPaths = [stroke(80)];
    act(() => workspace.history().resetHistory({
      images: IMAGES, paths: projectPaths, notes: [], nodeGraph: graphWith(),
    }));
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.shownPaths()).toEqual(projectPaths);
    act(() => held.onPathsChange?.([stroke(1)]));
    expect(workspace.strokes()).toEqual([]);
    expect(workspace.shownPaths()).toEqual(projectPaths);
  });

  it('keeps the node drawing and the canvas drawing apart in what is saved', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    const { state } = workspace.history().getCanvasDocument();
    expect(state.paths).toEqual([CANVAS_STROKE]);
    const [node] = state.nodeGraph.nodes;
    expect(node.kind === 'generate' && node.recipe.extras?.editPaths).toHaveLength(1);
  });

  it('opens the full canvas when there is no room for two panes and returns to the node', () => {
    vi.stubGlobal('innerWidth', 800);
    const workspace = open();
    workspace.start();
    expect(workspace.mode()).toBe('canvas');
    workspace.draw(stroke(5));
    fireEvent.click(screen.getByRole('button', { name: 'Back to node' }));
    expect(workspace.mode()).toBe('nodes');
    expect(workspace.strokes()).toHaveLength(1);
  });

  it('goes on over the full canvas when the window gets too narrow for split view', () => {
    (['canvas', 'nodes'] as const).forEach(pane => {
      vi.stubGlobal('innerWidth', 1100);
      const workspace = open();
      workspace.start();
      expect(workspace.mode()).toBe('split');
      workspace.draw(stroke(5));
      act(() => workspace.current().view.setActivePane(pane));
      narrow();
      expect([workspace.mode(), workspace.session().activeFlowId, workspace.session().tool]).toEqual(['canvas', 'draft', Tool.BRUSH]);
      workspace.draw(stroke(25));
      fireEvent.click(screen.getByRole('button', { name: 'Back to node' }));
      expect([workspace.mode(), workspace.strokes().length]).toEqual(['nodes', 2]);
      cleanup();
      window.localStorage.clear();
    });
  });

  it('stays in split view when a side pane opens over it', () => {
    vi.stubGlobal('innerWidth', 1100);
    const workspace = open();
    workspace.start();
    workspace.update({ chatOpen: true, notesOpen: true });
    expect([workspace.mode(), workspace.session().activeFlowId]).toEqual(['split', 'draft']);
  });

  it('still ends over the full canvas when the person asks for the nodes', () => {
    vi.stubGlobal('innerWidth', 1100);
    const workspace = open();
    workspace.start();
    narrow();
    expect(workspace.mode()).toBe('canvas');
    act(() => workspace.current().view.focusItem('photo'));
    expect([workspace.mode(), workspace.session().activeFlowId]).toEqual(['nodes', null]);
  });

  it.each([
    { width: 800, mode: 'canvas', closesNotes: true },
    { width: 1440, mode: 'split', closesNotes: false },
  ])('hides the panes that would cover the picture at $width px, and brings them back', ({ width, mode, closesNotes }) => {
    vi.stubGlobal('innerWidth', width);
    const workspace = open({ chatOpen: true, notesOpen: true });
    workspace.start();
    expect(workspace.mode()).toBe(mode);
    expect(workspace.session().hidesChat).toBe(true);
    expect(workspace.handlers.setChatOpen).toHaveBeenLastCalledWith(false);
    expect(workspace.handlers.setNotesOpen.mock.calls).toEqual(closesNotes ? [[false]] : []);
    act(() => { workspace.session().finish(); });
    expect(workspace.handlers.setChatOpen).toHaveBeenLastCalledWith(true);
    expect(workspace.handlers.setNotesOpen.mock.calls).toEqual(closesNotes ? [[false], [true]] : []);
    expect(workspace.session().hidesChat).toBe(false);
  });

  it('brings back an assistant that opened during one edit and was hidden by the next', () => {
    vi.stubGlobal('innerWidth', 1440);
    const workspace = open();
    workspace.start();
    expect(workspace.session().hidesChat).toBe(false);
    workspace.update({ chatOpen: true });
    workspace.start();
    expect(workspace.handlers.setChatOpen.mock.calls).toEqual([[false]]);
    expect(workspace.session().hidesChat).toBe(true);
    act(() => { workspace.session().finish(); });
    expect(workspace.handlers.setChatOpen.mock.calls).toEqual([[false], [true]]);
  });

  it('tells the caller how the start went', () => {
    const workspace = open();
    const start = (flowId: string, purpose: NodeEditPurpose) => {
      const outcome: { value?: EditStart } = {};
      act(() => { outcome.value = workspace.session().start({ flowId, purpose }); });
      return outcome.value;
    };
    expect(start('ghost', 'mask')).toBe('unknown_node');
    expect(start('draft', 'contextWindow')).toBe('not_available');
    expect(start('draft', 'mask')).toBe('started');
    expect(workspace.session().activePurpose).toBe('mask');
    const ended: { value?: boolean } = {};
    act(() => { ended.value = workspace.session().finish(); });
    expect(ended.value).toBe(true);
    act(() => { ended.value = workspace.session().finish(); });
    expect(ended.value).toBe(false);
  });

  it('clears the old drawing and opens the tool in one undo step', () => {
    const workspace = open();
    workspace.start();
    workspace.draw(stroke(5));
    act(() => workspace.session().finish());
    act(() => workspace.session().start({ flowId: 'draft', purpose: 'mask', clears: ['strokes'] }));
    expect(workspace.strokes()).toHaveLength(0);
    act(() => workspace.history().undo());
    expect(workspace.strokes()).toHaveLength(1);
  });

  it('says what is missing when no image is connected', () => {
    const workspace = open({ nodeGraph: graphOf({ nodes: [generateNode('draft')] }) });
    workspace.start();
    expect(workspace.session().activeFlowId).toBeNull();
    expect(workspace.handlers.notifyEdit).toHaveBeenCalledWith('nodes.edit.needsImage');
  });

  it('places regions for a node with no image and keeps the prompt in step', () => {
    const workspace = open({ nodeGraph: graphOf({ nodes: [{ ...generateNode('draft'), recipe: { provider: 'fal', modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID, modelMode: 'image', prompt: 'A @boat at sea', options: {} } }] }) });
    workspace.start('regions');
    const boat = { label: 'boat', description: 'A boat', box: { xMin: 0, yMin: 0, xMax: 0.5, yMax: 0.5 } };
    act(() => workspace.session().canvasProps.boundingBoxes?.onSave(boat, null));
    act(() => workspace.session().canvasProps.boundingBoxes?.onSave({ ...boat, label: 'gull' }, null));
    expect(workspace.recipe().options.fluxImageBoundingBoxes?.map(({ label }) => label)).toEqual(['boat', 'gull']);
    act(() => workspace.session().canvasProps.boundingBoxes?.onSave({ ...boat, label: 'ship' }, 0));
    expect(workspace.recipe().prompt).toBe('A @ship at sea');
  });
});
