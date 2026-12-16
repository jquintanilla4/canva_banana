import type { NodeRunWork } from './recipe';

export const MAX_PARALLEL_STEPS = 4;

type ScheduledStep = { nodeId: string; needs: readonly string[] };
export type RunLane = 'background' | 'google' | 'jimeng';

export const getRunLane = ({ inputs, backgroundItemId }: Pick<NodeRunWork, 'inputs' | 'backgroundItemId'>): RunLane | undefined => {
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
