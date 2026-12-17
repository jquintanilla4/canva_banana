import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import { Handle, Position } from '@xyflow/react';
import { useLocale } from '../../localization/LocaleProvider';
import { OUTPUT_HANDLE_ID, type FlowInputPort } from '../../services/nodeGraph/flowElements';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import type { NodePortType } from '../../services/nodeGraph/types';
import { useConnectingWire, useNodeActions, useNodeLod, type ConnectingWire } from './NodeViewContext';

const HANDLE_CLASS_NAME = 'size-[12px]! min-w-0! min-h-0! rounded-full! border-0! transition-opacity duration-150 before:absolute before:-inset-[6px] before:rounded-full before:content-[""] hover:brightness-125 focus-visible:outline-2! focus-visible:outline-offset-4 focus-visible:outline-sky-300! motion-reduce:transition-none group-data-[lod=far]/nodes:opacity-0 group-data-[lod=far]/nodes:pointer-events-none';

const pressWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) event.currentTarget.click();
};

const useButtonProps = (isEnabled = true) => {
  const isReachable = useNodeLod() === 'full' && isEnabled;
  return { role: 'button', tabIndex: isReachable ? 0 : -1, 'aria-disabled': !isEnabled || undefined, 'aria-haspopup': 'menu', onKeyDown: pressWithKeyboard } as const;
};

type PortEmphasis = 'ready' | 'dimmed' | 'shown';

const getEmphasis = (connecting: ConnectingWire | null, nodeId: string, side: ConnectingWire['side'], types: readonly NodePortType[]): PortEmphasis => {
  if (!connecting) return 'shown';
  if (connecting.nodeId === nodeId) return connecting.side === side ? 'shown' : 'dimmed';
  return connecting.side !== side && types.some(type => connecting.types.includes(type)) ? 'ready' : 'dimmed';
};

const getHandleStyle = (top: number, color: string, isWired: boolean, emphasis: PortEmphasis): CSSProperties => {
  const outline = emphasis === 'ready' ? `, 0 0 0 6px color-mix(in srgb, ${color} 35%, transparent)` : '';
  return {
    top,
    opacity: emphasis === 'dimmed' ? 0.25 : 1,
    backgroundColor: isWired ? color : '#15181e',
    boxShadow: `0 0 0 2px #000${isWired ? '' : `, inset 0 0 0 2px ${color}`}${outline}`,
  };
};

export const InputPort = ({ nodeId, port }: { nodeId: string; port: FlowInputPort }) => {
  const { t } = useLocale();
  const { addFromPort } = useNodeActions();
  const isWired = port.wires.length > 0;
  const emphasis = getEmphasis(useConnectingWire(), nodeId, 'input', port.accepts);
  const name = t(port.labelKey);
  const buttonProps = useButtonProps(!port.isParked);
  const openAddMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (!port.isParked) addFromPort({ nodeId, port: port.id }, event.currentTarget);
  };
  return (
    <Handle
      {...buttonProps}
      id={port.id}
      type="target"
      position={Position.Left}
      isConnectableStart={!port.isParked}
      isConnectableEnd={!port.isParked}
      onClick={openAddMenu}
      data-port={port.id}
      data-port-emphasis={emphasis}
      aria-label={isWired
        ? t('nodes.a11y.inputConnected', { port: name, sources: port.wires.map(wire => wire.name).join(', ') })
        : t('nodes.a11y.inputEmpty', { port: name })}
      className={HANDLE_CLASS_NAME}
      style={getHandleStyle(port.center, port.isParked ? '#6b7280' : getPortColor(port.type), isWired, emphasis)}
    />
  );
};

export const OutputPort = ({ nodeId, type, center, isWired }: { nodeId: string; type: NodePortType; center: number; isWired: boolean }) => {
  const { t } = useLocale();
  const { addFromPort } = useNodeActions();
  const emphasis = getEmphasis(useConnectingWire(), nodeId, 'output', [type]);
  const buttonProps = useButtonProps();
  return (
    <Handle
      {...buttonProps}
      id={OUTPUT_HANDLE_ID}
      type="source"
      position={Position.Right}
      onClick={event => {
        event.stopPropagation();
        addFromPort({ nodeId }, event.currentTarget);
      }}
      data-port={OUTPUT_HANDLE_ID}
      data-port-emphasis={emphasis}
      aria-label={t('nodes.a11y.output')}
      className={HANDLE_CLASS_NAME}
      style={getHandleStyle(center, getPortColor(type), isWired, emphasis)}
    />
  );
};
