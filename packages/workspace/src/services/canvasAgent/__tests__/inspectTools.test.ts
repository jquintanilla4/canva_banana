import { describe, expect, it } from 'vitest';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import { fauxAssistantMessage, Type } from '@earendil-works/pi-ai';
import type { CanvasImage } from '../../../types';
import type { CanvasAgentHost, CanvasAgentSnapshot } from '../types';
import { inspectCanvasTool, listItemsTool, listJobsTool, listModelsTool } from '../tools/inspectTools';
import { toAgentTool, AgentToolError, defineTool } from '../tools/defineTool';
import { trimAgentContext } from '../createCanvasAgent';
import { DEFAULT_FAL_IMAGE_MODEL_ID } from '../../modelConfig';

const item = (id: string, extra: Partial<CanvasImage> = {}): CanvasImage => ({
  id, src: `blob:${id}`, x: 10.4, y: 20.6, width: 512, height: 288, mediaType: 'image', metadata: { source: 'generated', prompt: `prompt ${id}` }, ...extra,
} as CanvasImage);

const snapshot = (overrides: Partial<CanvasAgentSnapshot> = {}): CanvasAgentSnapshot => ({
  documentVersion: 3,
  items: [
    item('a'),
    item('b', { mediaType: 'video', metadata: { source: 'generated', prompt: 'a dancing cat', generation: { primaryImageId: 'a' } } } as Partial<CanvasImage>),
    item('c', { metadata: { source: 'imported' } } as Partial<CanvasImage>),
  ],
  prompt: 'current prompt',
  provider: 'fal',
  mode: 'image',
  imageModelId: DEFAULT_FAL_IMAGE_MODEL_ID,
  videoModelId: 'fal-ai/veo3.1',
  selection: { selectedIds: ['c'], primaryId: 'c', referenceIds: [], tailFrameId: null, elementIds: [], sourceVideoId: null, sourceAudioId: null },
  jobs: [],
  ...overrides,
});

const host = (value = snapshot()): CanvasAgentHost => ({ getSnapshot: () => value });
const context = (value = snapshot()) => ({ host: host(value), toolCallId: 'call-1' });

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

    const paged = (await listItemsTool.run({ sort: 'oldest', limit: 2 }, context())).result as { items: Array<{ id: string }>; nextOffset: number | null };
    expect(paged.items.map(entry => entry.id)).toEqual(['a', 'b']);
    expect(paged.nextOffset).toBe(2);
  });

  it('marks the active model', async () => {
    const { result } = await listModelsTool.run({ mode: 'image' }, context());
    const models = (result as { models: Array<{ id: string; active?: boolean }> }).models;

    expect(models.filter(model => model.active).map(model => model.id)).toEqual([DEFAULT_FAL_IMAGE_MODEL_ID]);
  });

  it('filters jobs by status', async () => {
    const jobs = [
      { id: 'j1', status: 'FAILED', modelLabel: 'M', prompt: 'p1', error: 'boom' },
      { id: 'j2', status: 'IN_PROGRESS', modelLabel: 'M', prompt: 'p2' },
    ] as unknown as CanvasAgentSnapshot['jobs'];
    const { result } = await listJobsTool.run({ status: 'failed' }, context(snapshot({ jobs })));

    expect(result).toEqual({ jobs: [{ jobId: 'j1', status: 'FAILED', model: 'M', prompt: 'p1', error: 'boom' }] });
  });
});

describe('toAgentTool', () => {
  const failing = defineTool({
    name: 'failing',
    toolClass: 'free',
    description: 'fails',
    parameters: Type.Object({}),
    run: () => { throw new AgentToolError('unknown_ids', 'No such item.', { unknownIds: ['x'] }); },
  });

  it('returns tool errors as error results the model can read', async () => {
    const tool = toAgentTool(failing, toolCallId => ({ host: host(), toolCallId }));
    const result = await tool.execute('call-1', {});

    expect(result.isError).toBe(true);
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual({ error: 'unknown_ids', message: 'No such item.', unknownIds: ['x'] });
  });

  it('serializes successful results and keeps the card in details', async () => {
    const tool = toAgentTool(inspectCanvasTool, toolCallId => ({ host: host(), toolCallId }));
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
});
