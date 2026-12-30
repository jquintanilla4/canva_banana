import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowEdge } from '../../services/nodeGraph/flowElements';
import { getLanePath } from '../../services/nodeGraph/wireRoutes';
import type { Point } from '../../types';
import { CancelIcon } from '../Icons';
import { useNodeActions } from './NodeViewContext';

const PIN_DISTANCE = 16;

const getPinPoint = (sourceX: number, sourceY: number, targetX: number, targetY: number): Point => {
  const distance = targetX - sourceX;
  const reach = distance >= 0 ? distance / 2 : 6.25 * Math.sqrt(-distance);
  const step = Math.min(0.35, PIN_DISTANCE / Math.max(1, 3 * reach));
  const rest = 1 - step;
  return {
    x: rest ** 3 * sourceX + 3 * rest ** 2 * step * (sourceX + reach) + 3 * rest * step ** 2 * (targetX - reach) + step ** 3 * targetX,
    y: (rest ** 3 + 3 * rest ** 2 * step) * sourceY + (3 * rest * step ** 2 + step ** 3) * targetY,
  };
};

const getOpacity = ({ dimmed, emphasized, unused }: NonNullable<FlowEdge['data']>, selected: boolean): number => {
  if (selected) return 1;
  if (dimmed) return 0.15;
  if (unused) return 0.35;
  return emphasized ? 1 : 0.85;
};

type WirePath = { path: string; middle: Point };

const getWirePath = ({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<FlowEdge>): WirePath => {
  const lanes = data?.lanes ?? [];
  if (lanes.length > 0) {
    const lane = lanes[Math.floor(lanes.length / 2)];
    return {
      path: getLanePath({ source: { x: sourceX, y: sourceY }, target: { x: targetX, y: targetY } }, lanes),
      middle: { x: (lane.fromX + lane.toX) / 2, y: lane.y },
    };
  }
  const [path, x, y] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return { path, middle: { x, y } };
};

const RemoveWireButton = ({ id, middle }: { id: string; middle: Point }) => {
  const { t } = useLocale();
  const { removeWire } = useNodeActions();
  return (
    <EdgeLabelRenderer>
      <button
        type="button"
        aria-label={t('nodes.wire.remove')}
        title={t('nodes.wire.remove')}
        onClick={() => removeWire(id)}
        className="nodrag nopan pointer-events-auto absolute z-[1000] flex size-[22px] items-center justify-center rounded-full border border-white/20 bg-gray-950 text-gray-200 shadow-lg transition-colors hover:border-red-400/60 hover:bg-red-950 hover:text-red-200 focus-visible:outline-2 focus-visible:outline-sky-300/70"
        style={{ transform: `translate(-50%, -50%) translate(${middle.x}px, ${middle.y}px)` }}
      >
        <CancelIcon className="size-[10px]" aria-hidden="true" />
      </button>
    </EdgeLabelRenderer>
  );
};

export const NodeWire = memo((props: EdgeProps<FlowEdge>) => {
  const { id, sourceX, sourceY, targetX, targetY, data, selected = false } = props;
  if (!data) return null;
  const pin = data.pinned ? getPinPoint(sourceX, sourceY, targetX, targetY) : null;
  const { path, middle } = getWirePath(props);
  return (
    <>
      <g
        className="transition-opacity duration-150 hover:opacity-100! motion-reduce:transition-none [&:hover>path:first-of-type]:[stroke-width:2.8] group-data-[lod=compact]/nodes:[&>path:first-of-type]:[stroke-width:3] group-data-[lod=far]/nodes:[&>path:first-of-type]:[stroke-width:5]"
        style={{ opacity: getOpacity(data, selected) }}
        data-wire-dimmed={data.dimmed || undefined}
        data-wire-unused={data.unused || undefined}
      >
        {data.note && <title>{data.note}</title>}
        <BaseEdge
          path={path}
          interactionWidth={16}
          style={{ stroke: data.color, strokeDasharray: data.unused ? '5 5' : undefined, ...(selected ? { strokeWidth: 3 } : {}) }}
          className="[stroke-width:2.2]"
        />
        {pin && <circle cx={pin.x} cy={pin.y} r={3} fill={data.color} className="group-data-[lod=far]/nodes:hidden" />}
      </g>
      {selected && <RemoveWireButton id={id} middle={middle} />}
    </>
  );
});
NodeWire.displayName = 'NodeWire';
