import { describe, expect, it } from 'vitest';
import { Tool } from '../../../types';
import { deriveGraphView } from '../deriveGraph';
import { normalizeNodeGraph } from '../guards';
import { EMPTY_NODE_GRAPH, type NodeGraphState } from '../types';
import { generateNode, graphOf, item, wire } from './fixtures';

const complete = graphOf({
  nodes: [
    generateNode('picture', {
      title: 'Fox', createdAt: 4, adoptedGroupKey: 'abc', pickedItemId: 'a',
      recipe: {
        provider: 'tokenhub', modelId: 'm', modelMode: 'image', prompt: 'p', options: { numImages: 2 },
        extras: {
          editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPathSpace: 'picture', originalSourceImageId: 'a',
          editPaths: [{ points: [{ x: 1, y: 2 }], color: '#fff', size: 3, tool: Tool.BRUSH }],
          drawnOn: { strokes: { itemId: 'a', width: 100, height: 80 }, regions: { itemId: 'b' } },
          cameraSettings: { cameraId: 'imax-camera', lensId: null, focalLengthIds: ['35mm'] },
        },
      },
    }),
    { id: 'words', kind: 'text', text: 'Fox' },
    { id: 'writer', kind: 'aiText', instruction: 'Describe', llmModelId: 'llm', drafts: ['one', 'two'], pickedDraft: 1 },
    { id: 'slot', kind: 'media', itemId: null, accepts: 'audio' },
    { id: 'tool', kind: 'imageTool', tool: 'removeBackground' },
  ],
  edges: [wire('1', { nodeId: 'words' }, 'picture', 'prompt'), wire('2', { nodeId: 'media:gone', itemId: 'gone' }, 'tool', 'source', 2)],
  positions: { picture: { x: 1, y: 2 }, 'media:a': { x: 3, y: 4 } },
  runs: { picture: [{ runId: 'r', itemIds: ['a'], signature: 's', at: 9 }] },
});

const read = (change: Record<string, unknown>): NodeGraphState => normalizeNodeGraph({ ...complete, ...change });

describe('normalizeNodeGraph', () => {
  it('keeps every valid field through a save', () => {
    expect(normalizeNodeGraph(JSON.parse(JSON.stringify(complete)))).toEqual(complete);
  });

  it.each([undefined, null, 'graph', [], {}, { version: 2, nodes: [] }])('reads %j as an empty graph', value => {
    expect(normalizeNodeGraph(value)).toEqual(EMPTY_NODE_GRAPH);
  });

  it('keeps strokes but forgets an owner that cannot be read, so the run asks again', () => {
    const [first] = complete.nodes;
    const recipe = first.kind === 'generate' ? first.recipe : undefined;
    const [node] = read({ nodes: [{ ...first, recipe: { ...recipe, extras: { ...recipe?.extras, drawnOn: { strokes: { itemId: 4 }, other: { itemId: 'a' } } } } }] }).nodes;
    const extras = node.kind === 'generate' ? node.recipe?.extras : undefined;
    expect(extras?.editPaths).toHaveLength(1);
    expect(extras?.drawnOn).toBeUndefined();
  });

  it('drops unknown kinds together with their wires, runs and positions', () => {
    const graph = read({ nodes: [{ id: 'words', kind: 'hologram' }, ...complete.nodes.filter(node => node.id !== 'words')], positions: { words: { x: 0, y: 0 } }, runs: { words: complete.runs.picture } });
    expect(graph.nodes.map(node => node.id)).not.toContain('words');
    expect(graph.edges.map(edge => edge.id)).toEqual(['2']);
    expect(graph.positions).toEqual({});
    expect(graph.runs).toEqual({});
  });

  it.each([
    ['no id', { kind: 'text', text: '' }], ['a derived id', { id: 'media:a', kind: 'text', text: '' }], ['no recipe', { id: 'x', kind: 'generate' }],
    ['an unknown provider', { ...generateNode('x'), recipe: { ...generateNode('x').recipe, provider: 'nobody' } }],
    ['an unknown tool', { id: 'x', kind: 'imageTool', tool: 'teleport' }],
  ])('drops a node with %s', (_case, node) => {
    expect(read({ nodes: [node] }).nodes).toEqual([]);
  });

  it.each([
    ['target', wire('x', { nodeId: 'words' }, 'nowhere', 'prompt')], ['derived target', wire('x', { nodeId: 'words' }, 'media:a', 'prompt')],
    ['source', wire('x', { nodeId: 'nowhere' }, 'picture', 'prompt')], ['port', { ...wire('x', { nodeId: 'words' }, 'picture', 'prompt'), to: { nodeId: 'picture', port: 'side', order: 0 } }],
    ['self', wire('x', { nodeId: 'picture' }, 'picture', 'source')],
  ])('drops a wire with a bad %s', (_case, edge) => {
    expect(read({ edges: [edge] }).edges).toEqual([]);
  });

  it('keeps a wire pinned to an item whose node was removed, so the broken input stays visible', () => {
    const edge = wire('x', { nodeId: 'removed-node', itemId: 'gone' }, 'picture', 'source');
    expect(read({ edges: [edge] }).edges).toEqual([edge]);
  });

  it('keeps the first of two nodes or wires that share an id', () => {
    const graph = read({ nodes: [...complete.nodes, { id: 'words', kind: 'text', text: 'Copy' }], edges: [...complete.edges, wire('1', { nodeId: 'words' }, 'tool', 'source')] });
    expect(graph.nodes).toEqual(complete.nodes);
    expect(graph.edges).toEqual(complete.edges);
  });

  it('repairs malformed values so the graph can be shown', () => {
    const graph = read({
      nodes: [{ id: 'writer', kind: 'aiText', drafts: ['one', 7], pickedDraft: 12 }, { ...generateNode('picture'), title: 5, pickedItemId: 8 }],
      edges: [{ ...wire('1', { nodeId: 'writer' }, 'picture', 'prompt'), to: { nodeId: 'picture', port: 'prompt', order: 'first' } }],
      positions: { picture: { x: 'left', y: 0 }, writer: { x: 1, y: null } },
      runs: { picture: [null, { runId: 'r', itemIds: ['a', 3] }, { runId: 'empty', itemIds: [] }], writer: 'none' },
    });
    expect(graph).toMatchObject({
      nodes: [{ instruction: '', drafts: ['one'], pickedDraft: 0 }, { id: 'picture' }], edges: [{ to: { order: 0 } }], positions: {},
      runs: { picture: [{ runId: 'r', itemIds: ['a'], signature: '', at: 0 }] },
    });
    expect(graph.nodes[1]).not.toHaveProperty('title');
    expect(deriveGraphView([item('a')], graph).nodes).toHaveLength(2);
  });
});
