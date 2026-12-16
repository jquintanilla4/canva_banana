import { editSvgLayersTool } from './svgLayerTools';
import { Type } from 'typebox';
import type { CanvasImage } from '../../../types';
import type { CanvasAgentHost } from '../types';
import { AgentToolError, defineTool } from './defineTool';
import { assertCanvasIdle, commitPrepared } from './editTools';
import { approvePaid, assertFal, assertKnownIds, buildApprovalSummary, runFingerprint, runPaidTool, setUpPromptBar, settingExtras } from './paidRun';
import { MAX_PROMPT_CHARS } from './promptTools';

const BACKGROUND_MODEL_LABEL = 'Bria background removal';

const NOT_LAYERIZABLE = 'Layerize needs image mode, a model that can layerize, and only this one image selected with no references.';

const chooseLayerizeModel = (host: CanvasAgentHost, requested: string | undefined) => {
  const { modelIds } = host.getLayerizeState();
  if (modelIds.length === 0) throw new AgentToolError('not_layerizable', 'No model in this app can layerize images right now.');
  if (requested) {
    if (!modelIds.includes(requested)) throw new AgentToolError('not_layerizable', NOT_LAYERIZABLE, { layerizeModels: modelIds });
    return requested;
  }
  const active = host.getSnapshot().imageModelId;
  return modelIds.includes(active) ? undefined : modelIds[0];
};

export const layerizeImageTool = defineTool({
  name: 'layerize_image',
  toolClass: 'paid',
  description: 'Split an image into separate layers placed on the canvas, as the prompt bar\'s Layerize button does. It uses a model that can layerize: the active one if it can, otherwise the first that can, or modelId. An optional prompt guides the split. This costs money and asks the user first.',
  parameters: Type.Object({
    sourceId: Type.String({ maxLength: 128 }),
    prompt: Type.Optional(Type.String({ maxLength: MAX_PROMPT_CHARS })),
    modelId: Type.Optional(Type.String({ maxLength: 200 })),
  }),
  run: ({ sourceId, prompt, modelId }, context) => runPaidTool(async () => {
    const { host } = context;
    assertKnownIds(host, [sourceId]);
    assertFal(host);
    const outcome = await setUpPromptBar(host, { mode: 'image', modelId: chooseLayerizeModel(host, modelId), selectIds: [sourceId], prompt });
    if (host.getLayerizeState().sourceId !== sourceId) throw new AgentToolError('not_layerizable', NOT_LAYERIZABLE);
    return {
      summary: { ...buildApprovalSummary(host, host.getSnapshot(), 'layerize_image'), inputIds: [sourceId] },
      fingerprint: () => JSON.stringify([runFingerprint(host.getSnapshot(), host.getRunInputsSignature()), host.getLayerizeState().sourceId]),
      waitFor: 'placed',
      start: observer => host.layerize(observer),
      extras: settingExtras(outcome),
    };
  }, context),
});

const CHANGED_DURING_REMOVAL = 'The image changed while its background was being removed, so it was left alone.';
const BUSY_DURING_REMOVAL = 'The canvas was busy when the background removal finished, so the image was left alone. Ask the user to finish what they are doing before trying again.';

const findImage = (host: CanvasAgentHost, id: string) => host.getSnapshot().items.find(item => item.id === id) as CanvasImage | undefined;

const notApplied = (message: string) => ({ result: { charged: true, applied: false, message } });

const mergeRemovedBackground = (current: CanvasImage, result: CanvasImage): CanvasImage => ({
  ...current,
  element: result.element,
  file: result.file,
  naturalWidth: result.naturalWidth,
  naturalHeight: result.naturalHeight,
  width: result.width,
  height: result.height,
  metadata: { ...current.metadata, source: 'derived' as const, revision: result.metadata?.revision },
});

export const removeBackgroundTool = defineTool({
  name: 'remove_background',
  toolClass: 'paid',
  description: 'Remove the background of an image, as the item\'s background removal button does. SVG and GIF images get a new copy beside them; other images change in place. One undo reverts it. This costs money and asks the user first.',
  parameters: Type.Object({ id: Type.String({ maxLength: 128 }) }),
  run: async ({ id }, context) => {
    const { host } = context;
    assertKnownIds(host, [id]);
    assertCanvasIdle(host);
    const source = host.getSnapshot().items.find(item => item.id === id) as CanvasImage;
    if (source.mediaType !== 'image') throw new AgentToolError('not_image', 'Background removal works on images only.');
    const declined = await approvePaid(
      { tool: 'remove_background', toolClass: 'paid', modelLabel: BACKGROUND_MODEL_LABEL, mode: 'image', inputIds: [id], details: [] },
      () => host.getItemsSignature([id]),
      context,
    );
    if (declined) return declined;
    const approvedFile = findImage(host, id)?.file;
    let prepared;
    try {
      prepared = await host.prepareBackgroundRemoval(id);
    } catch (error) {
      throw new AgentToolError('failed', (error instanceof Error ? error.message : String(error)).slice(0, 200));
    }
    const current = findImage(host, id);
    if (!current || current.file !== approvedFile) return notApplied(CHANGED_DURING_REMOVAL);
    if (host.isCanvasBusy()) return notApplied(BUSY_DURING_REMOVAL);
    const image = prepared.asCopy ? prepared.image : mergeRemovedBackground(current, prepared.image);
    const { applied, card } = await commitPrepared(host, [{ source: current, image, asCopy: prepared.asCopy }], 'removeBackground');
    if (applied.length === 0) return notApplied(CHANGED_DURING_REMOVAL);
    return {
      result: { applied: true, id: prepared.image.id, ...(prepared.asCopy ? { copyOf: id } : {}) },
      ...(card ? { card } : {}),
    };
  },
});

export const imageExtraTools = [layerizeImageTool, removeBackgroundTool, editSvgLayersTool];
