import { Type } from 'typebox';
import type { ResultCard } from '../transcriptTypes';
import type { AgentNodeProblem, CanvasAgentHost } from '../types';
import { AgentToolError } from './defineTool';

export const literals = <T extends string>(values: readonly T[], description?: string) => Type.Unsafe<T>(Type.Union(values.map(value => Type.Literal(value)), { ...(description ? { description } : {}) }));

const seenProjects = new WeakMap<CanvasAgentHost, number>();

export const readGraph = (host: CanvasAgentHost) => {
  const graph = host.getNodeGraph();
  seenProjects.set(host, graph.documentVersion);
  return graph;
};

export const assertSameProject = (host: CanvasAgentHost) => {
  const { documentVersion } = host.getNodeGraph();
  const seen = seenProjects.get(host);
  if (seen === undefined) seenProjects.set(host, documentVersion);
  else if (seen !== documentVersion) {
    throw new AgentToolError('project_changed', 'Another project was opened since you last read the nodes, so nothing was changed. Call node_graph again, then retry if the request still makes sense.');
  }
};

export const toError = ({ code, message, details }: AgentNodeProblem) => new AgentToolError(code, message, details);

export const nodesCard = (editId: string | null, itemCount: number): { card?: ResultCard } => (
  editId ? { card: { kind: 'canvasEdit', action: 'nodes', itemCount, editId } } : {}
);

export const CLOSED_VIEW_NOTE = 'The node view is closed, so the user cannot see this yet. Offer to open it with app_chrome set_view_mode.';
