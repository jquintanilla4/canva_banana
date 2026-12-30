import type { RunnableNodeView } from './deriveGraph';

export type StepCost = 'free' | 'paid';

export const getStepCost = ({ kind }: RunnableNodeView): StepCost => (kind === 'mediaTool' ? 'free' : 'paid');
