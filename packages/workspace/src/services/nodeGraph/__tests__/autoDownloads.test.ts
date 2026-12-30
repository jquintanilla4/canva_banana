import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { findArrivals, listConnectedItemIds, listDeliveredItemIds, NOTHING_SEEN, type AutoDownloadMemory } from '../autoDownloads';
import { deriveGraphView } from '../deriveGraph';
import { normalizeNodeGraph } from '../guards';
import { ALL_OPEN } from '../nodeMetrics';
import type { GraphEdge, GraphNode, NodeGraphState } from '../types';
import { generateNode, graphOf, item, toolNode, wire } from './fixtures';

const SAVER: GraphNode = { id: 'saver', kind: 'autoDownload', folder: { id: 'f', name: 'Campaign' } };
const viewOf = (graph: NodeGraphState, images: readonly CanvasImage[]) => deriveGraphView(images, graph, ALL_OPEN);
const MEDIA = [item('photo'), item('clip', { mediaType: 'video' }), item('song', { mediaType: 'audio' })];

const STILLS = ['a1', 'a2', 'b1', 'b2'].map(id => item(id));

const withRuns = (runs: string[][], edges: GraphEdge[] = [wire('w', { nodeId: 'still' }, 'saver', 'files')], pickedItemId?: string): NodeGraphState => graphOf({
  nodes: [generateNode('still', pickedItemId ? { pickedItemId } : {}), SAVER],
  edges,
  runs: { still: runs.map((itemIds, index) => ({ runId: `run-${index}`, at: index + 1, signature: 's', itemIds })) },
});

const idsOf = (graph: NodeGraphState, images: readonly CanvasImage[], memory: AutoDownloadMemory = NOTHING_SEEN) => {
  const found = findArrivals(viewOf(graph, images), memory);
  return { ids: found.arrivals.map(({ itemId }) => itemId), memory: found.memory };
};

describe('what an Auto download node saves', () => {
  it('finds images, videos and sounds wired into it, and never finds them twice', () => {
    const view = viewOf(graphOf({ nodes: [SAVER], edges: [] }), MEDIA);
    const edges = MEDIA.map(({ id }, index) => wire(`w-${id}`, { nodeId: view.nodeIdByItemId.get(id) ?? '', itemId: id }, 'saver', 'files', index));
    const graph = graphOf({ nodes: [SAVER], edges });
    const first = idsOf(graph, MEDIA);
    expect(first.ids).toEqual(['photo', 'clip', 'song']);
    expect(idsOf(graph, MEDIA, first.memory).ids).toEqual([]);
  });

  it('saves what a node shows when it is connected, then every image of each new run', () => {
    const connected = idsOf(withRuns([['a1', 'a2']]), STILLS);
    expect(connected.ids).toEqual(['a1']);
    const ranAgain = idsOf(withRuns([['a1', 'a2'], ['b1', 'b2']]), STILLS, connected.memory);
    expect(ranAgain.ids).toEqual(['b1', 'b2']);
    const pickedOld = idsOf(withRuns([['a1', 'a2'], ['b1', 'b2']], undefined, 'a2'), STILLS, ranAgain.memory);
    expect(pickedOld.ids).toEqual([]);
    expect(idsOf(withRuns([['a1', 'a2']]), STILLS, pickedOld.memory).ids).toEqual([]);
  });

  it('saves only the fixed result of a pinned wire', () => {
    const pinned = [wire('w', { nodeId: 'still', itemId: 'a2' }, 'saver', 'files')];
    const first = idsOf(withRuns([['a1', 'a2']], pinned), STILLS);
    expect(first.ids).toEqual(['a2']);
    expect(idsOf(withRuns([['a1', 'a2'], ['b1', 'b2']], pinned), STILLS, first.memory).ids).toEqual([]);
  });

  it('knows what is connected and what it delivers now', () => {
    const view = viewOf(withRuns([['a1', 'a2'], ['b1', 'b2']], undefined, 'b2'), STILLS);
    expect(listDeliveredItemIds(view, 'saver')).toEqual(['b2']);
    expect([...listConnectedItemIds(view, 'saver')].sort()).toEqual(['a1', 'a2', 'b1', 'b2']);
  });

  it('forgets nothing when a wire is removed and drawn again', () => {
    const view = viewOf(graphOf({ nodes: [SAVER] }), MEDIA);
    const connect = (id: string) => graphOf({ nodes: [SAVER], edges: [wire(id, { nodeId: view.nodeIdByItemId.get('photo') ?? '', itemId: 'photo' }, 'saver', 'files')] });
    const first = idsOf(connect('a'), MEDIA);
    const removed = idsOf(graphOf({ nodes: [SAVER] }), MEDIA, first.memory);
    expect(first.ids).toEqual(['photo']);
    expect(idsOf(connect('b'), MEDIA, removed.memory).ids).toEqual([]);
  });

  it('keeps its folder in the project file and drops a broken one', () => {
    const graph = graphOf({ nodes: [SAVER] });
    expect(normalizeNodeGraph(JSON.parse(JSON.stringify(graph))).nodes).toEqual([SAVER]);
    const broken = { ...graph, nodes: [{ ...SAVER, folder: { id: 5, name: 'x' } }] };
    expect(normalizeNodeGraph(broken).nodes).toEqual([{ id: 'saver', kind: 'autoDownload' }]);
  });

  it('does not save a copy of a result made on the canvas, unless the copy itself is connected', () => {
    const first = idsOf(withRuns([['a1']]), STILLS);
    const copied = viewOf(withRuns([['a1', 'a2']]), STILLS);
    const copies = new Set(['a2']);
    const { arrivals, memory } = findArrivals(copied, first.memory, copies);
    expect(arrivals).toEqual([]);
    expect(findArrivals(viewOf(withRuns([['a1', 'a2'], ['b1']]), STILLS), memory, copies).arrivals.map(({ itemId }) => itemId)).toEqual(['b1']);
    const direct = viewOf(withRuns([['a1', 'a2']], [wire('w', { nodeId: 'still', itemId: 'a2' }, 'saver', 'files')]), STILLS);
    expect(findArrivals(direct, NOTHING_SEEN, copies).arrivals.map(({ itemId }) => itemId)).toEqual(['a2']);
  });

  describe('from a free tool, which replaces its result under the same id', () => {
    const cropped = (runId: string, edges: GraphEdge[] = [wire('w', { nodeId: 'crop' }, 'saver', 'files')], itemId = 'a1'): NodeGraphState => graphOf({
      nodes: [toolNode('crop', 'crop'), SAVER], edges, runs: { crop: [{ runId, at: 1, signature: 's', itemIds: [itemId] }] },
    });

    it('saves the result of every run once, and nothing on undo and redo', () => {
      const first = idsOf(cropped('r1'), STILLS);
      const second = idsOf(cropped('r2'), STILLS, first.memory);
      expect([first.ids, second.ids]).toEqual([['a1'], ['a1']]);
      const undone = idsOf(cropped('r1'), STILLS, second.memory);
      const redone = idsOf(cropped('r2'), STILLS, undone.memory);
      expect([undone.ids, redone.ids]).toEqual([[], []]);
    });

    it('does not save a crop made on the canvas, and saves the next result of the node, though the wire was made from the old one', () => {
      const pinned = [wire('w', { nodeId: 'crop', itemId: 'a1' }, 'saver', 'files')];
      const first = idsOf(cropped('r1', pinned), STILLS);
      const edited = STILLS.map(still => (still.id === 'a1' ? { ...still, metadata: { source: 'derived' as const, revision: 'by-hand' } } : still));
      const afterEdit = idsOf(cropped('r1', pinned), edited, first.memory);
      const afterRun = idsOf(cropped('r2', pinned, 'a2'), edited, afterEdit.memory);
      expect([first.ids, afterEdit.ids, afterRun.ids]).toEqual([['a1'], [], ['a2']]);
    });
  });
});
