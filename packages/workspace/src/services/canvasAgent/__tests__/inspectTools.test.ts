import { describe, expect, it } from 'vitest';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { obj } from '@earendil-works/pi-schema';
import type { CanvasImage } from '../../../types';
import type { CanvasAgentSnapshot } from '../types';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, type FakeAgentHostState } from '../../../test/fakeAgentHost';
import { inspectCanvasTool, listItemsTool, listJobsTool, listModelsTool } from '../tools/inspectTools';
import { toAgentTool, AgentToolError, defineTool } from '../tools/defineTool';
import { createContextTrimmer, trimAgentContext } from '../createCanvasAgent';

const items = [
  fakeCanvasItem('a', { x: 10.4, y: 20.6, width: 512, height: 288, prompt: 'prompt a' }),
  fakeCanvasItem('b', { mediaType: 'video', metadata: { source: 'generated', prompt: 'a dancing cat', generation: { primaryImageId: 'a' } } } as Partial<CanvasImage>),
  fakeCanvasItem('c', { metadata: { source: 'imported' } } as Partial<CanvasImage>),
];

const selection = { selectedIds: ['c'], primaryId: 'c', referenceIds: [], tailFrameId: null, elementIds: [], sourceVideoId: null, sourceAudioId: null };

const context = (overrides: Partial<FakeAgentHostState> = {}) => createToolContext(createFakeAgentHost({ items, prompt: 'current prompt', selection, ...overrides }).host).context;

describe('inspect tools', () => {
  it('summarizes the prompt bar, selection, and item counts', async () => {
    const { result } = await inspectCanvasTool.run({}, context());

    expect(result).toMatchObject({
      promptBar: 'current prompt',
      mode: 'image',
      selection: { selectedIds: ['c'], primaryId: 'c' },
      itemCounts: { image: 2, video: 1, audio: 0 },
      activeJobs: 0,
    });
  });

  it('says which view is in use and which nodes are selected', async () => {
    expect((await inspectCanvasTool.run({}, context())).result).toMatchObject({ view: { mode: 'canvas', activePane: 'canvas', visiblePanes: ['canvas'] } });
    expect((await inspectCanvasTool.run({}, context())).result).not.toHaveProperty('selectedNodeIds');
    const workspaceView = {
      mode: 'split' as const, requestedMode: 'split' as const, activePane: 'nodes' as const, visiblePanes: ['canvas' as const, 'nodes' as const],
      selectedNodeIds: ['n1'], showSettings: true, map: 'off' as const, selectedNodeItemIds: ['b'], focusItemId: 'b',
    };
    expect((await inspectCanvasTool.run({}, context({ workspaceView }))).result).toMatchObject({
      view: { mode: 'split', activePane: 'nodes', visiblePanes: ['canvas', 'nodes'] },
      selection: { selectedIds: ['c'] },
      selectedNodeIds: ['n1'],
      selectedNodeItemIds: ['b'],
      focusItemId: 'b',
    });
  });

  it('says which item "this" means in each view', async () => {
    const readThis = async (activePane: 'canvas' | 'nodes', selectedNodeIds: string[]) => {
      const workspaceView = {
        mode: 'split' as const, requestedMode: 'split' as const, activePane, visiblePanes: ['canvas' as const, 'nodes' as const],
        selectedNodeIds, selectedNodeItemIds: selectedNodeIds.length > 0 ? ['b'] : [], showSettings: true, map: 'off' as const, focusItemId: null,
      };
      return ((await inspectCanvasTool.run({}, context({ workspaceView }))).result as { thisMeans?: unknown }).thisMeans;
    };
    expect(await readThis('nodes', ['n1'])).toEqual({ itemIds: ['b'], nodeIds: ['n1'] });
    expect(await readThis('nodes', [])).toEqual({ itemIds: ['c'] });
    expect(await readThis('canvas', ['n1'])).toEqual({ itemIds: ['c'] });
  });

  it('lists newest items first with source links and filters', async () => {
    const all = (await listItemsTool.run({}, context())).result as { total: number; items: Array<{ id: string; sourceItemId?: string; selected?: boolean; x: number }> };
    expect(all.items.map(entry => entry.id)).toEqual(['c', 'b', 'a']);
    expect(all.items[1].sourceItemId).toBe('a');
    expect(all.items[0].selected).toBe(true);
    expect(all.items[2].x).toBe(10);

    const videos = (await listItemsTool.run({ mediaType: 'video' }, context())).result as { items: Array<{ id: string }> };
    expect(videos.items.map(entry => entry.id)).toEqual(['b']);

    const byPrompt = (await listItemsTool.run({ promptContains: 'CAT' }, context())).result as { items: Array<{ id: string }> };
    expect(byPrompt.items.map(entry => entry.id)).toEqual(['b']);

    const byName = (await listItemsTool.run({ nameContains: 'NO-SUCH-FILE' }, context())).result as { total: number };
    expect(byName.total).toBe(0);

    const paged = (await listItemsTool.run({ sort: 'oldest', limit: 2 }, context())).result as { items: Array<{ id: string }>; nextOffset: number | null };
    expect(paged.items.map(entry => entry.id)).toEqual(['a', 'b']);
    expect(paged.nextOffset).toBe(2);
  });

  it('marks the active model', async () => {
    const { result } = await listModelsTool.run({ mode: 'image' }, context());
    const models = (result as { models: Array<{ id: string; active?: boolean }> }).models;

    expect(models).toEqual([{ id: 'image-model-a', label: 'Image A', active: true }, { id: 'image-model-b', label: 'Image B' }]);
  });

  it('filters jobs by status', async () => {
    const jobs = [
      { id: 'j1', status: 'FAILED', modelLabel: 'M', prompt: 'p1', error: 'boom' },
      { id: 'j2', status: 'IN_PROGRESS', modelLabel: 'M', prompt: 'p2' },
    ] as unknown as CanvasAgentSnapshot['jobs'];
    const { result } = await listJobsTool.run({ status: 'failed' }, context({ jobs }));

    expect(result).toEqual({ jobs: [{ jobId: 'j1', status: 'FAILED', model: 'M', prompt: 'p1', error: 'boom' }] });
  });
});

describe('toAgentTool', () => {
  const failing = defineTool({
    name: 'failing',
    toolClass: 'free',
    description: 'fails',
    parameters: obj({}),
    run: () => { throw new AgentToolError('unknown_ids', 'No such item.', { unknownIds: ['x'] }); },
  });

  it('returns tool errors as error results the model can read', async () => {
    const tool = toAgentTool(failing, () => createToolContext(createFakeAgentHost().host).context);
    const result = await tool.execute('call-1', {});

    expect(result.isError).toBe(true);
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual({ error: 'unknown_ids', message: 'No such item.', unknownIds: ['x'] });
  });

  it('serializes successful results and keeps the card in details', async () => {
    const tool = toAgentTool(inspectCanvasTool, () => createToolContext(createFakeAgentHost({ prompt: 'current prompt' }).host).context);
    const result = await tool.execute('call-1', {});

    expect(result.isError).toBeUndefined();
    expect(JSON.parse((result.content[0] as { text: string }).text).promptBar).toBe('current prompt');
  });
});

describe('trimAgentContext', () => {
  const user = (text: string): AgentMessage => ({ role: 'user', content: text, timestamp: 0 });

  it('keeps recent messages and starts the window on a user turn', () => {
    const messages: AgentMessage[] = [user('1'), fauxAssistantMessage('a1'), user('2'), fauxAssistantMessage('a2'), user('3'), fauxAssistantMessage('a3')];
    const trimmed = trimAgentContext(messages, 3);

    expect(trimmed[0]).toMatchObject({ role: 'user', content: '3' });
    expect(trimmed).toHaveLength(2);
  });

  it('leaves short histories alone', () => {
    const messages: AgentMessage[] = [user('1'), fauxAssistantMessage('a1')];

    expect(trimAgentContext(messages, 10)).toBe(messages);
  });

  it('keeps the active user turn when a single turn exceeds the trim target', () => {
    const messages: AgentMessage[] = [
      user('active'),
      fauxAssistantMessage('a1'),
      fauxAssistantMessage('a2'),
      fauxAssistantMessage('a3'),
      fauxAssistantMessage('a4'),
    ];
    const trimmed = trimAgentContext(messages, 3);
    expect(trimmed[0]).toMatchObject({ role: 'user', content: 'active' });
    expect(trimmed).toHaveLength(5);
  });

  it('uses chunked hysteresis trimming to keep prefixes stable across turns', () => {
    const trim = createContextTrimmer(6, 3);
    const system: AgentMessage = { role: 'system', content: 'sys', timestamp: 0 };
    const messages: AgentMessage[] = [
      system,
      user('1'), fauxAssistantMessage('a1'),
      user('2'), fauxAssistantMessage('a2'),
      user('3'), fauxAssistantMessage('a3'),
    ];
    expect(trim(messages)).toBe(messages);

    messages.push(user('4'));
    const afterFirstTrim = trim(messages);
    expect(afterFirstTrim[0]).toBe(system);
    expect(afterFirstTrim[1]).toMatchObject({ role: 'user', content: '3' });

    messages.push(fauxAssistantMessage('a4'), user('5'));
    const nextTurn = trim(messages);
    expect(nextTurn.slice(0, afterFirstTrim.length)).toEqual(afterFirstTrim);

    messages.push(fauxAssistantMessage('a5'), user('6'));
    const afterSecondTrim = trim(messages);
    expect(afterSecondTrim[0]).toBe(system);
    expect(afterSecondTrim[1]).toMatchObject({ role: 'user', content: '5' });
  });
});

describe('list_items size budget', () => {
  it('cuts a page of long descriptors to fit the message cap and continues from nextOffset', async () => {
    const long = 'p'.repeat(400);
    const many = Array.from({ length: 30 }, (_, index) => fakeCanvasItem(`item-${index}`, {
      prompt: long, metadata: { source: 'generated', prompt: long, modelLabel: 'Model '.repeat(10), transcript: { text: long, segments: [], modelId: 'fal-ai/wizper', createdAt: 1 } },
    } as Partial<CanvasImage>));
    const toolContext = createToolContext(createFakeAgentHost({ items: many }).host).context;
    const first = (await listItemsTool.run({ limit: 30 }, toolContext)).result as { items: unknown[]; nextOffset: number; cutForSize?: true; total: number };
    expect(JSON.stringify(first).length).toBeLessThanOrEqual(15_000);
    expect(first.cutForSize).toBe(true);
    expect(first.nextOffset).toBe(first.items.length);
    const second = (await listItemsTool.run({ limit: 30, offset: first.nextOffset }, toolContext)).result as { items: unknown[] };
    expect(second.items.length).toBeGreaterThan(0);
  });
});
