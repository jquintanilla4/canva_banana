import type { AppState } from '../../hooks/useCanvasHistory';
import type { CanvasImage } from '../../types';
import { placeImagesAfterCanvasTail } from '../../utils/canvasGeometry';
import { placeFrameBeside } from '../videoFrame';
import { recordToolRun } from './graphEdits';

export type ToolPlacement = { nodeId: string; sourceId: string; result: CanvasImage; runId: string; signature: string; at: number };
export type ToolPlacementOutcome = 'added' | 'replaced' | 'kept_edited';
export type ToolResultPlace = { outcome: ToolPlacementOutcome; previousId?: string };
export type PlacedToolResult = ToolResultPlace & { state: AppState; itemId: string };

type Document = Pick<AppState, 'images' | 'nodeGraph'>;

const findLastResult = ({ images, nodeGraph }: Document, nodeId: string): { item: CanvasImage; isEdited: boolean } | undefined => {
  const record = nodeGraph.runs[nodeId]?.at(-1);
  const item = images.find(({ id }) => id === record?.itemIds[0]);
  return record && item ? { item, isEdited: record.resultRevision !== item.metadata?.revision } : undefined;
};

export const findReplaceableResult = (document: Document, nodeId: string): CanvasImage | undefined => {
  const last = findLastResult(document, nodeId);
  return last && !last.isEdited ? last.item : undefined;
};

const takePlaceOf = (old: CanvasImage, result: CanvasImage): CanvasImage => {
  const width = result.naturalWidth * old.width / (old.naturalWidth || 1);
  const height = result.naturalHeight * old.height / (old.naturalHeight || 1);
  const { isFavorite, addedAt } = old;
  return {
    ...result,
    id: old.mediaType === result.mediaType ? old.id : result.id,
    x: old.x + (old.width - width) / 2,
    y: old.y + (old.height - height) / 2,
    width,
    height,
    rotation: old.rotation,
    ...(isFavorite === undefined ? {} : { isFavorite }),
    ...(addedAt === undefined ? {} : { addedAt }),
  };
};

const placeBesideSource = (images: readonly CanvasImage[], sourceId: string, result: CanvasImage): CanvasImage => {
  const source = images.find(({ id }) => id === sourceId);
  return source ? placeFrameBeside(result, source, images) : placeImagesAfterCanvasTail(images, [result])[0];
};

export const placeToolResult = (state: AppState, { nodeId, sourceId, result, runId, signature, at }: ToolPlacement): PlacedToolResult | null => {
  if (!state.nodeGraph.nodes.some(({ id, kind }) => id === nodeId && kind === 'mediaTool')) return null;
  const last = findLastResult(state, nodeId);
  const replaced = last && !last.isEdited ? last.item : undefined;
  const placed = replaced ? takePlaceOf(replaced, result) : placeBesideSource(state.images, sourceId, result);
  return {
    state: {
      ...state,
      images: replaced ? state.images.map(item => (item === replaced ? placed : item)) : [...state.images, placed],
      nodeGraph: recordToolRun(state.nodeGraph, nodeId, { runId, itemId: placed.id, signature, at, resultRevision: placed.metadata?.revision }),
    },
    itemId: placed.id,
    outcome: replaced ? 'replaced' : last ? 'kept_edited' : 'added',
    ...(last ? { previousId: last.item.id } : {}),
  };
};
