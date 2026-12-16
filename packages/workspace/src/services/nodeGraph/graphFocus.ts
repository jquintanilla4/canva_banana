import type { GraphEdgeView, GraphNodeView } from './deriveGraph';

export const getUpstreamNodeIds = (edges: readonly GraphEdgeView[], startId: string): ReadonlySet<string> => {
  const sourcesByTarget = new Map<string, string[]>();
  edges.forEach(({ from, to, missing }) => {
    if (missing) return;
    const sources = sourcesByTarget.get(to.nodeId) ?? [];
    sources.push(from.nodeId);
    sourcesByTarget.set(to.nodeId, sources);
  });
  const reached = new Set([startId]);
  for (const nodeId of reached) sourcesByTarget.get(nodeId)?.forEach(source => reached.add(source));
  return reached;
};

export const orderSourcesFirst = (edges: readonly GraphEdgeView[], startId: string): string[] => {
  const waiting = new Set(getUpstreamNodeIds(edges, startId));
  const inputs = edges.filter(({ from, to, missing }) => !missing && waiting.has(from.nodeId) && waiting.has(to.nodeId));
  const ordered: string[] = [];
  while (waiting.size > 0) {
    const blocked = new Set(inputs.filter(({ from }) => waiting.has(from.nodeId)).map(({ to }) => to.nodeId));
    const free = [...waiting].filter(nodeId => !blocked.has(nodeId));
    (free.length > 0 ? free : [...waiting]).forEach(nodeId => {
      ordered.push(nodeId);
      waiting.delete(nodeId);
    });
  }
  return ordered;
};

export const getNodeItemIds = (view: GraphNodeView): string[] => {
  if (view.kind === 'media') return view.itemId === null ? [] : [view.itemId];
  return view.kind === 'generate' || view.kind === 'imageTool' ? view.results.flatMap(run => run.itemIds) : [];
};

const getLastUse = (view: GraphNodeView): number => (
  'results' in view ? view.results.reduce((latest, { at }) => Math.max(latest, at), view.node.createdAt ?? 0) : -1
);

export const getNewestWorkflow = (nodes: readonly GraphNodeView[], edges: readonly GraphEdgeView[]): { anchorId: string; nodeIds: ReadonlySet<string> } | null => {
  const [firstNode, ...others] = nodes;
  if (!firstNode) return null;
  const newest = others.reduce((latest, node) => (getLastUse(node) >= getLastUse(latest) ? node : latest), firstNode);
  const linked = new Map<string, string[]>();
  edges.filter(({ missing }) => !missing).forEach(({ from, to }) => {
    linked.set(from.nodeId, [...(linked.get(from.nodeId) ?? []), to.nodeId]);
    linked.set(to.nodeId, [...(linked.get(to.nodeId) ?? []), from.nodeId]);
  });
  const reached = new Set([newest.id]);
  for (const nodeId of reached) linked.get(nodeId)?.forEach(other => reached.add(other));
  return { anchorId: newest.id, nodeIds: reached };
};
