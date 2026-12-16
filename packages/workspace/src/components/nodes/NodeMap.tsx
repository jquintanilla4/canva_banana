import { MiniMap } from '@xyflow/react';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowNode } from '../../services/nodeGraph/flowElements';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import { FLOATING_EDGE_CONTROL_BOTTOM_OFFSET, FLOATING_EDGE_CONTROL_SIDE_OFFSET } from '../../utils/promptBarFooterLayout';
import { MapIcon, MinimizeIcon } from '../Icons';
import { Tooltip } from '../Tooltip';

const MAP_SIZE = { width: 190, height: 118 };
const VIEW_BUTTONS_HEIGHT = 44;

const MINIMIZED_SIZE = 32;
const MAP_CLEARANCE = 10;

export const getPlaceAboveMap = ({ isMapOpen, insetRight }: { isMapOpen: boolean; insetRight: number }): { bottom: string; right: string } => ({
  bottom: `calc(${FLOATING_EDGE_CONTROL_BOTTOM_OFFSET} + ${VIEW_BUTTONS_HEIGHT + (isMapOpen ? MAP_SIZE.height : MINIMIZED_SIZE) + MAP_CLEARANCE}px)`,
  right: `calc(${FLOATING_EDGE_CONTROL_SIDE_OFFSET} + ${insetRight}px)`,
});

const getNodeColor = ({ data }: FlowNode): string => `color-mix(in srgb, ${getPortColor(data.outputType ?? 'text')} 55%, transparent)`;

export const NodeMap = ({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (isOpen: boolean) => void }) => {
  const { t } = useLocale();
  const label = t(isOpen ? 'nodes.map.minimize' : 'nodes.map.open');
  const Icon = isOpen ? MinimizeIcon : MapIcon;
  return (
    <div
      className="absolute z-10"
      style={{ bottom: `calc(${FLOATING_EDGE_CONTROL_BOTTOM_OFFSET} + ${VIEW_BUTTONS_HEIGHT}px)`, right: FLOATING_EDGE_CONTROL_SIDE_OFFSET }}
      data-testid="node-map"
      data-node-obstacle
      data-map-open={isOpen || undefined}
    >
      {isOpen && (
        <MiniMap<FlowNode>
          pannable
          ariaLabel={t('nodes.map.label')}
          nodeColor={getNodeColor}
          nodeStrokeWidth={0}
          nodeBorderRadius={18}
          bgColor="transparent"
          maskColor="transparent"
          maskStrokeColor="#67e8f9"
          maskStrokeWidth={1.5}
          style={MAP_SIZE}
          className="static! m-0! overflow-hidden rounded-[8px] border border-[#343a44] bg-[#0b0d11]/95!"
        />
      )}
      <div className={isOpen ? 'absolute right-[5px] top-[5px] flex' : 'flex'}>
        <Tooltip label={label}>
          <button
            type="button"
            aria-label={label}
            aria-expanded={isOpen}
            onClick={() => onOpenChange(!isOpen)}
            className={isOpen
              ? 'flex size-[20px] items-center justify-center rounded-[5px] bg-[#252a33] text-gray-300 transition-colors hover:bg-[#313845] hover:text-white focus-visible:outline-2 focus-visible:outline-sky-300/70'
              : 'flex size-[32px] items-center justify-center rounded-[8px] border border-[#343a44] bg-[#15181e]/95 text-gray-200 transition-colors hover:bg-[#252a33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70'}
          >
            <Icon className={isOpen ? 'size-[12px]' : 'size-[15px]'} aria-hidden="true" />
          </button>
        </Tooltip>
      </div>
    </div>
  );
};
