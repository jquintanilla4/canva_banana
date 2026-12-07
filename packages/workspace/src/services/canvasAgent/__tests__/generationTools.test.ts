import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, type FakeAgentHostState } from '../../../test/fakeAgentHost';
import { editImageTool, generateImageTool } from '../tools/generationTools';
import { AgentToolError } from '../tools/defineTool';
import type { ApprovalSummary } from '../transcriptTypes';
import type { ApprovalDecision } from '../approvals';

const setup = (overrides: Partial<FakeAgentHostState> = {}, decide?: ApprovalDecision | ((summary: ApprovalSummary) => Promise<ApprovalDecision>)) => {
  const fake = createFakeAgentHost({
    items: [fakeCanvasItem('src'), fakeCanvasItem('ref')],
    selection: { selectedIds: ['ref'], primaryId: 'ref', referenceIds: [], tailFrameId: null, elementIds: [], sourceVideoId: null, sourceAudioId: null },
    ...overrides,
  });
  return { ...fake, ...createToolContext(fake.host, decide) };
};

const errorCode = async (promise: unknown) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof AgentToolError ? error.code : 'other';
  }
  return 'none';
};

describe('generate_image', () => {
  it('sets up the prompt bar, asks for approval, and returns the placed media', async () => {
    const { context, state, approvals } = setup();
    const outcome = await generateImageTool.run({ prompt: 'a red kite', modelId: 'image-model-b', settings: [{ control: 'aspect-ratio-select', value: '16:9' }] }, context);

    expect(state.runs).toEqual([{ prompt: 'a red kite', modelId: 'image-model-b', selectedIds: [], settings: { 'aspect-ratio-select': '16:9' } }]);
    expect(approvals).toEqual([{
      tool: 'generate_image', toolClass: 'paid', modelLabel: 'Image B', mode: 'image', prompt: 'a red kite', inputIds: [],
      details: [{ key: 'Aspect Ratio', value: '16:9' }],
    }]);
    expect(outcome.result).toMatchObject({ status: 'placed', mediaIds: ['gen-1'], jobId: 'job-1', appliedSettings: [{ control: 'aspect-ratio-select', value: '16:9' }] });
    expect(outcome.card).toEqual({ kind: 'media', mediaIds: ['gen-1'], mediaType: 'image', modelLabel: 'Image A' });
  });

  it('does not spend anything when the user declines', async () => {
    const { context, state } = setup({}, 'denied');
    const outcome = await generateImageTool.run({ prompt: 'a red kite' }, context);

    expect(outcome.denied).toBe(true);
    expect(outcome.result).toMatchObject({ denied: true });
    expect(state.runs).toEqual([]);
  });

  it('refuses to run when the prompt bar changed during approval', async () => {
    const fake = createFakeAgentHost();
    const { context } = createToolContext(fake.host, async () => {
      fake.state.prompt = 'the user typed something else';
      return 'approved';
    });

    expect(await errorCode(generateImageTool.run({ prompt: 'a red kite' }, context))).toBe('inputs_changed');
    expect(fake.state.runs).toEqual([]);
  });

  it('reports blocked, failed, and unstarted runs as tool errors', async () => {
    expect(await errorCode(generateImageTool.run({ prompt: 'x' }, setup({ generation: { ready: false, blockedReason: 'Enter a prompt.' } }).context))).toBe('not_ready');
    expect(await errorCode(generateImageTool.run({ prompt: 'x' }, setup({ nextGeneration: 'fail' }).context))).toBe('generation_failed');
    expect(await errorCode(generateImageTool.run({ prompt: 'x' }, setup({ nextGeneration: 'not_started' }).context))).toBe('not_started');
  });

  it('rejects video models', async () => {
    expect(await errorCode(generateImageTool.run({ prompt: 'x', modelId: 'video-model-a' }, setup().context))).toBe('mode_mismatch');
  });
});

describe('edit_image', () => {
  it('selects the source first, then references, and links the result to the source', async () => {
    const { context, state, approvals } = setup();
    const outcome = await editImageTool.run({ sourceId: 'src', referenceIds: ['ref', 'src'], prompt: 'make it night' }, context);

    expect(state.runs[0].selectedIds).toEqual(['src', 'ref']);
    expect(approvals[0]).toMatchObject({ tool: 'edit_image', inputIds: ['src', 'ref'], prompt: 'make it night' });
    expect(outcome.result).toMatchObject({ status: 'placed', mediaIds: ['gen-1'] });
    expect(state.items.at(-1)?.metadata?.generation).toMatchObject({ primaryImageId: 'src' });
  });

  it('rejects unknown ids before touching the prompt bar', async () => {
    const { context, state, approvals } = setup({ prompt: 'keep me' });

    expect(await errorCode(editImageTool.run({ sourceId: 'missing', prompt: 'x' }, context))).toBe('unknown_item');
    expect(state.prompt).toBe('keep me');
    expect(approvals).toEqual([]);
  });
});
