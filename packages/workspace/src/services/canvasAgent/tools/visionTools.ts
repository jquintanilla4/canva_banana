import { Type } from '@earendil-works/pi-ai';
import type { ImageContent } from '@earendil-works/pi-ai';
import { describeCanvasItem } from '../canvasItems';
import { AgentToolError, defineTool } from './defineTool';

export const MAX_VIEW_ITEMS = 4;

export const viewItemsTool = defineTool({
  name: 'view_items',
  toolClass: 'read',
  description: `Look at up to ${MAX_VIEW_ITEMS} canvas items. Returns their details and a small picture of each, in the same order. Videos show their current frame, and a video that has not loaded returns details only. Only the most recent pictures stay visible to you, so call this again to look at earlier items.`,
  parameters: Type.Object({
    ids: Type.Array(Type.String({ maxLength: 128 }), { minItems: 1, maxItems: MAX_VIEW_ITEMS }),
  }),
  run: ({ ids }, { host }) => {
    const unique = [...new Set(ids)].slice(0, MAX_VIEW_ITEMS);
    const snapshot = host.getSnapshot();
    const existingIds = new Set(snapshot.items.map(item => item.id));
    const missing = unique.filter(id => !existingIds.has(id));
    if (missing.length) throw new AgentToolError('unknown_ids', 'Some ids are not on the canvas. Call list_items for current ids.', { ids: missing });
    const selected = new Set(snapshot.selection.selectedIds);
    const images: ImageContent[] = [];
    const items = unique.map(id => {
      const order = snapshot.items.findIndex(item => item.id === id);
      const descriptor = describeCanvasItem(snapshot.items[order], order, existingIds, selected, { bounds: null, describeModel: host.describeModel, items: snapshot.items });
      if (descriptor.type === 'audio') return { ...descriptor, picture: 'not_visual' };
      const thumbnail = host.getItemThumbnail(id);
      if (!thumbnail) return { ...descriptor, picture: 'not_loaded' };
      if (thumbnail.ok === false) return { ...descriptor, picture: thumbnail.reason };
      images.push({ type: 'image', data: thumbnail.data, mimeType: thumbnail.mimeType });
      return { ...descriptor, picture: images.length };
    });
    return { result: { items, pictures: images.length, ...(host.getStrokeCount() > 0 ? { strokes: 'Strokes drawn over a picture show in it, but they are not part of the picture file.' } : {}) }, images };
  },
});

export const visionTools = [viewItemsTool];
