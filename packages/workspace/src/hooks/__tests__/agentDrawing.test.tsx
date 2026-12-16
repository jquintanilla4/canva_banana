import { renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { formatMessage, type MessageKey, type Translate } from '../../../../localization/index.mjs';
import { FLUX_3_TEXT_TO_IMAGE_MODEL_ID } from '../../services/flux3ImageConfig';
import { redoLastChangeTool, undoLastChangeTool } from '../../services/canvasAgent/tools/arrangeTools';
import { inspectCanvasTool } from '../../services/canvasAgent/tools/inspectTools';
import { boundingBoxesTool, drawStrokesTool } from '../../services/canvasAgent/tools/drawTools';
import type { AgentDrawingChange } from '../../services/canvasAgent/types';
import { createToolContext } from '../../test/fakeAgentHost';
import { Tool, type AppMode, type CanvasImage } from '../../types';
import { useCanvasAgentHost, type CanvasAgentHostInput } from '../useCanvasAgentHost';
import { useCanvasHistory } from '../useCanvasHistory';
import { useFalSettings } from '../useFalSettings';
import { useFluxImageLayout } from '../useFluxImageLayout';
import { useSelectionState } from '../useSelectionState';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

const NOOP = () => {};
const t: Translate = (key, values) => formatMessage('en', key as MessageKey, values);
const picture = {
  id: 'a', mediaType: 'image', x: 100, y: 100, width: 200, height: 100, rotation: 0, naturalWidth: 400, naturalHeight: 200,
  element: document.createElement('img'), file: new File(['a'], 'a.png', { type: 'image/png' }),
} as CanvasImage;

const setup = () => {
  const rendered = renderHook(() => {
    const history = useCanvasHistory({ images: [picture], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH });
    const [appMode, setAppMode] = useState<AppMode>('CANVAS');
    const fal = useFalSettings({ apiProvider: 'fal' });
    const selection = useSelectionState({ images: history.images, apiProvider: 'fal', fal, onError: NOOP, onReferenceLimit: NOOP });
    const layout = useFluxImageLayout({
      fluxImageLayout: history.fluxImageLayout, setState: history.setState, replaceState: history.replaceState,
      canvasDocumentVersion: history.getCanvasDocument().version, isToolActive: false, onDeleteLayout: NOOP,
    });
    const host = useCanvasAgentHost({
      getCanvasDocument: history.getCanvasDocument, mutateCanvas: history.setState, undoCanvas: history.undo, redoCanvas: history.redo, getHistoryNeighbors: history.getHistoryNeighbors,
      prompt: history.prompt, setPrompt: history.setPrompt, apiProvider: 'fal', fal, selection, falJobs: [], selectedModelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID, modelControls: [],
      getModelOptions: () => [], onModeChange: NOOP, generationReady: true, submitPromptBar: async () => {}, ensureSelectionTool: NOOP, t, locale: 'en',
      boundingBoxes: { available: appMode === 'CANVAS', aspectRatio: '1:1', regions: layout.fluxImageBoundingBoxes, update: layout.updateBoundingBoxes },
      chrome: {
        state: {
          panels: {}, availablePanels: [], blockingPanels: [], presentation: false, language: 'en', languages: [], canSetLanguage: false,
          drawing: { appMode, canAnnotate: true, tool: 'PAN', tools: [], brushSize: 20, eraserSize: 20, brushColor: '#ff0000' },
        },
        setDrawing: ({ appMode: next }: AgentDrawingChange) => { if (next) setAppMode(next); },
      },
      runInputs: {
        promptPrefix: '', boundingBoxes: appMode === 'CANVAS' ? layout.fluxImageBoundingBoxes : undefined,
        negativePrompt: '', secondShotPrompt: '', referenceOrder: [], edit: null,
      },
    } as unknown as CanvasAgentHostInput);
    return { history, host };
  });
  const run = async <T,>(work: () => Promise<T> | T) => {
    const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    environment.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      const outcome = await work();
      await rendered.result.current.host.waitForRender();
      return outcome;
    } finally {
      environment.IS_REACT_ACT_ENVIRONMENT = true;
    }
  };
  const current = () => rendered.result.current;
  const { context } = createToolContext(current().host);
  const editIdOf = (outcome: { card?: unknown }) => (outcome.card as { editId: string }).editId;
  return { run, current, context, editIdOf };
};

const AREA = { left: 0.1, top: 0.1, width: 0.4, height: 0.4 };

describe('bounding boxes through the assistant', () => {
  it('saves several boxes in one undo step and shows them on the approval card', async () => {
    const { run, current, context, editIdOf } = setup();
    const outcome = await run(() => boundingBoxesTool.run({ action: 'save', boxes: [
      { label: 'fox', description: 'a red fox', area: AREA }, { label: 'moon', description: 'a full moon', area: { ...AREA, left: 0.6 } },
    ] }, context));
    expect(current().history.fluxImageLayout?.regions).toHaveLength(2);
    expect(current().host.getSettingsDisplay()).toContainEqual({ key: 'Bounding boxes', value: '@fox, @moon' });
    expect((await inspectCanvasTool.run({}, context)).result).toMatchObject({ boundingBoxes: ['fox', 'moon'] });
    const before = current().host.getRunInputsSignature();
    await run(() => boundingBoxesTool.run({ action: 'save', boxes: [{ label: 'fox', description: 'a grey fox' }] }, context));
    expect(current().host.getRunInputsSignature()).not.toBe(before);
    expect((await run(() => undoLastChangeTool.run({}, context))).result).toMatchObject({ undone: true, boundingBoxesNow: [{ label: 'fox', description: 'a red fox' }, { label: 'moon' }] });
    expect(current().host.canUndoEdit(editIdOf(outcome))).toBe(true);
    await run(() => { current().host.undoEdit(editIdOf(outcome)); });
    expect(current().history.fluxImageLayout).toBeUndefined();
  });

  it('keeps the prompt in step when a box is renamed, undone or deleted', async () => {
    const { run, current, context, editIdOf } = setup();
    await run(() => current().history.setPrompt('@fox under the stars'));
    await run(() => boundingBoxesTool.run({ action: 'save', boxes: [{ label: 'fox', description: 'a red fox', area: AREA }] }, context));
    const renamed = await run(() => boundingBoxesTool.run({ action: 'rename', labels: ['fox'], newLabel: 'wolf' }, context));
    expect(current().history.prompt).toBe('@wolf under the stars');
    await run(() => { current().host.undoEdit(editIdOf(renamed)); });
    expect(current().history.prompt).toBe('@fox under the stars');
    await run(() => boundingBoxesTool.run({ action: 'delete', labels: ['fox'] }, context));
    expect(current().history.prompt).toBe('fox under the stars');
  });
});

describe('strokes through the assistant', () => {
  it('knows which models use strokes', () => {
    const { current } = setup();
    expect(current().host.modelTakesStrokes('fal-ai/nano-banana-pro/edit')).toBe(true);
    expect(current().host.modelTakesStrokes(FLUX_3_TEXT_TO_IMAGE_MODEL_ID)).toBe(false);
  });

  it('draws over the picture in Annotate mode and can be undone', async () => {
    const { run, current, context, editIdOf } = setup();
    await run(() => boundingBoxesTool.run({ action: 'save', boxes: [{ label: 'fox', description: 'a red fox', area: AREA }] }, context));
    const outcome = await run(() => drawStrokesTool.run({ itemId: 'a', strokes: [{ shape: 'rectangle', area: { left: 0, top: 0, width: 0.5, height: 1 } }] }, context));
    expect(outcome.result).toMatchObject({ drawn: 1, strokesOnCanvas: 1 });
    expect(current().history.paths[0]).toMatchObject({ tool: Tool.ANNOTATE, size: 1 });
    expect(current().history.paths[0].points[2]).toEqual({ x: 200, y: 200 });
    expect(current().host.getBoundingBoxes()).toMatchObject({ available: false, regions: [{ label: 'fox' }] });
    await run(() => { current().host.undoEdit(editIdOf(outcome)); });
    expect(current().history.paths).toEqual([]);
  });

  it('reports what is left after an undo and a redo, so one step with two strokes is not mistaken for one stroke', async () => {
    const { run, current, context } = setup();
    const area = { left: 0, top: 0, width: 0.5, height: 1 };
    const outcome = await run(() => drawStrokesTool.run({ itemId: 'a', strokes: [{ shape: 'ellipse', area }, { shape: 'rectangle', area }] }, context));
    expect(outcome.result).toMatchObject({ undo: expect.stringContaining('all 2 strokes') });
    expect((await run(() => undoLastChangeTool.run({}, context))).result).toEqual({ undone: true, strokes: { before: 2, now: 0 } });
    expect((await run(() => redoLastChangeTool.run({}, context))).result).toEqual({ redone: true, strokes: { before: 0, now: 2 } });
    expect(current().history.paths).toHaveLength(2);
  });
});
