import { cleanGroups, listGroups } from '../services/nodeGraph/groups';
import type { NodeGraphState } from '../services/nodeGraph/types';

export type NodeGraphDraft = { graph: NodeGraphState; baseline: NodeGraphState };

type Entries<Value> = ReadonlyMap<string, Value>;

const mergeEntries = <Value>(
  baseline: Entries<Value>,
  staged: Entries<Value>,
  latest: Entries<Value>,
  mergeValue: (baseline: Value, staged: Value, latest: Value) => Value = (_baseline, value) => value,
): Map<string, Value> => {
  const merged = new Map(latest);
  for (const key of baseline.keys()) {
    if (!staged.has(key)) merged.delete(key);
  }
  for (const [key, stagedValue] of staged) {
    const baselineValue = baseline.get(key);
    if (stagedValue === baselineValue) continue;
    const latestValue = latest.get(key);
    merged.set(key, baselineValue !== undefined && latestValue !== undefined
      ? mergeValue(baselineValue, stagedValue, latestValue)
      : stagedValue);
  }
  return merged;
};

const mergeFields = <Item extends object>(baseline: Item, staged: Item, latest: Item): Item => {
  const fields = (item: Item): Entries<unknown> => new Map(Object.entries(item));
  return Object.fromEntries(mergeEntries(fields(baseline), fields(staged), fields(latest))) as Item;
};

const mergeById = <Item extends { id: string }>(baseline: readonly Item[], staged: readonly Item[], latest: readonly Item[]): Item[] => {
  const byId = (items: readonly Item[]): Entries<Item> => new Map(items.map(item => [item.id, item]));
  return [...mergeEntries(byId(baseline), byId(staged), byId(latest), mergeFields).values()];
};

const mergeRecord = <Value>(
  baseline: Record<string, Value>,
  staged: Record<string, Value>,
  latest: Record<string, Value>,
): Record<string, Value> => Object.fromEntries(
  mergeEntries(new Map(Object.entries(baseline)), new Map(Object.entries(staged)), new Map(Object.entries(latest))),
);

const mergeGraphs = (baseline: NodeGraphState, staged: NodeGraphState, latest: NodeGraphState): NodeGraphState => {
  const nodes = mergeById(baseline.nodes, staged.nodes, latest.nodes);
  const nodeIds = new Set(nodes.map(node => node.id));
  const runs = mergeRecord(baseline.runs, staged.runs, latest.runs);
  const folded = mergeRecord(baseline.folded ?? {}, staged.folded ?? {}, latest.folded ?? {});
  const mediaNames = mergeRecord(baseline.mediaNames ?? {}, staged.mediaNames ?? {}, latest.mediaNames ?? {});
  const groups = cleanGroups(mergeById(listGroups(baseline), listGroups(staged), listGroups(latest)), nodeIds);
  return {
    version: 1,
    nodes,
    edges: mergeById(baseline.edges, staged.edges, latest.edges).filter(edge => nodeIds.has(edge.to.nodeId)),
    positions: mergeRecord(baseline.positions, staged.positions, latest.positions),
    runs: Object.fromEntries(Object.entries(runs).filter(([nodeId]) => nodeIds.has(nodeId))),
    ...(Object.keys(folded).length > 0 ? { folded } : {}),
    ...(Object.keys(mediaNames).length > 0 ? { mediaNames } : {}),
    ...(groups.length > 0 ? { groups } : {}),
  };
};

export const rebaseNodeGraphDraft = (draft: NodeGraphDraft, latest: NodeGraphState): NodeGraphDraft => (
  draft.baseline === latest ? draft : { graph: mergeGraphs(draft.baseline, draft.graph, latest), baseline: latest }
);
