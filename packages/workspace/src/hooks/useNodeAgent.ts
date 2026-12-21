import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { Translate } from '../../../localization/index.mjs';
import type { NodeSettingsScratchHandle } from '../components/nodes/NodeSettingsScratch';
import { englishMessage } from '../localization/uiMessage';
import { describeSettingsForDisplay, scrubDetails } from '../services/canvasAgent/exposedSettings';
import { describeNode, describeNodeModel, findNodeProblem, findNodeView, getControlsContext, summarizeNode } from '../services/canvasAgent/nodes/describeNodes';
import { isBypassed } from '../services/nodeGraph/bypass';
import { prepareNodeEdit } from '../services/canvasAgent/nodes/prepareNodeEdit';
import { describeGroups } from '../services/canvasAgent/nodes/groupEdits';
import { createAgentWorkflows } from '../services/canvasAgent/nodes/workflowEdits';
import type { AgentChainScope, AgentNodeChain, AgentNodeRun, AgentNodes } from '../services/canvasAgent/types';
import type { ApprovalDetail } from '../services/canvasAgent/transcriptTypes';
import type { CanvasMarks } from '../services/nodeGraph/canvasMarks';
import { getRegions, listDrawings } from '../services/nodeGraph/drawings';
import { getNodeOutput, isProducingView, isRunnableView, type GraphNodeView } from '../services/nodeGraph/deriveGraph';
import { buildFlowIds } from '../services/nodeGraph/flowIds';
import { orderSourcesFirst } from '../services/nodeGraph/graphFocus';
import { listNodeChips } from '../services/nodeGraph/nodeChips';
import { buildNodeModelControls } from '../services/nodeGraph/nodeControls';
import type { ChainScope } from '../services/nodeGraph/chainPlan';
import { findNoteNodeId, getNotePlace } from '../services/nodeGraph/notePins';
import { getNodeKindLabel, getNodeTitle } from '../services/nodeGraph/nodePresentation';
import type { NodeEditors } from '../services/nodeGraph/nodeEditors';
import { describeRunFailure } from '../services/nodeGraph/nodeMessages';
import { getStepCost } from '../services/nodeGraph/runCost';
import type { NodeRecipe } from '../services/nodeGraph/types';
import type { Point } from '../types';
import { buildCameraSelectionSummary } from '../utils/cameraSettings';
import type { AutoDownloads } from './useAutoDownloads';
import { describeStemSeparationCost, describeStemSettingDetails } from '../services/stemSeparationConfig';
import { getMediaDurationSeconds } from './useItemTranscription';
import { describeTranscription } from './useCanvasAgentHost';
import { toChainRequest, type NodeChains } from './useNodeChains';
import type { NodeGraphEdits } from './useNodeGraphEdits';
import type { NodeModels } from './useNodeModels';
import type { NodeRunner } from './useNodeRunner';
import type { NodeTemplates } from './useNodeTemplates';

type NodeAgentArgs = {
  edits: NodeGraphEdits;
  runner: NodeRunner;
  chains: NodeChains;
  autoDownloads: AutoDownloads;
  editors: NodeEditors;
  models: NodeModels;
  scratchRef: RefObject<NodeSettingsScratchHandle | null>;
  getCanvasMarks: () => CanvasMarks;
  templates: NodeTemplates;
  getViewCenter: () => Point | null;
  show: (nodeIds: readonly string[]) => void;
  t: Translate;
  locale: string;
};

const describeName = (node: GraphNodeView, t: Translate): ApprovalDetail[] => {
  const title = getNodeTitle(node);
  return title ? [{ key: t('nodes.name.label'), value: title }] : [];
};

const describeTexts = ({ options }: NodeRecipe, t: Translate): ApprovalDetail[] => [
  ...(options.negativePrompt?.trim() ? [{ key: t('agent.approval.negativePrompt'), value: options.negativePrompt.trim() }] : []),
  ...(options.klingV3MultiPromptEnabled && options.klingV3MultiPrompt?.trim() ? [{ key: t('agent.approval.secondShot'), value: options.klingV3MultiPrompt.trim() }] : []),
];

const describeUsedMarks = (recipe: NodeRecipe, t: Translate): ApprovalDetail[] => {
  const used = new Map(listDrawings(recipe).filter(({ isUsed }) => isUsed).map(({ kind, count }) => [kind, count]));
  const camera = listNodeChips(recipe).find(({ kind, count, isUsed }) => kind === 'camera' && isUsed && count > 0);
  const selection = recipe.extras?.cameraSettings;
  return [
    ...(used.has('strokes') ? [{ key: t('agent.approval.annotations'), value: String(used.get('strokes')) }] : []),
    ...(used.has('regions') ? [{ key: t('boundingBoxes.tool'), value: getRegions(recipe).map(({ label }) => `@${label}`).join(', ') }] : []),
    ...(camera && selection ? [{ key: t('nodes.chip.camera'), value: buildCameraSelectionSummary(selection) }] : []),
  ];
};

export function useNodeAgent(args: NodeAgentArgs): AgentNodes {
  const latest = useRef(args);
  useLayoutEffect(() => { latest.current = args; });
  const show = useCallback((nodeIds: readonly string[]) => latest.current.show(nodeIds), []);

  return useMemo<AgentNodes>(() => {
    const readContext = () => {
      const { autoDownloads, edits, editors, models, runner, t } = latest.current;
      editors.flush();
      return { reading: edits.read(), models, runs: runner.store.getSnapshot(), autoDownloads, t };
    };

    const describeLastRun = (nodeId: string) => {
      const { runner, t } = latest.current;
      return runner.store.getSnapshot().get(nodeId)?.status === 'interrupted' ? [{ key: t('nodes.run.last'), value: t('nodes.run.lastCutOff') }] : [];
    };

    const prepareRun = (id: string): AgentNodeRun => {
      const { models, runner, t, locale } = latest.current;
      const { reading } = readContext();
      const node = findNodeView(reading, id);
      if (!node) return { ok: false, code: 'unknown_node', message: 'That node id is not in the node view. Call node_graph list to get current ids.' };
      const checked = runner.check(node.id);
      if (checked.status === 'already_running') return { ok: false, code: 'already_running', message: 'This node is already running. Nothing was started.' };
      if (checked.status === 'blocked') {
        const { failure, message } = checked;
        const known = !failure && isProducingView(node) ? findNodeProblem(reading, node, models) : undefined;
        return {
          ok: false, code: 'not_ready', message: models.names.scrub(failure ? describeRunFailure(failure, englishMessage) : known ?? message),
          ...(failure ? { details: { reason: failure.code, ...('port' in failure ? { port: failure.port } : {}) } } : {}),
        };
      }
      if (node.kind === 'aiText' && checked.textRequest) {
        const { instruction, text, modelId } = checked.textRequest;
        return {
          ok: true, nodeId: checked.nodeId, modelLabel: models.getWritingModelName(modelId), mode: 'text', prompt: instruction, inputIds: checked.inputItemIds,
          details: [...describeName(node, t), ...describeLastRun(checked.nodeId), ...(text ? [{ key: t('nodes.port.text'), value: text }] : [])], signature: checked.signature, resultIds: [`${node.node.drafts.length}`],
        };
      }
      if (checked.transcription) {
        const { itemId, language } = checked.transcription;
        return {
          ok: true, nodeId: checked.nodeId, modelLabel: t(getNodeKindLabel(node)), mode: 'text', prompt: '', inputIds: checked.inputItemIds,
          details: [...describeName(node, t), ...describeLastRun(checked.nodeId), ...describeTranscription(reading.images, itemId, language, t)], signature: checked.signature, resultIds: [],
        };
      }
      if (checked.stemSeparation && isProducingView(node)) {
        const { sourceId, settings, prompt } = checked.stemSeparation;
        const source = reading.images.find(item => item.id === sourceId);
        const duration = source && getMediaDurationSeconds(source);
        const settingDetails = describeStemSettingDetails(settings, t);
        return {
          ok: true,
          nodeId: checked.nodeId,
          modelLabel: describeNodeModel(node, reading.images, models)?.label ?? t(getNodeKindLabel(node)),
          mode: 'audio',
          prompt,
          inputIds: checked.inputItemIds,
          details: [
            ...describeName(node, t),
            ...describeLastRun(checked.nodeId),
            ...settingDetails,
            { key: t('agent.approval.price'), value: describeStemSeparationCost(settings, duration, t) },
          ],
          signature: checked.signature,
          resultIds: node.results.flatMap(({ itemIds }) => itemIds),
        };
      }
      const problem = isProducingView(node) ? findNodeProblem(reading, node, models) : undefined;
      if (problem || !isProducingView(node)) return { ok: false, code: 'not_ready', message: problem ?? 'This node cannot run.' };
      const { recipe } = node.node;
      const controls = recipe ? buildNodeModelControls(getControlsContext(reading, node.id, recipe, models)) : [];
      return {
        ok: true,
        nodeId: checked.nodeId,
        modelLabel: describeNodeModel(node, reading.images, models)?.label ?? t(getNodeKindLabel(node)),
        mode: getNodeOutput(node),
        ...(getStepCost(node) === 'free' ? { free: true as const } : {}),
        prompt: checked.inputs?.prompt ?? '',
        inputIds: checked.inputItemIds,
        details: [...describeName(node, t), ...describeLastRun(checked.nodeId), ...scrubDetails(models.names, [...describeSettingsForDisplay(controls, t, locale), ...(recipe ? describeTexts(recipe, t) : []), ...(recipe && node.kind === 'generate' ? describeUsedMarks(recipe, t) : [])])],
        signature: checked.signature,
        resultIds: node.results.flatMap(({ itemIds }) => itemIds),
      };
    };

    const prepareChain = (scope: AgentChainScope): AgentNodeChain => {
      const { chains, models } = latest.current;
      const { reading } = readContext();
      const requestedIds = scope.kind === 'upstream' || scope.kind === 'freeUpstream' ? [scope.nodeId] : scope.kind === 'nodes' ? scope.nodeIds : [];
      if (requestedIds.some(nodeId => !findNodeView(reading, nodeId))) {
        return { ok: false, code: 'unknown_node', message: 'That node id is not in the node view. Call node_graph list to get current ids.' };
      }
      const idle = requestedIds.find(nodeId => {
        const node = findNodeView(reading, nodeId);
        return node && !isRunnableView(node);
      });
      if (idle !== undefined) return { ok: false, code: 'not_ready', message: `Node ${idle} does not run by itself, so nothing was run. Pass only image, video, aiText and tool nodes.` };
      if (scope.kind === 'upstream' && reading.view.nodes.some(node => isBypassed(node) && node.id === findNodeView(reading, scope.nodeId)?.id)) {
        return { ok: false, code: 'not_ready', message: englishMessage('nodes.blocked.bypassed'), details: { reason: 'bypassed' } };
      }
      if (scope.kind === 'group' && !reading.view.groups.some(({ id }) => id === scope.groupId)) {
        return { ok: false, code: 'unknown_group', message: 'That group id is not in the node view. Call node_graph list to get current groups.' };
      }
      const toNodeId = (nodeId: string) => findNodeView(reading, nodeId)?.id ?? nodeId;
      const target: ChainScope = scope.kind === 'upstream' || scope.kind === 'freeUpstream' ? { kind: scope.kind, nodeId: toNodeId(scope.nodeId) }
        : scope.kind === 'nodes' ? { kind: 'nodes', nodeIds: scope.nodeIds.map(toNodeId) } : scope;
      const prepared = chains.prepare(target);
      const english = chains.prepare(target, englishMessage, 'en');
      if (prepared.status === 'busy' || english.status === 'busy') return { ok: false, code: 'already_running', message: 'Some of these nodes are already running. Nothing was started.' };
      if (prepared.status === 'locked') return { ok: false, code: 'not_ready', message: prepared.message };
      const { review } = prepared;
      const { names } = models;
      const reasons = english.status === 'ready' ? english.review.blocked.map(({ reason }) => reason) : [];
      return {
        ok: true,
        documentVersion: review.version,
        steps: review.steps.map(({ nodeId, needs, signature, name, modelName, details, prompt, inputs, output, wasInterrupted, cost }) => ({
          nodeId, needs, signature, name, ...(modelName ? { modelLabel: names.scrub(modelName) } : {}), details: [...(wasInterrupted ? [latest.current.t('nodes.run.lastCutOff')] : []), ...details], prompt, mode: output,
          inputIds: inputs.flatMap(({ item }) => item?.id ?? []), fromSteps: inputs.flatMap(({ fromStep }) => fromStep ?? []),
          ...(cost === 'free' ? { free: true as const } : {}),
        })),
        blocked: review.blocked.map(({ nodeId, name, reason }, index) => ({ nodeId, name, reason, message: names.scrub(reasons[index] ?? reason) })),
        bypassed: review.bypassed.map(({ nodeId, name }) => ({ nodeId, name })),
      };
    };

    return {
      getWorkflows: () => createAgentWorkflows(latest.current.templates, latest.current.models.scrub),
      read: () => {
        const { reading } = readContext();
        const { version, view } = reading;
        const { toFlowId } = buildFlowIds(view);
        return { documentVersion: version, nodeIds: view.nodes.map(({ id }) => toFlowId(id)), groups: describeGroups(reading) };
      },
      chain: itemId => {
        const { reading: { view } } = readContext();
        const startId = view.nodeIdByItemId.get(itemId);
        if (!startId) return [];
        return orderSourcesFirst(view.edges, startId).map(buildFlowIds(view).toFlowId);
      },
      summarize: id => summarizeNode(readContext(), id),
      describe: id => describeNode(readContext(), id),
      prepareEdit: async edit => {
        const { edits, editors, models, scratchRef, templates, getViewCenter, t } = latest.current;
        editors.flush();
        const prepared = await prepareNodeEdit({ edits, models, getScratch: () => scratchRef.current, getCanvasMarks: () => latest.current.getCanvasMarks(), templates, getViewCenter, t }, edit);
        if (prepared.ok === false) return prepared;
        return {
          ok: true,
          commit: () => {
            editors.flush();
            const { graph } = edits.read();
            const outcome = prepared.commit();
            return outcome.ok === false ? outcome : { ...outcome, changed: edits.read().graph !== graph };
          },
        };
      },
      show,
      placeNote: (id, notes) => getNotePlace(readContext().reading, id, notes),
      findNoteNode: note => findNoteNodeId(readContext().reading, note),
      chooseSaveFolder: id => latest.current.autoDownloads.chooseFolder(id),
      saveNow: id => latest.current.autoDownloads.saveNow(id),
      prepareRun,
      startRun: (id, signature, observer) => latest.current.runner.run(id, observer, signature),
      cancelRun: id => latest.current.runner.cancel(id),
      dismissCutOffRun: id => latest.current.runner.dismissInterrupted(id),
      isRunning: () => latest.current.runner.store.hasUnfinishedWork(),
      prepareChain,
      startChain: ({ documentVersion, steps }, createObserver) => latest.current.chains.start(toChainRequest({ version: documentVersion, steps }), createObserver),
      stopChain: () => {
        const { chains } = latest.current;
        const isRunning = chains.isRunning();
        chains.stop();
        return isRunning;
      },
    };
  }, [show]);
}
