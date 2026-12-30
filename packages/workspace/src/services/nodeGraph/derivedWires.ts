import type { CanvasImage, CanvasMediaType, GenerationInputs } from '../../types';
import { mediaNodeId } from './nodeIds';
import type { GraphEdge, NodeInputPortId } from './types';

type ItemLookup = {
  itemsById: ReadonlyMap<string, CanvasImage>;
  nodeIdByItemId: ReadonlyMap<string, string>;
};

type PortInputs = readonly [NodeInputPortId, readonly string[]];

const listIds = (...ids: (string | null | undefined)[]): string[] => ids.filter((id): id is string => Boolean(id));

const getPrimaryPort = (mediaType: CanvasMediaType | undefined, isVideoRun: boolean): NodeInputPortId => {
  if (mediaType === 'video') return 'sourceVideo';
  if (mediaType === 'audio') return 'sourceAudio';
  return isVideoRun ? 'start' : 'source';
};

const getPortInputs = (
  generation: GenerationInputs,
  itemsById: ItemLookup['itemsById'],
  portIds: ReadonlySet<NodeInputPortId>,
): PortInputs[] => {
  const primaryType = generation.primaryImageId ? itemsById.get(generation.primaryImageId)?.mediaType : undefined;
  const savedPort = getPrimaryPort(primaryType, generation.kind === 'video' || generation.modelMode === 'video');
  const primaryPort = savedPort === 'start' && !portIds.has('start') && portIds.has('references') ? 'references' : savedPort;
  return [
    [primaryPort, listIds(generation.primaryImageId)],
    ['end', listIds(generation.videoLastFrameImageId)],
    ['references', listIds(
      ...(generation.referenceImageIds ?? []),
      ...(generation.referenceVideoIds ?? []),
      ...(generation.referenceAudioIds ?? []),
    )],
    ['elements', listIds(...(generation.elementImageIds ?? []))],
    ['sourceVideo', listIds(generation.sourceVideoId)],
    ['sourceAudio', listIds(generation.sourceAudioId)],
  ];
};

const buildWires = (nodeId: string, inputs: readonly PortInputs[], { nodeIdByItemId }: ItemLookup): GraphEdge[] => {
  const idsByPort = new Map<NodeInputPortId, Set<string>>();
  inputs.forEach(([port, itemIds]) => {
    const ids = idsByPort.get(port) ?? new Set<string>();
    itemIds.forEach(itemId => ids.add(itemId));
    idsByPort.set(port, ids);
  });
  return [...idsByPort].flatMap(([port, itemIds]) => [...itemIds].flatMap((itemId, order) => {
    const sourceNodeId = nodeIdByItemId.get(itemId);
    if (!sourceNodeId || sourceNodeId === nodeId) return [];
    return [{
      id: `wire:${nodeId}:${port}:${itemId}`,
      from: { nodeId: sourceNodeId, itemId },
      to: { nodeId, port, order },
    }];
  }));
};

export const buildRecipeWires = (
  nodeId: string,
  generation: GenerationInputs,
  lookup: ItemLookup,
  portIds: ReadonlySet<NodeInputPortId>,
): GraphEdge[] => buildWires(nodeId, getPortInputs(generation, lookup.itemsById, portIds), lookup);

export const buildFrameWires = (frame: CanvasImage, lookup: ItemLookup): GraphEdge[] => (
  buildWires(mediaNodeId(frame.id), [['sourceVideo', listIds(frame.metadata?.videoFrame?.sourceVideoId)]], lookup)
);
