import { describe, expect, it } from 'vitest';
import type { CanvasTranscript } from '../../../types';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { getTranscriptTool as getTranscript, setSoundCaptionsTool as setSoundCaptions, transcribeItemTool as transcribeItem } from '../tools/accessibilityTools';
import { canvasAgentToolSpecs } from '../tools';
import { describeCanvasItems } from '../canvasItems';
import { AgentToolError } from '../tools/defineTool';

const transcript = (lines: number, text = 'line'): CanvasTranscript => ({
  text: Array.from({ length: lines }, (_, index) => `${text} ${index}`).join(' '),
  language: 'en',
  segments: Array.from({ length: lines }, (_, index) => ({ start: index, end: index + 1, text: `${text} ${index}` })),
  modelId: 'fal-ai/wizper',
  createdAt: 1,
});

const items = () => [
  fakeCanvasItem('clip', { mediaType: 'video', hasAudio: true, prompt: '她笑着说：你好' }),
  fakeCanvasItem('song', { mediaType: 'audio', metadata: { source: 'imported', transcript: transcript(3) } }),
  fakeCanvasItem('still'),
];

const setup = (decide: 'approved' | 'denied' = 'approved') => {
  const fake = createFakeAgentHost({ items: items() });
  return { ...fake, ...createToolContext(fake.host, decide) };
};

const expectToolError = async (run: () => unknown, code: string) => {
  await expect(Promise.resolve().then(run)).rejects.toSatisfy(error => error instanceof AgentToolError && error.code === code);
};

describe('accessibility tools', () => {
  it('registers within the proxy tool cap', () => {
    const names = canvasAgentToolSpecs.map(spec => spec.name);
    expect(names).toEqual(expect.arrayContaining(['get_transcript', 'transcribe_item', 'set_sound_captions']));
    expect(names.length + 1).toBeLessThanOrEqual(48);
    expect(new Set(names).size).toBe(names.length);
  });

  it('describes sound and transcripts on items', () => {
    const described = describeCanvasItems(items(), []);
    expect(described[0]).toMatchObject({ hasSound: true });
    expect(described[0].transcriptPreview).toBeUndefined();
    expect(described[1]).toMatchObject({ hasSound: true, transcriptPreview: 'line 0 line 1 line 2' });
    expect(described[2].hasSound).toBeUndefined();
  });

  it('turns Sound Captions on and off', async () => {
    const { context, state } = setup();
    expect((await setSoundCaptions.run({ enabled: true }, context)).result).toEqual({ enabled: true, previous: false });
    expect(state.soundCaptions).toBe(true);
    expect((await setSoundCaptions.run({ enabled: false }, context)).result).toEqual({ enabled: false, previous: true });
  });

  it('reads a stored transcript in pages and says when there is none', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('long', { mediaType: 'video', metadata: { source: 'generated', transcript: transcript(400, 'x'.repeat(40)) } }), ...items()] });
    const { context } = createToolContext(fake.host);
    const first = (await getTranscript.run({ id: 'long' }, context)).result as { nextOffset: number; segments: unknown[]; segmentCount: number };
    expect(first.segmentCount).toBe(400);
    expect(first.nextOffset).toBe(first.segments.length);
    expect(JSON.stringify(first).length).toBeLessThan(15_000);
    const last = (await getTranscript.run({ id: 'long', offset: 390 }, context)).result as { nextOffset: number | null; segments: unknown[] };
    expect(last).toMatchObject({ nextOffset: null });
    expect(last.segments).toHaveLength(10);
    expect((await getTranscript.run({ id: 'clip' }, context)).result).toMatchObject({ hasTranscript: false });
    await expectToolError(() => getTranscript.run({ id: 'still' }, context), 'not_transcribable');
    await expectToolError(() => getTranscript.run({ id: 'ghost' }, context), 'unknown_item');
  });

  it('pages a transcript that has text but no timed lines', async () => {
    const text = 'y'.repeat(14_000);
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('plain', { mediaType: 'audio', metadata: { source: 'generated', transcript: { text, segments: [], modelId: 'fal-ai/wizper', createdAt: 1 } } })] });
    const { context } = createToolContext(fake.host);
    const first = (await getTranscript.run({ id: 'plain' }, context)).result as { nextOffset: number; text: string; totalChars: number };
    expect(first).toMatchObject({ nextOffset: 6000, totalChars: 14_000 });
    const last = (await getTranscript.run({ id: 'plain', offset: 12_000 }, context)).result as { nextOffset: number | null; text: string };
    expect(last.nextOffset).toBeNull();
    expect(last.text).toHaveLength(2000);
  });

  it('tells the agent when a finished transcript could not be saved', async () => {
    const fake = createFakeAgentHost({ items: items() });
    fake.host.transcribeItem = async () => ({ transcript: transcript(1), charged: true, stored: false });
    const { context } = createToolContext(fake.host);
    expect((await transcribeItem.run({ id: 'clip' }, context)).result).toMatchObject({ status: 'transcribed', stored: false, message: expect.stringContaining('not saved') });
  });

  it('asks before transcribing, guesses the language from the prompt, and stores the result', async () => {
    const { context, approvals, state } = setup();
    const outcome = await transcribeItem.run({ id: 'clip' }, context);
    expect(approvals).toEqual([expect.objectContaining({ tool: 'transcribe_item', toolClass: 'paid', modelLabel: 'Wizper', inputIds: ['clip'], details: [{ key: 'Language', value: 'zh' }, { key: 'Item', value: 'clip' }] })]);
    expect(state.transcribeCalls).toEqual([{ id: 'clip', language: 'zh' }]);
    expect(outcome.result).toMatchObject({ status: 'transcribed', charged: true, language: 'zh', segmentCount: 1, captionsVisible: false });
    expect(state.items.find(item => item.id === 'clip')?.metadata?.transcript).toBeDefined();
  });

  it('uses an explicit language and rejects malformed codes', async () => {
    const { context, state } = setup();
    await transcribeItem.run({ id: 'clip', language: 'JA' }, context);
    expect(state.transcribeCalls).toEqual([{ id: 'clip', language: 'ja' }]);
    const fresh = setup();
    await expectToolError(() => transcribeItem.run({ id: 'clip', language: 'Japanese' }, fresh.context), 'invalid_language');
    expect(fresh.approvals).toEqual([]);
  });

  it('returns a stored transcript without asking or charging', async () => {
    const { context, approvals, state } = setup();
    expect((await transcribeItem.run({ id: 'song' }, context)).result).toMatchObject({ status: 'cached', charged: false, segmentCount: 3 });
    expect(approvals).toEqual([]);
    expect(state.transcribeCalls).toEqual([]);
  });

  it('respects a declined approval and refuses when the item changed meanwhile', async () => {
    const declined = setup('denied');
    expect(await transcribeItem.run({ id: 'clip' }, declined.context)).toMatchObject({ denied: true });
    expect(declined.state.transcribeCalls).toEqual([]);

    const fake = createFakeAgentHost({ items: items() });
    const { context } = createToolContext(fake.host, async () => {
      fake.state.itemRevisions.clip = 1;
      return 'approved';
    });
    await expectToolError(() => transcribeItem.run({ id: 'clip' }, context), 'inputs_changed');
    expect(fake.state.transcribeCalls).toEqual([]);
  });

  it('reports provider failures as tool errors', async () => {
    const fake = createFakeAgentHost({ items: items(), transcribeError: 'quota exceeded' });
    const { context } = createToolContext(fake.host);
    await expectToolError(() => transcribeItem.run({ id: 'clip' }, context), 'transcription_failed');
  });
});
