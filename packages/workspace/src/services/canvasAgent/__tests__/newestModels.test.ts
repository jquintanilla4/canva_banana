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
    expect(newestLabels('image')).toEqual(['GPT Image 2.6 Sunburst', 'NanoBanana 2.1', 'Seedream 5.5']);
    expect(newestLabels('video')).toEqual(expect.arrayContaining(['HappyWan', 'Seedance 2.5 (FAL)']));
    expect(newestLabels('video').filter(label => label.startsWith('Seedance'))).toEqual(['Seedance 2.5 (FAL)']);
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
