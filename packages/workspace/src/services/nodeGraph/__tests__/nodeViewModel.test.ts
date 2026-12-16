import { describe, expect, it } from 'vitest';
import { formatMessage, type Translate } from '../../../../../localization/index.mjs';
import type { CanvasImage } from '../../../types';
import { deriveGraphView } from '../deriveGraph';
import { buildFlowElements, highlightEdges, highlightNodes } from '../flowElements';
import { getUpstreamNodeIds } from '../graphFocus';
import { fitNodes, getNodeLod, getNodesOnScreen } from '../nodeViewport';
import { graphOf, imageRecipe, item, made, nodeOf, videoRecipe } from './fixtures';

const t: Translate = (key, values) => formatMessage('en', key, values);
const build = (items: CanvasImage[]) => {
  const view = deriveGraphView(items, graphOf());
  const flow = buildFlowElements({ view, itemsById: new Map(items.map(entry => [entry.id, entry])), mapModels: options => options, t });
  const find = (itemId: string) => {
    const node = flow.nodes.find(({ id }) => id === nodeOf(view, itemId));
    if (!node) throw new Error(`No node for ${itemId}`);
    return node;
  };
  return { view, ...flow, find };
};

const photo = item('photo', { addedAt: 1 });
const edit = made('edit', imageRecipe({ kind: 'image_edit', primaryImageId: 'photo' }), { addedAt: 2 });
const clip = made('clip', videoRecipe({ primaryImageId: 'edit' }), { mediaType: 'video', addedAt: 3 });
const loose = item('loose', { addedAt: 4 });

describe('flow elements', () => {
  it('shows every input a node accepts, wired or not, and colours wires by what flows through', () => {
    const { find, edges } = build([photo, edit, clip, loose]);
    expect(find('loose').handles?.map(({ id, type }) => [id, type])).toEqual([['output', 'source']]);
    expect(find('edit').data.inputs.map(({ id, wires }) => [id, wires.length])).toEqual([['prompt', 0], ['source', 1], ['references', 0]]);
    expect(find('clip').handles?.filter(({ type }) => type === 'target').map(({ id }) => id)).toEqual(find('clip').data.inputs.map(({ id }) => id));
    expect(edges.map(({ data }) => data?.color)).toEqual(['#38bdf8', '#38bdf8']);
    expect(edges.every(({ source, target }) => source !== target)).toBe(true);
  });

  it('lists nodes by column, then row, so Tab follows the picture', () => {
    const { nodes } = build([loose, clip, edit, photo]);
    const places = nodes.map(({ position }) => [position.x, position.y]);
    expect(places).toEqual([...places].sort((left, right) => left[0] - right[0] || left[1] - right[1]));
    const names = nodes.map(({ data }) => data.items[0].id);
    expect(names.indexOf('photo')).toBeLessThan(names.indexOf('edit'));
    expect(names.indexOf('edit')).toBeLessThan(names.indexOf('clip'));
  });

  it('counts inputs and results in the accessible name', () => {
    const second = { ...made('edit-2', imageRecipe({ kind: 'image_edit', primaryImageId: 'photo' }), { addedAt: 2 }) };
    expect(build([photo, edit, second]).find('edit').ariaLabel).toMatch(/^Generate image node, GPT Image 2\.6\. Inputs: 1\. Results: [12]\.$/);
    expect(build([photo]).find('photo').ariaLabel).toBe('Image node, photo.bin');
  });

  it('dims what is outside the focus, except a selected node and its wires', () => {
    const { nodes, edges, view, find } = build([photo, edit, clip, loose]);
    const highlights = {
      selectedNodeIds: new Set([find('clip').id]), canvasSelectedNodeIds: new Set([find('loose').id]), focusNodeIds: getUpstreamNodeIds(view.edges, find('edit').id), runs: new Map(), t,
    };
    const shown = new Map(highlightNodes(nodes, highlights).map(node => [node.id, node]));
    expect([photo, edit, clip, loose].map(({ id }) => shown.get(find(id).id)?.data.dimmed)).toEqual([false, false, false, true]);
    expect(shown.get(find('loose').id)?.data.canvasSelected).toBe(true);
    expect(shown.get(find('photo').id)).toBe(find('photo'));
    expect(highlightEdges(edges, highlights).map(({ data }) => [data?.dimmed, data?.emphasized])).toEqual([[false, false], [false, true]]);
    const unselected = { ...highlights, selectedNodeIds: new Set<string>() };
    expect(highlightEdges(edges, unselected).map(({ data }) => data?.dimmed)).toEqual([false, true]);
  });
});

describe('node viewport', () => {
  const boxes = [{ id: 'a', position: { x: 0, y: 0 }, width: 300, height: 200 }, { id: 'b', position: { x: 5000, y: 0 }, width: 300, height: 200 }];

  it('fits everything inside the pane without enlarging small graphs', () => {
    const pane = { width: 900, height: 700 };
    expect(fitNodes([boxes[0]], pane)?.zoom).toBe(1);
    const all = fitNodes(boxes, pane);
    expect(all && getNodesOnScreen(boxes, all, pane)).toEqual(['a', 'b']);
    expect(fitNodes([], pane)).toBeNull();
    const one = fitNodes([boxes[1]], pane);
    expect(one && getNodesOnScreen(boxes, one, pane)).toEqual(['b']);
  });

  it('shows less detail as the view moves out', () => {
    expect([1, 0.45, 0.44, 0.3, 0.29].map(getNodeLod)).toEqual(['full', 'full', 'compact', 'compact', 'far']);
  });
});
