import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { editNodesTool, nodeGraphTool, runNodeTool } from '../../services/canvasAgent/tools/nodeTools';
import type { AgentToolKind } from '../../services/canvasAgent/types';
import { generateNode, graphOf, item, toolNode, wire } from '../../services/nodeGraph/__tests__/fixtures';
import type { NodeGraphState } from '../../services/nodeGraph/types';
import type { BlindTestMapping } from '../../services/blindTestService';
import { openNodeAgent } from '../../test/nodeAgentHarness';

type Control = { id: string; label: string; value: string; options?: string[]; accepts?: string; min?: number; max?: number };
type NodeResult = { id: string; tool?: string; free?: true; makes?: string; outputSize?: string; model?: unknown; promptPreview?: string; inputs: Array<{ port: string; itemId?: string }>; state: string; stale?: true; settings?: Control[]; title?: string };
type EditResult = { node: NodeResult; changed: boolean; applied?: unknown[]; refused?: Array<Record<string, unknown>> };
type Setting = { control: string; value: string };

const photo = { ...item('photo'), naturalWidth: 1600, naturalHeight: 900, file: new File(['photo'], 'photo.png', { type: 'image/png' }) };
const clip = { ...item('clip', { mediaType: 'video' }), naturalWidth: 1280, naturalHeight: 720, videoDuration: 8, file: new File(['clip'], 'clip.mp4', { type: 'video/mp4' }) };
const tone = { ...item('tone', { mediaType: 'audio' }), audioDuration: 6, file: new File(['tone'], 'tone.wav', { type: 'audio/wav' }) };

const open = (nodeGraph: NodeGraphState = graphOf({}), options: Parameters<typeof openNodeAgent>[0] = {}) => {
  const app = openNodeAgent({ images: [photo, clip, tone], nodeGraph, ...options });
  const { context } = app.tools('denied');
  const edit = async (parameters: Parameters<typeof editNodesTool.run>[0]) => (await app.run(() => editNodesTool.run(parameters, context))).result as EditResult;
  const get = async (nodeId: string) => (await app.run(() => nodeGraphTool.run({ action: 'get', nodeId }, context))).result as NodeResult & { settings: Control[]; notes?: string[] };
  const settingsOf = (id: string) => {
    const node = app.state().nodeGraph.nodes.find(candidate => candidate.id === id);
    return node?.kind === 'mediaTool' ? node.settings : undefined;
  };
  return { ...app, edit, get, settingsOf };
};

const withTool = (tool: 'crop' | 'resize' | 'rotate' | 'captureFrame' | 'trim', source: string, port: 'source' | 'sourceVideo' | 'media') => graphOf({
  nodes: [toolNode('step', tool)], edges: [wire('w', { nodeId: `media:${source}` }, 'step', port)],
});

describe('the assistant adds tool nodes', () => {
  it.each<[AgentToolKind, string, Setting[], object, Partial<NodeResult>]>([
    ['crop', 'photo', [{ control: 'aspect', value: '1:1' }], { aspect: '1:1' }, { makes: 'image', outputSize: '900x900', inputs: [{ port: 'source', itemId: 'photo' }] }],
    ['resize', 'photo', [{ control: 'percent', value: '50%' }], { mode: 'percent', percent: 50 }, { makes: 'image', outputSize: '800x450' }],
    ['rotate', 'photo', [{ control: 'degrees', value: '90' }, { control: 'flipHorizontal', value: 'On' }], { degrees: 90, flipHorizontal: true, flipVertical: false }, { makes: 'image', outputSize: '900x1600' }],
    ['captureFrame', 'clip', [{ control: 'seconds', value: '3' }, { control: 'at', value: 'time' }], { at: 'time', seconds: 3 }, { makes: 'image', outputSize: '1280x720', inputs: [{ port: 'sourceVideo', itemId: 'clip' }] }],
    ['trim', 'clip', [{ control: 'start', value: '2' }, { control: 'end', value: '5s' }], { start: 2, end: 5 }, { makes: 'video', inputs: [{ port: 'media', itemId: 'clip' }] }],
    ['trim', 'tone', [{ control: 'end', value: '3' }], { start: 0, end: 3 }, { makes: 'audio' }],
    ['extractAudio', 'clip', [], {}, { makes: 'audio' }],
  ])('adds %s on %s with its settings, in one undo step', async (kind, itemId, settings, saved, shown) => {
    const app = open();
    const { node, refused, applied = [] } = await app.edit({ action: 'add', kind, itemId, title: 'Step', ...(settings.length > 0 ? { settings } : {}) } as never);
    expect(refused).toBeUndefined();
    expect(applied).toHaveLength(settings.length + 1);
    expect(node).toMatchObject({ tool: kind, free: true, state: 'ready', title: 'Step', ...shown });
    expect(node.model).toBeUndefined();
    expect(node).not.toHaveProperty('promptPreview');
    expect(app.settingsOf(node.id)).toMatchObject({ tool: kind, ...saved });
    act(() => app.history().undo());
    expect(app.state().nodeGraph.nodes).toEqual([]);
  });

  it('crops in pixels of the wired image, in whatever order the settings come', async () => {
    const app = open();
    const { node, refused } = await app.edit({ action: 'add', kind: 'crop', itemId: 'photo', settings: [{ control: 'x', value: '800' }, { control: 'width', value: '400' }, { control: 'height', value: '300 px' }] });
    expect(refused).toBeUndefined();
    expect(node.outputSize).toBe('400x300');
    expect((await app.get(node.id)).settings.map(({ id, value }) => [id, value])).toEqual([['aspect', 'free'], ['x', '800'], ['y', '0'], ['width', '400'], ['height', '300']]);
  });

  it('refuses an item the tool cannot take, and adds nothing', async () => {
    const app = open();
    for (const [kind, itemId] of [['crop', 'clip'], ['captureFrame', 'photo'], ['trim', 'photo'], ['extractAudio', 'tone']] as const) {
      await expect(app.edit({ action: 'add', kind, itemId })).rejects.toMatchObject({ code: 'type_mismatch' });
    }
    expect(app.state().nodeGraph.nodes).toEqual([]);
  });

  it('refuses a model and a prompt, but still adds the node', async () => {
    const app = open();
    const { node, refused } = await app.edit({ action: 'add', kind: 'resize', itemId: 'photo', prompt: 'smaller', modelId: 'image-model' });
    expect(refused).toEqual([{ field: 'prompt', reason: 'not_used_by_tool' }, { field: 'modelId', reason: 'not_used_by_tool' }]);
    expect(app.settingsOf(node.id)).toMatchObject({ tool: 'resize' });
  });
});

describe('the assistant wires a tool node to another node', () => {
  const cropped = { ...item('cropped', { metadata: { source: 'derived', revision: 'rev-1' } }), file: new File(['cropped'], 'cropped.png', { type: 'image/png' }) };
  const CROPPED = graphOf({
    nodes: [toolNode('crop', 'crop', {}, { pickedItemId: 'cropped' }), toolNode('resize', 'resize')],
    edges: [wire('w', { nodeId: 'media:photo' }, 'crop', 'source')],
    runs: { crop: [{ runId: 'r', itemIds: ['cropped'], signature: 's', at: 1, resultRevision: 'rev-1' }] },
  });
  const KEPT = { field: 'pinItemId', value: 'cropped', reason: 'tool_keeps_one_result' };
  const openCropped = () => open(CROPPED, { images: [photo, cropped] });
  const lastSource = (app: ReturnType<typeof openCropped>) => app.state().nodeGraph.edges.at(-1)?.from;

  it.each([
    ['its result as the item', { itemId: 'cropped' }, undefined],
    ['its result in from', { from: 'cropped' }, undefined],
    ['a pin on its result', { from: 'crop', pinItemId: 'cropped' }, [KEPT]],
  ])('adds a node that follows the tool, given %s', async (_case, source, refused) => {
    const app = openCropped();
    const outcome = await app.edit({ action: 'add', kind: 'resize', ...source });
    expect(lastSource(app)).toEqual({ nodeId: 'crop' });
    expect(outcome.node.inputs).toEqual([{ port: 'source', from: 'crop', itemId: 'cropped' }]);
    expect(outcome.refused).toEqual(refused);
  });

  it.each([
    ['its result in from', { from: 'cropped' }, undefined],
    ['a pin on its result', { from: 'crop', pinItemId: 'cropped' }, [KEPT]],
  ])('connects a node so that it follows the tool, given %s', async (_case, source, refused) => {
    const app = openCropped();
    const outcome = await app.edit({ action: 'connect', to: 'resize', ...source });
    expect(lastSource(app)).toEqual({ nodeId: 'crop' });
    expect(outcome.refused).toEqual(refused);
  });
});

describe('the assistant changes tool settings', () => {
  it('lists each control with its range or options', async () => {
    const app = open(withTool('crop', 'photo', 'source'));
    const { settings } = await app.get('step');
    expect(settings).toContainEqual(expect.objectContaining({ id: 'aspect', value: 'free', options: expect.arrayContaining([expect.stringContaining('16:9')]) }));
    expect(settings).toContainEqual({ id: 'width', label: 'Width', value: '1600', accepts: 'a number in pixels', min: 1, max: 1600 });
    const turning = await open(withTool('rotate', 'photo', 'source')).get('step');
    expect(turning.settings).toContainEqual(expect.objectContaining({ id: 'flipVertical', value: 'off', options: ['on (On)', 'off (Off)'] }));
  });

  it('names the setting a control needs first, the controls there are, and the range', async () => {
    const app = open(withTool('resize', 'photo', 'source'));
    const before = app.state();
    const { changed, refused } = await app.edit({ action: 'set', nodeId: 'step', settings: [{ control: 'width', value: '800' }, { control: 'zoom', value: '2' }, { control: 'percent', value: '900' }] });
    expect(changed).toBe(false);
    expect(refused).toEqual([
      { field: 'settings', control: 'width', value: '800', reason: 'needs_another_setting', needs: { control: 'mode', value: 'exact' } },
      { field: 'settings', control: 'zoom', value: '2', reason: 'unknown_control', available: ['mode', 'percent'] },
      { field: 'settings', control: 'percent', value: '900', reason: 'invalid_value', min: 1, max: 400 },
    ]);
    expect(app.state().nodeGraph).toBe(before.nodeGraph);
    const { refused: wrongOption } = await app.edit({ action: 'set', nodeId: 'step', settings: [{ control: 'mode', value: 'huge' }] });
    expect(wrongOption).toEqual([expect.objectContaining({ reason: 'invalid_value', allowed: ['percent', 'longestSide', 'exact'] })]);
  });

  it('sets the mode, its sizes and the title in one undo step, and reports what the node now holds', async () => {
    const app = open(withTool('resize', 'photo', 'source'));
    const before = app.state().nodeGraph;
    const { node, applied, refused } = await app.edit({ action: 'set', nodeId: 'step', title: 'Banner', settings: [{ control: 'height', value: '200' }, { control: 'keepRatio', value: 'false' }, { control: 'width', value: '800' }, { control: 'mode', value: 'Exact size' }] });
    expect(refused).toBeUndefined();
    expect(applied).toEqual(expect.arrayContaining([
      { field: 'settings', control: 'mode', label: 'Size by', value: 'Exact size' }, { field: 'settings', control: 'width', label: 'Width', value: '800' },
      { field: 'settings', control: 'height', label: 'Height', value: '200' }, { field: 'settings', control: 'keepRatio', label: 'Keep ratio', value: 'Off' }, { field: 'title', value: 'Banner' },
    ]));
    expect(node.outputSize).toBe('800x200');
    act(() => app.history().undo());
    expect(app.state().nodeGraph).toEqual(before);
  });

  it('moves both ends of a trim past the old ones, and opens the end again', async () => {
    const app = open(withTool('trim', 'clip', 'media'));
    await app.edit({ action: 'set', nodeId: 'step', settings: [{ control: 'end', value: '3' }] });
    const { refused } = await app.edit({ action: 'set', nodeId: 'step', settings: [{ control: 'start', value: '5' }, { control: 'end', value: '7' }] });
    expect(refused).toBeUndefined();
    expect(app.settingsOf('step')).toEqual({ tool: 'trim', start: 5, end: 7 });
    const { applied } = await app.edit({ action: 'set', nodeId: 'step', settings: [{ control: 'end', value: '' }] });
    expect(applied).toEqual([expect.objectContaining({ control: 'end', value: 'empty' })]);
    expect(app.settingsOf('step')).toEqual({ tool: 'trim', start: 5, end: null });
  });

  it('refuses everything but settings and title, with the reason', async () => {
    const app = open(withTool('crop', 'photo', 'source'));
    const { changed, refused } = await app.edit({ action: 'set', nodeId: 'step', prompt: 'wider', pickedItemId: 'photo', port: 'start' });
    expect(changed).toBe(false);
    expect(refused).toEqual([
      { field: 'prompt', reason: 'not_used_by_tool' }, { field: 'pickedItemId', reason: 'not_used_by_tool' }, expect.objectContaining({ field: 'port', value: 'start' }),
    ]);
  });

  it('says when the turn of the input is not used, as the node does', async () => {
    const app = open(withTool('crop', 'photo', 'source'), { images: [{ ...photo, rotation: 0.5 }] });
    expect((await app.get('step')).notes).toEqual(['The turn made on the canvas is not used here.']);
  });

  it('shows no model in a blind test, since a tool has none', async () => {
    const blindTestMapping: BlindTestMapping = new Map();
    const app = open(withTool('crop', 'photo', 'source'), { blindTestMapping, images: [photo] });
    const node = await app.get('step');
    expect(node).toMatchObject({ tool: 'crop', free: true, outputSize: '1600x900' });
    expect(node.model).toBeUndefined();
  });
});

describe('the assistant and a Transcribe node', () => {
  const speech = { text: 'A red fox runs', segments: [], modelId: 'fal-ai/wizper', createdAt: 1 };
  const WORDS = graphOf({
    nodes: [{ id: 'words', kind: 'transcribe' }, generateNode('draw')],
    edges: [wire('in', { nodeId: 'media:clip' }, 'words', 'media'), wire('out', { nodeId: 'words' }, 'draw', 'prompt')],
  });

  it('adds one that is paid, says so, and sets its language', async () => {
    const app = open();
    const { node, applied } = await app.edit({ action: 'add', kind: 'transcribe', itemId: 'clip', settings: [{ control: 'language', value: 'Japanese' }] });
    expect(applied).toEqual([{ field: 'settings', control: 'language', label: 'Language', value: 'Japanese' }]);
    expect(node).toMatchObject({ tool: 'transcribe', makes: 'text', state: 'ready', resultCount: 0, inputs: [{ port: 'media', itemId: 'clip' }] });
    expect(node.free).toBeUndefined();
    expect((await app.get(node.id)).notes).toEqual(['Paid: $0.00111 per compute second, clip length 00:08.']);
    expect(app.state().nodeGraph.nodes).toEqual([expect.objectContaining({ kind: 'transcribe', language: 'ja' })]);
    const { refused } = await app.edit({ action: 'set', nodeId: node.id, settings: [{ control: 'language', value: 'Klingon' }], prompt: 'x' });
    expect(refused).toEqual(expect.arrayContaining([expect.objectContaining({ reason: 'invalid_value', allowed: expect.arrayContaining(['auto', 'ja']) }), { field: 'prompt', reason: 'not_used_by_tool' }]));
  });

  it('asks before it runs, sends nothing when the user declines, and gives the text when they agree', async () => {
    const app = open(WORDS);
    app.transcribe.mockResolvedValue(speech);
    const declined = app.tools('denied');
    expect((await app.run(() => runNodeTool.run({ nodeId: 'words' }, declined.context))).result).toMatchObject({ denied: true });
    expect(declined.approvals).toEqual([expect.objectContaining({
      tool: 'run_node', toolClass: 'paid', modelLabel: 'Transcribe', inputIds: ['clip'],
      details: [{ key: 'Price', value: '$0.00111 per compute second' }, { key: 'Clip length', value: '00:08' }, { key: 'Language', value: 'Detect automatically' }],
    })]);
    expect(app.transcribe).not.toHaveBeenCalled();
    const { context } = app.tools('approved');
    expect((await app.run(() => runNodeTool.run({ nodeId: 'words' }, context))).result).toMatchObject({ status: 'written', nodeId: 'words', text: 'A red fox runs' });
    expect(await app.get('words')).toMatchObject({ text: 'A red fox runs', resultCount: 1, blockedReason: 'This input already has a transcript' });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'words' }, context))).rejects.toMatchObject({ code: 'not_ready', message: 'This input already has a transcript' });
    expect(app.transcribe).toHaveBeenCalledTimes(1);
  });

  it('does not start it for a later node, and lists it on the card of a whole run', async () => {
    const app = open(WORDS);
    const { context, approvals } = app.tools('denied');
    await expect(app.run(() => runNodeTool.run({ nodeId: 'draw' }, context))).rejects.toMatchObject({ code: 'not_ready' });
    expect(approvals).toEqual([]);
    await app.run(() => runNodeTool.run({ nodeId: 'draw', withUpstream: true }, context));
    expect(approvals).toEqual([expect.objectContaining({ outputCount: 2, steps: [expect.objectContaining({ name: 'Transcribe', details: ['$0.00111 per compute second, clip length 00:08', 'Detect automatically'] }), expect.objectContaining({ fromSteps: [1] })] })]);
    expect(approvals[0].steps?.[0]).not.toHaveProperty('free');
    expect(app.transcribe).not.toHaveBeenCalled();
  });

  it('spends nothing when the language changes while the card waits', async () => {
    const app = open(WORDS);
    const { context } = app.tools(async () => {
      app.workspace().nodeViewProps.edits.update('words', { language: 'ko' });
      return 'approved';
    });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'words' }, context))).rejects.toMatchObject({ code: 'inputs_changed' });
    await expect(app.run(() => runNodeTool.run({ nodeId: 'draw', withUpstream: true }, app.tools(async () => {
      app.workspace().nodeViewProps.edits.update('words', { language: 'de' });
      return 'approved';
    }).context))).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(app.transcribe).not.toHaveBeenCalled();
  });

  it('cuts a very long transcript and says so', async () => {
    const app = open(WORDS);
    app.transcribe.mockResolvedValue({ ...speech, text: 'word '.repeat(2_000) });
    const { context } = app.tools('approved');
    const { text, ...result } = (await app.run(() => runNodeTool.run({ nodeId: 'words' }, context))).result as { text: string; textTruncated?: boolean };
    expect(text).toHaveLength(3_000);
    expect(result.textTruncated).toBe(true);
  });
});
