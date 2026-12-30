import type { NodeGraphEdits } from '../../../hooks/useNodeGraphEdits';
import { buildFlowIds } from '../../nodeGraph/flowIds';
import type { AgentNodeEdit, AgentNodeEditOutcome, AgentNodeProblem } from '../types';
import { findNodeView } from './describeNodes';
import { unknownGroup } from './groupEdits';

type BypassEdit = Extract<AgentNodeEdit, { action: 'bypass' | 'unbypass' }>;

export const commitBypass = (edits: NodeGraphEdits, { action, nodeIds = [], groupId }: BypassEdit): AgentNodeEditOutcome | AgentNodeProblem => {
  const reading = edits.read();
  const group = groupId === undefined ? undefined : reading.view.groups.find(({ id }) => id === groupId);
  if (groupId !== undefined && !group) return unknownGroup(reading, groupId);
  const unknownIds = nodeIds.filter(id => !findNodeView(reading, id));
  if (unknownIds.length > 0) return { ok: false, code: 'unknown_node', message: 'Some node ids are not in the node view. Nothing was changed.', details: { unknownIds } };
  const flowIds = buildFlowIds(reading.view);
  const chosen = group?.nodeIds ?? nodeIds.flatMap(id => findNodeView(reading, id)?.id ?? []);
  const { changedIds, skippedIds } = edits.bypass(chosen.map(flowIds.toFlowId), action === 'bypass');
  const { toFlowId } = buildFlowIds(edits.read().view);
  return { ok: true, nodeIds: changedIds.map(toFlowId), skippedIds: skippedIds.map(flowIds.toFlowId) };
};
