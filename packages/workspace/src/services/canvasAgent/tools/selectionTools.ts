import { Type } from '@earendil-works/pi-ai';
import { findUnknownIds } from '../canvasItems';
import { AgentToolError, defineTool } from './defineTool';

export const MAX_SELECT_IDS = 100;

export const selectItemsTool = defineTool({
  name: 'select_items',
  toolClass: 'free',
  description: 'Replace the canvas selection with these item ids, in order. The first id becomes the primary item that image edits and video first frames use, and the rest become references when the active model accepts them. Pass an empty list to clear the selection.',
  parameters: Type.Object({
    ids: Type.Array(Type.String({ maxLength: 128 }), { maxItems: MAX_SELECT_IDS }),
  }),
  run: async ({ ids }, { host }) => {
    const unique = [...new Set(ids)];
    const unknownIds = findUnknownIds(host.getSnapshot().items, unique);
    if (unknownIds.length > 0) {
      throw new AgentToolError('unknown_item', 'Some ids are not on the canvas. Call list_items to get current ids.', { unknownIds });
    }
    host.select(unique);
    await host.waitForRender();
    const { selection } = host.getSnapshot();
    return { result: { selected: selection.selectedIds, primaryId: selection.primaryId, referenceIds: selection.referenceIds } };
  },
});

export const selectionTools = [selectItemsTool];
