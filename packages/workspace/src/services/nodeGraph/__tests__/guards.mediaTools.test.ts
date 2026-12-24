import { describe, expect, it } from 'vitest';
import { recordCopies, recordToolRun } from '../graphEdits';
import { normalizeNodeGraph } from '../guards';
import { createToolSettings, MEDIA_TOOLS } from '../mediaTools';
import type { GraphNode, MediaToolKind, NodeGraphState, NodeRunRecord } from '../types';
import { generateNode, graphOf, toolNode, wire } from './fixtures';

const reopen = (graph: unknown): NodeGraphState => normalizeNodeGraph(JSON.parse(JSON.stringify(graph)));
const readNode = (node: Record<string, unknown>): GraphNode | undefined => normalizeNodeGraph({ ...graphOf(), nodes: [node] }).nodes[0];
const readSettings = (settings: unknown) => {
  const node = readNode({ id: 'tool', kind: 'mediaTool', settings });
  return node?.kind === 'mediaTool' ? node.settings : undefined;
};
const record = (runId: string, at: number, itemIds = [runId]): NodeRunRecord => ({ runId, itemIds, signature: 's', at });

describe('tool nodes in a project file', () => {
  it('come back with every setting, wire, record and name', () => {
    const graph = graphOf({
      nodes: [
        toolNode('crop', 'crop', { rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.3 }, aspect: '16:9' }, { title: 'Wide', createdAt: 3, pickedItemId: 'cropped' }),
        toolNode('resize', 'resize', { mode: 'exact', width: 640, height: 360, keepRatio: false, percent: 12.5, longestSide: 2048 }),
        toolNode('rotate', 'rotate', { degrees: -12.5, flipHorizontal: true, flipVertical: true }),
        toolNode('frame', 'captureFrame', { at: 'time', seconds: 2.25 }),
        toolNode('trim', 'trim', { start: 1.5, end: 4 }),
        toolNode('sound', 'extractAudio'),
        { id: 'words', kind: 'transcribe', language: 'ja', title: 'Speech' }, generateNode('draw'),
      ],
      edges: [
        wire('a', { nodeId: 'media:clip', itemId: 'clip' }, 'trim', 'media'), wire('b', { nodeId: 'trim' }, 'words', 'media'),
        wire('c', { nodeId: 'trim' }, 'frame', 'sourceVideo'), wire('d', { nodeId: 'frame' }, 'crop', 'source'),
        wire('e', { nodeId: 'words' }, 'draw', 'prompt'),
      ],
      positions: { crop: { x: 4, y: 5 } },
      runs: { crop: [{ ...record('run', 12, ['cropped']), resultRevision: 'rev-1' }] },
    });
    expect(reopen(graph)).toEqual(graph);
  });

  it.each(MEDIA_TOOLS)('gives %s its defaults when its settings are damaged or missing', tool => {
    const fields = Object.fromEntries(Object.keys(createToolSettings(tool)).map(key => [key, key === 'tool' ? tool : { broken: true }]));
    expect(readSettings({ tool })).toEqual(createToolSettings(tool));
    expect(readSettings(fields)).toEqual(createToolSettings(tool));
  });

  it.each<[string, MediaToolKind, Record<string, unknown>, Record<string, unknown>]>([
    ['a box past the edge', 'crop', { rect: { x: 0.8, y: -2, width: 0.5, height: 9 } }, { rect: { x: 0.8, y: 0, width: expect.closeTo(0.2), height: 1 } }],
    ['a box with no size', 'crop', { rect: { x: 1, y: 0.5, width: 0, height: 0 } }, { rect: { x: 0.999, y: 0.5, width: 0.001, height: 0.001 } }],
    ['one bad side of the box', 'crop', { rect: { x: 0.25, y: 'top', width: 0.5, height: 0.5 } }, { rect: { x: 0.25, y: 0, width: 0.5, height: 0.5 } }],
    ['an unknown ratio', 'crop', { aspect: '7:5' }, { aspect: 'free' }],
    ['sides out of range', 'resize', { mode: 'exact', width: 0, height: 99_999, longestSide: 20.6 }, { mode: 'exact', width: 1, height: 8192, longestSide: 21 }],
    ['a percentage out of range', 'resize', { percent: 4_000 }, { percent: 400 }],
    ['a percentage under the range', 'resize', { percent: 0 }, { percent: 1 }],
    ['an angle out of range', 'rotate', { degrees: 720, flipVertical: 'yes' }, { degrees: 180, flipVertical: false }],
    ['a time before the start', 'captureFrame', { at: 'middle', seconds: -4 }, { at: 'first', seconds: 0 }],
    ['an end before its start', 'trim', { start: 5, end: 5 }, { start: 5, end: null }],
    ['a start before the clip', 'trim', { start: -3, end: 2 }, { start: 0, end: 2 }],
  ])('repairs %s', (_case, tool, damaged, repaired) => {
    expect(readSettings({ ...createToolSettings(tool), ...damaged })).toEqual({ ...createToolSettings(tool), ...repaired });
  });

  it('drops a tool it does not know, together with its wires', () => {
    expect(readNode({ id: 'x', kind: 'mediaTool', settings: { tool: 'teleport' } })).toBeUndefined();
    expect(readNode({ id: 'x', kind: 'mediaTool' })).toBeUndefined();
    const graph = reopen({ ...graphOf({ nodes: [toolNode('trim', 'trim')], edges: [wire('a', { nodeId: 'x' }, 'trim', 'media')] }) });
    expect(graph.edges).toEqual([]);
  });

  it.each(['japanese', 'J', '', 4])('forgets the transcript language %j', language => {
    expect(readNode({ id: 'words', kind: 'transcribe', language })).toEqual({ id: 'words', kind: 'transcribe' });
  });

  it('keeps one result for a tool node and every result for a generation node', () => {
    const records = [record('old', 1), record('newest', 9, ['newest', 'extra']), record('middle', 5)];
    const graph = reopen(graphOf({ nodes: [toolNode('crop', 'crop'), generateNode('still')], runs: { crop: records, still: records } }));
    expect(graph.runs.crop).toEqual([record('newest', 9)]);
    expect(graph.runs.still).toEqual(records);
  });

  it('ignores a damaged revision of a result', () => {
    const graph = reopen({ ...graphOf({ nodes: [toolNode('crop', 'crop')] }), runs: { crop: [{ ...record('run', 1), resultRevision: 7 }] } });
    expect(graph.runs.crop).toEqual([record('run', 1)]);
  });
});

describe('the record of a tool node', () => {
  const graph = graphOf({ nodes: [toolNode('crop', 'crop'), generateNode('still')], runs: { crop: [record('first', 1, ['a'])], still: [record('first', 1, ['a'])] } });

  it('is replaced by the next run, which also becomes the result shown', () => {
    const next = recordToolRun(graph, 'crop', { runId: 'second', itemId: 'b', signature: 't', at: 2, resultRevision: 'rev' });
    expect(next.runs.crop).toEqual([{ runId: 'second', itemIds: ['b'], signature: 't', at: 2, resultRevision: 'rev' }]);
    expect(next.nodes[0]).toMatchObject({ pickedItemId: 'b' });
    expect(next.runs.still).toBe(graph.runs.still);
  });

  it('is not written for a node that is gone or is no tool', () => {
    const run = { runId: 'second', itemId: 'b', signature: 't', at: 2 };
    expect(recordToolRun(graph, 'gone', run)).toBe(graph);
    expect(recordToolRun(graph, 'still', run)).toBe(graph);
  });

  it('does not take copies of its result', () => {
    const copied = recordCopies(graph, new Map([['a', ['copy']]]));
    expect(copied.runs.crop[0].itemIds).toEqual(['a']);
    expect(copied.runs.still[0].itemIds).toEqual(['a', 'copy']);
  });
});
