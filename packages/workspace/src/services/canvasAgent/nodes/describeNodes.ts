import type { Translate } from '../../../../../localization/index.mjs';
import { englishMessage, renderUiMessage } from '../../../localization/uiMessage';
import { IDLE_AUTO_DOWNLOAD, type AutoDownloads } from '../../../hooks/useAutoDownloads';
import type { NodeModels } from '../../../hooks/useNodeModels';
import type { NodeGraphReading } from '../../../hooks/useNodeGraphEdits';
import type { CanvasImage } from '../../../types';
import { getDeliveredItemId, getNodeOutput, isProducingView, type AiTextNodeView, type AutoDownloadNodeView, type GraphEdgeView, type GraphNodeView, type ProducingNodeView, type TranscribeNodeView } from '../../nodeGraph/deriveGraph';
import { isBypassed } from '../../nodeGraph/bypass';
import { getViewPorts } from '../../nodeGraph/connections';
import { buildFlowIds, type FlowIds } from '../../nodeGraph/flowIds';
import { listDrawings } from '../../nodeGraph/drawings';
import { listNodeChips } from '../../nodeGraph/nodeChips';
import { getNodeItemIds } from '../../nodeGraph/graphFocus';
import { buildNodeModelControls, buildStoredControlsInput, getExtraPromptFields, type NodeControlsContext } from '../../nodeGraph/nodeControls';
import { describeRunFailure } from '../../nodeGraph/nodeMessages';
import { isFreshNode } from '../../nodeGraph/newNodes';
import { getImportedFileName, getNodeKindLabel, getNodeModelName, getNodeTitle } from '../../nodeGraph/nodePresentation';
import { buildNodeRunInputs, getTranscribedText, getWritingModelId, resolveNodeInputs } from '../../nodeGraph/recipe';
import { getControlError, getSourceDimensions } from '../../nodeGraph/recipeSettings';
import { getToolOutputSize } from '../../nodeGraph/toolGeometry';
import { formatClipTime, getToolInput, listToolNotes } from '../../nodeGraph/toolSettings';
import { getMediaDurationSeconds } from '../../../hooks/useItemTranscription';
import { describeStemSeparationCost, getStemSeparationModelLabel } from '../../stemSeparationConfig';
import { describeTranscribeCost } from '../../nodeGraph/transcribeSettings';
import { isNodeStale } from '../../nodeGraph/runSignature';
import { writingRun, type NodeRunState, type NodeRunStates } from '../../nodeGraph/runStore';
import { getPickedDraft } from '../../nodeGraph/textDrafts';
import type { NodeRecipe } from '../../nodeGraph/types';
import { describeSettingsControls, exposeSettingsControls } from '../exposedSettings';
import { findToolSource, getToolNodeInput } from './toolNodeInput';
import { describeToolControls } from './toolNodeSettings';
import type { AgentDrawingMismatch, AgentNodeDetail, AgentNodePort, AgentNodeSummary, AgentNodeWire } from '../types';

type NodeDescriptionContext = { reading: NodeGraphReading; models: NodeModels; runs: NodeRunStates; autoDownloads?: Pick<AutoDownloads, 'store' | 'choosesFolder'>; t: Translate };

const PREVIEW_CHARS = 160;
const SUMMARY_RESULTS = 6;

export const describeWire = ({ view }: NodeGraphReading, { toFlowId }: FlowIds, edge: GraphEdgeView): AgentNodeWire => {
  const delivered = view.runEdges.find(({ id }) => id === edge.id) ?? edge;
  const hasNothing = delivered.missing === 'bypassed';
  const itemId = hasNothing ? undefined : getDeliveredItemId(view.nodes, delivered.from);
  const source = view.nodes.find(({ id }) => id === edge.from.nodeId);
  return {
    port: edge.to.port,
    from: toFlowId(edge.from.nodeId),
    ...(itemId === undefined ? {} : { itemId }),
    ...(edge.from.itemId !== undefined && source?.kind !== 'media' ? { pinned: true as const } : {}),
    ...(edge.missing || (delivered.missing && !hasNothing) ? { missing: true as const } : {}),
    ...(delivered.from.nodeId === edge.from.nodeId ? {} : { passedFrom: toFlowId(delivered.from.nodeId) }),
    ...(hasNothing ? { nothingPassed: true as const } : {}),
  };
};

export const listNodeInputs = ({ view }: NodeGraphReading, nodeId: string): GraphEdgeView[] => view.edges
  .filter(edge => edge.to.nodeId === nodeId)
  .sort((left, right) => left.to.order - right.to.order);

export const getNodeName = (node: GraphNodeView, images: readonly CanvasImage[], models: NodeModels, t: Translate = englishMessage): string => {
  const [itemId] = getNodeItemIds(node);
  const item = images.find(({ id }) => id === itemId);
  const kind = t(getNodeKindLabel(node, item));
  if (node.kind === 'aiText') return `${kind}: ${models.writing.label(getWritingModelId(node.node.llmModelId))}`;
  const detail = isProducingView(node) ? describeNodeModel(node, images, models)?.label : item && getImportedFileName(item);
  return detail ? `${kind}: ${detail}` : kind;
};

export const describeNodeModel = (node: ProducingNodeView, images: readonly CanvasImage[], models: NodeModels): { id: string; label: string } | undefined => {
  if (node.node.kind === 'separateStems') {
    const { modelId } = node.node.settings;
    const id = models.names.exposeId(modelId);
    if (models.names.hidden) return { id, label: id };
    return { id, label: getStemSeparationModelLabel(modelId) };
  }
  const { recipe } = node.node;
  if (!recipe) return undefined;
  const pickerId = models.getSelectedId(recipe);
  const id = models.names.exposeId(pickerId);
  if (models.names.hidden) return { id, label: id };
  const resultIds = new Set(getNodeItemIds(node));
  const savedName = getNodeModelName(node, images.filter(image => resultIds.has(image.id)), models.mapModels);
  const option = models.list(recipe, savedName).find(({ value }) => value === pickerId);
  return { id, label: option && !option.disabled ? option.label : savedName ?? pickerId };
};

export const getControlsContext = (reading: NodeGraphReading, nodeId: string, recipe: NodeRecipe, models: NodeModels): NodeControlsContext => {
  const { ids, promptText } = resolveNodeInputs(reading.view, nodeId, reading.images);
  const node = reading.view.nodes.find(({ id }) => id === nodeId);
  return {
    ...(node?.node?.kind === 'imageTool' ? { tool: node.node.tool } : {}),
    recipe, ids, prompt: promptText ?? recipe.prompt, tokenHubSeedanceEnabled: models.tokenHubSeedanceEnabled,
    ideogram46SourceDimensions: getSourceDimensions(reading.images, ids.primaryImageId),
  };
};

export const findNodeProblem = (reading: NodeGraphReading, node: ProducingNodeView, models: NodeModels): string | undefined => {
  const plan = buildNodeRunInputs(reading.view, node.id, reading.images);
  if (plan.ok === false) return describeRunFailure(plan.reason, englishMessage);
  if (!node.node.recipe) return undefined;
  if (models.isKeyMissing(node.node.recipe)) return englishMessage('nodes.blocked.no_key');
  const error = getControlError(buildNodeModelControls(getControlsContext(reading, node.id, node.node.recipe, models)));
  return error && models.names.scrub(error);
};

const describeMismatch = (reading: NodeGraphReading, node: ProducingNodeView): AgentDrawingMismatch | undefined => {
  if (!node.node.recipe || listDrawings(node.node.recipe).length === 0) return undefined;
  const plan = buildNodeRunInputs(reading.view, node.id, reading.images);
  if (plan.ok !== false || (plan.reason.code !== 'drawing_mismatch' && plan.reason.code !== 'drawing_without_source')) return undefined;
  const { reason } = plan;
  const clearChoice = { choice: 'clear', how: `edit_nodes set with clear ${JSON.stringify(reason.drawings)}` };
  return reason.code === 'drawing_mismatch' ? {
    code: reason.code, drawings: reason.drawings, currentImageId: reason.sourceId,
    choices: [
      { choice: 'use_on_this_image', how: 'edit_nodes set with moveDrawings true' },
      { choice: 'draw_again', how: 'app_chrome start_node_edit with drawAgain true' },
      clearChoice,
    ],
  } : { code: reason.code, drawings: reason.drawings, choices: [{ choice: 'connect_the_image_again', how: 'edit_nodes connect to port source' }, clearChoice] };
};

const describeDrawings = (recipe: NodeRecipe): Pick<AgentNodeSummary, 'drawings' | 'camera'> => {
  const drawings = listDrawings(recipe);
  const camera = listNodeChips(recipe).find(({ kind, count }) => kind === 'camera' && count > 0);
  const selection = recipe.extras?.cameraSettings;
  return {
    ...(drawings.length > 0 ? { drawings: drawings.map(({ kind, count, itemId, isUsed }) => ({ kind, count, ...(itemId ? { drawnOnItemId: itemId } : {}), ...(isUsed ? {} : { unused: true as const }) })) } : {}),
    ...(camera && selection ? { camera: { ...selection, ...(camera.isUsed ? {} : { unused: true as const }) } } : {}),
  };
};

const describeTool = (reading: NodeGraphReading, node: ProducingNodeView): Partial<AgentNodeSummary> => {
  if (node.node.kind !== 'mediaTool') return {};
  const { settings } = node.node;
  const input = getToolNodeInput(reading, node.id);
  const size = input && getToolOutputSize(settings, input);
  return { tool: settings.tool, free: true, makes: getNodeOutput(node), ...(size ? { outputSize: `${size.width}x${size.height}` } : {}) };
};

const describeProducing = ({ reading, models, runs }: NodeDescriptionContext, node: ProducingNodeView, flowId: string): Partial<AgentNodeSummary> => {
  const { node: { recipe }, results, pickedItemId } = node;
  const resultIds = results.flatMap(({ itemIds }) => itemIds);
  const run = runs.get(flowId);
  const blockedReason = findNodeProblem(reading, node, models);
  const mismatch = describeMismatch(reading, node);
  const { toFlowId } = buildFlowIds(reading.view);
  const promptEdge = listNodeInputs(reading, node.id).find(edge => edge.active && !edge.missing && edge.to.port === 'prompt');
  const ownPrompt = node.node.kind === 'separateStems' ? node.node.settings.prompt : recipe?.prompt ?? '';
  const prompt = resolveNodeInputs(reading.view, node.id, reading.images).promptText ?? ownPrompt;
  return {
    ...(node.node.kind === 'imageTool' ? { tool: node.node.tool } : node.node.kind === 'separateStems' ? { tool: 'separateStems' as const } : {}),
    makes: getNodeOutput(node),
    model: describeNodeModel(node, reading.images, models),
    ...(node.node.kind === 'mediaTool' ? describeTool(reading, node) : { promptPreview: prompt.slice(0, PREVIEW_CHARS) }),
    ...(promptEdge ? { promptFrom: toFlowId(promptEdge.from.nodeId) } : {}),
    resultCount: resultIds.length,
    resultIds: resultIds.slice(0, SUMMARY_RESULTS),
    ...(pickedItemId ? { pickedItemId } : {}),
    state: run?.status === 'running' || run?.status === 'waiting' ? run.status : blockedReason ? 'blocked' : 'ready',
    ...(blockedReason ? { blockedReason } : {}),
    ...(isNodeStale(reading, node) ? { stale: true as const } : {}),
    ...(recipe ? describeDrawings(recipe) : {}),
    ...(mismatch ? { drawingMismatch: mismatch } : {}),
    ...(run?.status === 'interrupted' ? { lastRunInterrupted: true as const } : {}),
    ...(run?.status === 'failed' ? { lastError: models.names.scrub(renderUiMessage(run.message, englishMessage)).slice(0, PREVIEW_CHARS) } : {}),
  };
};

const describeTextRun = (run: NodeRunState | undefined, blockedReason: string | undefined): Pick<AgentNodeSummary, 'state' | 'blockedReason' | 'lastRunInterrupted' | 'lastError'> => ({
  state: run?.status === 'running' || run?.status === 'waiting' ? run.status : blockedReason ? 'blocked' : 'ready',
  ...(blockedReason ? { blockedReason } : {}),
  ...(run?.status === 'interrupted' ? { lastRunInterrupted: true as const } : {}),
  ...(run?.status === 'failed' ? { lastError: renderUiMessage(run.message, englishMessage).slice(0, PREVIEW_CHARS) } : {}),
});

const describeWriting = ({ reading, models, runs }: NodeDescriptionContext, { id, node }: AiTextNodeView, flowId: string): Partial<AgentNodeSummary> => {
  const plan = buildNodeRunInputs(reading.view, id, reading.images);
  const modelId = getWritingModelId(node.llmModelId);
  const blockedReason = plan.ok === false ? describeRunFailure(plan.reason, englishMessage) : models.writing.problem(modelId);
  const view = reading.view.nodes.find(candidate => candidate.id === id);
  return {
    makes: 'text',
    model: { id: modelId, label: models.writing.label(modelId) },
    promptPreview: node.instruction.slice(0, PREVIEW_CHARS),
    resultCount: node.drafts.length,
    ...(node.drafts.length > 0 ? { pickedDraft: node.pickedDraft + 1 } : {}),
    ...describeTextRun(writingRun(runs.get(flowId), modelId), blockedReason),
    ...(view && isNodeStale(reading, view) ? { stale: true as const } : {}),
  };
};

const getTranscript = (reading: NodeGraphReading, node: GraphNodeView): string | undefined => (
  node.kind === 'transcribe' ? getTranscribedText(reading.view, node.id, reading.images) : undefined
);

const describeTranscribing = ({ reading, runs }: NodeDescriptionContext, node: TranscribeNodeView, flowId: string): Partial<AgentNodeSummary> => {
  const text = getTranscript(reading, node);
  const plan = buildNodeRunInputs(reading.view, node.id, reading.images);
  return {
    tool: 'transcribe', makes: 'text', ...(text === undefined ? {} : { promptPreview: text.slice(0, PREVIEW_CHARS) }), resultCount: text === undefined ? 0 : 1,
    ...describeTextRun(runs.get(flowId), plan.ok === false ? describeRunFailure(plan.reason, englishMessage) : undefined),
  };
};

const describeDrafts = ({ node }: AiTextNodeView): Pick<AgentNodeDetail, 'instruction' | 'text' | 'drafts'> => ({
  instruction: node.instruction,
  text: getPickedDraft(node) ?? '',
  drafts: node.drafts.map((text, index) => ({
    draft: index + 1, preview: text.slice(0, PREVIEW_CHARS),
    ...(node.draftInfo?.[index]?.isEdited ? { edited: true as const } : {}), ...(index === node.pickedDraft ? { picked: true as const } : {}),
  })),
});

const AUTO_DOWNLOAD_PROBLEMS = {
  missing: 'folder_not_found', unknown: 'folder_not_set_up_on_this_computer', needs_permission: 'user_must_press_allow_saving_on_the_node', failed: 'last_file_was_not_saved',
} as const;

const listFixedSources = (reading: NodeGraphReading, inputs: readonly GraphEdgeView[]): string[] => {
  const { toFlowId } = buildFlowIds(reading.view);
  const following = new Set(inputs.filter(({ from }) => from.itemId === undefined).map(({ from }) => from.nodeId));
  const sources = new Set(inputs.map(({ from }) => from.nodeId).filter(id => !following.has(id)));
  return reading.view.nodes.filter(node => sources.has(node.id) && isProducingView(node)).map(({ id }) => toFlowId(id));
};

const describeAutoDownload = ({ autoDownloads, reading }: NodeDescriptionContext, { id, node }: AutoDownloadNodeView): Pick<AgentNodeSummary, 'autoDownload'> => {
  const fixedSources = listFixedSources(reading, listNodeInputs(reading, id));
  const { savedCount, waiting, lastFile, problem } = autoDownloads?.store.get().get(id) ?? IDLE_AUTO_DOWNLOAD;
  const folder = autoDownloads?.choosesFolder === false ? 'browser downloads folder' : node.folder?.name ?? null;
  return {
    autoDownload: {
      folder, savedSinceOpened: savedCount,
      ...(waiting > 0 ? { waiting } : {}), ...(lastFile ? { lastFile } : {}), ...(problem ? { problem: AUTO_DOWNLOAD_PROBLEMS[problem] } : {}),
      ...(fixedSources.length > 0 ? { neverSavesNewResultsOf: fixedSources } : {}),
    },
  };
};

const summarizeView = (context: NodeDescriptionContext, node: GraphNodeView): AgentNodeSummary => {
  const { reading, models } = context;
  const { view, images } = reading;
  const flowIds = buildFlowIds(view);
  const id = flowIds.toFlowId(node.id);
  const inputs = listNodeInputs(reading, node.id);
  const { x, y } = view.positions[node.id];
  const title = getNodeTitle(node);
  const groupId = view.groups.find(({ nodeIds }) => nodeIds.includes(node.id))?.id;
  return {
    id,
    kind: node.kind,
    name: getNodeName(node, images, models),
    ...(title ? { title } : {}),
    origin: node.origin,
    ...(isBypassed(node) ? { bypassed: true as const } : {}),
    inputs: inputs.filter(edge => edge.active).map(edge => describeWire(reading, flowIds, edge)),
    unusedInputs: inputs.filter(edge => !edge.active).map(edge => describeWire(reading, flowIds, edge)),
    position: { x: Math.round(x), y: Math.round(y) },
    ...(groupId ? { groupId } : {}),
    ...(node.kind === 'media' ? { ...(node.itemId ? { itemId: node.itemId } : {}), ...(node.mediaType ? { mediaType: node.mediaType } : {}) } : {}),
    ...(node.node?.kind === 'text' ? { promptPreview: node.node.text.slice(0, PREVIEW_CHARS) } : {}),
    ...(isProducingView(node) ? describeProducing(context, node, id) : {}),
    ...(node.kind === 'aiText' ? describeWriting(context, node, id) : {}),
    ...(node.kind === 'transcribe' ? describeTranscribing(context, node, id) : {}),
    ...(node.kind === 'autoDownload' ? describeAutoDownload(context, node) : {}),
  };
};

export const findNodeView = ({ view }: NodeGraphReading, id: string): GraphNodeView | undefined => {
  const nodeId = buildFlowIds(view).toNodeId(id) ?? view.nodeIdByItemId.get(id);
  return view.nodes.find(node => node.id === nodeId);
};

export const summarizeNode = (context: NodeDescriptionContext, id: string): AgentNodeSummary | null => {
  const node = findNodeView(context.reading, id);
  return node ? summarizeView(context, node) : null;
};

export const describePorts = (reading: NodeGraphReading, node: GraphNodeView): AgentNodePort[] => getViewPorts(node).map(({ id, accepts, max, maxByType, required }) => ({
  id, accepts, max,
  ...(maxByType && accepts.length > 1 ? { maxByType } : {}),
  used: listNodeInputs(reading, node.id).filter(edge => edge.active && edge.to.port === id).length,
  ...(required ? { required: true as const } : {}),
}));

const describeToolNotes = (reading: NodeGraphReading, node: GraphNodeView): string[] => {
  const item = findToolSource(reading, node.id);
  if (node.kind === 'transcribe') return item?.metadata?.transcript ? [] : [`Paid: ${describeTranscribeCost(item, englishMessage)}.`];
  if (node.node?.kind === 'separateStems') {
    const duration = item && getMediaDurationSeconds(item);
    return [`Paid: ${describeStemSeparationCost(node.node.settings, duration, englishMessage)}.`];
  }
  if (node.node?.kind !== 'mediaTool') return [];
  const time = formatClipTime(getToolInput(item)?.duration ?? 0);
  return listToolNotes(node.node.settings, item).map(note => englishMessage(`nodes.tool.note.${note}`, { time }));
};

const isUntouched = ({ view }: NodeGraphReading, node: GraphNodeView, models: NodeModels): boolean => {
  if (node.origin !== 'stored' || !node.node || view.edges.some(({ from, to }) => from.nodeId === node.id || to.nodeId === node.id)) return false;
  return (!isProducingView(node) || node.results.length === 0) && isFreshNode(node.node, models);
};

export const describeNode = (context: NodeDescriptionContext, id: string): AgentNodeDetail | null => {
  const { reading, models, runs, t } = context;
  const node = findNodeView(reading, id);
  if (!node) return null;
  const summary = summarizeView(context, node);
  const { toFlowId } = buildFlowIds(reading.view);
  const recipe = isProducingView(node) ? node.node.recipe : undefined;
  const controlsContext = recipe && getControlsContext(reading, node.id, recipe, models);
  const fields = recipe && controlsContext ? getExtraPromptFields(recipe, buildStoredControlsInput(controlsContext)) : undefined;
  const notes = describeToolNotes(reading, node);
  const transcript = getTranscript(reading, node);
  const stemPrompt = node.node?.kind === 'separateStems'
    ? resolveNodeInputs(reading.view, node.id, reading.images).promptText ?? node.node.settings.prompt
    : undefined;
  return {
    ...summary,
    displayName: [summary.title, getNodeName(node, reading.images, models, t)].filter(Boolean).join(' · '),
    ...(recipe && controlsContext ? { prompt: controlsContext.prompt } : stemPrompt !== undefined ? { prompt: stemPrompt } : {}),
    ...(recipe && summary.promptFrom ? { ownPrompt: recipe.prompt } : node.node?.kind === 'separateStems' && summary.promptFrom ? { ownPrompt: node.node.settings.prompt } : {}),
    ...(node.node?.kind === 'text' ? { text: node.node.text } : {}),
    ...(node.kind === 'aiText' ? describeDrafts(node) : {}),
    ...(transcript === undefined ? {} : { text: transcript }),
    ...(recipe && fields?.negative ? { negativePrompt: recipe.options.negativePrompt ?? '' } : {}),
    ...(recipe && fields?.secondShot ? { secondPrompt: recipe.options.klingV3MultiPrompt ?? '' } : {}),
    ...(isProducingView(node) ? { resultIds: node.results.flatMap(({ itemIds }) => itemIds) } : {}),
    ports: describePorts(reading, node),
    ...(notes.length > 0 ? { notes } : {}),
    settings: node.node?.kind === 'mediaTool' || node.node?.kind === 'transcribe' || node.node?.kind === 'separateStems'
      ? describeToolControls(node.node, getToolNodeInput(reading, node.id))
      : controlsContext ? exposeSettingsControls(models.names, describeSettingsControls(buildNodeModelControls(controlsContext))) : [],
    outputs: reading.view.edges.filter(edge => edge.from.nodeId === node.id).map(({ from, to }) => ({
      to: toFlowId(to.nodeId), port: to.port, ...(from.itemId !== undefined && node.kind !== 'media' ? { itemId: from.itemId } : {}),
    })),
    ...(recipe && node.kind === 'generate' ? { canUse: listNodeChips(recipe).filter(({ isUsed }) => isUsed).map(({ kind }) => kind) } : {}),
    isDraft: isUntouched(reading, node, models) && !runs.has(summary.id),
  };
};
