import { describe, expect, it } from 'vitest';
import { createFakeAgentHost, createToolContext } from '../../../test/fakeAgentHost';
import { getPromptBarModelOptions } from '../../promptBarConfig';
import { findNewestModelIds } from '../newestModels';
import { inspectCanvasTool, listModelsTool } from '../tools/inspectTools';

const newestLabels = (mode: 'image' | 'video') => {
  const options = getPromptBarModelOptions(mode, true).map(({ value, label }) => ({ value, label }));
  const newest = findNewestModelIds(options);
  return options.filter(option => newest.has(option.value)).map(option => option.label).sort();
};

describe('newest model of each family', () => {
  it('picks the newest fal version from the real image and video models', () => {
    expect(newestLabels('image')).toEqual(['GPT Image 2.6 Sunburst', 'NanoBanana 3', 'Seedream 5.5']);
    expect(newestLabels('video')).toEqual(expect.arrayContaining(['HappyWan', 'Kling 4.5 Preview', 'Seedance 2.5 (FAL)']));
    expect(newestLabels('video').filter(label => label.startsWith('Kling'))).toEqual(['Kling 4.5 Preview']);
    expect(newestLabels('video').filter(label => label.startsWith('Seedance'))).toEqual(['Seedance 2.5 (FAL)']);
  });

  it('lists the remaining GPT Image and Seedream versions for the assistant', async () => {
    const fake = createFakeAgentHost();
    fake.state.modelOptions.image = getPromptBarModelOptions('image', true).map(({ value, label }) => ({ value, label }));
    const { context } = createToolContext(fake.host);
    const { result } = await listModelsTool.run({ mode: 'image' }, context);
    for (const label of ['GPT Image 2', 'Seedream 5 Lite', 'Seedream 5 Pro']) {
      expect(result).not.toMatchObject({ models: expect.arrayContaining([expect.objectContaining({ label })]) });
    }
    expect(result).toMatchObject({ models: expect.arrayContaining([
      expect.objectContaining({ label: 'GPT Image 2.5' }),
      expect.objectContaining({ label: 'GPT Image 2.6 Sunburst', newest: true }),
      expect.objectContaining({ label: 'Seedream 5.5', newest: true }),
    ]) });
  });

  it('offers the supported lipsync models to the assistant', async () => {
    const fake = createFakeAgentHost();
    fake.state.modelOptions.video = getPromptBarModelOptions('video', true).map(({ value, label }) => ({ value, label }));
    const { context } = createToolContext(fake.host);
    const { result } = await listModelsTool.run({ mode: 'video' }, context);
    expect(result).not.toMatchObject({ models: expect.arrayContaining([
      expect.objectContaining({ id: 'fal-ai/infinitalk/video-to-video' }),
    ]) });
    expect(result).toMatchObject({ models: expect.arrayContaining([
      expect.objectContaining({ label: 'HeyGen V3 Lipsync' }),
      expect.objectContaining({ label: 'Sync 3 Lipsync' }),
    ]) });
  });

  it('marks the newest model for the assistant, but not during a blind test', async () => {
    const fake = createFakeAgentHost();
    fake.state.modelOptions = { ...fake.state.modelOptions, image: [{ value: 'lite', label: 'Dream 5 Lite' }, { value: 'new', label: 'Dream 5.5' }] };
    const { context } = createToolContext(fake.host);
    expect((await listModelsTool.run({ mode: 'image' }, context)).result).toMatchObject({ models: [{ id: 'lite', label: 'Dream 5 Lite' }, { id: 'new', label: 'Dream 5.5', newest: true }] });
    fake.state.imageModelId = 'lite';
    expect((await inspectCanvasTool.run({}, context)).result).toMatchObject({ imageModel: { id: 'lite', newerVersion: { id: 'new', label: 'Dream 5.5' } } });
    fake.state.imageModelId = 'new';
    expect(JSON.stringify((await inspectCanvasTool.run({}, context)).result)).not.toContain('newerVersion');
    fake.state.imageModelId = 'lite';
    fake.host.modelNamesHidden = () => true;
    expect(JSON.stringify((await inspectCanvasTool.run({}, context)).result)).not.toContain('newerVersion');
    expect(JSON.stringify((await listModelsTool.run({ mode: 'image' }, context)).result)).not.toContain('newest');
  });
});
