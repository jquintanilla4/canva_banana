import type { NodeGraphReading } from '../../../hooks/useNodeGraphEdits';
import type { CanvasImage } from '../../../types';
import { getToolSourceId, resolveNodeInputs } from '../../nodeGraph/recipe';
import { getToolInput, type ToolInput } from '../../nodeGraph/toolSettings';

type GraphReading = Pick<NodeGraphReading, 'view' | 'images'>;

export const findToolSource = ({ view, images }: GraphReading, nodeId: string): CanvasImage | undefined => {
  const sourceId = getToolSourceId(resolveNodeInputs(view, nodeId, images).ids);
  return images.find(({ id }) => id === sourceId);
};

export const getToolNodeInput = (reading: GraphReading, nodeId: string): ToolInput | undefined => getToolInput(findToolSource(reading, nodeId));
