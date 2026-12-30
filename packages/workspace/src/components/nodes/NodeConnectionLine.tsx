import { getBezierPath, type ConnectionLineComponentProps } from '@xyflow/react';
import type { FlowNode } from '../../services/nodeGraph/flowElements';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import type { NodeInputPortId } from '../../services/nodeGraph/types';
import { useConnectingWire } from './NodeViewContext';

const REFUSED_COLOR = '#f87171';

type DescribeProblem = (ends: { fromId: string; toId: string; port: NodeInputPortId }) => string | null;

type HandleRef = { id?: string | null; nodeId: string; type: 'source' | 'target' };

const getProblem = (from: HandleRef, to: HandleRef | null, describe: DescribeProblem): string | null => {
  if (!to || to.type === from.type) return null;
  const [source, target] = from.type === 'source' ? [from, to] : [to, from];
  return describe({ fromId: source.nodeId, toId: target.nodeId, port: target.id as NodeInputPortId });
};

export const createConnectionLine = (describe: DescribeProblem) => {
  const NodeConnectionLine = ({ fromX, fromY, toX, toY, fromPosition, toPosition, fromHandle, toHandle }: ConnectionLineComponentProps<FlowNode>) => {
    const connecting = useConnectingWire();
    const problem = getProblem(fromHandle as HandleRef, toHandle as HandleRef | null, describe);
    const [path] = getBezierPath({ sourceX: fromX, sourceY: fromY, targetX: toX, targetY: toY, sourcePosition: fromPosition, targetPosition: toPosition });
    const color = problem ? REFUSED_COLOR : getPortColor(connecting?.types[0] ?? 'image');
    return (
      <g data-connection-refused={problem ? true : undefined}>
        <path d={path} fill="none" stroke={color} strokeWidth={2.2} strokeDasharray={problem ? '5 5' : undefined} />
        <circle cx={toX} cy={toY} r={4} fill={color} />
        {problem && (
          <foreignObject x={toX + 14} y={toY - 34} width={280} height={60} style={{ overflow: 'visible' }}>
            <span className="inline-block rounded-[7px] border border-red-400/40 bg-gray-950 px-[9px] py-[5px] text-[12px] leading-[16px] text-red-200 shadow-xl shadow-black/50">{problem}</span>
          </foreignObject>
        )}
      </g>
    );
  };
  return NodeConnectionLine;
};
