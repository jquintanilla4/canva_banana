import type { CSSProperties, ReactNode } from 'react';
import { isBypassed } from '../../services/nodeGraph/bypass';
import type { FlowNodeData } from '../../services/nodeGraph/flowElements';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import { FavoriteBadge } from './FavoriteBadge';
import { NodeDetailsOverlay, useNodeDetails } from './NodeDetails';
import { NodeFolded } from './NodeFolded';
import { NodeHeader, keepKeysInBody } from './NodeHeader';
import type { NodeMenuItem } from './NodeMenu';
import { InputPort, OutputPort } from './NodePort';
import { NodePorts } from './NodePorts';
import { NodeThumbnail } from './NodeThumbnail';
import { useIsEditingNode, useNodeLod } from './NodeViewContext';

type NodeShellProps = {
  id: string;
  data: FlowNodeData;
  selected: boolean;
  meta?: ReactNode;
  summary?: string;
  menuItems: readonly NodeMenuItem[];
  children?: ReactNode;
};

const getRing = ({ canvasSelected, run }: FlowNodeData, selected: boolean, isEditing: boolean): string => {
  if (isEditing) return '0 0 0 2px #67e8f9, 0 0 0 6px rgb(103 232 249 / 0.25)';
  if (selected) return '0 0 0 2px #67e8f9';
  if (run?.status === 'failed') return '0 0 0 1px rgb(248 113 113 / 0.75)';
  return canvasSelected ? '0 0 0 2px rgb(96 165 250 / 0.75)' : '0 0 0 1px var(--node-border, #343a44)';
};

const getFarStyle = ({ canvasSelected, run, outputType, pickedItem }: FlowNodeData, selected: boolean): CSSProperties => {
  const color = getPortColor(outputType ?? 'text');
  const border = selected ? '#cffafe' : run?.status === 'failed' ? '#f87171' : canvasSelected ? '#60a5fa' : color;
  return { borderColor: border, backgroundColor: `color-mix(in srgb, ${color} ${pickedItem ? 10 : 34}%, transparent)`, opacity: selected ? 1 : 0.75 };
};

const RunningBar = ({ color }: { color: string }) => (
  <div className="absolute inset-x-0 top-[31px] z-10 h-[3px] overflow-hidden bg-[#262b34] group-data-[lod=compact]/nodes:top-0 group-data-[lod=compact]/nodes:h-[7px] group-data-[lod=far]/nodes:top-0 group-data-[lod=far]/nodes:h-[14px]" aria-hidden="true">
    <div className="node-running-bar h-full w-1/3 rounded-full" style={{ backgroundColor: color }} />
  </div>
);

export const NodeShell = ({ id, data, selected, meta, summary, menuItems, children }: NodeShellProps) => {
  const lod = useNodeLod();
  const isEditing = useIsEditingNode(id);
  const details = useNodeDetails(data);
  const { dimmed, inputs, outputType, hasOutputWire, outputCenter, isOpen, run, pickedItem, kindLabel } = data;
  const isOff = isBypassed(data.view);
  return (
    <div
      className={`group/node relative h-full w-full transition-opacity duration-150 hover:[--node-border:#566073] motion-reduce:transition-none ${dimmed ? 'opacity-[0.28]' : ''}`}
      data-node-dimmed={dimmed || undefined}
      data-node-bypassed={isOff || undefined}
      data-node-open={isOpen || undefined}
      data-selected={selected || undefined}
      data-run-status={run?.status}
      data-editing={isEditing || undefined}
    >
      <div
        className="relative flex h-full w-full flex-col overflow-hidden rounded-[9px] bg-[#15181e] text-gray-100"
        style={{ boxShadow: `${getRing(data, selected, isEditing)}${lod === 'far' ? '' : ', 0 8px 24px rgb(0 0 0 / 0.6)'}` }}
      >
        {lod !== 'far' && <NodeHeader id={id} data={data} meta={meta} menuItems={menuItems} />}
        {run?.status === 'running' && <RunningBar color={getPortColor(outputType ?? 'text')} />}
        {lod === 'full' && isOpen && (
          <div className="nopan flex min-h-0 flex-1 cursor-default flex-col" onKeyDown={keepKeysInBody} data-node-body="true">
            <NodePorts view={data.view} inputs={inputs} outputType={outputType} />
            {children}
          </div>
        )}
        {lod === 'full' && !isOpen && <NodeFolded item={pickedItem} kind={kindLabel} text={summary} details={details} />}
        {(lod === 'compact' || (lod === 'far' && pickedItem)) && <NodeThumbnail item={pickedItem} kind={kindLabel} />}
        {lod === 'compact' && pickedItem?.isFavorite && <span className="pointer-events-none absolute left-[14px] top-[14px]"><FavoriteBadge size="compact" /></span>}
        {lod === 'compact' && details && <NodeDetailsOverlay details={details} size="compact" />}
        {lod === 'far' && <div className="pointer-events-none absolute inset-0 rounded-[9px] border-[6px]" style={getFarStyle(data, selected)} />}
        {isOff && <div className="pointer-events-none absolute inset-0 z-10 bg-[#0c0e12]/65" aria-hidden="true" />}
      </div>
      {isOff && <div className="pointer-events-none absolute inset-0 rounded-[9px] border-2 border-dashed border-gray-300/70 group-data-[lod=compact]/nodes:border-4 group-data-[lod=far]/nodes:border-[8px]" aria-hidden="true" />}
      {inputs.map(port => <InputPort key={port.id} nodeId={id} port={port} />)}
      {outputType && <OutputPort nodeId={id} type={outputType} center={outputCenter} isWired={hasOutputWire} />}
    </div>
  );
};
