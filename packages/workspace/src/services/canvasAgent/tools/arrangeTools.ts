import { Type } from '@earendil-works/pi-ai';
import { planArrangement } from '../arrangeLayout';
import { findUnknownIds } from '../canvasItems';
import { AgentToolError, defineTool } from './defineTool';
import type { CanvasAgentHost } from '../types';
import { describeStrokesLeftBehind } from '../strokeNotes';
import { describeRegions } from './drawTools';

const MAX_ARRANGE_IDS = 200;
const MIN_SELECTION_TO_ARRANGE = 2;

export const arrangeItemsTool = defineTool({
  name: 'arrange_items',
  toolClass: 'free',
  description: 'Arrange items on the canvas into tidy rows. by "recency" puts the newest first, "prompt" groups items with the same prompt, and "source" groups each item with the image it came from (edits, variations, and videos made from it). Works on ids, else the current selection when two or more items are selected, else every item. Moves that would take an item into or out of a video prompt area are skipped. The user can undo the whole arrangement in one step.',
  parameters: Type.Object({
    by: Type.Union([Type.Literal('recency'), Type.Literal('prompt'), Type.Literal('source')]),
    ids: Type.Optional(Type.Array(Type.String({ maxLength: 128 }), { maxItems: MAX_ARRANGE_IDS })),
    columns: Type.Optional(Type.Integer({ minimum: 1, maximum: 8 })),
  }),
  run: async ({ by, ids, columns }, { host }) => {
    const snapshot = host.getSnapshot();
    if (ids) {
      const unknownIds = findUnknownIds(snapshot.items, ids);
      if (unknownIds.length > 0) throw new AgentToolError('unknown_item', 'Some ids are not on the canvas. Call list_items to get current ids.', { unknownIds });
    }
    const selected = snapshot.selection.selectedIds;
    const targetIds = ids ?? (selected.length >= MIN_SELECTION_TO_ARRANGE ? [...selected] : snapshot.items.map(item => item.id));
    const plan = planArrangement(snapshot.items, targetIds, by, { columns, areas: host.getVideoPromptAreas() });
    const groups = plan.groups.map(group => ({ key: group.key.slice(0, 80), count: group.ids.length }));
    if (plan.positions.size === 0) {
      return { result: { moved: 0, groups, skipped: plan.skipped, message: 'Everything was already in place.' } };
    }
    const editId = await host.applyCanvasEdit({ kind: 'move', positions: plan.positions });
    return {
      result: { moved: plan.positions.size, groups, skipped: plan.skipped, ...describeStrokesLeftBehind(host) },
      ...(editId ? { card: { kind: 'canvasEdit' as const, action: 'arrange' as const, itemCount: plan.positions.size, editId } } : {}),
    };
  },
});

const describeDrawingChange = (host: CanvasAgentHost) => {
  const strokesBefore = host.getStrokeCount();
  const boxesBefore = host.getBoundingBoxes().regions;
  return () => {
    const strokesNow = host.getStrokeCount();
    const boxesNow = host.getBoundingBoxes().regions;
    return {
      ...(strokesNow !== strokesBefore ? { strokes: { before: strokesBefore, now: strokesNow } } : {}),
      ...(boxesNow !== boxesBefore ? { boundingBoxesNow: describeRegions(boxesNow) } : {}),
    };
  };
};

export const undoLastChangeTool = defineTool({
  name: 'undo_last_change',
  toolClass: 'free',
  description: 'Undo the last canvas change the assistant made, such as an arrangement, deletion, move, resize or layer change. Only works while nothing else has changed the canvas since.',
  parameters: Type.Object({}),
  run: async (_args, { host }) => {
    const editId = host.getLastEditId();
    if (!editId) throw new AgentToolError('nothing_to_undo', 'The assistant has not changed the canvas in this session.');
    const drawingChange = describeDrawingChange(host);
    if (!host.undoEdit(editId, 'agent')) {
      throw new AgentToolError('canvas_changed', 'The canvas changed after that edit, so it cannot be undone safely. The user can still use Undo in the toolbar.');
    }
    await host.waitForRender();
    if (!host.historyMoveLanded()) {
      throw new AgentToolError('canvas_changed', 'The user was changing the canvas at the same moment, so the undo applied to their change instead. Tell the user and let them check the canvas.');
    }
    return { result: { undone: true, ...drawingChange() } };
  },
});

export const redoLastChangeTool = defineTool({
  name: 'redo_last_change',
  toolClass: 'free',
  description: 'Redo the change that undo_last_change just reverted. It never redoes anything the user undid, and it refuses if anything changed the canvas since the undo.',
  parameters: Type.Object({}),
  run: async (_args, { host }) => {
    const drawingChange = describeDrawingChange(host);
    const outcome = host.redoEdit();
    if (outcome === 'nothing_to_redo') throw new AgentToolError('nothing_to_redo', 'There is no assistant undo to redo. Only the last undo_last_change can be redone.');
    if (outcome === 'canvas_changed') throw new AgentToolError('canvas_changed', 'The canvas changed after the undo, so it cannot be redone safely. The user can still use Redo in the toolbar.');
    await host.waitForRender();
    if (!host.historyMoveLanded()) {
      throw new AgentToolError('canvas_changed', 'The user was changing the canvas at the same moment, so the redo did not apply. The user can still use Redo in the toolbar.');
    }
    return { result: { redone: true, ...drawingChange() } };
  },
});

export const arrangeTools = [arrangeItemsTool, undoLastChangeTool, redoLastChangeTool];
