import { describe, expect, it } from 'vitest';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { AgentToolError } from '../tools/defineTool';
import { viewItemsTool } from '../tools/visionTools';
import {
  CUT_TEXT_MARK, MAX_CONTEXT_IMAGES, MAX_CONTEXT_TEXT_CHARS, REMOVED_IMAGE_TEXT, limitContextImages, prepareAgentContext,
} from '../createCanvasAgent';
import { fitWithin } from '../thumbnails';

const image = (data: string) => ({ type: 'image' as const, data, mimeType: 'image/jpeg' });
const toolResult = (id: string, images: ReturnType<typeof image>[]): AgentMessage => ({
  role: 'toolResult',
  toolCallId: id,
  toolName: 'view_items',
  content: [{ type: 'text', text: '{}' }, ...images],
  isError: false,
  timestamp: 0,
});
type Part = { type: string; data?: string };
const imageParts = (messages: AgentMessage[]): Part[] => messages.flatMap(message => (
  'content' in message && Array.isArray(message.content) ? (message.content as Part[]).filter(part => part.type === 'image') : []
));

describe('view_items', () => {
  const setup = () => {
    const fake = createFakeAgentHost({
      items: [
        fakeCanvasItem('photo', { prompt: 'a dog on a beach' }),
        fakeCanvasItem('clip', { mediaType: 'video' }),
        fakeCanvasItem('song', { mediaType: 'audio' }),
      ],
    });
    return { ...fake, ...createToolContext(fake.host) };
  };

  it('returns details for each item and a picture where one can be drawn', async () => {
    const { context } = setup();
    const outcome = await viewItemsTool.run({ ids: ['clip', 'photo', 'song', 'photo'] }, context);

    expect(outcome.images).toEqual([{ type: 'image', data: 'thumb-photo', mimeType: 'image/jpeg' }]);
    expect(outcome.result).toMatchObject({
      pictures: 1,
      items: [
        { id: 'clip', type: 'video', picture: 'not_loaded' },
        { id: 'photo', type: 'image', prompt: 'a dog on a beach', picture: 1 },
        { id: 'song', type: 'audio', picture: 'not_visual' },
      ],
    });
  });

  it('rejects ids that are not on the canvas', async () => {
    const { context } = setup();
    let code = '';
    try {
      await viewItemsTool.run({ ids: ['photo', 'ghost'] }, context);
    } catch (error) {
      code = error instanceof AgentToolError ? error.code : 'other';
    }
    expect(code).toBe('unknown_ids');
  });
});

describe('context images', () => {
  it('keeps only the latest set of pictures, at most four, and replaces the rest with text', () => {
    const older = toolResult('a', [image('a1'), image('a2')]);
    const latest = toolResult('b', [image('b1'), image('b2'), image('b3'), image('b4'), image('b5')]);
    const user: AgentMessage = { role: 'user', content: 'look', timestamp: 0 };
    const messages = [user, older, latest];

    const limited = limitContextImages(messages);

    expect(imageParts(limited).map(part => part.data)).toEqual(['b1', 'b2', 'b3', 'b4']);
    expect(imageParts(limited)).toHaveLength(MAX_CONTEXT_IMAGES);
    expect(JSON.stringify(limited[1])).toContain(REMOVED_IMAGE_TEXT);
    expect(JSON.stringify(limited[2])).toContain(REMOVED_IMAGE_TEXT);
    expect(limited[0]).toBe(user);
    expect(imageParts(messages)).toHaveLength(7);
  });

  it('keeps up to four images across multiple messages without mutating earlier prefixes', () => {
    const first = toolResult('a', [image('a1')]);
    const second = toolResult('b', [image('b1'), image('b2')]);
    const third = toolResult('c', [image('c1')]);
    const withinLimit = [first, second, third];

    expect(limitContextImages(withinLimit)).toBe(withinLimit);

    const fourth = toolResult('d', [image('d1'), image('d2')]);
    const overLimit = [first, second, third, fourth];
    const limited = limitContextImages(overLimit);

    expect(imageParts(limited).map(part => part.data)).toEqual(['b1', 'c1', 'd1', 'd2']);
    expect(limited[2]).toBe(third);
    expect(limited[3]).toBe(fourth);
    expect(JSON.stringify(limited[0])).toContain(REMOVED_IMAGE_TEXT);
    expect(JSON.stringify(limited[1])).toContain(REMOVED_IMAGE_TEXT);
  });

  it('leaves text-only context untouched', () => {
    const messages: AgentMessage[] = [{ role: 'user', content: 'hi', timestamp: 0 }];
    expect(prepareAgentContext(messages)).toBe(messages);
  });

  it('cuts any message text that would exceed the proxy limit', () => {
    const long = 'x'.repeat(MAX_CONTEXT_TEXT_CHARS + 5000);
    const messages: AgentMessage[] = [
      { role: 'user', content: long, timestamp: 0 },
      { ...toolResult('a', []), content: [{ type: 'text', text: long }, { type: 'text', text: 'tail' }] } as AgentMessage,
      {
        role: 'assistant', content: [{ type: 'text', text: long }], api: 'openai-completions', provider: 'openrouter', model: 'm',
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        stopReason: 'stop', timestamp: 0,
      } as AgentMessage,
    ];
    const prepared = prepareAgentContext(messages);
    const texts = prepared.map(message => {
      const content = (message as { content: string | Array<{ text?: string }> }).content;
      return typeof content === 'string' ? content : content.map(part => part.text ?? '').join('');
    });
    texts.forEach(text => expect(text.length).toBeLessThanOrEqual(MAX_CONTEXT_TEXT_CHARS));
    expect(texts[0].endsWith(CUT_TEXT_MARK)).toBe(true);
    expect(texts[1]).toContain(CUT_TEXT_MARK);
    expect((messages[0] as { content: string }).content).toHaveLength(long.length);
  });

  it('scales thumbnails to a 512 pixel longest side without upscaling', () => {
    expect(fitWithin(2048, 1024)).toEqual({ width: 512, height: 256 });
    expect(fitWithin(300, 600)).toEqual({ width: 256, height: 512 });
    expect(fitWithin(200, 120)).toEqual({ width: 200, height: 120 });
  });
});
