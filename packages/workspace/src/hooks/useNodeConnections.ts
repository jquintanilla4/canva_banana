import { useCallback, useMemo, useRef, useState } from 'react';
import type { Connection, FinalConnectionState, OnConnectStart } from '@xyflow/react';
import type { MessageKey, Translate } from '../../../localization/index.mjs';
import type { ConnectingWire } from '../components/nodes/NodeViewContext';
import { canConnect, findCompatiblePort, type ConnectionCheck, type ConnectionRefusal } from '../services/nodeGraph/connections';
import type { GraphView } from '../services/nodeGraph/deriveGraph';
import { getShortName, OUTPUT_HANDLE_ID, type FlowNode } from '../services/nodeGraph/flowElements';
import { buildFlowIds } from '../services/nodeGraph/flowIds';
import { describeRefusal, listNames } from '../services/nodeGraph/nodeMessages';
import type { NodeInputPortId } from '../services/nodeGraph/types';
import type { Point } from '../types';
import type { LinkedSources, NodeGraphEdits, NodeLink } from './useNodeGraphEdits';

type WireEnds = { fromId: string; toId: string; port: NodeInputPortId };

type OpenWireEnds = Omit<WireEnds, 'port'> & { port?: NodeInputPortId };

type NodeConnectionsArgs = {
  edits: NodeGraphEdits;
  nodes: readonly FlowNode[];
  selectedIds: readonly string[];
  notify: (message: string) => void;
  announce: (message: string) => void;
  onDropOnPane: (link: NodeLink, point: Point) => void;
  t: Translate;
};

type DrawnWire = Pick<Connection, 'source' | 'target'> & { targetHandle?: string | null };

type NodeConnections = {
  connecting: ConnectingWire | null;
  isValidConnection: (connection: DrawnWire) => boolean;
  connectFrom: (ends: OpenWireEnds) => void;
  reportLinks: (linked: LinkedSources, target: string) => boolean;
  describeProblem: (ends: WireEnds) => string | null;
  onConnectStart: OnConnectStart;
  onConnect: (connection: Connection) => void;
  onConnectEnd: (event: MouseEvent | TouchEvent, state: FinalConnectionState) => void;
};

const readPoint = (event: MouseEvent | TouchEvent): Point => {
  const { clientX, clientY } = 'changedTouches' in event ? event.changedTouches[0] : event;
  return { x: clientX, y: clientY };
};

const getFlowNodeIdAt = ({ x, y }: Point): string | undefined => (
  document.elementFromPoint?.(x, y)?.closest('.react-flow__node')?.getAttribute('data-id') ?? undefined
);

const toWireEnds = ({ source, target, targetHandle }: DrawnWire): WireEnds => (
  { fromId: source, toId: target, port: targetHandle as NodeInputPortId }
);

const checkWire = (view: GraphView, { fromId, toId, port }: WireEnds): ConnectionCheck => {
  const { toNodeId } = buildFlowIds(view);
  return canConnect(view, { nodeId: toNodeId(fromId) ?? fromId }, { nodeId: toNodeId(toId) ?? toId, port });
};

export function useNodeConnections({ edits, nodes, selectedIds, notify, announce, onDropOnPane, t }: NodeConnectionsArgs): NodeConnections {
  const [connecting, setConnecting] = useState<ConnectingWire | null>(null);
  const hasConnected = useRef(false);
  const isFromInput = useRef(false);

  const nameOf = useCallback((flowId: string): string => {
    const data = nodes.find(({ id }) => id === flowId)?.data;
    return data ? getShortName(data, t) : '';
  }, [nodes, t]);

  const describeProblem = useCallback((ends: WireEnds): string | null => {
    const check = checkWire(edits.read().view, ends);
    return check.ok === false ? describeRefusal(check, t) : null;
  }, [edits, t]);

  const connectWire = useCallback((ends: WireEnds): boolean => {
    const result = edits.connect({ nodeId: ends.fromId }, { nodeId: ends.toId, port: ends.port });
    if (result.ok === false) {
      notify(describeRefusal(result, t));
      return false;
    }
    const portKey: MessageKey = `nodes.port.${ends.port}`;
    announce(t('nodes.wire.added', { source: nameOf(ends.fromId), target: nameOf(ends.toId), port: t(portKey) }));
    return true;
  }, [announce, edits, nameOf, notify, t]);

  const connectToBody = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    const { view } = edits.read();
    const { toNodeId } = buildFlowIds(view);
    const port = findCompatiblePort(view, { nodeId: toNodeId(fromId) ?? fromId }, toNodeId(toId) ?? toId);
    if (port) {
      connectWire({ fromId, toId, port: port.id });
      return;
    }
    const target = view.nodes.find(({ id }) => id === toNodeId(toId));
    const refusal = target && 'ports' in target
      ? target.ports.map(({ id }) => checkWire(view, { fromId, toId, port: id })).find((check): check is ConnectionRefusal => check.ok === false && check.reason !== 'type_mismatch')
      : undefined;
    notify(describeRefusal(refusal ?? { ok: false, reason: 'unknown_port' }, t));
  }, [connectWire, edits, notify, t]);

  const listSources = useCallback((fromId: string, toId?: string): string[] => {
    if (!selectedIds.includes(fromId)) return [fromId];
    const giving = new Set(nodes.filter(({ data }) => data.outputType !== undefined).map(({ id }) => id));
    return [fromId, ...selectedIds.filter(id => id !== fromId && id !== toId && giving.has(id))];
  }, [nodes, selectedIds]);

  const reportLinks = useCallback(({ connected, skipped }: LinkedSources, target: string): boolean => {
    const { toFlowId } = buildFlowIds(edits.read().view);
    const namesOf = (links: LinkedSources[keyof LinkedSources]) => listNames(links.map(({ source }) => nameOf(toFlowId(source.nodeId))), t);
    const leftOut = skipped.filter(({ refusal }) => refusal.reason !== 'already_connected');
    const [first = connected.length === 0 ? skipped[0] : undefined] = leftOut;
    if (first) {
      notify(t('nodes.wire.leftOut', { names: namesOf(leftOut.length > 0 ? leftOut : skipped), reason: describeRefusal(first.refusal, t) }));
    } else if (connected.length > 0) announce(t('nodes.wire.connected', { target, names: namesOf(connected) }));
    return first !== undefined || connected.length > 0;
  }, [announce, edits, nameOf, notify, t]);

  const connectFrom = useCallback(({ fromId, toId, port }: OpenWireEnds) => {
    const sources = listSources(fromId, toId);
    if (sources.length > 1 && fromId !== toId) reportLinks(edits.connectAll(sources.map(nodeId => ({ nodeId })), { nodeId: toId, port }), nameOf(toId));
    else if (port) connectWire({ fromId, toId, port });
    else connectToBody(fromId, toId);
  }, [connectToBody, connectWire, edits, listSources, nameOf, reportLinks]);

  const onConnectStart = useCallback<OnConnectStart>((_event, { nodeId, handleId, handleType }) => {
    hasConnected.current = false;
    isFromInput.current = handleType === 'target';
    const data = nodes.find(({ id }) => id === nodeId)?.data;
    if (!nodeId || !data) return;
    if (handleType === 'source') setConnecting({ side: 'output', nodeId, types: data.outputType ? [data.outputType] : [] });
    else setConnecting({ side: 'input', nodeId, types: data.inputs.find(({ id }) => id === handleId)?.accepts ?? [] });
  }, [nodes]);

  const onConnect = useCallback((connection: Connection) => {
    hasConnected.current = true;
    if (isFromInput.current) connectWire(toWireEnds(connection));
    else connectFrom(toWireEnds(connection));
  }, [connectFrom, connectWire]);

  const onConnectEnd = useCallback((event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    setConnecting(null);
    if (hasConnected.current || !state.fromHandle) return;
    const { nodeId, id: handleId, type } = state.fromHandle;
    const isFromOutput = type === 'source';
    const port = handleId as NodeInputPortId;
    if (state.toHandle && state.toHandle.type !== type) {
      const other = state.toHandle;
      if (isFromOutput) connectFrom({ fromId: nodeId, toId: other.nodeId, port: other.id as NodeInputPortId });
      else connectWire({ fromId: other.nodeId, toId: nodeId, port });
      return;
    }
    const point = readPoint(event);
    const droppedOnId = getFlowNodeIdAt(point);
    if (!droppedOnId) {
      const [, ...others] = listSources(nodeId).map(id => ({ nodeId: id }));
      onDropOnPane(isFromOutput ? { from: { nodeId }, ...(others.length > 0 ? { others } : {}) } : { to: { nodeId, port } }, point);
    } else if (isFromOutput) {
      connectFrom({ fromId: nodeId, toId: droppedOnId });
    } else if (droppedOnId !== nodeId) {
      connectWire({ fromId: droppedOnId, toId: nodeId, port });
    }
  }, [connectFrom, connectWire, listSources, onDropOnPane]);

  const isValidConnection = useCallback((connection: DrawnWire) => (
    checkWire(edits.read().view, toWireEnds(connection)).ok
  ), [edits]);

  return useMemo(() => ({
    connecting, isValidConnection, connectFrom, reportLinks, describeProblem, onConnectStart, onConnect, onConnectEnd,
  }), [connectFrom, connecting, describeProblem, isValidConnection, onConnect, onConnectEnd, onConnectStart, reportLinks]);
}
