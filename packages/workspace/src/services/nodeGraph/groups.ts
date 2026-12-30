import type { CanvasRect, Point } from '../../types';
import { isDerivedNodeId } from './nodeIds';
import type { NodeGraphState, NodeGroup, NodeGroupColor } from './types';

export const MAX_GROUP_TITLE_CHARS = 80;
export const GROUP_COLORS: readonly NodeGroupColor[] = ['image', 'video', 'audio', 'text'];
export const GROUP_MARGIN = { side: 24, top: 58, bottom: 24 } as const;

export type GroupChanges = { title?: string; color?: NodeGroupColor };

type GraphWithGroups = Pick<NodeGraphState, 'groups'>;
type SizedBox = Point & { width: number; height: number };

const NO_GROUPS: readonly NodeGroup[] = [];

export const listGroups = ({ groups }: GraphWithGroups): readonly NodeGroup[] => groups ?? NO_GROUPS;

export const cleanGroups = (groups: readonly NodeGroup[], storedIds: ReadonlySet<string>): NodeGroup[] => {
  const taken = new Set<string>();
  return groups.flatMap(group => {
    const nodeIds = group.nodeIds.filter(nodeId => {
      if (taken.has(nodeId) || (!storedIds.has(nodeId) && !isDerivedNodeId(nodeId))) return false;
      taken.add(nodeId);
      return true;
    });
    return nodeIds.length > 0 ? [{ ...group, nodeIds }] : [];
  });
};

const withGroups = (graph: NodeGraphState, groups: readonly NodeGroup[]): NodeGraphState => {
  const { groups: _groups, ...rest } = graph;
  const kept = groups.filter(({ nodeIds }) => nodeIds.length > 0);
  return kept.length > 0 ? { ...rest, groups: kept } : rest;
};

const changeMembers = (graph: NodeGraphState, change: (nodeIds: string[]) => string[]): NodeGraphState => (
  graph.groups ? withGroups(graph, graph.groups.map(group => ({ ...group, nodeIds: change(group.nodeIds) }))) : graph
);

export const dropGroupMembers = (graph: NodeGraphState, nodeIds: ReadonlySet<string>): NodeGraphState => (
  listGroups(graph).some(group => group.nodeIds.some(nodeId => nodeIds.has(nodeId)))
    ? changeMembers(graph, members => members.filter(nodeId => !nodeIds.has(nodeId))) : graph
);

export const replaceGroupMember = (graph: NodeGraphState, oldId: string, newId: string): NodeGraphState => {
  const groups = listGroups(graph);
  if (!groups.some(({ nodeIds }) => nodeIds.includes(oldId))) return graph;
  if (groups.some(({ nodeIds }) => nodeIds.includes(newId))) return dropGroupMembers(graph, new Set([oldId]));
  return changeMembers(graph, members => members.map(nodeId => (nodeId === oldId ? newId : nodeId)));
};

export const addToGroupOf = (graph: NodeGraphState, memberId: string, newId: string): NodeGraphState => (
  changeMembers(graph, members => (members.includes(memberId) ? [...members, newId] : members))
);

export const createGroup = (graph: NodeGraphState, group: NodeGroup): NodeGraphState => {
  const nodeIds = [...new Set(group.nodeIds)];
  if (nodeIds.length === 0) return graph;
  const others = dropGroupMembers(graph, new Set(nodeIds));
  return withGroups(others, [...listGroups(others), { ...group, nodeIds }]);
};

export const updateGroup = (graph: NodeGraphState, groupId: string, { title, color }: GroupChanges): NodeGraphState => {
  const group = listGroups(graph).find(({ id }) => id === groupId);
  if (!group) return graph;
  const next = { ...group, title: title?.trim().slice(0, MAX_GROUP_TITLE_CHARS) || group.title, color: color ?? group.color };
  return next.title === group.title && next.color === group.color
    ? graph : withGroups(graph, listGroups(graph).map(candidate => (candidate === group ? next : candidate)));
};

export const removeGroup = (graph: NodeGraphState, groupId: string): NodeGraphState => (
  listGroups(graph).some(({ id }) => id === groupId) ? withGroups(graph, listGroups(graph).filter(({ id }) => id !== groupId)) : graph
);

export const listLiveGroups = (graph: GraphWithGroups, nodeIds: ReadonlySet<string>): NodeGroup[] => (
  listGroups(graph).flatMap(group => {
    const live = group.nodeIds.filter(nodeId => nodeIds.has(nodeId));
    return live.length > 0 ? [{ ...group, nodeIds: live }] : [];
  })
);

export const getGroupFrame = (boxes: readonly SizedBox[]): CanvasRect | null => {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map(({ x }) => x)) - GROUP_MARGIN.side;
  const top = Math.min(...boxes.map(({ y }) => y)) - GROUP_MARGIN.top;
  const right = Math.max(...boxes.map(({ x, width }) => x + width)) + GROUP_MARGIN.side;
  const bottom = Math.max(...boxes.map(({ y, height }) => y + height)) + GROUP_MARGIN.bottom;
  return { x: left, y: top, width: right - left, height: bottom - top };
};
