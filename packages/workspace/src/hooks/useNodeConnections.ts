import { useCallback, useMemo, useRef, useState } from 'react';
import type { Connection, FinalConnectionState, OnConnectStart } from '@xyflow/react';
import type { MessageKey, Translate } from '../../../localization/index.mjs';
import type { ConnectingWire } from '../components/nodes/NodeViewContext';
import { canConnect, findCompatiblePort, type ConnectionCheck, type ConnectionRefusal } from '../services/nodeGraph/connections';
import type { GraphView } from '../services/nodeGraph/deriveGraph';
import { getShortName, OUTPUT_HANDLE_ID, type FlowNode } from '../services/nodeGraph/flowElements';
import { buildFlowIds } from '../services/nodeGraph/flowIds';
import { describeRefusal } from '../services/nodeGraph/nodeMessages';
import type { NodeInputPortId } from '../services/nodeGraph/types';
import type { Point } from '../types';
import type { NodeGraphEdits, NodeLink } from './useNodeGraphEdits';

type WireEnds = { fromId: string; toId: string; port: NodeInputPortId };

type NodeConnectionsArgs = {
  edits: NodeGraphEdits;
  nodes: readonly FlowNode[];
  notify: (message: string) => void;
  announce: (message: string) => void;
  onDropOnPane: (link: NodeLink, point: Point) => void;
  t: Translate;
};

type DrawnWire = Pick<Connection, 'source' | 'target'> & { targetHandle?: string | null };

type NodeConnections = {
  connecting: ConnectingWire | null;
  isValidConnection: (connection: DrawnWire) => boolean;
  connectWire: (ends: WireEnds) => boolean;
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

export function useNodeConnections({ edits, nodes, notify, announce, onDropOnPane, t }: NodeConnectionsArgs): NodeConnections {
  const [connecting, setConnecting] = useState<ConnectingWire | null>(null);
  const hasConnected = useRef(false);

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

  const onConnectStart = useCallback<OnConnectStart>((_event, { nodeId, handleId, handleType }) => {
    hasConnected.current = false;
    const data = nodes.find(({ id }) => id === nodeId)?.data;
    if (!nodeId || !data) return;
    if (handleType === 'source') setConnecting({ side: 'output', nodeId, types: data.outputType ? [data.outputType] : [] });
    else setConnecting({ side: 'input', nodeId, types: data.inputs.find(({ id }) => id === handleId)?.accepts ?? [] });
  }, [nodes]);

  const onConnect = useCallback((connection: Connection) => {
    hasConnected.current = true;
    connectWire(toWireEnds(connection));
  }, [connectWire]);

  const onConnectEnd = useCallback((event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    setConnecting(null);
    if (hasConnected.current || !state.fromHandle) return;
    const { nodeId, id: handleId, type } = state.fromHandle;
    const isFromOutput = type === 'source';
    const port = handleId as NodeInputPortId;
    if (state.toHandle && state.toHandle.type !== type) {
      const other = state.toHandle;
      connectWire(isFromOutput
        ? { fromId: nodeId, toId: other.nodeId, port: other.id as NodeInputPortId }
        : { fromId: other.nodeId, toId: nodeId, port });
      return;
    }
    const point = readPoint(event);
    const droppedOnId = getFlowNodeIdAt(point);
    if (!droppedOnId) {
      onDropOnPane(isFromOutput ? { from: { nodeId } } : { to: { nodeId, port } }, point);
    } else if (isFromOutput) {
      connectToBody(nodeId, droppedOnId);
    } else if (droppedOnId !== nodeId) {
      connectWire({ fromId: droppedOnId, toId: nodeId, port });
    }
  }, [connectToBody, connectWire, onDropOnPane]);

  const isValidConnection = useCallback((connection: DrawnWire) => (
    checkWire(edits.read().view, toWireEnds(connection)).ok
  ), [edits]);

  return useMemo(() => ({
    connecting, isValidConnection, connectWire, describeProblem, onConnectStart, onConnect, onConnectEnd,
  }), [connectWire, connecting, describeProblem, isValidConnection, onConnect, onConnectEnd, onConnectStart]);
}
