import type { NodeGraphEdits, NodeGraphReading } from '../../../hooks/useNodeGraphEdits';
import type { Translate } from '../../../../../localization/index.mjs';
import { buildFlowIds } from '../../nodeGraph/flowIds';
import type { NodeGroup, NodeGroupColor } from '../../nodeGraph/types';
import type { AgentGroupColor, AgentNodeEdit, AgentNodeEditOutcome, AgentNodeGroup, AgentNodeProblem } from '../types';
import { findNodeView } from './describeNodes';

type EditOf<Action extends AgentNodeEdit['action']> = Extract<AgentNodeEdit, { action: Action }>;

const COLOR_NAMES: Record<NodeGroupColor, AgentGroupColor> = { image: 'blue', video: 'purple', audio: 'amber', text: 'gray' };
const COLORS: Record<AgentGroupColor, NodeGroupColor> = { blue: 'image', purple: 'video', amber: 'audio', gray: 'text' };

export const describeGroups = ({ view }: NodeGraphReading): AgentNodeGroup[] => {
  const { toFlowId } = buildFlowIds(view);
  return view.groups.map(({ id, title, color, nodeIds }) => ({ id, title, color: COLOR_NAMES[color], nodeIds: nodeIds.map(toFlowId) }));
};

export const unknownGroup = ({ view }: NodeGraphReading, groupId: string): AgentNodeProblem => ({
  ok: false, code: 'unknown_group', message: 'That group id is not in the node view. Nothing was changed.',
  details: { groupId, groups: view.groups.map(({ id, title }) => ({ id, title })) },
});

const describeResult = (reading: NodeGraphReading, { id, nodeIds }: Pick<NodeGroup, 'id' | 'nodeIds'>): AgentNodeEditOutcome => ({
  ok: true, groupId: id, nodeIds: nodeIds.map(buildFlowIds(reading.view).toFlowId),
});

export const commitGroup = (edits: NodeGraphEdits, { nodeIds, title, color }: EditOf<'group'>, t: Translate): AgentNodeEditOutcome | AgentNodeProblem => {
  const reading = edits.read();
  const unknownIds = nodeIds.filter(id => !findNodeView(reading, id));
  if (unknownIds.length > 0) return { ok: false, code: 'unknown_node', message: 'Some node ids are not in the node view. Nothing was changed.', details: { unknownIds } };
  const members = [...new Set(nodeIds.flatMap(id => findNodeView(reading, id)?.id ?? []))];
  const name = title?.trim() || t('nodes.group.defaultName', { number: reading.view.groups.length + 1 });
  const id = edits.group(members, { title: name, color: COLORS[color ?? 'blue'] });
  return id === null ? { ok: false, code: 'missing_node_ids', message: 'group needs at least one node.' } : describeResult(reading, { id, nodeIds: members });
};

export const commitGroupUpdate = (edits: NodeGraphEdits, { groupId, title, color }: EditOf<'update_group'>): AgentNodeEditOutcome | AgentNodeProblem => {
  const reading = edits.read();
  const group = reading.view.groups.find(({ id }) => id === groupId);
  if (!group) return unknownGroup(reading, groupId);
  edits.updateGroup(groupId, { title, color: color ? COLORS[color] : undefined });
  return describeResult(reading, group);
};

export const commitUngroup = (edits: NodeGraphEdits, { groupId }: EditOf<'ungroup'>): AgentNodeEditOutcome | AgentNodeProblem => {
  const reading = edits.read();
  const group = reading.view.groups.find(({ id }) => id === groupId);
  if (!group) return unknownGroup(reading, groupId);
  edits.ungroup(groupId);
  return describeResult(reading, group);
};
