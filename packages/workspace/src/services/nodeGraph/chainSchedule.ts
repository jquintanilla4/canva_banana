import type { MessageKey } from '../../../../localization/index.mjs';
import type { NodeRunWork } from './recipe';

export const MAX_PARALLEL_STEPS = 4;

type ScheduledStep = { nodeId: string; needs: readonly string[] };
export type RunLane = 'background' | 'google' | 'jimeng' | 'local';

export const getRunLane = ({ inputs, backgroundItemId, toolRun }: Pick<NodeRunWork, 'inputs' | 'backgroundItemId' | 'toolRun'>): RunLane | undefined => {
  if (toolRun) return 'local';
  if (backgroundItemId !== undefined) return 'background';
  return inputs?.provider === 'google' || inputs?.provider === 'jimeng' ? inputs.provider : undefined;
};

export const listDependents = (steps: readonly ScheduledStep[], nodeId: string): string[] => {
  const reached = new Set([nodeId]);
  steps.forEach(step => {
    if (step.needs.some(id => reached.has(id))) reached.add(step.nodeId);
  });
  reached.delete(nodeId);
  return [...reached];
};

export const hasParallelSteps = (steps: readonly ScheduledStep[]): boolean => (
  steps.some(({ needs }, index) => index > 0 && !needs.includes(steps[index - 1].nodeId))
);

export const getChainNote = (freeSteps: readonly boolean[], canRunTogether: boolean): MessageKey => {
  if (freeSteps.length > 0 && freeSteps.every(Boolean)) return 'nodes.chain.onlyFree';
  if (freeSteps.some(Boolean)) return canRunTogether ? 'nodes.chain.mixedParallel' : 'nodes.chain.mixed';
  return canRunTogether ? 'nodes.chain.paidParallel' : 'nodes.chain.paid';
};
