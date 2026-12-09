import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { cameraSettingsTool } from '../tools/cameraTools';
import { AgentToolError } from '../tools/defineTool';
import { setGenerationSettingsTool } from '../tools/settingsTools';

const setup = () => {
  const fake = createFakeAgentHost({ items: [fakeCanvasItem('gen'), fakeCanvasItem('plain')] });
  return { ...fake, ...createToolContext(fake.host) };
};

const errorCode = async (promise: unknown) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof AgentToolError ? error.code : 'other';
  }
  return 'none';
};

describe('camera_settings', () => {
  it('reads the current settings and the options', async () => {
    const { context } = setup();
    const { result } = await cameraSettingsTool.run({}, context);
    expect(result).toMatchObject({
      available: true,
      selection: { cameraId: null, lensId: null, focalLengthIds: [] },
      options: { cameras: expect.arrayContaining([expect.objectContaining({ id: 'imax-camera' })]), focalLengths: expect.arrayContaining(['35mm']) },
    });
  });

  it('replaces only the given fields, sorts focal lengths, and clears', async () => {
    const { context, state } = setup();
    await cameraSettingsTool.run({ cameraId: 'red-v-raptor', focalLengthIds: ['85mm', '24mm', '85mm'] }, context);
    expect(state.camera).toEqual({ cameraId: 'red-v-raptor', lensId: null, focalLengthIds: ['24mm', '85mm'] });
    const lens = await cameraSettingsTool.run({ lensId: 'canon-k35' }, context);
    expect(lens.result).toMatchObject({ changed: true, selection: { cameraId: 'red-v-raptor', lensId: 'canon-k35' }, promptPrefix: 'Shot on red-v-raptor. ' });
    await cameraSettingsTool.run({ clear: true, lensId: 'hawk-v-lite' }, context);
    expect(state.camera).toEqual({ cameraId: null, lensId: 'hawk-v-lite', focalLengthIds: [] });
    const same = await cameraSettingsTool.run({ lensId: 'hawk-v-lite' }, context);
    expect(same.result).toMatchObject({ changed: false });
  });

  it('refuses to change settings the current model does not use', async () => {
    const { context, state } = setup();
    state.cameraAvailable = false;
    expect(await errorCode(cameraSettingsTool.run({ cameraId: 'imax-camera' }, context))).toBe('camera_unavailable');
    expect((await cameraSettingsTool.run({}, context)).result).toMatchObject({ available: false });
  });
});

describe('set_generation_settings fromItemId', () => {
  it('loads saved settings before applying other changes', async () => {
    const { context, state } = setup();
    state.savedSettings = { gen: { modelId: 'image-model-b', prompt: 'saved prompt', selectedIds: ['plain'] } };
    await setGenerationSettingsTool.run({ fromItemId: 'gen' }, context);
    expect(state.prompt).toBe('saved prompt');
    expect(state.selection.selectedIds).toEqual(['plain']);
  });

  it('reports items without saved or loadable settings', async () => {
    const { context, state } = setup();
    state.savedSettings = { gen: { modelId: 'x', prompt: 'p', selectedIds: [], unavailable: true } };
    expect(await errorCode(setGenerationSettingsTool.run({ fromItemId: 'plain' }, context))).toBe('no_saved_settings');
    expect(await errorCode(setGenerationSettingsTool.run({ fromItemId: 'gen' }, context))).toBe('saved_settings_unavailable');
    expect(await errorCode(setGenerationSettingsTool.run({ fromItemId: 'zzz' }, context))).toBe('unknown_item');
  });
});
