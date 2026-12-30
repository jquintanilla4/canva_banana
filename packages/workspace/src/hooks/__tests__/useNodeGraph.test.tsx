import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { formatMessage, type Translate } from '../../../../localization/index.mjs';
import { graphOf, item, toolNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { ALL_OPEN } from '../../services/nodeGraph/nodeMetrics';
import { deriveGraphView } from '../../services/nodeGraph/deriveGraph';
import { recordRun } from '../../services/nodeGraph/graphEdits';
import { buildNodeRunInputs } from '../../services/nodeGraph/recipe';
import { signPlan } from '../../services/nodeGraph/runSignature';
import { listToolNotes } from '../../services/nodeGraph/toolSettings';
import type { CanvasImage, CanvasMediaType } from '../../types';
import { useNodeGraph } from '../useNodeGraph';

const NO_RUNS = new Map();
const NO_IDS: string[] = [];
const t: Translate = (key, values) => formatMessage('en', key, values);
const mapModels = <Value,>(models: Value): Value => models;

const openTool = (tool: 'rotate' | 'trim', mediaType: CanvasMediaType) => {
  const source = item('source', { mediaType, addedAt: 1 });
  const node = tool === 'trim' ? toolNode('tool', 'trim', { start: 1, end: 7 }) : toolNode('tool', 'rotate');
  const nodeGraph = graphOf({ nodes: [node], edges: [wire('wire', { nodeId: 'media:source' }, 'tool', tool === 'trim' ? 'media' : 'source')] });
  const { result, rerender } = renderHook(({ images }: { images: CanvasImage[] }) => useNodeGraph({
    enabled: true, images, nodeGraph, openState: ALL_OPEN, canvasSelectedIds: NO_IDS, focusItemId: undefined, runs: NO_RUNS, mapModels, t,
  }), { initialProps: { images: [source] } });
  return {
    source,
    change: (changes: Partial<CanvasImage>) => rerender({ images: [{ ...source, ...changes }] }),
    readNotes: () => listToolNotes(node.settings, result.current.nodes.find(({ id }) => id === 'tool')?.data.inputs[0].wires[0].item),
    readHeight: () => result.current.nodes.find(({ id }) => id === 'tool')?.height ?? 0,
    readNodes: () => result.current.nodes,
  };
};

describe('useNodeGraph', () => {
  it('tells a tool node at once that its input was turned or set straight, and makes room for the note', () => {
    const { change, readHeight, readNotes } = openTool('rotate', 'image');
    const height = readHeight();
    expect(readNotes()).toEqual([]);
    change({ rotation: 0.7 });
    expect(readNotes()).toEqual(['turned']);
    expect(readHeight()).toBeGreaterThan(height);
    change({ rotation: 0 });
    expect(readNotes()).toEqual([]);
    expect(readHeight()).toBe(height);
  });

  it('tells a trim node when the length of its clip becomes known', () => {
    const { change, readNotes } = openTool('trim', 'video');
    expect(readNotes()).toEqual([]);
    change({ videoDuration: 3 });
    expect(readNotes()).toEqual(['endCut']);
  });

  it('keeps its nodes while an item is moved or turned further on the canvas', () => {
    const { change, readNodes } = openTool('rotate', 'image');
    change({ rotation: 0.7 });
    const nodes = readNodes();
    change({ rotation: 0.9, x: 40 });
    expect(readNodes()).toBe(nodes);
  });

  it.each([
    { name: 'a turned picture', type: 'image/png', changes: { rotation: 0.7 }, isStale: true },
    { name: 'a picture turned further', type: 'image/png', rotation: 0.3, changes: { rotation: 0.7 }, isStale: true },
    { name: 'a resized SVG', type: 'image/svg+xml', changes: { width: 900, height: 900 }, isStale: true },
    { name: 'a resized PNG', type: 'image/png', changes: { width: 900, height: 900 }, isStale: false },
    { name: 'a moved SVG', type: 'image/svg+xml', changes: { x: 900 }, isStale: false },
  ])('marks a result as out of date at once: $name is $isStale', ({ type, rotation = 0, changes, isStale }) => {
    const photo: CanvasImage = { ...item('photo', { addedAt: 1 }), rotation, file: new File(['a'], 'photo', { type }) };
    const images = [photo, item('result', { addedAt: 2 })];
    const waiting = graphOf({
      nodes: [{ id: 'edit', kind: 'imageTool', tool: 'removeBackground' }],
      edges: [wire('wire', { nodeId: 'media:photo' }, 'edit', 'source')],
    });
    const plan = buildNodeRunInputs(deriveGraphView(images, waiting), 'edit', images);
    if (plan.ok === false) throw new Error(plan.reason.code);
    expect(plan.inputItemIds).toEqual(['photo']);
    const nodeGraph = recordRun(waiting, 'edit', { runId: 'run', itemIds: ['result'], signature: signPlan(plan, images), at: 3 });
    const { result, rerender } = renderHook(({ shown }: { shown: CanvasImage[] }) => useNodeGraph({
      enabled: true, images: shown, nodeGraph, openState: ALL_OPEN, canvasSelectedIds: NO_IDS, focusItemId: undefined, runs: NO_RUNS, mapModels, t,
    }), { initialProps: { shown: images } });
    const readStale = () => result.current.nodes.find(({ id }) => id === 'edit')?.data.isStale;
    expect(readStale()).toBe(false);
    rerender({ shown: [{ ...photo, ...changes }, images[1]] });
    expect(readStale()).toBe(isStale);
    rerender({ shown: images });
    expect(readStale()).toBe(false);
  });
});
