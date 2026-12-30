import type { CanvasImage } from '../../types';
import { getOutputType, getViewPorts } from './connections';
import type { GraphEdgeView, GraphNodeView, GraphView } from './deriveGraph';
import type { NodeInputPortId, NodePortType } from './types';

type ItemsById = ReadonlyMap<string, Pick<CanvasImage, 'mediaType'>>;
type Delivery = Pick<GraphEdgeView, 'from' | 'missing'>;

const EXTRA_INPUTS: ReadonlySet<NodeInputPortId> = new Set(['references', 'elements']);

export const isBypassed = ({ node }: GraphNodeView): boolean => node?.bypassed === true;

export const canBypass = ({ kind }: { kind: string }): boolean => kind !== 'media' && kind !== 'text';

export const areAllBypassed = (views: readonly GraphNodeView[]): boolean => {
  const steps = views.filter(canBypass);
  return steps.length > 0 && steps.every(isBypassed);
};

export const receivesPassedInput = ({ edges, runEdges }: Pick<GraphView, 'edges' | 'runEdges'>, nodeId: string): boolean => (
  runEdges !== edges && edges.some((edge, index) => edge.to.nodeId === nodeId && runEdges[index] !== edge)
);

export const passInputsThrough = (
  nodes: readonly GraphNodeView[], edges: readonly GraphEdgeView[], itemsById: ItemsById,
): readonly GraphEdgeView[] => {
  const bypassed = new Map(nodes.filter(isBypassed).map(node => [node.id, node]));
  if (bypassed.size === 0) return edges;
  const nodesById = new Map(nodes.map(node => [node.id, node]));

  const getDeliveredType = ({ from, missing }: GraphEdgeView): NodePortType | undefined => {
    if (missing) return undefined;
    const source = nodesById.get(from.nodeId);
    const itemType = from.itemId === undefined ? undefined : itemsById.get(from.itemId)?.mediaType;
    return itemType || (source ? getOutputType(source) : undefined);
  };

  const findPassedInput = (node: GraphNodeView): GraphEdgeView | undefined => {
    const type = getOutputType(node);
    const port = type === undefined ? undefined : getViewPorts(node).find(({ id, accepts }) => !EXTRA_INPUTS.has(id) && accepts.includes(type));
    if (!port) return undefined;
    return edges
      .filter(edge => edge.active && edge.to.nodeId === node.id && edge.to.port === port.id)
      .sort((left, right) => left.to.order - right.to.order)
      .find(edge => {
        const delivered = getDeliveredType(edge);
        return delivered === undefined || delivered === type;
      });
  };

  const follow = ({ from, missing }: GraphEdgeView, visited: ReadonlySet<string>): Delivery => {
    const source = bypassed.get(from.nodeId);
    if (!source) return { from, ...(missing ? { missing } : {}) };
    const input = visited.has(source.id) ? undefined : findPassedInput(source);
    return input ? follow(input, new Set([...visited, source.id])) : { from: { nodeId: from.nodeId }, missing: 'bypassed' };
  };

  return edges.map(edge => {
    if (!bypassed.has(edge.from.nodeId)) return edge;
    const { missing: _missing, ...wire } = edge;
    return { ...wire, ...follow(edge, new Set()) };
  });
};
