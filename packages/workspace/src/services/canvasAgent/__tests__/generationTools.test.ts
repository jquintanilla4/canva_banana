import { describe, expect, it, vi } from 'vitest';
import type { FalQueueJob } from '../../../types';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, type FakeAgentHostState } from '../../../test/fakeAgentHost';
import { createVariationsTool, editImageTool, generateImageTool, generateVideoTool, upscaleImageTool } from '../tools/generationTools';
import { retryJobTool, waitForJobsTool } from '../tools/jobTools';
import { listJobsTool } from '../tools/inspectTools';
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

    expect(state.runs).toEqual([{ prompt: 'a red kite', modelId: 'image-model-b', selectedIds: [], tailFrameId: null, settings: { 'aspect-ratio-select': '16:9' } }]);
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

  it('refuses to run when hidden run inputs such as the camera prefix changed during approval', async () => {
    const fake = createFakeAgentHost();
    const { context } = createToolContext(fake.host, async () => {
      fake.state.runInputs = { promptPrefix: 'Low angle shot. ' };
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

  it('matches the output size to the source unless a size was asked for', async () => {
    const { context, state } = setup({ items: [fakeCanvasItem('src', { naturalWidth: 3072, naturalHeight: 1728 })] });
    const modelId = state.imageModelId;
    state.settingsByModel[modelId] = [...state.settingsByModel[modelId], {
      id: 'size', label: 'Size', value: 'small', disabled: false,
      options: [{ value: 'small', label: 'Landscape (1024x576)' }, { value: 'large', label: 'Landscape (2560x1440)' }],
    }];
    const matched = await editImageTool.run({ sourceId: 'src', prompt: 'make it night' }, context);
    expect(matched.result).toMatchObject({ appliedSettings: [{ control: 'size', value: 'large' }] });
    await editImageTool.run({ sourceId: 'src', prompt: 'make it small', settings: [{ control: 'size', value: 'small' }] }, context);
    expect(state.runs.map(run => run.settings.size)).toEqual(['large', 'small']);
  });

  it('rejects unknown ids before touching the prompt bar', async () => {
    const { context, state, approvals } = setup({ prompt: 'keep me' });

    expect(await errorCode(editImageTool.run({ sourceId: 'missing', prompt: 'x' }, context))).toBe('unknown_item');
    expect(state.prompt).toBe('keep me');
    expect(approvals).toEqual([]);
  });
});

describe('generate_video', () => {
  it('returns as soon as the job is queued, with a job card', async () => {
    const { context, state, approvals } = setup({ nextGeneration: 'hang' });
    const outcome = await generateVideoTool.run({ prompt: 'the kite flies', firstFrameId: 'src', lastFrameId: 'ref', settings: [{ control: 'video-duration-select', value: '10' }] }, context);

    expect(outcome.result).toMatchObject({ status: 'submitted', jobId: 'job-1' });
    expect(outcome.card).toEqual({ kind: 'job', jobId: 'job-1', modelLabel: 'Video A' });
    expect(state.runs[0]).toMatchObject({ modelId: 'video-model-a', selectedIds: ['src'], tailFrameId: 'ref', settings: { 'video-duration-select': '10' } });
    expect(approvals[0]).toMatchObject({ tool: 'generate_video', mode: 'video', inputIds: ['src', 'ref'] });
  });

  const inputModeSettings = (value: string, options = ['smart', 'reference']) => ({
    settingsByModel: {
      'image-model-a': [],
      'image-model-b': [],
      'video-model-a': [{ id: 'variant', label: 'Variant', value, options: options.map(option => ({ value: option, label: option })), disabled: false }],
    },
  });
  const runVideo = async (value: string, input: Partial<Parameters<typeof generateVideoTool.run>[0]>, options?: string[]) => {
    const { context, state } = setup({
      nextGeneration: 'hang',
      items: [fakeCanvasItem('src'), fakeCanvasItem('ref'), fakeCanvasItem('clip', { mediaType: 'video' })],
      ...inputModeSettings(value, options),
    });
    const outcome = await generateVideoTool.run({ prompt: 'the kite flies', ...input } as Parameters<typeof generateVideoTool.run>[0], context);
    return { variant: state.runs[0].settings.variant, result: outcome.result };
  };

  it.each([
    ['starts on a still picture', 'reference', { firstFrameId: 'src' }, 'smart', undefined],
    ['starts on a still picture when the frame mode is called standard', 'reference', { firstFrameId: 'src' }, 'standard', ['standard', 'reference']],
    ['uses both first and last frames', 'reference', { firstFrameId: 'src', lastFrameId: 'ref' }, 'smart', undefined],
    ['makes a video from text alone', 'reference', {}, 'smart', undefined],
    ['leaves a mode that edits a source video', 'edit', { firstFrameId: 'src' }, 'smart', ['smart', 'reference', 'edit']],
    ['keeps references as references', 'smart', { referenceIds: ['src'] }, 'reference', undefined],
    ['never drops references that come with a first frame', 'smart', { firstFrameId: 'src', referenceIds: ['ref'] }, 'reference', undefined],
    ['sends a clip as a reference', 'smart', { firstFrameId: 'clip' }, 'reference', undefined],
    ['sends a clip as a reference when the model can also edit', 'smart', { firstFrameId: 'clip' }, 'reference', ['smart', 'reference', 'edit', 'extend']],
    ['keeps a chosen extend for a clip', 'extend', { firstFrameId: 'clip' }, 'extend', ['smart', 'reference', 'edit', 'extend']],
    ['keeps an edit that has references', 'edit', { firstFrameId: 'clip', referenceIds: ['ref'] }, 'edit', ['smart', 'reference', 'edit']],
    ['respects a variant the request names', 'smart', { firstFrameId: 'clip', settings: [{ control: 'variant', value: 'edit' }] }, 'edit', ['smart', 'reference', 'edit']],
  ])('%s', async (_name, value, input, expected, options) => {
    expect((await runVideo(value, input, options)).variant).toBe(expected);
  });

  it('asks again before approval when a start frame would only be a reference', async () => {
    const { context, approvals } = setup(inputModeSettings('smart'));
    const settings = [{ control: 'variant', value: 'reference' }];
    expect(await errorCode(generateVideoTool.run({ prompt: 'x', firstFrameId: 'src', settings }, context))).toBe('start_frame_conflict');
    expect(approvals).toHaveLength(0);
    expect((await runVideo('smart', { referenceIds: ['src'], settings })).variant).toBe('reference');
    expect((await runVideo('smart', { firstFrameId: 'src', referenceIds: ['ref'], settings })).variant).toBe('reference');
  });

  it('catches the start frame conflict when a blind test renames the choices', async () => {
    const options = [{ value: 'choice-1', label: 'Smart' }, { value: 'choice-2', label: 'Reference' }];
    const { context } = setup({ settingsByModel: { 'image-model-a': [], 'image-model-b': [], 'video-model-a': [{ id: 'setting-1', label: 'Variant', value: 'choice-1', options, disabled: false }] } });
    expect(await errorCode(generateVideoTool.run({ prompt: 'x', firstFrameId: 'src', settings: [{ control: 'setting-1', value: 'choice-2' }] }, context))).toBe('start_frame_conflict');
  });

  it('reports the variant it switched to', async () => {
    expect((await runVideo('reference', { firstFrameId: 'src' })).result).toMatchObject({ appliedSettings: [{ control: 'variant', value: 'smart' }] });
  });

  it('fails before approval when the model takes no last frame', async () => {
    const { context, approvals } = setup({ supportsLastFrame: false });

    expect(await errorCode(generateVideoTool.run({ prompt: 'x', firstFrameId: 'src', lastFrameId: 'ref' }, context))).toBe('last_frame_unsupported');
    expect(approvals).toEqual([]);
  });

  it('reports the HappyWan action and refuses to run when it changes during approval', async () => {
    const reported = setup({ nextGeneration: 'hang', generation: { ready: true, happyWanAction: 'extend' } });
    const outcome = await generateVideoTool.run({ prompt: 'Extend the video', firstFrameId: 'src' }, reported.context);
    expect(outcome.result).toMatchObject({ status: 'submitted', happyWanAction: 'extend' });

    const changed = setup({ generation: { ready: true, happyWanAction: 'extend' } }, async () => {
      changed.state.generation = { ready: true, happyWanAction: 'edit' };
      return 'approved';
    });
    expect(await errorCode(generateVideoTool.run({ prompt: 'Extend the video', firstFrameId: 'src' }, changed.context))).toBe('inputs_changed');
    expect(changed.state.runs).toEqual([]);
  });
});

describe('wait_for_jobs', () => {
  it('returns finished jobs with the media they placed', async () => {
    const { context } = setup();
    await generateVideoTool.run({ prompt: 'the kite flies', firstFrameId: 'src' }, context);
    const outcome = await waitForJobsTool.run({ jobIds: ['job-1'], timeoutSeconds: 5 }, context);

    expect(outcome.result).toEqual({ finished: true, jobs: [{ jobId: 'job-1', status: 'COMPLETED', model: 'Video A', placedMediaIds: ['gen-1'] }] });
    const listed = await listJobsTool.run({}, context);
    expect(listed.result).toMatchObject({ jobs: [{ jobId: 'job-1', placedMediaIds: ['gen-1'] }] });
  });

  it('still reports the result after the finished job leaves the queue', async () => {
    const { context, state } = setup();
    await generateVideoTool.run({ prompt: 'the kite flies', firstFrameId: 'src' }, context);
    state.jobs = [];
    const outcome = await waitForJobsTool.run({ jobIds: ['job-1'], timeoutSeconds: 5 }, context);
    expect(outcome.result).toEqual({ finished: true, jobs: [{ jobId: 'job-1', status: 'COMPLETED', placedMediaIds: ['gen-1'] }] });
  });

  it('waits for a finished job to reach the canvas, but not forever', async () => {
    vi.useFakeTimers();
    try {
      const { context, state } = setup({ nextGeneration: 'hang' });
      await generateVideoTool.run({ prompt: 'x' }, context);
      state.jobs = state.jobs.map(job => ({ ...job, status: 'COMPLETED' as const, updatedAt: Date.now() }));
      state.awaitingPlacement = ['job-1'];
      const waiting = waitForJobsTool.run({ jobIds: ['job-1'], timeoutSeconds: 60 }, context);
      await vi.advanceTimersByTimeAsync(3000);
      state.awaitingPlacement = [];
      state.placements = { 'job-1': ['late'] };
      await vi.advanceTimersByTimeAsync(1100);
      expect((await waiting).result).toEqual({ finished: true, jobs: [{ jobId: 'job-1', status: 'COMPLETED', model: 'Video A', placedMediaIds: ['late'] }] });
      state.awaitingPlacement = ['job-1'];
      state.placements = {};
      const stuck = waitForJobsTool.run({ jobIds: ['job-1'], timeoutSeconds: 60 }, context);
      await vi.advanceTimersByTimeAsync(31_000);
      expect((await stuck).result).toMatchObject({ finished: true, jobs: [{ note: expect.stringContaining('not on the canvas yet') }] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives up at the timeout and reports the job as still running', async () => {
    vi.useFakeTimers();
    try {
      const { context } = setup({ nextGeneration: 'hang' });
      await generateVideoTool.run({ prompt: 'x' }, context);
      const waiting = waitForJobsTool.run({ jobIds: ['job-1', 'missing'], timeoutSeconds: 3 }, context);
      await vi.advanceTimersByTimeAsync(3500);

      expect((await waiting).result).toEqual({
        finished: false,
        jobs: [{ jobId: 'job-1', status: 'IN_PROGRESS', model: 'Video A' }, { jobId: 'missing', status: 'unknown' }],
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('create_variations', () => {
  it('reruns saved settings with the requested image count', async () => {
    const { context, state } = setup({
      savedSettings: { src: { prompt: 'original prompt', modelId: 'image-model-b', selectedIds: ['ref'] } },
      settingsByModel: {
        'image-model-a': [],
        'image-model-b': [{ id: 'fal-num-images-select', label: 'Images', value: '1', options: ['1', '2', '3', '4'].map(value => ({ value, label: value })), disabled: false }],
        'video-model-a': [],
      },
    });
    const outcome = await createVariationsTool.run({ sourceId: 'src', count: 3 }, context);

    expect(state.runs[0]).toMatchObject({ prompt: 'original prompt', modelId: 'image-model-b', selectedIds: ['ref'], settings: { 'fal-num-images-select': '3' } });
    expect(outcome.result).toMatchObject({ status: 'placed', mediaIds: ['gen-1-1', 'gen-1-2', 'gen-1-3'], loadedSavedSettings: true });
  });

  it('edits the item when it has no saved settings, and needs a prompt for that', async () => {
    expect(await errorCode(createVariationsTool.run({ sourceId: 'src', count: 2 }, setup().context))).toBe('no_saved_settings');

    const { context, state } = setup();
    const outcome = await createVariationsTool.run({ sourceId: 'src', count: 2, prompt: 'same scene, different light' }, context);
    expect(state.runs[0]).toMatchObject({ prompt: 'same scene, different light', selectedIds: ['src'] });
    expect(outcome.result).toMatchObject({ status: 'placed', loadedSavedSettings: false, unsupportedSettings: [{ control: 'fal-num-images-select', reason: 'not_available_for_model' }] });
  });
});

describe('create_variations with unavailable saved settings', () => {
  it('refuses rather than running with the wrong model, and edits when given a prompt', async () => {
    const savedSettings = { src: { prompt: 'original prompt', modelId: 'image-model-b', selectedIds: ['ref'], unavailable: true as const } };
    const refused = setup({ savedSettings });
    expect(await errorCode(createVariationsTool.run({ sourceId: 'src', count: 2 }, refused.context))).toBe('saved_settings_unavailable');
    expect(refused.approvals).toHaveLength(0);
    expect(refused.state.runs).toHaveLength(0);

    const { context, state } = setup({ savedSettings });
    const outcome = await createVariationsTool.run({ sourceId: 'src', count: 2, prompt: 'same scene at dusk' }, context);
    expect(state.runs[0]).toMatchObject({ prompt: 'same scene at dusk', selectedIds: ['src'] });
    expect(outcome.result).toMatchObject({ loadedSavedSettings: false });
  });
});

describe('upscale_image', () => {
  it('uses the first available upscaler and rejects other models', async () => {
    const upscaler = { value: 'clarityai/crystal-upscaler', label: 'Crystal Upscaler' };
    const overrides = { modelOptions: { image: [{ value: 'image-model-a', label: 'Image A' }, upscaler], video: [] } };
    const { context, state, approvals } = setup(overrides);
    await upscaleImageTool.run({ sourceId: 'src' }, context);

    expect(state.runs[0]).toMatchObject({ modelId: 'clarityai/crystal-upscaler', selectedIds: ['src'] });
    expect(approvals[0].prompt).toBeUndefined();
    expect(await errorCode(upscaleImageTool.run({ sourceId: 'src', modelId: 'image-model-a' }, setup(overrides).context))).toBe('not_an_upscaler');
  });
});

describe('retry_job', () => {
  it('reruns a failed job under the same id after approval', async () => {
    const { context, state } = setup({ nextGeneration: 'fail' });
    expect(await errorCode(generateImageTool.run({ prompt: 'a red kite' }, context))).toBe('generation_failed');
    state.jobs = state.jobs.map(job => ({ ...job, retryInputs: { modelMode: 'image' } as FalQueueJob['retryInputs'] }));
    state.nextGeneration = 'place';

    const outcome = await retryJobTool.run({ jobId: 'job-1' }, context);
    expect(outcome.result).toMatchObject({ status: 'placed', jobId: 'job-1' });
    expect(state.runs[1].retryOf).toBe('job-1');
    expect(await errorCode(retryJobTool.run({ jobId: 'job-1' }, context))).toBe('not_retryable');
  });

  it('refuses the retry when one of its saved inputs changes during approval', async () => {
    const fake = setup({ nextGeneration: 'fail' });
    expect(await errorCode(generateImageTool.run({ prompt: 'a red kite' }, fake.context))).toBe('generation_failed');
    fake.state.jobs = fake.state.jobs.map(job => ({ ...job, retryInputs: { modelMode: 'image', primaryImageId: 'src' } as FalQueueJob['retryInputs'] }));
    const changed = createToolContext(fake.host, async () => {
      fake.state.itemRevisions = { src: 1 };
      return 'approved';
    });
    expect(await errorCode(retryJobTool.run({ jobId: 'job-1' }, changed.context))).toBe('inputs_changed');
    expect(fake.state.runs).toHaveLength(1);
  });
});

describe('approval fingerprint', () => {
  it('refuses to run when inputs outside the prompt bar controls change during approval', async () => {
    for (const change of [{ negativePrompt: 'blurry' }, { secondShotPrompt: 'shot two' }, { referenceOrder: ['ref', 'src'] }, { edit: { appMode: 'ANNOTATE', strokes: { count: 1, hash: 'a' } } }]) {
      const fake = setup({ runInputs: {} });
      const { context } = createToolContext(fake.host, async () => {
        fake.state.runInputs = change;
        return 'approved';
      });
      expect(await errorCode(editImageTool.run({ sourceId: 'src', prompt: 'make it red' }, context))).toBe('inputs_changed');
      expect(fake.state.runs).toEqual([]);
    }
  });
});
