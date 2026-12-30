import { useMemo } from 'react';
import type { NodeGraphModel } from '../../hooks/useNodeGraph';
import { useLocale } from '../../localization/LocaleProvider';
import { canConnect, getViewPorts } from '../../services/nodeGraph/connections';
import { getShortName, type FlowNode } from '../../services/nodeGraph/flowElements';
import { getPortColor } from '../../services/nodeGraph/nodePresentation';
import type { NodeInputPortId } from '../../services/nodeGraph/types';
import { NodeMenuList, type NodeMenuItem } from './NodeMenu';

type WireMenuProps = { graph: NodeGraphModel; nodeId: string; anchor: HTMLElement; onClose: (restoreFocus: boolean) => void };

const getDistance = (from: FlowNode, to: FlowNode): number => Math.hypot(to.position.x - from.position.x, to.position.y - from.position.y);

export const NodeConnectMenu = ({ graph, nodeId, anchor, onClose, onConnect }: WireMenuProps & { onConnect: (toId: string, port: NodeInputPortId) => void }) => {
  const { t } = useLocale();
  const items = useMemo((): NodeMenuItem[] => {
    const { view, ids, nodes } = graph;
    const source = nodes.find(({ id }) => id === nodeId);
    const sourceId = ids.toNodeId(nodeId);
    if (!view || !source || !sourceId) return [];
    const others = nodes.filter(node => node !== source).sort((left, right) => getDistance(source, left) - getDistance(source, right));
    return others.flatMap(node => getViewPorts(node.data.view).flatMap((port): NodeMenuItem[] => {
      if (!canConnect(view, { nodeId: sourceId }, { nodeId: ids.toNodeId(node.id) ?? node.id, port: port.id }).ok) return [];
      return [{
        id: `${node.id}:${port.id}`,
        label: t('nodes.wire.options', { port: getShortName(node.data, t), name: t(port.labelKey) }),
        onSelect: () => onConnect(node.id, port.id),
      }];
    }));
  }, [graph, nodeId, onConnect, t]);
  return <NodeMenuList anchor={anchor} label={t('nodes.connect.title')} items={items} emptyText={t('nodes.connect.none')} showsTitle onClose={onClose} />;
};

export const NodeDisconnectMenu = ({ graph, nodeId, anchor, onClose, onDisconnect }: WireMenuProps & { onDisconnect: (edgeId: string) => void }) => {
  const { t } = useLocale();
  const nodesById = new Map(graph.nodes.map(node => [node.id, node]));
  const nameOf = (id: string): string => {
    const data = nodesById.get(id)?.data;
    return data ? getShortName(data, t) : '';
  };
  const incoming = (nodesById.get(nodeId)?.data.inputs ?? []).flatMap(port => port.wires.map((wire): NodeMenuItem => ({
    id: wire.edgeId, label: t('nodes.wire.options', { port: t(port.labelKey), name: wire.name }), iconColor: getPortColor(port.type), onSelect: () => onDisconnect(wire.edgeId),
  })));
  const outgoing = graph.edges.filter(edge => edge.source === nodeId).map((edge): NodeMenuItem => ({
    id: edge.id,
    label: t('nodes.wire.options', { port: nameOf(edge.target), name: t(`nodes.port.${edge.targetHandle as NodeInputPortId}`) }),
    onSelect: () => onDisconnect(edge.id),
  }));
  return <NodeMenuList anchor={anchor} label={t('nodes.disconnect.title')} items={[...incoming, ...outgoing]} emptyText={t('nodes.disconnect.none')} showsTitle onClose={onClose} />;
};
