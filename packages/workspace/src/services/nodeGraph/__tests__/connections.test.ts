import { describe, expect, it } from 'vitest';
import { canConnect, canReach } from '../connections';
import { IDEOGRAM_46_MODEL_ID } from '../../ideogram46Config';
import { deriveGraphView } from '../deriveGraph';
import { frameOf, generateNode, graphOf, imageRecipe, item, klingNode, made, nodeOf, toolNode, videoNode, videoRecipe, wire } from './fixtures';

const clipIds = ['v1', 'v2', 'v3', 'v4', 'v5'];
const images = [
  item('a'), item('b'), item('c'), item('voice', { mediaType: 'audio' }),
  ...[...clipIds, 'v6'].map(id => item(id, { mediaType: 'video' })),
];
const graph = graphOf({
  nodes: [
    generateNode('picture'), videoNode('clip'), { id: 'words', kind: 'text', text: 'Fox' }, { id: 'slot', kind: 'media', itemId: null }, { id: 'imageSlot', kind: 'media', itemId: null, accepts: 'image' },
    generateNode('upstream'),
    generateNode('small', { recipe: { provider: 'fal', modelId: IDEOGRAM_46_MODEL_ID, modelMode: 'image', prompt: '', options: {} } }),
    klingNode('mixed'), klingNode('following'),
  ],
  edges: [
    wire('ab', { nodeId: 'upstream' }, 'picture', 'source'),
    ...['a', 'b', 'c'].map((id, order) => wire(`small-${id}`, { nodeId: `media:${id}` }, 'small', 'references', order)),
    wire('small-gone', { nodeId: 'media:gone', itemId: 'gone' }, 'small', 'references', 3),
    ...clipIds.map((id, order) => wire(`mixed-${id}`, { nodeId: `media:${id}` }, 'mixed', 'references', order)),
  ],
});
const view = deriveGraphView(images, graph);
const check = (fromId: string, nodeId: string, port: Parameters<typeof wire>[3], itemId?: string) => (
  canConnect(view, { nodeId: fromId, ...(itemId ? { itemId } : {}) }, { nodeId, port })
);

describe('connection rules', () => {
  it('accepts each source whose output fits the port', () => {
    expect(check('media:a', 'upstream', 'source')).toEqual({ ok: true, replaces: [] });
    expect(check('media:a', 'upstream', 'source', 'a')).toEqual({ ok: true, replaces: [] });
    expect(check('words', 'clip', 'prompt')).toEqual({ ok: true, replaces: [] });
    expect(check('clip', 'following', 'references')).toEqual({ ok: true, replaces: [] });
    expect(check('picture', 'following', 'references')).toEqual({ ok: true, replaces: [] });
  });

  it.each([
    ['audio into a picture port', 'media:voice', 'source'], ['text into a picture port', 'words', 'source'],
    ['a picture into the prompt', 'media:a', 'prompt'], ['a video node into a picture port', 'clip', 'source'],
  ] as const)('refuses %s', (_case, from, port) => {
    expect(check(from, 'upstream', port)).toEqual({ ok: false, reason: 'type_mismatch' });
  });

  it('refuses an empty slot until it is filled, unless it already knows its type', () => {
    expect(check('slot', 'upstream', 'source')).toEqual({ ok: false, reason: 'empty_source' });
    expect(check('imageSlot', 'upstream', 'source')).toEqual({ ok: true, replaces: [] });
    expect(check('imageSlot', 'upstream', 'prompt')).toEqual({ ok: false, reason: 'type_mismatch' });
  });

  it('refuses ports and nodes that do not exist', () => {
    expect(check('media:a', 'upstream', 'elements')).toEqual({ ok: false, reason: 'unknown_port' });
    expect(check('media:a', 'media:b', 'source')).toEqual({ ok: false, reason: 'unknown_port' });
    expect(check('media:nope', 'upstream', 'source')).toEqual({ ok: false, reason: 'unknown_node' });
    expect(check('media:a', 'nope', 'source')).toEqual({ ok: false, reason: 'unknown_node' });
    expect(check('media:a', 'upstream', 'source', 'b')).toEqual({ ok: false, reason: 'unknown_node' });
  });

  it('refuses self wires and cycles', () => {
    expect(check('picture', 'picture', 'references')).toEqual({ ok: false, reason: 'cycle' });
    expect(check('picture', 'upstream', 'references')).toEqual({ ok: false, reason: 'cycle' });
    expect(check('upstream', 'picture', 'references')).toEqual({ ok: true, replaces: [] });
  });

  it('sees cycles that run through saved recipes', () => {
    const made1 = made('one', imageRecipe({ kind: 'image_edit', primaryImageId: 'a' }));
    const made2 = made('two', imageRecipe({ kind: 'image_edit', primaryImageId: 'one' }));
    const history = deriveGraphView([item('a'), made1, made2], graphOf());
    const target = { nodeId: nodeOf(history, 'one'), port: 'references' } as const;
    expect(canConnect(history, { nodeId: nodeOf(history, 'two') }, target)).toEqual({ ok: false, reason: 'cycle' });
  });

  it('lets a captured frame feed the node that made its video', () => {
    const video = made('clip', videoRecipe(), { mediaType: 'video' });
    const view = deriveGraphView([video, frameOf('frame', video)], graphOf());
    expect(canConnect(view, { nodeId: nodeOf(view, 'frame') }, { nodeId: nodeOf(view, 'clip'), port: 'start' })).toEqual({ ok: true, replaces: [] });
  });

  it('replaces the wire of a single port', () => {
    const result = check('media:a', 'picture', 'source');
    expect(result).toMatchObject({ ok: true, replaces: [{ id: 'ab' }] });
  });

  it('refuses to add the same picture to the same input twice', () => {
    const wired = deriveGraphView([item('a')], graphOf({
      nodes: [generateNode('picture')], edges: [{ id: 'one', from: { nodeId: 'media:a' }, to: { nodeId: 'picture', port: 'references', order: 0 } }],
    }));
    const from = { nodeId: 'media:a' };
    expect(canConnect(wired, from, { nodeId: 'picture', port: 'references' })).toEqual({ ok: false, reason: 'already_connected' });
    expect(canConnect(wired, from, { nodeId: 'picture', port: 'source' })).toEqual({ ok: true, replaces: [] });
  });

  it('refuses a wire beyond the limit and names the limit, counting a broken input', () => {
    expect(check('upstream', 'small', 'references')).toEqual({ ok: false, reason: 'port_full', limit: 4 });
  });

  it('refuses a wire beyond the limit of its media type and still takes the other type', () => {
    expect(check('media:v6', 'mixed', 'references')).toEqual({ ok: false, reason: 'port_full', limit: 5, mediaType: 'video' });
    expect(check('media:a', 'mixed', 'references')).toEqual({ ok: true, replaces: [] });
  });

  it('stops searching a graph that already loops', () => {
    const loop = [wire('1', { nodeId: 'x' }, 'y', 'source'), wire('2', { nodeId: 'y' }, 'x', 'source'), wire('3', { nodeId: 'x' }, 'x', 'source')];
    expect(canReach(loop, 'x', 'elsewhere')).toBe(false);
    expect(canReach(loop, 'x', 'y')).toBe(true);
  });
});

describe('connection rules of the tool nodes', () => {
  const tools = graphOf({
    nodes: [
      toolNode('cut', 'trim'), toolNode('cutSound', 'trim'), toolNode('cutAgain', 'trim'), toolNode('crop', 'crop'), toolNode('frame', 'captureFrame'), toolNode('sound', 'extractAudio'),
      { id: 'words', kind: 'transcribe' }, generateNode('picture'), klingNode('film'), { id: 'note', kind: 'text', text: '' },
    ],
    edges: [wire('v', { nodeId: 'media:v1' }, 'cut', 'media'), wire('s', { nodeId: 'media:voice' }, 'cutSound', 'media')],
  });
  const toolView = deriveGraphView(images, tools);
  const checkTool = (nodeId: string, to: string, port: Parameters<typeof wire>[3]) => canConnect(toolView, { nodeId }, { nodeId: to, port });

  it.each([
    ['a trimmed video into a video port', 'cut', 'frame', 'sourceVideo'], ['trimmed audio into another Trim', 'cutSound', 'cutAgain', 'media'],
    ['audio from video into Transcribe', 'sound', 'words', 'media'], ['a transcript into a prompt', 'words', 'picture', 'prompt'],
    ['a crop into an image port', 'crop', 'picture', 'source'], ['a frame into Crop', 'frame', 'crop', 'source'],
  ] as const)('accepts %s', (_case, from, to, port) => {
    expect(checkTool(from, to, port)).toEqual({ ok: true, replaces: [] });
  });

  it.each([
    ['trimmed audio into a video port', 'cutSound', 'frame', 'sourceVideo'], ['a trimmed video into an image port', 'cut', 'crop', 'source'],
    ['an image into Trim', 'media:a', 'cutAgain', 'media'], ['a transcript into Trim', 'words', 'cutAgain', 'media'], ['text into Transcribe', 'note', 'words', 'media'],
  ] as const)('refuses %s', (_case, from, to, port) => {
    expect(checkTool(from, to, port)).toEqual({ ok: false, reason: 'type_mismatch' });
  });

  it('keeps one wire on the port for video or audio', () => {
    const check = checkTool('media:v2', 'cut', 'media');
    expect(check.ok && check.replaces.map(({ id }) => id)).toEqual(['v']);
  });
});
