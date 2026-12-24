import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem, type FakeAgentHostState } from '../../../test/fakeAgentHost';
import { selectItemsTool } from '../tools/selectionTools';
import { setPromptTool } from '../tools/promptTools';
import { getGenerationSettingsTool, setGenerationSettingsTool } from '../tools/settingsTools';
import { AgentToolError } from '../tools/defineTool';

const setup = (overrides: Partial<FakeAgentHostState> = {}) => {
  const fake = createFakeAgentHost({ items: [fakeCanvasItem('a'), fakeCanvasItem('b'), fakeCanvasItem('c')], ...overrides });
  return { ...fake, context: createToolContext(fake.host).context };
};

const expectToolError = async (promise: Promise<unknown> | unknown, code: string) => {
  await expect(Promise.resolve().then(() => promise)).rejects.toSatisfy(error => error instanceof AgentToolError && error.code === code);
};

describe('select_items', () => {
  it('selects ids in order and reports the primary item', async () => {
    const { context, state } = setup();
    const { result } = await selectItemsTool.run({ ids: ['c', 'a', 'c'] }, context);

    expect(state.selection.selectedIds).toEqual(['c', 'a']);
    expect(result).toEqual({ selected: ['c', 'a'], primaryId: 'c', referenceIds: [] });
  });

  it('rejects unknown ids without changing the selection', async () => {
    const { context, state } = setup();
    const run = Promise.resolve(selectItemsTool.run({ ids: ['a', 'missing'] }, context));

    await expectToolError(run, 'unknown_item');
    await run.catch((error: AgentToolError) => expect(error.extra).toEqual({ unknownIds: ['missing'] }));
    expect(state.selection.selectedIds).toEqual([]);
  });
});

describe('set_prompt', () => {
  it('writes the prompt bar and keeps the previous text on the card', async () => {
    const { context, state } = setup({ prompt: 'old prompt' });
    const outcome = await setPromptTool.run({ text: 'a lighthouse at dusk' }, context);

    expect(state.prompt).toBe('a lighthouse at dusk');
    expect(outcome.result).toEqual({ applied: true, mode: 'image' });
    expect(outcome.card).toEqual({ kind: 'promptDraft', mode: 'image', text: 'a lighthouse at dusk', previous: 'old prompt' });
  });

  it('only suggests when apply is false', async () => {
    const { context, state } = setup({ prompt: 'old prompt' });
    const outcome = await setPromptTool.run({ text: 'option one', apply: false }, context);

    expect(state.prompt).toBe('old prompt');
    expect(outcome.card).toEqual({ kind: 'promptDraft', mode: 'image', text: 'option one' });
  });
});

describe('generation settings', () => {
  it('describes the active model controls', async () => {
    const { context } = setup();
    const { result } = await getGenerationSettingsTool.run({}, context);

    expect(result).toEqual({
      provider: 'fal',
      mode: 'image',
      model: { id: 'image-model-a', label: 'Image A' },
      controls: [{ id: 'aspect-ratio-select', label: 'Aspect Ratio', value: 'default', options: ['default (Auto)', '1:1', '16:9'] }],
    });
  });

  it('switches mode and applies settings for the new model', async () => {
    const { context, state } = setup();
    const { result } = await setGenerationSettingsTool.run({ mode: 'video', settings: [{ control: 'video-duration-select', value: '10s' }] }, context);

    expect(state.mode).toBe('video');
    expect(result).toMatchObject({ applied: [{ control: 'video-duration-select', value: '10' }], unsupported: [] });
  });

  it('reports unsupported settings with the allowed values', async () => {
    const { context } = setup();
    const { result } = await setGenerationSettingsTool.run({
      settings: [{ control: 'aspect-ratio-select', value: '4:3' }, { control: 'video-duration-select', value: '10' }],
    }, context);

    expect(result).toMatchObject({
      applied: [],
      unsupported: [
        { control: 'aspect-ratio-select', value: '4:3', reason: 'value_not_allowed', allowed: ['default', '1:1', '16:9'] },
        { control: 'video-duration-select', value: '10', reason: 'not_available_for_model' },
      ],
    });
  });

  it('rejects model ids outside the model list', async () => {
    const { context, state } = setup();

    await expectToolError(setGenerationSettingsTool.run({ modelId: 'made-up-model' }, context), 'unknown_model');
    expect(state.imageModelId).toBe('image-model-a');
  });

  it('rejects a model that does not match the requested mode', async () => {
    const { context } = setup();

    await expectToolError(setGenerationSettingsTool.run({ mode: 'image', modelId: 'video-model-a' }, context), 'mode_mismatch');
  });

  it('switches models from the list', async () => {
    const { context, state } = setup();
    const { result } = await setGenerationSettingsTool.run({ modelId: 'image-model-b', settings: [{ control: 'aspect-ratio-select', value: '16:9' }] }, context);

    expect(state.imageModelId).toBe('image-model-b');
    expect(result).toMatchObject({ applied: [{ control: 'aspect-ratio-select', value: '16:9' }], settings: { model: { id: 'image-model-b', label: 'Image B' } } });
  });

  it('refuses to change settings outside the FAL provider', async () => {
    const { context } = setup({ provider: 'google' });

    await expectToolError(setGenerationSettingsTool.run({ mode: 'video' }, context), 'unsupported_provider');
  });
});
