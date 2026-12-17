import { beforeEach, describe, expect, it } from 'vitest';
import type { CanvasImage, GenerationInputs } from '../../../types';
import { saveDraftFinalization } from '../../seedanceDraft/journal';
import type { SeedanceDraft } from '../../seedanceDraft/draft';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { describeCanvasItems } from '../canvasItems';
import { renderSeedanceDraftTool, rerunItemTool } from '../tools/rerunTools';

const saved = (overrides: Partial<GenerationInputs> = {}): GenerationInputs => ({
  kind: 'image_edit', prompt: 'a red kite', provider: 'fal', modelId: 'fal-ai/flux', modelLabel: 'Flux', modelMode: 'image', primaryImageId: 'source', ...overrides,
});

const generated = (id: string, generation: GenerationInputs) => fakeCanvasItem(id, { metadata: { source: 'generated', generation } } as Partial<CanvasImage>);

const draft: SeedanceDraft = { provider: 'volcengine', requestId: 'cgt-draft-1', expiresAt: Date.now() + 86400000 };

const draftItem = (overrides: Partial<SeedanceDraft> = {}) => fakeCanvasItem('draft', {
  mediaType: 'video',
  metadata: { source: 'generated', generation: saved({ kind: 'video', provider: 'volcengine', modelId: 'volcengine/seedance-2', modelMode: 'video', primaryImageId: undefined, seedanceDraft: { ...draft, ...overrides } }) },
} as Partial<CanvasImage>);

describe('rerun_item', () => {
  it('asks with the saved model, prompt and inputs, then runs the saved generation', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('source'), generated('result', saved())] });
    const reruns: string[] = [];
    fake.host.rerunItem = async (id, observer) => {
      reruns.push(id);
      observer.onPlaced?.({ mediaIds: ['again'], mediaType: 'image', modelLabel: 'Flux', modelId: 'fal-ai/flux' });
    };
    const { context, approvals } = createToolContext(fake.host);
    const outcome = await rerunItemTool.run({ id: 'result' }, context);
    expect(approvals[0]).toMatchObject({ tool: 'rerun_item', toolClass: 'paid', modelLabel: 'Flux', mode: 'image', prompt: 'a red kite', inputIds: ['source'] });
    expect(reruns).toEqual(['result']);
    expect(outcome.result).toMatchObject({ status: 'placed', mediaIds: ['again'] });
  });

  it.each(['openai/gpt-image-2/edit', 'fal-ai/infinitalk/video-to-video'])('rejects %s before asking for approval', async modelId => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('source'), generated('result', saved({ modelId }))] });
    const { context, approvals } = createToolContext(fake.host);
    await expect(rerunItemTool.run({ id: 'result' }, context)).rejects.toMatchObject({ code: 'model_retired' });
    expect(approvals).toHaveLength(0);
  });

  it('refuses items without saved settings or whose inputs are gone', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('plain'), generated('orphan', saved())] });
    const { context, approvals } = createToolContext(fake.host);
    await expect(rerunItemTool.run({ id: 'plain' }, context)).rejects.toMatchObject({ code: 'no_saved_settings' });
    await expect(rerunItemTool.run({ id: 'orphan' }, context)).rejects.toMatchObject({ code: 'missing_inputs' });
    expect(approvals).toHaveLength(0);
  });

  it('spends nothing when an input changes during approval', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('source'), generated('result', saved())] });
    let ran = false;
    fake.host.rerunItem = async () => { ran = true; };
    const { context } = createToolContext(fake.host, async () => {
      fake.state.itemRevisions.source = 1;
      return 'approved';
    });
    await expect(rerunItemTool.run({ id: 'result' }, context)).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(ran).toBe(false);
  });

  it('spends nothing when a live setting the saved run may fall back on changes during approval', async () => {
    const fake = createFakeAgentHost({ items: [fakeCanvasItem('source'), generated('result', saved())] });
    fake.state.savedRunFallbacks = { tool: 'BRUSH', paths: 0 };
    let ran = false;
    fake.host.rerunItem = async () => { ran = true; };
    const { context } = createToolContext(fake.host, async () => {
      fake.state.savedRunFallbacks = { tool: 'BRUSH', paths: 1 };
      return 'approved';
    });
    await expect(rerunItemTool.run({ id: 'result' }, context)).rejects.toMatchObject({ code: 'inputs_changed' });
    expect(ran).toBe(false);
  });
});

describe('render_seedance_draft', () => {
  beforeEach(() => window.localStorage.clear());

  it('always asks, says a new render is charged, and reports the queued job', async () => {
    const fake = createFakeAgentHost({ items: [draftItem()] });
    fake.host.renderSeedanceDraft = async (_id, _resolution, observer) => { observer.onJobQueued?.('final-job'); };
    const { context, approvals } = createToolContext(fake.host);
    const outcome = await renderSeedanceDraftTool.run({ id: 'draft', resolution: '4k' }, context);
    expect(approvals[0]).toMatchObject({ tool: 'render_seedance_draft', toolClass: 'paid', alwaysAsk: true, draftRender: { resolution: '4k', action: 'render' }, inputIds: ['draft'] });
    expect(outcome.result).toMatchObject({ status: 'submitted', jobId: 'final-job' });
  });

  it('describes drafts in the item list and refuses finals it cannot start', async () => {
    const finalItem = fakeCanvasItem('final', { mediaType: 'video', metadata: { source: 'generated', generation: saved({ kind: 'video', seedanceFinal: { draftId: draft.requestId, resolution: '1080p' } }) } } as Partial<CanvasImage>);
    const fake = createFakeAgentHost({ items: [draftItem(), finalItem] });
    saveDraftFinalization(draft, '4k', { kind: 'submitting' });
    const [descriptor] = describeCanvasItems(fake.state.items, []);
    expect(descriptor.draft?.finals).toEqual({ '1080p': 'on_canvas', '4k': 'needs_user_recovery' });
    const { context, approvals } = createToolContext(fake.host);
    await expect(renderSeedanceDraftTool.run({ id: 'draft', resolution: '1080p' }, context)).rejects.toMatchObject({ code: 'already_rendered' });
    await expect(renderSeedanceDraftTool.run({ id: 'draft', resolution: '4k' }, context)).rejects.toMatchObject({ code: 'needs_user_recovery' });
    const expired = createFakeAgentHost({ items: [draftItem({ requestId: 'cgt-old', expiresAt: Date.now() - 1 })] });
    await expect(renderSeedanceDraftTool.run({ id: 'draft', resolution: '1080p' }, createToolContext(expired.host).context)).rejects.toMatchObject({ code: 'expired' });
    await expect(renderSeedanceDraftTool.run({ id: 'final', resolution: '1080p' }, context)).rejects.toMatchObject({ code: 'not_a_draft' });
    expect(approvals).toHaveLength(0);
  });

  it('resumes a render already paid for', async () => {
    const fake = createFakeAgentHost({ items: [draftItem()] });
    saveDraftFinalization(draft, '1080p', { kind: 'submitted', requestId: 'cgt-final-1' });
    fake.host.renderSeedanceDraft = async (_id, _resolution, observer) => { observer.onJobQueued?.('resume-job'); };
    const { context, approvals } = createToolContext(fake.host);
    await renderSeedanceDraftTool.run({ id: 'draft', resolution: '1080p' }, context);
    expect(approvals[0].draftRender).toEqual({ resolution: '1080p', action: 'resume' });
  });

  it('lists and finalizes Kling 4.5 Preview drafts at 1080p only and rejects 4k', async () => {
    const klingDraft: SeedanceDraft = { provider: 'fal', requestId: 'kling45-draft-1', expiresAt: Date.now() + 86400000 };
    const klingItem = fakeCanvasItem('kling-draft', {
      mediaType: 'video',
      metadata: {
        source: 'generated',
        generation: saved({
          kind: 'video',
          provider: 'fal',
          modelId: 'kling/v4.5-preview',
          modelMode: 'video',
          primaryImageId: undefined,
          falOptions: { klingV45Resolution: '480p' },
          seedanceDraft: klingDraft,
        }),
      },
    } as Partial<CanvasImage>);
    const fake = createFakeAgentHost({ items: [klingItem] });
    fake.host.renderSeedanceDraft = async (_id, _resolution, observer) => { observer.onJobQueued?.('kling-final-job'); };
    const [descriptor] = describeCanvasItems(fake.state.items, []);
    expect(descriptor.draft?.finals).toEqual({ '1080p': 'render' });

    const { context, approvals } = createToolContext(fake.host);
    await expect(renderSeedanceDraftTool.run({ id: 'kling-draft', resolution: '4k' }, context)).rejects.toMatchObject({ code: 'unsupported_resolution' });
    const outcome = await renderSeedanceDraftTool.run({ id: 'kling-draft', resolution: '1080p' }, context);
    expect(approvals).toHaveLength(1);
    expect(approvals[0]).toMatchObject({
      tool: 'render_seedance_draft',
      modelLabel: 'Kling 4.5 Preview Final · 1080p',
      draftRender: { resolution: '1080p', action: 'render' },
    });
    expect(outcome.result).toMatchObject({ status: 'submitted', jobId: 'kling-final-job' });
  });
});
