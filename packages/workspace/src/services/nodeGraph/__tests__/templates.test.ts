import { describe, expect, it } from 'vitest';
import { Tool, type CanvasImage } from '../../../types';
import { deriveGraphView } from '../deriveGraph';
import { fillSlot } from '../graphEdits';
import { getGroupFrame } from '../groups';
import { normalizeNodeGraph } from '../guards';
import { ALL_OPEN } from '../nodeMetrics';
import { BASE_RECIPE_OPTIONS } from '../recipeOptions';
import { createAiTextNode } from '../textDrafts';
import { cleanTemplateName, createTemplate, insertTemplate, parseTemplate, parseTemplateFile, serializeTemplateFile, TEMPLATE_LIMITS, type WorkflowTemplate } from '../templates';
import { EMPTY_NODE_GRAPH, type GraphNode, type NodeGraphState } from '../types';
import { IMAGE_CASES, RETIRED_VIDEO_CASES, VIDEO_CASES } from './modelCases';
import { generateNode, graphOf, imageRecipe, item, made, nodeOf, sequentialIds, toolNode, videoNode, videoRecipe, wire } from './fixtures';

const DETAILS = { id: 'saved-1', name: 'Workflow 1', createdAt: 50 };
const photo = item('photo', { addedAt: 1 });
const fox = made('fox', imageRecipe({ kind: 'image_edit', primaryImageId: 'photo' }), { addedAt: 2 });
const clip = made('clip', videoRecipe({ primaryImageId: 'fox' }), { mediaType: 'video', addedAt: 3 });
const viewOf = (graph: NodeGraphState, images: readonly CanvasImage[] = []) => deriveGraphView(images, graph, ALL_OPEN);

const save = (graph: NodeGraphState, nodeIds: readonly string[], images: readonly CanvasImage[] = []): WorkflowTemplate => {
  const result = createTemplate(viewOf(graph, images), nodeIds, DETAILS);
  if (result.ok === false) throw new Error(result.reason);
  return result.template;
};
const linksOf = ({ edges }: Pick<WorkflowTemplate, 'edges'>) => edges.map(({ from, to }) => `${from.nodeId}>${to.nodeId}.${to.port}`);
const insert = (graph: NodeGraphState, template: WorkflowTemplate, images: readonly CanvasImage[] = [], prefix = 'new') => (
  insertTemplate(graph, viewOf(graph, images), template, { center: { x: 0, y: 0 }, at: 900 }, sequentialIds(prefix))
);

const boxOf = (graph: NodeGraphState, id: string) => {
  const { positions, sizes } = viewOf(graph);
  return { ...positions[id], ...sizes[id] };
};
const overlaps = (first: ReturnType<typeof boxOf>, second: ReturnType<typeof boxOf>) => (
  first.x < second.x + second.width && second.x < first.x + first.width && first.y < second.y + second.height && second.y < first.y + first.height
);

const simple = save(graphOf({
  nodes: [{ id: 'words', kind: 'text', text: 'A fox at dawn' }, generateNode('still'), videoNode('film')],
  edges: [wire('a', { nodeId: 'words' }, 'still', 'prompt'), wire('b', { nodeId: 'still' }, 'film', 'start')],
  positions: { words: { x: 500, y: 300 }, still: { x: 900, y: 300 }, film: { x: 1400, y: 340 } },
  groups: [{ id: 'scene', title: 'Opening shot', color: 'video', nodeIds: ['words', 'still', 'film'] }],
}), ['words', 'still', 'film']);

describe('saving a workflow', () => {
  it('turns canvas media into empty slots and drops results, item ids and history', () => {
    const images = [photo, fox, clip];
    const view = viewOf(EMPTY_NODE_GRAPH, images);
    const template = save(EMPTY_NODE_GRAPH, [nodeOf(view, 'photo'), nodeOf(view, 'fox'), nodeOf(view, 'clip')], images);
    expect(template.nodes.map(({ kind }) => kind).sort()).toEqual(['generate', 'generate', 'media']);
    expect(template.nodes.find(({ kind }) => kind === 'media')).toEqual({ id: expect.any(String), kind: 'media', itemId: null, accepts: 'image' });
    expect(template.edges).toHaveLength(2);
    expect(JSON.stringify(template)).not.toMatch(/photo|"fox"|clip|pickedItemId|adoptedGroupKey/);
  });

  it('turns inputs from outside the selection into one slot for each source', () => {
    const view = viewOf(EMPTY_NODE_GRAPH, [photo, fox, clip]);
    const template = save(EMPTY_NODE_GRAPH, [nodeOf(view, 'clip')], [photo, fox, clip]);
    expect(template.nodes).toEqual([expect.objectContaining({ kind: 'generate' }), { id: 'n2', kind: 'media', itemId: null, accepts: 'image' }]);
    expect(linksOf(template)).toEqual([expect.stringMatching(/^n2>n1\./)]);
    expect(template.positions.n2.x).toBeLessThan(template.positions.n1.x);
  });

  it('keeps outside text as a text node, so the prompt is not lost', () => {
    const writer = { ...createAiTextNode('writer', { instruction: 'Write' }), drafts: ['one', 'two'], pickedDraft: 1 };
    const graph = graphOf({
      nodes: [writer, { id: 'words', kind: 'text', text: 'Plain words' }, generateNode('still'), generateNode('other')],
      edges: [wire('a', { nodeId: 'writer' }, 'still', 'prompt'), wire('b', { nodeId: 'words' }, 'other', 'prompt')],
    });
    const template = save(graph, ['still', 'other']);
    expect(template.nodes.slice(2)).toEqual([{ id: 'n3', kind: 'text', text: 'two' }, { id: 'n4', kind: 'text', text: 'Plain words' }]);
    expect(linksOf(template)).toEqual(expect.arrayContaining([expect.stringMatching(/^n3>n[12]\.prompt$/), expect.stringMatching(/^n4>n[12]\.prompt$/)]));
  });

  it.each(['deepseek:deepseek-flash', 'chatgpt:example'])('keeps %s and drops drafts, drawings and settings tied to one image', llmModelId => {
    const writer = { ...createAiTextNode('writer', { instruction: 'Write a shot', llmModelId }), drafts: ['secret draft'], draftInfo: [{ signature: 's' }] };
    const recipe = {
      ...generateNode('still').recipe,
      options: { gptImage26Quality: 'high' as const, sessionId: 'session', flux3KeyframeTimings: {}, ideogram46ContextWindowBox: { x: 1, y: 1, width: 5, height: 5 } },
      extras: { editAppMode: 'ANNOTATE' as const, editTool: Tool.ANNOTATE, originalSourceImageId: 'photo', cameraSettings: { cameraId: null, lensId: 'canon-k35', focalLengthIds: ['35mm'] } },
    } as never;
    const template = save(graphOf({ nodes: [writer, generateNode('still', { recipe })], positions: { writer: { x: 0, y: 0 }, still: { x: 500, y: 0 } } }), ['writer', 'still']);
    expect(template.nodes[0]).toMatchObject({ kind: 'aiText', instruction: 'Write a shot', llmModelId, drafts: [], pickedDraft: 0 });
    expect(template.nodes[0]).not.toHaveProperty('draftInfo');
    expect(template.nodes[1]).toMatchObject({ recipe: { prompt: 'Edited', options: { gptImage26Quality: 'high' }, extras: { cameraSettings: { lensId: 'canon-k35', focalLengthIds: ['35mm'] } } } });
    expect(JSON.stringify(template)).not.toMatch(/secret|session|photo|KeyframeTimings|ContextWindowBox|ANNOTATE/);
  });

  it('keeps a group when every member is saved, and leaves it out otherwise', () => {
    expect(simple.groups).toEqual([{ id: 'g1', title: 'Opening shot', color: 'video', nodeIds: ['n1', 'n2', 'n3'] }]);
    const partial = save(graphOf({ nodes: [generateNode('a'), generateNode('b')], groups: [{ id: 'g', title: 'Both', color: 'image', nodeIds: ['a', 'b'] }] }), ['a']);
    expect(partial.groups).toEqual([]);
  });

  it.each([...IMAGE_CASES, ...VIDEO_CASES, ...RETIRED_VIDEO_CASES])('keeps the settings of $name', ({ modelId, options }) => {
    const recipe = { ...generateNode('a').recipe, modelId, options: { ...BASE_RECIPE_OPTIONS, ...options } };
    expect(save(graphOf({ nodes: [generateNode('a', { recipe })] }), ['a']).nodes[0]).toMatchObject({ recipe: { modelId, options } });
  });

  it('places nodes relative to the top left', () => {
    expect(simple.positions).toEqual({ n1: { x: 0, y: 0 }, n2: { x: 400, y: 0 }, n3: { x: 900, y: 40 } });
  });

  it('saves nothing when nothing is selected, and refuses what is too large', () => {
    expect(createTemplate(viewOf(EMPTY_NODE_GRAPH), ['gone'], DETAILS)).toEqual({ ok: false, reason: 'nothing_to_save' });
    const many = Array.from({ length: TEMPLATE_LIMITS.nodes + 1 }, (_, index): GraphNode => ({ id: `t${index}`, kind: 'text', text: '' }));
    expect(createTemplate(viewOf(graphOf({ nodes: many })), many.map(({ id }) => id), DETAILS)).toEqual({ ok: false, reason: 'too_large' });
  });

  it('cleans names', () => {
    expect(cleanTemplateName('  Shot\n‮one\u0000  ')).toBe('Shot one');
    expect(cleanTemplateName('x'.repeat(200))).toHaveLength(TEMPLATE_LIMITS.nameChars);
  });
});

describe('inserting a workflow', () => {
  it('uses new ids every time, keeps wires and groups, and starts with no results', () => {
    const first = insert(EMPTY_NODE_GRAPH, simple);
    const second = insert(first.graph, simple, [], 'again');
    const { nodes, edges, groups = [], runs } = second.graph;
    const ids = [...nodes, ...edges, ...groups].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.some(id => /^[nwg]\d+$/.test(id))).toBe(false);
    expect(groups.map(({ title, color }) => [title, color])).toEqual([['Opening shot', 'video'], ['Opening shot', 'video']]);
    expect(groups[1].nodeIds).toEqual(second.nodeIds);
    expect(edges.slice(2).every(({ from, to }) => second.nodeIds.includes(from.nodeId) && second.nodeIds.includes(to.nodeId))).toBe(true);
    expect(runs).toEqual({});
    expect(viewOf(second.graph).edges.some(({ missing }) => missing)).toBe(false);
  });

  it('never covers other nodes or groups', () => {
    const first = insert(EMPTY_NODE_GRAPH, simple);
    const second = insert(first.graph, simple, [], 'again');
    const frames = [first.nodeIds, second.nodeIds].map(ids => getGroupFrame(ids.map(id => boxOf(second.graph, id))));
    expect(frames[0] && frames[1] && overlaps(frames[0], frames[1])).toBe(false);
  });

  it('centers on the place asked for when it is free', () => {
    const { graph, nodeIds } = insert(EMPTY_NODE_GRAPH, simple);
    const frame = getGroupFrame(nodeIds.map(id => boxOf(graph, id)));
    expect(frame).not.toBeNull();
    expect(Math.abs((frame?.x ?? 99) + (frame?.width ?? 0) / 2)).toBeLessThan(2);
  });

  it('gives slots that can be filled and keep their wires', () => {
    const view = viewOf(EMPTY_NODE_GRAPH, [photo, fox]);
    const template = save(EMPTY_NODE_GRAPH, [nodeOf(view, 'photo'), nodeOf(view, 'fox')], [photo, fox]);
    const other = item('other', { addedAt: 8 });
    const { graph, nodeIds } = insert(EMPTY_NODE_GRAPH, template, [other]);
    const slot = graph.nodes.find(({ kind }) => kind === 'media');
    const filled = fillSlot(graph, viewOf(graph, [other]), slot?.id ?? '', other);
    if (!filled.ok) throw new Error('not filled');
    const target = nodeIds.find(id => id !== slot?.id);
    expect(viewOf(filled.graph, [other]).edges.filter(({ to }) => to.nodeId === target).map(({ from }) => from.nodeId)).toEqual([nodeOf(viewOf(filled.graph, [other]), 'other')]);
  });

  it('survives the project file', () => {
    const { graph } = insert(EMPTY_NODE_GRAPH, simple);
    expect(normalizeNodeGraph(JSON.parse(JSON.stringify(graph)))).toEqual(graph);
  });
});

describe('the folder of an Auto download node in a workflow', () => {
  const graph = graphOf({
    nodes: [generateNode('still'), { id: 'saver', kind: 'autoDownload', folder: { id: 'private-id', name: 'Client work' } }],
    edges: [wire('w', { nodeId: 'still' }, 'saver', 'files')],
  });

  it('stays in My workflows but never leaves in an exported file', () => {
    const template = save(graph, ['still', 'saver']);
    expect(template.nodes).toContainEqual(expect.objectContaining({ kind: 'autoDownload', folder: { id: 'private-id', name: 'Client work' } }));
    const text = serializeTemplateFile(template);
    expect(text).not.toMatch(/private-id|Client work/);
    const read = parseTemplateFile(text, () => 'imported');
    expect(read.ok && read.template.edges).toHaveLength(1);
  });
});

describe('reading a workflow file', () => {
  const file = (changes: Record<string, unknown> = {}) => {
    const parsed = JSON.parse(serializeTemplateFile(simple)) as { workflow: Record<string, unknown> };
    return JSON.stringify({ ...parsed, workflow: { ...parsed.workflow, ...changes } });
  };
  const read = (text: string) => parseTemplateFile(text, () => 'imported');
  const [first, second, third] = simple.nodes;

  it('reads back what it wrote, with a new id', () => {
    expect(read(file())).toEqual({ ok: true, template: { ...simple, id: 'imported' } });
    expect(serializeTemplateFile(simple)).not.toContain(simple.id);
  });

  it.each<[string, string]>([
    ['text that is not JSON', '{"kind":'],
    ['another kind of file', '{"images":[]}'],
    ['a list', '[]'],
    ['an unknown node kind', file({ nodes: [...simple.nodes, { id: 'x', kind: 'script', run: 'rm' }], positions: { ...simple.positions, x: { x: 0, y: 0 } } })],
    ['two nodes with one id', file({ nodes: [first, first, second, third] })],
    ['a wire to a missing node', file({ edges: [wire('w', { nodeId: 'gone' }, 'n2', 'prompt')] })],
    ['a wire that points at a canvas item', file({ edges: [wire('w', { nodeId: 'n1', itemId: 'photo' }, 'n2', 'prompt')] })],
    ['wires that form a loop', file({ edges: [...simple.edges, wire('loop', { nodeId: 'n3' }, 'n2', 'source')] })],
    ['a wire into a text node', file({ edges: [wire('w', { nodeId: 'n2' }, 'n1', 'prompt')] })],
    ['a node without a place', file({ positions: {} })],
    ['a place far away', file({ positions: { ...simple.positions, n1: { x: 1e12, y: 0 } } })],
    ['a group with a missing member', file({ groups: [{ id: 'g', title: 'G', color: 'image', nodeIds: ['n1', 'gone'] }] })],
    ['an empty name', file({ name: ' \n ' })],
    ['a very long text', file({ nodes: [{ ...first, text: 'x'.repeat(TEMPLATE_LIMITS.textChars + 1) }, second, third] })],
    ['a very long title', file({ nodes: [{ ...first, title: 'x'.repeat(500) }, second, third] })],
    ['no nodes', file({ nodes: [], edges: [], positions: {}, groups: [] })],
    ['a node id that belongs to the canvas', file().replaceAll('"n1"', '"media:photo"')],
    ['a setting of the wrong kind', file({ nodes: [first, { ...second, recipe: { ...(second.kind === 'generate' ? second.recipe : {}), options: { numImages: { many: 1 } } } }, third] })],
    ['a prototype key', file().replace('"nodes"', '"__proto__": {"a": 1}, "nodes"')],
  ])('refuses %s as a whole', (_label, text) => {
    expect(read(text)).toEqual({ ok: false, reason: 'malformed' });
  });

  it('says when a file is too large or from a newer version', () => {
    expect(read(' '.repeat(TEMPLATE_LIMITS.bytes * 2 + 1))).toEqual({ ok: false, reason: 'too_large' });
    expect(read(file({ nodes: Array.from({ length: TEMPLATE_LIMITS.nodes + 1 }, (_, index) => ({ id: `t${index}`, kind: 'text', text: '' })) }))).toEqual({ ok: false, reason: 'too_large' });
    expect(read(file().replace('"version": 1', '"version": 1').replace(/"version":\s?1/, '"version": 2'))).toEqual({ ok: false, reason: 'newer_version' });
  });

  it('cleans what a person edited into the file', () => {
    const dirty = { ...second, pickedItemId: 'photo', adoptedGroupKey: 'key', runs: [1], secret: 'value' };
    const result = read(file({ nodes: [first, dirty, third], extra: 'ignored' }));
    expect(result.ok && result.template.nodes[1]).toEqual(second);
    expect(result.ok && Object.keys(result.template).sort()).toEqual(['createdAt', 'edges', 'groups', 'id', 'name', 'nodes', 'positions']);
  });

  it('keeps a model that no longer exists', () => {
    const retired = { ...second, recipe: { ...(second.kind === 'generate' ? second.recipe : {}), modelId: 'old/retired-model' } };
    const result = read(file({ nodes: [first, retired, third] }));
    if (result.ok === false) throw new Error(result.reason);
    expect(insert(EMPTY_NODE_GRAPH, result.template).graph.nodes[1]).toMatchObject({ recipe: { modelId: 'old/retired-model' } });
    expect(parseTemplate(result.template)).toEqual(result);
  });
});

describe('tool nodes in a workflow', () => {
  const graph = graphOf({
    nodes: [
      toolNode('trim', 'trim', { start: 1, end: 2 }, { title: 'Intro', pickedItemId: 'cut', createdAt: 4 }), { id: 'words', kind: 'transcribe', language: 'ja' },
      toolNode('crop', 'crop', { aspect: '16:9' }), generateNode('still'),
    ],
    edges: [
      wire('a', { nodeId: 'trim' }, 'words', 'media'), wire('b', { nodeId: 'words' }, 'still', 'prompt'), wire('c', { nodeId: 'crop' }, 'still', 'source'),
      wire('d', { nodeId: 'media:song' }, 'trim', 'media'),
    ],
    runs: { trim: [{ runId: 'r', itemIds: ['cut'], signature: 's', at: 1, resultRevision: 'rev' }] },
  });
  const images = [item('song', { mediaType: 'audio' }), item('cut', { mediaType: 'audio' })];

  it('keep their settings and language, and lose their results', () => {
    const template = save(graph, ['trim', 'words', 'crop', 'still'], images);
    const byKind = (kind: GraphNode['kind']) => template.nodes.filter(node => node.kind === kind);
    expect(byKind('mediaTool')).toEqual(expect.arrayContaining([
      { id: expect.any(String), title: 'Intro', kind: 'mediaTool', settings: { tool: 'trim', start: 1, end: 2 } },
      { id: expect.any(String), kind: 'mediaTool', settings: expect.objectContaining({ tool: 'crop', aspect: '16:9' }) },
    ]));
    expect(byKind('transcribe')).toEqual([{ id: expect.any(String), kind: 'transcribe', language: 'ja' }]);
    expect(byKind('media')).toEqual([{ id: expect.any(String), kind: 'media', itemId: null, accepts: 'audio' }]);
    expect(template.edges).toHaveLength(4);
    const opened = parseTemplateFile(serializeTemplateFile(template), () => 'saved-2');
    expect(opened.ok && opened.template.nodes).toEqual(template.nodes);
  });

  it('become a slot of the right type, or empty text, when they are outside the selection', () => {
    expect(save(graph, ['still'], images).nodes.slice(1)).toEqual(expect.arrayContaining([
      { id: expect.any(String), kind: 'text', text: '' }, { id: expect.any(String), kind: 'media', itemId: null, accepts: 'image' },
    ]));
    expect(save(graph, ['words'], images).nodes[1]).toEqual({ id: 'n2', kind: 'media', itemId: null, accepts: 'audio', title: 'Intro' });
  });
});
