import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { openNodeAgent } from '../../../test/nodeAgentHarness';
import { SAM_AUDIO_SEPARATE_MODEL_ID, SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID } from '../../stemSeparationConfig';
import { editNodesTool, nodeGraphTool, runNodeTool } from '../tools/nodeTools';
import { separateStemsTool } from '../tools/stemTools';

describe('separate_stems assistant tool', () => {
  it('asks for paid approval and returns separated stem ids and labels', async () => {
    const song = fakeCanvasItem('song-1', { mediaType: 'audio', audioDuration: 42 });
    const { host, state } = createFakeAgentHost({ items: [song] });
    const { context, approvals } = createToolContext(host, 'approved');

    const outcome = await separateStemsTool.run({ id: 'song-1', prompt: 'Split vocals and guitar', outputFormat: 'wav' }, context);
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({
      tool: 'separate_stems',
      toolClass: 'paid',
      modelLabel: 'Seed Audio 1.5',
      prompt: 'Split vocals and guitar',
      inputIds: ['song-1'],
    });
    expect(state.stemSeparationCalls).toHaveLength(1);
    expect(state.stemSeparationCalls[0].settings).toMatchObject({
      modelId: SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
      outputFormat: 'wav',
    });
    expect(outcome.result).toMatchObject({
      status: 'separated',
      sourceId: 'song-1',
      mediaIds: ['song-1-stem-1', 'song-1-stem-2'],
    });
    expect(outcome.card).toMatchObject({ kind: 'media', mediaType: 'audio', mediaIds: ['song-1-stem-1', 'song-1-stem-2'] });
  });

  it('requires a prompt for SAM Audio and refuses non-audio/video items', async () => {
    const song = fakeCanvasItem('song-1', { mediaType: 'audio', audioDuration: 15 });
    const photo = fakeCanvasItem('pic-1', { mediaType: 'image' });
    const { host } = createFakeAgentHost({ items: [song, photo] });
    const { context } = createToolContext(host, 'approved');

    await expect(separateStemsTool.run({ id: 'pic-1' }, context)).rejects.toMatchObject({ code: 'not_separable' });
    await expect(separateStemsTool.run({ id: 'song-1', modelId: SAM_AUDIO_SEPARATE_MODEL_ID }, context)).rejects.toMatchObject({ code: 'prompt_required' });
  });

  it('does not run when declined or when inputs change while waiting for approval', async () => {
    const song = fakeCanvasItem('song-1', { mediaType: 'audio', audioDuration: 20 });
    const { host, state } = createFakeAgentHost({ items: [song] });
    const declined = createToolContext(host, 'denied');
    const deniedOutcome = await separateStemsTool.run({ id: 'song-1' }, declined.context);
    expect(deniedOutcome.denied).toBe(true);
    expect(state.stemSeparationCalls).toHaveLength(0);

    const changed = createToolContext(host, async () => {
      state.itemRevisions['song-1'] = 2;
      return 'approved';
    });
    await expect(separateStemsTool.run({ id: 'song-1' }, changed.context)).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(state.stemSeparationCalls).toHaveLength(0);
  });

  it('reports model-incompatible parameters in ignoredSettings', async () => {
    const song = fakeCanvasItem('song-1', { mediaType: 'audio', audioDuration: 20 });
    const { host } = createFakeAgentHost({ items: [song] });
    const { context } = createToolContext(host, 'approved');

    const outcome = await separateStemsTool.run({ id: 'song-1', acceleration: 'quality', predictSpans: true }, context);
    expect(outcome.result).toMatchObject({
      status: 'separated',
      ignoredSettings: ['acceleration', 'predictSpans'],
    });
  });
});

describe('separateStems node through assistant node tools', () => {
  it('adds, configures, inspects, and prepares paid approval for a separateStems node', async () => {
    const song = {
      ...fakeCanvasItem('song-1', { mediaType: 'audio', audioDuration: 25 }),
      file: new File(['audio'], 'song.mp3', { type: 'audio/mpeg' }),
    };
    const harness = openNodeAgent({ images: [song] });
    const { context, approvals } = createToolContext(harness.host(), 'denied');

    const added = await harness.run(() => editNodesTool.run({
      action: 'add',
      kind: 'separateStems',
      itemId: 'song-1',
      modelId: SAM_AUDIO_SEPARATE_MODEL_ID,
      prompt: 'drums',
      settings: [{ control: 'acceleration', value: 'quality' }, { control: 'predictSpans', value: 'on' }],
    }, context));
    const nodeId = (added.result as { node: { id: string } }).node.id;

    const detail = await harness.run(() => nodeGraphTool.run({ action: 'get', nodeId }, context));
    expect(detail.result).toMatchObject({
      kind: 'separateStems',
      tool: 'separateStems',
      makes: 'audio',
      prompt: 'drums',
      model: { id: SAM_AUDIO_SEPARATE_MODEL_ID, label: 'SAM Audio' },
      state: 'ready',
    });

    const runOutcome = await harness.run(() => runNodeTool.run({ nodeId }, context));
    expect(runOutcome.denied).toBe(true);
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({
      tool: 'run_node',
      toolClass: 'paid',
      modelLabel: 'SAM Audio',
      prompt: 'drums',
      inputIds: ['song-1'],
    });
    const detailKeys = approvals[0].details.map(detail => detail.key);
    expect(new Set(detailKeys).size).toBe(detailKeys.length);
    expect(harness.separateStems).not.toHaveBeenCalled();
  });

  it('cancels a running separateStems node on turn abort and reports stopped instead of not_started', async () => {
    const song = {
      ...fakeCanvasItem('song-1', { mediaType: 'audio', audioDuration: 25 }),
      file: new File(['audio'], 'song.mp3', { type: 'audio/mpeg' }),
    };
    const harness = openNodeAgent({ images: [song] });
    const added = await harness.run(() => editNodesTool.run({
      action: 'add',
      kind: 'separateStems',
      itemId: 'song-1',
    }, createToolContext(harness.host(), 'approved').context));
    const nodeId = (added.result as { node: { id: string } }).node.id;

    const turnController = new AbortController();
    harness.separateStems.mockImplementation((_file, options) => new Promise((_resolve, reject) => {
      options.abortSignal?.addEventListener('abort', () => reject(options.abortSignal?.reason), { once: true });
      turnController.abort();
    }));

    const { context: baseContext } = createToolContext(harness.host(), 'approved');
    const context = { ...baseContext, signal: turnController.signal };
    const outcome = await harness.run(() => runNodeTool.run({ nodeId }, context));
    expect(outcome.result).toMatchObject({ status: 'stopped', nodeId });
  });

  it('scrubs model names from separate_stems errors during a blind test', async () => {
    const song = {
      ...fakeCanvasItem('song-1', { mediaType: 'audio', audioDuration: 25 }),
      file: new File(['audio'], 'song.mp3', { type: 'audio/mpeg' }),
    };
    const harness = openNodeAgent({
      images: [song],
      blindTestMapping: new Map([
        [SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, 'Swift Falcon'],
        [SAM_AUDIO_SEPARATE_MODEL_ID, 'Quiet Otter'],
      ]),
    });
    harness.separateStems.mockRejectedValue(new Error('Seed Audio 1.5 supports audio files up to 90 MB.'));

    const { context } = createToolContext(harness.host(), 'approved');
    await expect(harness.run(() => separateStemsTool.run({ id: 'song-1' }, context))).rejects.toSatisfy(error => (
      error instanceof Error && !/Seed Audio|SAM Audio|bytedance/i.test(error.message)
    ));
  });
});
