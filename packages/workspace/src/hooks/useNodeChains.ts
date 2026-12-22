import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import { keepChainSteps, listBypassed, planChain, runsFreeInputsFirst, type ChainScope } from '../services/nodeGraph/chainPlan';
import { buildChainReview, type ChainReview, type ChainReviewStep } from '../services/nodeGraph/chainReview';
import { buildFlowIds } from '../services/nodeGraph/flowIds';
import type { NodeEditors } from '../services/nodeGraph/nodeEditors';
import type { NodeGraphEdits } from './useNodeGraphEdits';
import { useNodeChainRunner, type ChainRequest, type NodeChainRunner } from './useNodeChainRunner';
import type { FindRunProblem, NodeRunner } from './useNodeRunner';
import type { NodeModels } from './useNodeModels';

type ChainPreparation =
  | { status: 'ready'; review: ChainReview }
  | { status: 'locked'; message: string }
  | { status: 'busy' };

export type NodeChains = NodeChainRunner & { prepare: (scope: ChainScope, t?: Translate, locale?: string) => ChainPreparation; hasFreeInputsToRun: (nodeId: string) => boolean };

type NodeChainsArgs = {
  edits: NodeGraphEdits;
  editors: NodeEditors;
  models: NodeModels;
  runner: NodeRunner;
  findProblem: FindRunProblem;
  blockedReason?: string;
  documentVersion: number;
  t: Translate;
  locale: string;
};

export const toChainRequest = ({ version, steps }: { version: number; steps: ReadonlyArray<Pick<ChainReviewStep, 'nodeId' | 'needs' | 'signature'>> }): ChainRequest => ({
  version, steps: steps.map(({ nodeId, needs, signature }) => ({ nodeId, needs, signature })),
});

export const dropReviewSteps = (steps: readonly ChainReviewStep[], droppedIds: ReadonlySet<string>): ChainReviewStep[] => keepChainSteps(steps, droppedIds);

export function useNodeChains(args: NodeChainsArgs): NodeChains {
  const { edits, editors, runner, documentVersion } = args;
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const chainRunner = useNodeChainRunner({ edits, editors, runner, documentVersion, chatGPTAccountId: args.models.writing.accountId });
  return useMemo<NodeChains>(() => ({
    ...chainRunner,
    hasFreeInputsToRun: nodeId => {
      editors.flush();
      return runsFreeInputsFirst(edits.read(), edits.resolve(nodeId) ?? nodeId);
    },
    prepare: (scope, t = latest.current.t, locale = latest.current.locale) => {
      const { blockedReason, findProblem, models } = latest.current;
      if (blockedReason) return { status: 'locked', message: blockedReason };
      editors.flush();
      const reading = edits.read();
      const ids = buildFlowIds(reading.view);
      const resolved: ChainScope = scope.kind === 'upstream' || scope.kind === 'freeUpstream' ? { ...scope, nodeId: ids.toNodeId(scope.nodeId) ?? scope.nodeId } : scope;
      const plan = planChain(
        { ...reading, chatGPTAccountId: models.writing.accountId }, resolved,
        (pending, node) => editors.getError(ids.toFlowId(node.id)) ?? findProblem(pending, node), models.writing.problem,
      );
      if (chainRunner.isRunning() || plan.steps.some(({ nodeId }) => runner.store.isBusy(ids.toFlowId(nodeId)))) return { status: 'busy' };
      const context = { reading, ids, runs: runner.store.getSnapshot(), mapModels: models.mapModels, getWritingModelName: models.writing.label, scrub: (text: string) => models.scrub(text), tokenHubSeedanceEnabled: models.tokenHubSeedanceEnabled, locale, t };
      return { status: 'ready', review: buildChainReview(context, plan, listBypassed(reading.view, resolved, plan)) };
    },
  }), [chainRunner, editors, edits, runner]);
}
