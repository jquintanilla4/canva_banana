import type { Translate } from '../../../../localization/index.mjs';
import { renderUiMessage, type UiMessage } from '../../localization/uiMessage';
import type { ToolResultPlace } from './toolResults';

type ChainStepStatus = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';
export type ChainStepState = { nodeId: string; status: ChainStepStatus; itemIds: string[]; message?: UiMessage; place?: ToolResultPlace };
export type ChainEnding = 'finished' | 'failed' | 'stopped' | 'inputs_changed' | 'aborted';
export type ChainOutcome = { status: ChainEnding; steps: ChainStepState[] };
export type ChainState = { steps: ChainStepState[]; isStopping: boolean; ending?: ChainEnding };

type ChainTotals = { done: number; failed: number; skipped: number; running: number };

const countChainSteps = (steps: readonly ChainStepState[]): ChainTotals => {
  const count = (status: ChainStepStatus) => steps.filter(step => step.status === status).length;
  return { done: count('done'), failed: count('failed'), skipped: count('skipped'), running: count('running') };
};

export const describeChainProgress = ({ isStopping, steps }: ChainState, t: Translate): string => {
  const { done, failed, skipped, running } = countChainSteps(steps);
  return [
    isStopping ? t('nodes.chain.stopping', { running }) : t('nodes.chain.progress', { done, total: steps.length, running }),
    ...(failed > 0 ? [t('nodes.chain.failed', { count: failed })] : []),
    ...(skipped > 0 ? [t('nodes.chain.skipped', { count: skipped })] : []),
  ].join(' · ');
};

export const describeChainEnding = ({ ending, steps }: ChainState, scrub: (text: string) => string, t: Translate): string => {
  const { done, failed, skipped } = countChainSteps(steps);
  const counts = [
    t('nodes.chain.done', { count: done }),
    ...(failed > 0 ? [t('nodes.chain.failed', { count: failed })] : []),
    ...(skipped > 0 ? [t('nodes.chain.skipped', { count: skipped })] : []),
  ].join(' · ');
  if (ending === 'finished') return counts;
  const failure = steps.find(({ status }) => status === 'failed')?.message;
  const reason = ending === 'failed' ? failure && scrub(renderUiMessage(failure, t)) : ending && t(`nodes.chain.ended.${ending}`);
  return reason ? `${reason.replace(/[.。]$/, '')}. ${counts}` : counts;
};
