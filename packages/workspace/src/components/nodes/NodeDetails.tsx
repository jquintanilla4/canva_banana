import type { FlowNodeData } from '../../services/nodeGraph/flowElements';
import { getNodeDetails, type NodeDetails as Details } from '../../services/nodeGraph/nodePresentation';
import { useNodeViewData } from './NodeViewContext';

const CLAMPS = { full: 'line-clamp-3', compact: 'line-clamp-2' };

export const useNodeDetails = ({ view, pickedItem }: Pick<FlowNodeData, 'view' | 'pickedItem'>): Details | undefined => {
  const { showsDetails, models: { mapModels } } = useNodeViewData();
  return showsDetails ? getNodeDetails(view, pickedItem, mapModels) : undefined;
};

export const NodeDetailsOverlay = ({ details: { modelName, prompt }, size, hasClip = false }: { details: Details; size: keyof typeof CLAMPS; hasClip?: boolean }) => (
  <div
    className={`pointer-events-none absolute inset-x-0 bottom-0 bg-black/70 text-gray-100 transition-opacity duration-150 group-hover/preview:opacity-0 group-focus-within/preview:opacity-0 motion-reduce:transition-none ${size === 'full' ? `px-[9px] pt-[7px] text-[11px] leading-[15px] ${hasClip ? 'pb-[32px]' : 'pb-[7px]'}` : 'px-[14px] py-[10px] text-[21px] leading-[27px]'}`}
    data-testid="node-details"
  >
    {modelName && <p className="truncate font-semibold">{modelName}</p>}
    {prompt && <p className={`${CLAMPS[size]} break-words text-gray-300`}>{prompt}</p>}
  </div>
);
