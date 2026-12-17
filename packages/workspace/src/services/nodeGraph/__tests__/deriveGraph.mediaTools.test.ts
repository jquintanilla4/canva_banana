import { describe, expect, it } from 'vitest';
import type { CanvasImage, CanvasTranscript } from '../../../types';
import { deriveGraphView, isRunnableView } from '../deriveGraph';
import { createToolSettings, MEDIA_TOOLS } from '../mediaTools';
import { getNodeWidth } from '../nodeMetrics';
import { getNodeKindLabel, getNodeModelName } from '../nodePresentation';
import { getToolSourceId, resolveNodeInputs } from '../recipe';
import { getStepCost } from '../runCost';
import type { GraphEdge, GraphNode, NodeGraphState } from '../types';
import { generateNode, graphOf, item, producing, toolNode, wire } from './fixtures';

const clip = item('clip', { mediaType: 'video', addedAt: 1 });
const song = item('song', { mediaType: 'audio', addedAt: 2 });
const photo = item('photo', { addedAt: 3 });
const MEDIA = [clip, song, photo];
const viewOf = (graph: NodeGraphState, images: readonly CanvasImage[] = MEDIA) => deriveGraphView(images, graph);
const trimTypeOf = (edges: GraphEdge[], { nodes = [toolNode('trim', 'trim')], images = MEDIA, runs = {} }: { nodes?: GraphNode[]; images?: CanvasImage[]; runs?: NodeGraphState['runs'] } = {}) => (
  producing(viewOf(graphOf({ nodes, edges, runs }), images), 'trim').outputType
);

describe('what a tool node gives', () => {
  it.each([['crop', 'image'], ['resize', 'image'], ['rotate', 'image'], ['captureFrame', 'image'], ['extractAudio', 'audio'], ['trim', 'video']] as const)('%s gives %s', (tool, type) => {
    expect(producing(viewOf(graphOf({ nodes: [toolNode('tool', tool)] })), 'tool').outputType).toBe(type);
  });

  it('gives a trimmed file of the type it is given', () => {
    expect(trimTypeOf([wire('a', { nodeId: 'media:clip' }, 'trim', 'media')])).toBe('video');
    expect(trimTypeOf([wire('a', { nodeId: 'media:song' }, 'trim', 'media')])).toBe('audio');
    expect(trimTypeOf([wire('a', { nodeId: 'media:song', itemId: 'song' }, 'trim', 'media')])).toBe('audio');
    expect(trimTypeOf([wire('a', { nodeId: 'sound' }, 'trim', 'media')], { nodes: [toolNode('trim', 'trim'), toolNode('sound', 'extractAudio')] })).toBe('audio');
  });

  it('follows a row of Trim nodes to the first file, in any order and through a loop', () => {
    const nodes = [toolNode('trim', 'trim'), toolNode('middle', 'trim'), toolNode('first', 'trim')];
    const row = [wire('a', { nodeId: 'middle' }, 'trim', 'media'), wire('b', { nodeId: 'first' }, 'middle', 'media')];
    expect(trimTypeOf([...row, wire('c', { nodeId: 'media:song' }, 'first', 'media')], { nodes })).toBe('audio');
    expect(trimTypeOf([...row, wire('c', { nodeId: 'trim' }, 'first', 'media')], { nodes })).toBe('video');
  });

  it('keeps the type of its result when nothing is connected, or the input is gone', () => {
    const runs = { trim: [{ runId: 'r', itemIds: ['cut'], signature: 's', at: 5 }] };
    const images = [...MEDIA, item('cut', { mediaType: 'audio' })];
    expect(trimTypeOf([], { images, runs })).toBe('audio');
    expect(trimTypeOf([wire('a', { nodeId: 'media:gone', itemId: 'gone' }, 'trim', 'media')], { images, runs })).toBe('audio');
    expect(trimTypeOf([wire('a', { nodeId: 'media:clip' }, 'trim', 'media')], { images, runs })).toBe('video');
  });

  it('lets a wire from Trim into a video port work only while it gives video', () => {
    const activeFor = (source: string) => viewOf(graphOf({
      nodes: [toolNode('frame', 'captureFrame'), toolNode('trim', 'trim')],
      edges: [wire('a', { nodeId: source }, 'trim', 'media'), wire('b', { nodeId: 'trim' }, 'frame', 'sourceVideo')],
    })).edges.find(({ id }) => id === 'b')?.active;
    expect(activeFor('media:clip')).toBe(true);
    expect(activeFor('media:song')).toBe(false);
  });
});

describe('what a tool node reads', () => {
  const sourceOf = (node: GraphNode, edge: GraphEdge) => getToolSourceId(resolveNodeInputs(viewOf(graphOf({ nodes: [node], edges: [edge] })), node.id, MEDIA).ids);

  it('finds its input on each kind of port', () => {
    expect(sourceOf(toolNode('crop', 'crop'), wire('a', { nodeId: 'media:photo' }, 'crop', 'source'))).toBe('photo');
    expect(sourceOf(toolNode('frame', 'captureFrame'), wire('a', { nodeId: 'media:clip' }, 'frame', 'sourceVideo'))).toBe('clip');
    expect(sourceOf(toolNode('trim', 'trim'), wire('a', { nodeId: 'media:clip' }, 'trim', 'media'))).toBe('clip');
    expect(sourceOf(toolNode('trim', 'trim'), wire('a', { nodeId: 'media:song' }, 'trim', 'media'))).toBe('song');
    expect(sourceOf({ id: 'words', kind: 'transcribe' }, wire('a', { nodeId: 'media:song' }, 'words', 'media'))).toBe('song');
  });

  it('gives the transcript of its input as text', () => {
    const transcript: CanvasTranscript = { text: 'A fox runs.', segments: [], modelId: 'wizper', createdAt: 1 };
    const graph = graphOf({
      nodes: [{ id: 'words', kind: 'transcribe' }, generateNode('still')],
      edges: [wire('a', { nodeId: 'media:song' }, 'words', 'media'), wire('b', { nodeId: 'words' }, 'still', 'prompt')],
    });
    const read = (images: CanvasImage[]) => resolveNodeInputs(viewOf(graph, images), 'still', images);
    expect(read(MEDIA).emptyInput).toEqual({ code: 'input_waiting', port: 'prompt' });
    expect(read([item('song', { mediaType: 'audio', metadata: { source: 'imported', transcript } })])).toMatchObject({ wiredText: 'A fox runs.' });
  });
});

describe('how a tool node is shown', () => {
  it.each(MEDIA_TOOLS)('names %s and never a model, at one width, as a free step', tool => {
    const view = producing(viewOf(graphOf({ nodes: [toolNode('tool', tool)] })), 'tool');
    expect(getNodeKindLabel(view)).toBe(`nodes.kind.${tool}`);
    expect(getNodeModelName(view, [item('x', { metadata: { source: 'generated', modelLabel: 'Secret' } })], options => options)).toBeUndefined();
    expect(getNodeWidth(view)).toBe(336);
    expect(getStepCost(view)).toBe('free');
    expect(view.node.kind === 'mediaTool' && view.node.settings).toEqual(createToolSettings(tool));
  });

  it('counts every other step that runs as paid', () => {
    const { nodes } = viewOf(graphOf({ nodes: [{ id: 'words', kind: 'transcribe' }, generateNode('still'), { id: 'cut', kind: 'imageTool', tool: 'removeBackground' }] }), []);
    expect(nodes.filter(isRunnableView).map(getStepCost)).toEqual(['paid', 'paid', 'paid']);
  });
});
