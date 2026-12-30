import { describe, expect, it } from 'vitest';
import type { CanvasImage } from '../../../types';
import { createFakeAgentHost, createToolContext, fakeCanvasItem } from '../../../test/fakeAgentHost';
import { layerizeImageTool, removeBackgroundTool } from '../tools/imageExtraTools';

const withFile = (id: string, extra: Partial<CanvasImage> = {}) => fakeCanvasItem(id, { file: new File([id], `${id}.png`, { type: 'image/png' }), ...extra });

const layerizeHost = () => {
  const fake = createFakeAgentHost({ items: [withFile('photo')] });
  const layerized: string[] = [];
  fake.host.getLayerizeState = () => ({
    sourceId: fake.host.getSnapshot().selectedModelId === 'image-model-b' && fake.state.selection.selectedIds.length === 1 ? fake.state.selection.selectedIds[0] : null,
    modelIds: ['image-model-b'],
  });
  fake.host.layerize = async observer => {
    layerized.push(fake.state.selection.selectedIds[0]);
    observer.onPlaced?.({ mediaIds: ['layer-1', 'layer-2'], mediaType: 'image', modelLabel: 'Image B' });
  };
  return { fake, layerized };
};

describe('layerize_image', () => {
  it('switches to a model that can layerize, selects the image, asks, then places the layers', async () => {
    const { fake, layerized } = layerizeHost();
    const { context, approvals } = createToolContext(fake.host);
    const outcome = await layerizeImageTool.run({ sourceId: 'photo' }, context);
    expect(fake.host.getSnapshot().selectedModelId).toBe('image-model-b');
    expect(approvals[0]).toMatchObject({ tool: 'layerize_image', toolClass: 'paid', inputIds: ['photo'] });
    expect(layerized).toEqual(['photo']);
    expect(outcome.result).toMatchObject({ status: 'placed', mediaIds: ['layer-1', 'layer-2'] });
  });

  it('refuses models that cannot layerize', async () => {
    const { fake, layerized } = layerizeHost();
    const { context, approvals } = createToolContext(fake.host);
    await expect(layerizeImageTool.run({ sourceId: 'photo', modelId: 'image-model-a' }, context)).rejects.toMatchObject({ code: 'not_layerizable' });
    expect(approvals).toHaveLength(0);
    expect(layerized).toEqual([]);
  });
});

describe('remove_background', () => {
  const setup = (items: CanvasImage[] = [withFile('photo')]) => {
    const fake = createFakeAgentHost({ items });
    const prepared: string[] = [];
    fake.host.prepareBackgroundRemoval = async id => {
      prepared.push(id);
      const source = fake.state.items.find(item => item.id === id) as CanvasImage;
      return { image: { ...source, file: new File(['nobg'], `${id}-nobg.png`, { type: 'image/png' }) }, asCopy: false };
    };
    return { fake, prepared };
  };

  it('asks, replaces the image and offers one undo', async () => {
    const { fake, prepared } = setup();
    const { context, approvals } = createToolContext(fake.host);
    const outcome = await removeBackgroundTool.run({ id: 'photo' }, context);
    expect(approvals[0]).toMatchObject({ tool: 'remove_background', toolClass: 'paid', inputIds: ['photo'] });
    expect(prepared).toEqual(['photo']);
    expect(fake.state.items[0].file.name).toBe('photo-nobg.png');
    expect(outcome.result).toMatchObject({ applied: true, id: 'photo' });
    expect(outcome.card).toMatchObject({ kind: 'canvasEdit', action: 'removeBackground', itemCount: 1 });
  });

  it('spends nothing when declined or for non-images', async () => {
    const { fake, prepared } = setup([withFile('photo'), withFile('clip', { mediaType: 'video' })]);
    const declined = await removeBackgroundTool.run({ id: 'photo' }, createToolContext(fake.host, 'denied').context);
    expect(declined.denied).toBe(true);
    await expect(removeBackgroundTool.run({ id: 'clip' }, createToolContext(fake.host).context)).rejects.toMatchObject({ code: 'not_image' });
    expect(prepared).toEqual([]);
  });

  it('keeps a move made meanwhile but leaves an image whose file changed', async () => {
    const { fake } = setup();
    const original = fake.host.prepareBackgroundRemoval;
    fake.host.prepareBackgroundRemoval = async id => {
      const result = await original(id);
      fake.state.items = fake.state.items.map(item => ({ ...item, x: item.x + 10 }));
      return result;
    };
    const moved = await removeBackgroundTool.run({ id: 'photo' }, createToolContext(fake.host).context);
    expect(moved.result).toMatchObject({ applied: true });
    expect(fake.state.items[0]).toMatchObject({ x: 10 });
    expect(fake.state.items[0].file.name).toBe('photo-nobg.png');

    fake.host.prepareBackgroundRemoval = async id => {
      const result = await original(id);
      fake.state.items = fake.state.items.map(item => ({ ...item, file: new File(['edited'], 'edited.png', { type: 'image/png' }) }));
      return result;
    };
    const replaced = await removeBackgroundTool.run({ id: 'photo' }, createToolContext(fake.host).context);
    expect(replaced.result).toMatchObject({ charged: true, applied: false });
    expect(fake.state.items[0].file.name).toBe('edited.png');
  });

  it('reports the charge when the canvas is busy as the result arrives', async () => {
    const { fake } = setup();
    let busy = false;
    fake.host.isCanvasBusy = () => busy;
    const original = fake.host.prepareBackgroundRemoval;
    fake.host.prepareBackgroundRemoval = async id => {
      busy = true;
      return original(id);
    };
    const outcome = await removeBackgroundTool.run({ id: 'photo' }, createToolContext(fake.host).context);
    expect(outcome.result).toMatchObject({ charged: true, applied: false });
    expect(fake.state.items[0].file.name).toBe('photo.png');
  });
});
