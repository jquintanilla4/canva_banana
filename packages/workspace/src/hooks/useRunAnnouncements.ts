import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import { renderUiMessage } from '../localization/uiMessage';
import { describeChainEnding, type ChainState } from '../services/nodeGraph/chainState';
import { getShortName, type FlowNode } from '../services/nodeGraph/flowElements';
import type { NodeRunState, NodeRunStates } from '../services/nodeGraph/runStore';

type RunAnnouncementArgs = {
  runs: NodeRunStates;
  chainState: ChainState | null;
  nodes: readonly FlowNode[];
  scrub: (text: string) => string;
  announce: (text: string) => void;
  t: Translate;
};

const describeChange = (node: FlowNode, was: NodeRunState | undefined, now: NodeRunState | undefined, { scrub, t }: Pick<RunAnnouncementArgs, 'scrub' | 't'>): string | undefined => {
  const name = getShortName(node.data, t);
  const isWriting = node.data.view.kind === 'aiText';
  if (now?.status === 'running') return t('nodes.run.started', { name });
  if (now?.status === 'done') return isWriting ? t('nodes.write.finished', { name }) : t('nodes.run.finished', { name, count: now.resultCount });
  if (now?.status === 'failed') return t('nodes.run.failed', { name, message: scrub(renderUiMessage(now.message, t)) });
  return was?.status === 'running' && isWriting ? t('nodes.write.cancelled', { name }) : undefined;
};

const isChainStep = (run: NodeRunState | undefined): boolean => run?.status === 'waiting' || (run?.status === 'running' && run.isChained === true);

export function useRunAnnouncements(args: RunAnnouncementArgs): void {
  const { runs, chainState } = args;
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });

  const heardRuns = useRef(runs);
  useEffect(() => {
    const before = heardRuns.current;
    heardRuns.current = runs;
    if (before === runs) return;
    const { nodes, announce } = latest.current;
    const messages = nodes.flatMap(node => {
      const { id } = node;
      const [was, now] = [before.get(id), runs.get(id)];
      if (was === now || isChainStep(was) || isChainStep(now)) return [];
      return describeChange(node, was, now, latest.current) ?? [];
    });
    if (messages.length > 0) announce(messages.join(' '));
  }, [runs]);

  const heardChain = useRef(chainState);
  useEffect(() => {
    const before = heardChain.current;
    heardChain.current = chainState;
    const [wasRunning, isRunning] = [before, chainState].map(state => state !== null && !state.ending);
    if (!chainState || wasRunning === isRunning) return;
    const { announce, scrub, t } = latest.current;
    announce(isRunning ? t('nodes.chain.started', { count: chainState.steps.length }) : describeChainEnding(chainState, scrub, t));
  }, [chainState]);
}
