import { describeWorkflowProblem, type NodeTemplates, type WorkflowChange, type WorkflowProblem } from '../../../hooks/useNodeTemplates';
import { englishMessage } from '../../../localization/uiMessage';
import type { Point } from '../../../types';
import type { GraphView } from '../../nodeGraph/deriveGraph';
import type { WorkflowTemplate } from '../../nodeGraph/templates';
import type { AgentNodeEdit, AgentNodeProblem, AgentWorkflow, AgentWorkflowResult, AgentWorkflows, PreparedNodeEdit } from '../types';
import type { NodeEditTools } from './prepareNodeEdit';

const ROOM_BELOW = 400;
const UNREADABLE: AgentNodeProblem = { ok: false, code: 'workflows_unreadable', message: 'The saved workflows could not be read, so nothing was changed. Tell the user to try again or restart the app.' };

const toProblem = (reason: WorkflowProblem, details?: Record<string, unknown>): AgentNodeProblem => ({
  ok: false, code: reason, message: describeWorkflowProblem(reason, englishMessage), ...(details ? { details } : {}),
});

const describeKind = (node: WorkflowTemplate['nodes'][number]): string => {
  if (node.kind === 'media') return 'emptySlot';
  if (node.kind === 'imageTool') return node.tool;
  if (node.kind === 'mediaTool') return node.settings.tool;
  return node.kind === 'generate' ? node.recipe.modelMode : node.kind;
};

const countKinds = (template: WorkflowTemplate): Record<string, number> => {
  const counts = new Map<string, number>();
  template.nodes.map(describeKind).forEach(kind => counts.set(kind, (counts.get(kind) ?? 0) + 1));
  return Object.fromEntries(counts);
};

const loadTemplates = async (templates: NodeTemplates): Promise<readonly WorkflowTemplate[] | null> => {
  const { status, templates: saved } = await templates.refresh();
  return status === 'ready' ? saved : null;
};

const unknownWorkflow = (templates: NodeTemplates, saved: readonly WorkflowTemplate[], workflowId: string): AgentNodeProblem => ({
  ok: false, code: 'unknown_workflow', message: 'That workflow id is not in My workflows. Nothing was changed. Use one of the ids in saved.',
  details: { workflowId, saved: saved.slice(0, 20).map(template => ({ id: template.id, name: templates.getShownName(template) })) },
});

const getCenterBelow = ({ nodes, positions, sizes }: GraphView): Point => {
  if (nodes.length === 0) return { x: 0, y: 0 };
  const boxes = nodes.map(({ id }) => ({ ...positions[id], ...sizes[id] }));
  return { x: Math.min(...boxes.map(({ x }) => x)) + ROOM_BELOW, y: Math.max(...boxes.map(({ y, height }) => y + height)) + ROOM_BELOW };
};

export const prepareWorkflowInsert = async (
  { templates, edits, getViewCenter }: NodeEditTools, { workflowId }: Extract<AgentNodeEdit, { action: 'insert_workflow' }>,
): Promise<PreparedNodeEdit> => {
  const saved = await loadTemplates(templates);
  if (!saved) return UNREADABLE;
  if (!saved.some(({ id }) => id === workflowId)) return unknownWorkflow(templates, saved, workflowId);
  return {
    ok: true,
    commit: () => {
      const inserted = templates.insert(workflowId, getViewCenter() ?? getCenterBelow(edits.read().view));
      return inserted.ok === false ? toProblem(inserted.reason) : { ok: true, nodeIds: inserted.nodeIds, unavailableIds: inserted.unavailableIds };
    },
  };
};

export const createAgentWorkflows = (templates: NodeTemplates, scrub: (text: string) => string): AgentWorkflows => {
  const describe = (template: WorkflowTemplate): AgentWorkflow => ({
    id: template.id, name: templates.getShownName(template), nodeCount: template.nodes.length, nodes: countKinds(template), groups: template.groups.map(({ title }) => scrub(title)),
  });

  const toResult = (change: WorkflowChange): AgentWorkflowResult => (change.ok === false ? toProblem(change.reason) : { ok: true, workflow: describe(change.template) });

  const withSaved = async <Result>(workflowId: string, change: () => Promise<Result>): Promise<Result | AgentNodeProblem> => {
    const saved = await loadTemplates(templates);
    if (!saved) return UNREADABLE;
    return saved.some(({ id }) => id === workflowId) ? change() : unknownWorkflow(templates, saved, workflowId);
  };

  return {
    list: async () => {
      const saved = await loadTemplates(templates);
      if (!saved) return UNREADABLE;
      const { setAsideFile } = templates.store.get();
      return { ok: true, workflows: saved.map(describe), ...(setAsideFile ? { setAsideFile } : {}) };
    },
    save: async (nodeIds, name) => (
      await loadTemplates(templates) ? toResult(await templates.save(nodeIds, name ?? templates.suggestName())) : UNREADABLE
    ),
    rename: (workflowId, name) => withSaved(workflowId, async () => toResult(await templates.rename(workflowId, name))),
    remove: workflowId => withSaved(workflowId, async () => toResult(await templates.remove(workflowId))),
    exportFile: workflowId => withSaved(workflowId, async () => {
      const fileName = templates.exportFile(workflowId);
      return fileName === null ? toProblem('not_found') : { ok: true as const, fileName };
    }),
  };
};
