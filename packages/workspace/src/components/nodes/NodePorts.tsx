import { useNodeThumbnail } from '../../hooks/useNodeThumbnail';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowInputPort, FlowNodeData, FlowPortWire } from '../../services/nodeGraph/flowElements';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import type { NodeRecipe } from '../../services/nodeGraph/types';
import { CancelIcon, CrosshairIcon, LayerDownIcon, LayerUpIcon } from '../Icons';
import { MaskOverlay } from './MaskOverlay';
import { NodeKindIcon } from './NodeKindIcon';
import { NodeMenu, type NodeMenuItem } from './NodeMenu';
import { useNodeActions } from './NodeViewContext';

const getWireClassName = ({ isMissing, isUnused }: FlowPortWire): string => {
  if (isMissing) return 'border-red-400/70 bg-red-950/40';
  return isUnused ? 'border-dashed border-white/30 opacity-50' : 'border-transparent bg-[#252a33]';
};

type PortRowProps = { port: FlowInputPort; recipe?: NodeRecipe };

const PortWire = ({ port, recipe, wire, index }: PortRowProps & { wire: FlowPortWire; index: number }) => {
  const { t } = useLocale();
  const { edits, goToNode, removeWire } = useNodeActions();
  const url = useNodeThumbnail(wire.item);
  const isOrdered = port.wires.length > 1;
  const portName = t(port.labelKey);
  const detail = wire.isMissing ? t('nodes.wire.deleted') : wire.isUnused ? t('nodes.wire.unused') : wire.name;
  const items: NodeMenuItem[] = [
    ...(wire.isMissing ? [] : [{ id: 'source', label: t('nodes.wire.goToSource'), Icon: CrosshairIcon, onSelect: () => goToNode(wire.sourceId) }]),
    ...(isOrdered ? [
      { id: 'earlier', label: t('nodes.wire.earlier'), Icon: LayerUpIcon, disabled: index === 0, onSelect: () => edits.reorder(wire.edgeId, -1) },
      { id: 'later', label: t('nodes.wire.later'), Icon: LayerDownIcon, disabled: index === port.wires.length - 1, onSelect: () => edits.reorder(wire.edgeId, 1) },
    ] : []),
    { id: 'remove', label: t('nodes.wire.remove'), Icon: CancelIcon, isDanger: true, onSelect: () => removeWire(wire.edgeId) },
  ];
  return (
    <NodeMenu
      label={t('nodes.wire.options', { port: isOrdered ? `${portName} ${index + 1}` : portName, name: detail })}
      items={items}
      title={detail}
      className={`nodrag relative flex h-[18px] w-[26px] min-w-[10px] items-center justify-center overflow-hidden rounded-[3px] border transition-[filter] before:absolute before:-inset-y-[3px] before:inset-x-0 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-sky-300/70 ${getWireClassName(wire)}`}
    >
      {url
        ? <img src={url} alt="" draggable={false} className="h-full w-full object-cover" />
        : wire.sourceKind
          ? <NodeKindIcon kind={wire.sourceKind} className="size-[11px]" color={getPortColor(port.type)} />
          : <CancelIcon className="size-[8px] text-red-300" aria-hidden="true" />}
      {port.id === 'source' && wire.item && !wire.isUnused && <MaskOverlay recipe={recipe} item={wire.item} />}
    </NodeMenu>
  );
};

const InputRow = ({ port, recipe }: PortRowProps) => {
  const { t } = useLocale();
  const name = t(port.labelKey);
  const label = port.max > 1 && port.wires.length > 0 ? t('nodes.port.count', { port: name, count: port.wires.length, max: port.max }) : name;
  return (
    <div className="flex h-[23px] min-w-0 items-center gap-[6px]" data-port-row={port.id}>
      <span className={`shrink-0 truncate ${port.isParked ? 'text-gray-500 line-through decoration-gray-600' : 'text-[#b6bcc6]'}`} title={port.isParked ? t('nodes.wire.unused') : undefined}>{label}</span>
      {port.wires.length > 0 && (
        <div className="flex min-w-0 items-center gap-[3px]" data-testid="node-inputs">
          {port.wires.map((wire, index) => <PortWire key={wire.edgeId} port={port} recipe={recipe} wire={wire} index={index} />)}
        </div>
      )}
    </div>
  );
};

export const NodePorts = ({ view, inputs, outputType }: Pick<FlowNodeData, 'view' | 'inputs' | 'outputType'>) => {
  const { t } = useLocale();
  const recipe = view.kind === 'generate' ? view.node.recipe : undefined;
  return (
    <div className="flex shrink-0 justify-between gap-[12px] px-[13px] pb-[4px] pt-[6px] text-[12px] leading-[16px]" style={{ minHeight: 33 }}>
      <div className="min-w-0 flex-1">{inputs.map(port => <InputRow key={port.id} port={port} recipe={recipe} />)}</div>
      {outputType && <span className="h-[23px] shrink-0 leading-[23px] text-[#b6bcc6]">{t(`nodes.output.${outputType}`)}</span>}
    </div>
  );
};
