import { imageLocalToWorld } from '../../components/canvas/geometry';
import { getImageAtPoint } from '../../components/canvas/hitTest';
import type { CanvasImage, CanvasNote, Point } from '../../types';
import { getDeliveredItemId, type GraphView } from './deriveGraph';
import { buildFlowIds, type FlowIds } from './flowIds';

export type NotePin = { id: string; label?: number };
export type NotePins = Readonly<Record<string, readonly NotePin[]>>;
export type NotePlace = { anchor: Point } | { nodeId: string };

type NoteSurface = { view: GraphView; images: CanvasImage[] };

export const findPinnedItemId = (anchor: Point, images: CanvasImage[]): string | undefined => getImageAtPoint(anchor, images)?.id;

export const groupNotePins = (notes: readonly CanvasNote[], images: CanvasImage[]): NotePins => {
  const pins: Record<string, NotePin[]> = {};
  notes.forEach(({ id, label, anchor }) => {
    const itemId = anchor && findPinnedItemId(anchor, images);
    if (itemId !== undefined) pins[itemId] = [...(pins[itemId] ?? []), { id, label }];
  });
  return pins;
};

export const groupNodeNotes = (notes: readonly CanvasNote[], ids: FlowIds): NotePins => {
  const pins: Record<string, NotePin[]> = {};
  notes.forEach(({ id, label, nodeId }) => {
    const liveId = nodeId && ids.toNodeId(nodeId);
    if (!liveId) return;
    const flowId = ids.toFlowId(liveId);
    pins[flowId] = [...(pins[flowId] ?? []), { id, label }];
  });
  return pins;
};

const PIN_INSET = 0.04;
const PIN_STEPS = [0.5, 0.25, 0.75, 0.1, 0.9];

const listAnchors = (notes: readonly CanvasNote[]): Point[] => notes.flatMap(({ anchor }) => anchor ?? []);

export const getPinPlace = (item: CanvasImage, images: CanvasImage[], taken: readonly Point[] = []): Point => {
  const toPlace = (x: number, y: number): Point => imageLocalToWorld({ x: item.width * x, y: item.height * y }, item);
  const places = [PIN_INSET, ...PIN_STEPS].flatMap(y => PIN_STEPS.map(x => toPlace(x, y)));
  const visible = places.filter(place => findPinnedItemId(place, images) === item.id);
  return visible.find(({ x, y }) => !taken.some(pin => pin.x === x && pin.y === y)) ?? visible[0] ?? places[0];
};

export const getNotePlace = ({ view, images }: NoteSurface, id: string, notes: readonly CanvasNote[] = []): NotePlace | null => {
  const nodeId = buildFlowIds(view).toNodeId(id) ?? view.nodeIdByItemId.get(id);
  const node = view.nodes.find(candidate => candidate.id === nodeId);
  if (!node) return null;
  const itemId = getDeliveredItemId(view.nodes, { nodeId: node.id });
  const item = images.find(candidate => candidate.id === itemId);
  if (item) return { anchor: getPinPlace(item, images, listAnchors(notes)) };
  return node.origin === 'stored' ? { nodeId: node.id } : null;
};

export const findNoteNodeId = ({ view, images }: NoteSurface, { anchor, nodeId }: CanvasNote): string | null => {
  const ids = buildFlowIds(view);
  const itemId = anchor && findPinnedItemId(anchor, images);
  const found = nodeId !== undefined ? ids.toNodeId(nodeId) : itemId !== undefined ? view.nodeIdByItemId.get(itemId) : undefined;
  return found === undefined ? null : ids.toFlowId(found);
};

export const pinSlotNotes = (notes: CanvasNote[], slotId: string, item: CanvasImage, images: CanvasImage[]): CanvasNote[] => {
  if (!notes.some(({ nodeId }) => nodeId === slotId)) return notes;
  const taken = listAnchors(notes);
  return notes.map(({ nodeId, ...note }) => {
    if (nodeId === undefined) return note;
    if (nodeId !== slotId) return { ...note, nodeId };
    const anchor = getPinPlace(item, images, taken);
    taken.push(anchor);
    return { ...note, anchor };
  });
};

export const keepPinnedSlotNotes = (staged: CanvasNote[], saved: readonly CanvasNote[]): CanvasNote[] => {
  if (!staged.some(({ nodeId }) => nodeId !== undefined)) return staged;
  const savedById = new Map(saved.map(note => [note.id, note]));
  return staged.map(({ nodeId, ...note }) => {
    const anchor = savedById.get(note.id)?.anchor;
    if (nodeId === undefined) return note;
    return anchor ? { ...note, anchor } : { ...note, nodeId };
  });
};
