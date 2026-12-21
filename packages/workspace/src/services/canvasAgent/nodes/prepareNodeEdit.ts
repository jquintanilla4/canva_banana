import type { Translate } from '../../../../../localization/index.mjs';
import type { NodeSettingsScratchHandle } from '../../../components/nodes/NodeSettingsScratch';
import { linkNewNode, type LinkedSources, type NodeGraphEdits, type NodeGraphReading } from '../../../hooks/useNodeGraphEdits';
import { GOOGLE_PICKER_ID, withGoogleModel, type NodeModels } from '../../../hooks/useNodeModels';
import type { NodeTemplates } from '../../../hooks/useNodeTemplates';
import { englishMessage } from '../../../localization/uiMessage';
import type { Point } from '../../../types';
import { explainNoPort, findCompatiblePort, getViewPorts, type ConnectionRefusal, type ConnectionSource } from '../../nodeGraph/connections';
import { connectSources } from '../../nodeGraph/connectSources';
import { isProducingView, deriveGraphView, type AiTextNodeView, type GraphEdgeView, type GraphNodeView, type ProducingNodeView } from '../../nodeGraph/deriveGraph';
import { commitBypass } from './bypassEdits';
import { buildFlowIds } from '../../nodeGraph/flowIds';
import { addNode } from '../../nodeGraph/graphEdits';
import type { CanvasMarks } from '../../nodeGraph/canvasMarks';
import { buildStoredControlsInput, getExtraPromptFields } from '../../nodeGraph/nodeControls';
import { createChosenNode, DUPLICATE_OFFSET, isToolChoice } from '../../nodeGraph/newNodes';
import { describeRefusal } from '../../nodeGraph/nodeMessages';
import { cleanNodeName } from '../../nodeGraph/nodeNames';
import { getNodePorts } from '../../nodeGraph/ports';
import { createAiTextNode } from '../../nodeGraph/textDrafts';
import { isCanvasAgentModelId } from '../../openRouterChatService';
import {
  createDefaultStemSettings,
  isStemSeparationModelId,
  SEED_AUDIO_15_MAX_PROMPT_CHARS,
  STEM_SEPARATION_MODELS,
  type StemSeparationModelId,
} from '../../stemSeparationConfig';
import { withPrompt } from '../../nodeGraph/recipeSettings';
import { stableJson } from '../../nodeGraph/recipeSignature';
import { withNodeRecipe, type GraphNode, type NodeInputPortId, type NodeRecipe, type ProducingNode } from '../../nodeGraph/types';
import type { AgentNodeApplied, AgentNodeChanges, AgentNodeEdit, AgentNodeEditOutcome, AgentNodeProblem, AgentNodeRefusal, AgentNodeWire, AgentPortMode, PreparedNodeEdit } from '../types';
import { describePorts, describeWire, findNodeView, getControlsContext, listNodeInputs } from './describeNodes';
import { commitGroup, commitGroupUpdate, commitUngroup } from './groupEdits';
import { getToolNodeInput } from './toolNodeInput';
import { applyToolChanges, type ToolNode } from './toolNodeSettings';
import { hasDrawingChanges, planDrawings, type PlannedRecipe } from './planDrawings';
import { findPortMode, hasPort, listModeControls, needsPortMode } from './portMode';
import { changeNodeSettings, type ModelPick } from './settingsSession';
import { prepareWorkflowInsert } from './workflowEdits';

export type NodeEditTools = {
  edits: NodeGraphEdits;
  models: NodeModels;
  getScratch: () => NodeSettingsScratchHandle | null;
  getCanvasMarks: () => CanvasMarks;
  templates: NodeTemplates;
  getViewCenter: () => Point | null;
  t: Translate;
};

type Committed = AgentNodeEditOutcome | AgentNodeProblem;
type NamedSource = { name: string; source: ConnectionSource };
type LinkRequest = { source: ConnectionSource; others: readonly NamedSource[]; port?: NodeInputPortId };
type ImageToolNode = Extract<ProducingNode, { kind: 'imageTool' }>;
type EditOf<Action extends AgentNodeEdit['action']> = Extract<AgentNodeEdit, { action: Action }>;

const NODE_GAP = 96;
const NO_RECIPE: NodeRecipe = { provider: 'fal', modelId: '', modelMode: 'image', prompt: '', options: {} };
const MAX_LISTED_RESULTS = 20;
const MAX_LISTED_WRITING_MODELS = 30;
const DRAFT_POSITION: Point = { x: 0, y: 0 };

const problem = (code: string, message: string, details?: Record<string, unknown>): AgentNodeProblem => ({ ok: false, code, message, ...(details ? { details } : {}) });

const unknownNode = (id: string) => problem('unknown_node', 'That node id is not in the node view. Call node_graph list to get current ids.', { nodeId: id });

const toFlowId = (reading: NodeGraphReading, nodeId: string): string => buildFlowIds(reading.view).toFlowId(nodeId);

const findSource = (reading: NodeGraphReading, from: string, pinItemId: string | undefined, savesNewResults: boolean): { source: ConnectionSource; node: GraphNodeView } | AgentNodeProblem => {
  const { view } = reading;
  const node = findNodeView(reading, from);
  if (!node) return unknownNode(from);
  const namedItemId = buildFlowIds(view).toNodeId(from) === undefined && view.nodeIdByItemId.has(from) ? from : undefined;
  const itemId = pinItemId ?? namedItemId;
  if (itemId !== undefined && view.nodeIdByItemId.get(itemId) !== node.id) {
    return problem('not_a_result', 'pinItemId is not one of the results of the node in from.', { from, pinItemId: itemId });
  }
  const followsSource = savesNewResults && pinItemId === undefined && isProducingView(node) && node.pickedItemId === itemId;
  return { node, source: { nodeId: node.id, ...(itemId !== undefined && isProducingView(node) && !followsSource ? { itemId } : {}) } };
};

const findOtherSources = (reading: NodeGraphReading, names: readonly string[], savesNewResults: boolean): NamedSource[] | AgentNodeProblem => {
  const others: NamedSource[] = [];
  for (const name of names) {
    const found = findSource(reading, name, undefined, savesNewResults);
    if ('ok' in found) return found;
    others.push({ name, source: found.source });
  }
  return others;
};

const describeLinks = ({ connected, skipped }: LinkedSources, named: readonly NamedSource[]): Pick<AgentNodeEditOutcome, 'connected' | 'notConnected'> => {
  const nameOf = ({ nodeId, itemId }: ConnectionSource): string => named.find(({ source }) => source.nodeId === nodeId && source.itemId === itemId)?.name ?? nodeId;
  return {
    connected: connected.map(({ source, port }) => ({ from: nameOf(source), port })),
    ...(skipped.length > 0 ? { notConnected: skipped.map(({ source, refusal }) => ({ from: nameOf(source), reason: refusal.reason, message: describeRefusal(refusal, englishMessage) })) } : {}),
  };
};

const refusePin = (source: GraphNodeView | undefined, pinItemId: string | undefined): AgentNodeRefusal[] => (
  source?.kind === 'mediaTool' && pinItemId !== undefined ? [{ field: 'pinItemId', value: pinItemId, reason: 'tool_keeps_one_result' }] : []
);

const refuseConnection = (
  reading: NodeGraphReading, refusal: ConnectionRefusal, target: GraphNodeView, port: NodeInputPortId | undefined, models: NodeModels, portModes: readonly AgentPortMode[] = [],
): AgentNodeProblem => {
  const dependsOnMode = isProducingView(target) && (refusal.reason === 'unknown_port' || (refusal.reason === 'type_mismatch' && port === undefined));
  const modeSettings = dependsOnMode ? listModeControls(reading, target, models) : [];
  return problem(refusal.reason, `${describeRefusal(refusal, englishMessage)}. Nothing was changed.`, {
    ...(port ? { port } : {}),
    ...('limit' in refusal ? { limit: refusal.limit } : {}),
    ports: describePorts(reading, target),
    ...(portModes.length > 0 ? { modesWithThisPort: portModes } : {}),
    ...(modeSettings.length > 0 ? { modeSettings, hint: 'The inputs depend on modeSettings. To get another input, change one of them with settings first; for add, pass settings in the same call.' } : {}),
  });
};

const checkModel = (models: NodeModels, recipe: NodeRecipe, agentModelId: string): { recipe: NodeRecipe; pick?: ModelPick } | AgentNodeProblem => {
  const pickerId = models.names.resolveId(agentModelId);
  const otherMode = recipe.modelMode === 'image' ? 'video' : 'image';
  const candidates = [recipe, models.switchMode(recipe, otherMode)];
  const start = candidates.find(candidate => models.list(candidate).some(({ value, disabled }) => value === pickerId && !disabled));
  if (!start || pickerId === null) {
    return problem('unknown_model', 'That model id is not offered for nodes. Nothing was changed.', {
      modelId: agentModelId,
      allowed: models.list(recipe).filter(({ disabled }) => !disabled).map(({ value }) => models.names.exposeId(value)),
    });
  }
  if (models.getSelectedId(start) === pickerId) return { recipe: start };
  if (pickerId === GOOGLE_PICKER_ID) return { recipe: withGoogleModel(start) };
  return { recipe: start, pick: { pickerId, isSelected: next => models.getSelectedId(next) === pickerId } };
};

const chooseToolRecipe = (models: NodeModels, { tool, recipe }: ImageToolNode, agentModelId: string | undefined): { recipe?: NodeRecipe; applied: AgentNodeApplied[] } | AgentNodeProblem => {
  if (agentModelId === undefined) return { recipe, applied: [] };
  const offered = models.listToolModels(tool).filter(({ disabled }) => !disabled);
  const pickerId = models.names.resolveId(agentModelId);
  const chosen = offered.some(({ value }) => value === pickerId) ? models.createToolRecipe(tool, pickerId ?? undefined, recipe?.options) : undefined;
  return chosen ? { recipe: chosen, applied: [{ field: 'modelId', value: agentModelId }] } : problem('unknown_model', 'That model id is not offered for this tool. Nothing was changed.', {
    modelId: agentModelId, allowed: offered.map(({ value }) => models.names.exposeId(value)),
  });
};

const checkWritingModel = ({ writingModels }: NodeModels, modelId: string | undefined): { llmModelId?: string } | AgentNodeProblem => {
  if (modelId === undefined) return {};
  const ids = writingModels.list?.models.map(({ id }) => id);
  if (isCanvasAgentModelId(modelId) && (!ids || ids.includes(modelId))) return { llmModelId: modelId };
  return problem('unknown_model', 'That is not a writing model. Nothing was changed. An aiText node uses language models, not image or video models: pass an id from allowed, or leave modelId out.', {
    modelId, ...(ids ? { allowed: ids.slice(0, MAX_LISTED_WRITING_MODELS) } : {}),
  });
};

const listWritingChanges = ({ llmModelId, instruction }: { llmModelId?: string; instruction?: string }): AgentNodeApplied[] => [
  ...(llmModelId === undefined ? [] : [{ field: 'modelId' as const, value: llmModelId }]), ...(instruction === undefined ? [] : [{ field: 'instruction' as const }]),
];

const planTexts = (
  reading: NodeGraphReading, node: ProducingNodeView, planned: PlannedRecipe, { prompt, negativePrompt, secondPrompt }: AgentNodeChanges, models: NodeModels,
): PlannedRecipe => {
  const { recipe } = planned;
  const takesPrompt = getNodePorts(withNodeRecipe(node.node, recipe)).some(({ id }) => id === 'prompt');
  const fields = getExtraPromptFields(recipe, buildStoredControlsInput(getControlsContext(reading, node.id, recipe, models)));
  const texts = [
    { field: 'prompt' as const, value: prompt, reason: takesPrompt ? undefined : 'not_used_by_model' },
    { field: 'negativePrompt' as const, value: negativePrompt, reason: fields.negative ? undefined : 'not_used_by_model' },
    { field: 'secondPrompt' as const, value: secondPrompt, reason: fields.secondShot ? undefined : 'not_used_by_model' },
  ].filter(({ value }) => value !== undefined);
  const accepted = new Map(texts.filter(({ reason }) => reason === undefined).map(({ field, value }) => [field, value]));
  const extraOptions = {
    ...(accepted.has('negativePrompt') ? { negativePrompt: accepted.get('negativePrompt') } : {}),
    ...(accepted.has('secondPrompt') ? { klingV3MultiPrompt: accepted.get('secondPrompt') } : {}),
  };
  const prompted = withPrompt(recipe, accepted.get('prompt') ?? recipe.prompt);
  return {
    recipe: { ...prompted, options: { ...prompted.options, ...extraOptions } },
    applied: [...planned.applied, ...[...accepted.keys()].map(field => ({ field }))],
    refused: [...planned.refused, ...texts.flatMap(({ field, reason }) => (reason ? [{ field, reason }] : []))],
  };
};

type PortPlan = PlannedRecipe & { portModes?: AgentPortMode[] };

const planPort = async (
  { models, getScratch }: NodeEditTools, reading: NodeGraphReading, node: ProducingNodeView, planned: PlannedRecipe, port: NodeInputPortId | undefined, changes: AgentNodeChanges,
): Promise<PortPlan> => {
  if (!needsPortMode(node, planned.recipe, port)) return planned;
  const fixedControls = (changes.settings ?? []).map(({ control }) => control);
  const outcome = await findPortMode(getScratch(), models, reading, node, { recipe: planned.recipe, port, fixedControls });
  return 'modes' in outcome ? { ...planned, portModes: outcome.modes } : { ...planned, recipe: outcome.recipe, applied: [...planned.applied, outcome.applied] };
};

const planRecipe = async (
  tools: NodeEditTools, reading: NodeGraphReading, node: ProducingNodeView, recipe: NodeRecipe, { port, ...changes }: AgentNodeChanges & { port?: NodeInputPortId },
): Promise<PortPlan | AgentNodeProblem> => {
  const { models, getScratch } = tools;
  const { modelId, settings = [] } = changes;
  const chosen = modelId === undefined ? { recipe } : checkModel(models, recipe, modelId);
  if ('ok' in chosen) return chosen;
  const settled = await changeNodeSettings(getScratch(), models.names, {
    context: getControlsContext(reading, node.id, chosen.recipe, models), model: chosen.pick, settings,
  });
  const model: AgentNodeApplied[] = modelId === undefined ? [] : [{ field: 'modelId', value: modelId }];
  const { portModes, ...withPort } = await planPort(tools, reading, node, { ...settled, applied: [...model, ...settled.applied] }, port, changes);
  return { ...planTexts(reading, node, withPort, changes, models), portModes };
};

const GIVEN_FIELDS = ['prompt', 'negativePrompt', 'secondPrompt', 'modelId', 'settings', 'pickedItemId', 'text', 'instruction', 'draft', 'clear', 'moveDrawings', 'useCanvasStrokes', 'camera'] as const satisfies readonly (keyof AgentNodeChanges)[];

const RECIPE_FIELDS = GIVEN_FIELDS.filter(field => field !== 'text' && field !== 'instruction' && field !== 'draft');

const refuseOthers = (changes: AgentNodeChanges, allowed: readonly (keyof AgentNodeChanges)[], reason: string): AgentNodeRefusal[] => (
  GIVEN_FIELDS.filter(field => changes[field] !== undefined && !allowed.includes(field)).map(field => ({ field, reason }))
);

const listNameChange = (title: string | undefined): AgentNodeApplied[] => (title === undefined ? [] : [{ field: 'title', value: cleanNodeName(title) }]);

const projectChanged = () => problem('project_changed', 'The user opened another project while this was being prepared, so nothing was changed. Call node_graph again.');

const previewAdd = (reading: NodeGraphReading, node: GraphNode, link: LinkRequest | undefined): { reading: NodeGraphReading; refusal?: ConnectionRefusal } => {
  const { images } = reading;
  const derive = (graph: NodeGraphReading['graph']): NodeGraphReading => ({ ...reading, graph, view: deriveGraphView(images, graph) });
  const added = derive(addNode(reading.graph, node, { at: 0, position: DRAFT_POSITION }));
  if (!link) return { reading: added };
  if (link.others.length > 0) {
    const { graph, connected, skipped } = connectSources(
      added.graph, next => deriveGraphView(images, next), { sources: [link.source, ...link.others.map(({ source }) => source)], nodeId: node.id, port: link.port }, () => crypto.randomUUID(),
    );
    return connected.length > 0 ? { reading: derive(graph) } : { reading: added, refusal: skipped[0].refusal };
  }
  const result = linkNewNode(added.graph, added.view, node.id, { from: link.source, port: link.port });
  return result.ok === false ? { reading: added, refusal: result } : { reading: derive(result.graph) };
};

const getAddPosition = ({ view }: NodeGraphReading, sourceId: string | undefined): Point => {
  if (sourceId !== undefined) {
    const { x, y } = view.positions[sourceId];
    return { x: x + view.sizes[sourceId].width + NODE_GAP, y };
  }
  const boxes = view.nodes.map(({ id }) => ({ ...view.positions[id], ...view.sizes[id] }));
  if (boxes.length === 0) return DRAFT_POSITION;
  return { x: Math.min(...boxes.map(({ x }) => x)), y: Math.max(...boxes.map(({ y, height }) => y + height)) + NODE_GAP };
};

const resolveStemModel = (models: NodeModels, agentModelId: string | undefined): { modelId?: StemSeparationModelId; applied: AgentNodeApplied[] } | AgentNodeProblem => {
  if (agentModelId === undefined) return { applied: [] };
  const resolved = models.names.resolveId(agentModelId);
  if (isStemSeparationModelId(resolved)) return { modelId: resolved, applied: [{ field: 'modelId', value: agentModelId }] };
  const byLabel = !models.names.hidden
    ? STEM_SEPARATION_MODELS.find(option => option.label.toLowerCase() === agentModelId.trim().toLowerCase())?.value
    : undefined;
  if (byLabel) return { modelId: byLabel, applied: [{ field: 'modelId', value: agentModelId }] };
  return problem('unknown_model', 'That model id is not offered for stem separation. Nothing was changed.', {
    modelId: agentModelId,
    allowed: STEM_SEPARATION_MODELS.map(option => models.names.exposeId(option.value)),
  });
};

const createDraft = (models: NodeModels, id: string, edit: EditOf<'add'>): { draft: GraphNode; applied: AgentNodeApplied[] } | AgentNodeProblem => {
  if (edit.kind === 'text') return { draft: { id, kind: 'text', text: edit.text ?? edit.prompt ?? '' }, applied: [] };
  if (edit.kind === 'autoDownload') return { draft: { id, kind: 'autoDownload' }, applied: [] };
  if (edit.kind === 'aiText') {
    const model = checkWritingModel(models, edit.modelId);
    if ('ok' in model) return model;
    const instruction = edit.instruction ?? edit.prompt;
    return { draft: createAiTextNode(id, { ...model, ...(instruction === undefined ? {} : { instruction }) }), applied: listWritingChanges({ ...model, instruction }) };
  }
  if (edit.kind !== 'tool') return { draft: { id, kind: 'generate', recipe: models.createRecipe(edit.kind) }, applied: [] };
  if (edit.tool === 'separateStems') {
    const chosen = resolveStemModel(models, edit.modelId);
    if ('ok' in chosen) return chosen;
    const base = createDefaultStemSettings(chosen.modelId);
    const prompt = edit.prompt === undefined ? base.prompt : edit.prompt.slice(0, SEED_AUDIO_15_MAX_PROMPT_CHARS);
    return {
      draft: { id, kind: 'separateStems', settings: { ...base, prompt } },
      applied: [...chosen.applied, ...(edit.prompt === undefined ? [] : [{ field: 'prompt' as const }])],
    };
  }
  if (!isToolChoice(edit.tool)) return { draft: { ...createChosenNode(edit.tool, models), id }, applied: [] };
  const chosen = chooseToolRecipe(models, { id, kind: 'imageTool', tool: edit.tool, recipe: models.createToolRecipe(edit.tool) }, edit.modelId);
  return 'ok' in chosen ? chosen : { draft: { id, kind: 'imageTool', tool: edit.tool, recipe: chosen.recipe }, applied: chosen.applied };
};

const withRecipe = (node: GraphNode, recipe: NodeRecipe): GraphNode => (node.kind === 'generate' || node.kind === 'imageTool' ? { ...node, recipe } : node);

const isToolNode = (node: GraphNode | undefined): node is ToolNode => node?.kind === 'mediaTool' || node?.kind === 'transcribe' || node?.kind === 'separateStems';

const toToolContent = (node: ToolNode) => (
  node.kind === 'mediaTool'
    ? { tool: node.settings }
    : node.kind === 'separateStems'
      ? { stems: node.settings }
      : { language: node.language ?? null }
);

const TOOL_FIELDS = ['settings'] as const satisfies readonly (keyof AgentNodeChanges)[];
const STEM_FIELDS = ['modelId', 'prompt', 'settings', 'pickedItemId'] as const satisfies readonly (keyof AgentNodeChanges)[];

const prepareAdd = async (tools: NodeEditTools, edit: EditOf<'add'>): Promise<PreparedNodeEdit> => {
  const { kind, from, alsoFrom = [], pinItemId, port, modelId, ...fields } = edit;
  const changes: AgentNodeChanges = { ...fields, ...(kind === 'tool' ? {} : { modelId }) };
  const { edits, models, getCanvasMarks } = tools;
  const reading = edits.read();
  const found = from === undefined ? undefined : findSource(reading, from, pinItemId, kind === 'autoDownload');
  if (found !== undefined && 'ok' in found) return found;
  const others = findOtherSources(reading, alsoFrom, kind === 'autoDownload');
  if ('ok' in others) return others;
  const link: LinkRequest | undefined = found && 'source' in found ? { source: found.source, others, port } : undefined;
  const id = crypto.randomUUID();
  const created = createDraft(models, id, edit);
  if ('ok' in created) return created;
  const name = cleanNodeName(edit.title ?? '');
  const draft: GraphNode = name ? { ...created.draft, title: name } : created.draft;
  const { reading: preview } = previewAdd(reading, draft, link);
  const view = preview.view.nodes.find(node => node.id === id);
  let planned: PortPlan | undefined;
  if (view && isProducingView(view) && (draft.kind === 'generate' || draft.kind === 'imageTool') && draft.recipe) {
    const plan = await planRecipe(tools, preview, view, draft.recipe, { ...changes, port: link ? port : undefined });
    if ('ok' in plan) return plan;
    if (draft.kind === 'generate' && plan.recipe.modelMode !== kind) return problem('mode_mismatch', `That model makes ${plan.recipe.modelMode === 'video' ? 'videos' : 'images'}. Use kind "${plan.recipe.modelMode}". Nothing was added.`, { modelId });
    planned = { ...plan, applied: [...created.applied, ...plan.applied] };
  }
  const tool = isToolNode(draft) ? applyToolChanges(draft, changes.settings ?? [], getToolNodeInput(preview, id)) : undefined;
  const isText = draft.kind === 'text';
  const unusedChanges = tool
    ? refuseOthers({ ...changes, modelId }, draft.kind === 'separateStems' ? STEM_FIELDS : TOOL_FIELDS, 'not_used_by_tool')
    : planned ? refuseOthers(changes, RECIPE_FIELDS, 'use_prompt') : draft.kind === 'aiText'
      ? refuseOthers(changes, ['instruction', 'prompt', 'modelId'], 'use_instruction')
      : refuseOthers(changes, isText ? ['text', 'prompt'] : [], isText ? 'not_used_by_text_nodes' : 'not_used_by_tool');
  return {
    ok: true,
    commit: () => {
      const current = edits.read();
      if (current.version !== reading.version) return projectChanged();
      const prepared: GraphNode = tool ? tool.node : planned ? withRecipe(draft, planned.recipe) : draft;
      const checked = previewAdd(current, prepared, link);
      const target = checked.reading.view.nodes.find(candidate => candidate.id === id);
      if (checked.refusal && target) return refuseConnection(checked.reading, checked.refusal, target, port, models, planned?.portModes);
      const drawn = planned && target && isProducingView(target) && hasDrawingChanges(changes)
        ? planDrawings(checked.reading, target, planned, changes, getCanvasMarks()) : planned;
      const node: GraphNode = drawn ? withRecipe(prepared, drawn.recipe) : prepared;
      const wires = listNodeInputs(checked.reading, id);
      const { nodeId, connected = [], skipped = [] } = edits.add(node, getAddPosition(current, link?.source.nodeId), link && {
        from: link.source, ...(others.length > 0 ? { others: others.map(({ source }) => source), port } : { port: wires[0]?.to.port }),
      });
      const links = link && others.length > 0 ? describeLinks({ connected, skipped }, [{ name: from ?? '', source: link.source }, ...others]) : {};
      const addedApplied = tool
        ? [...created.applied, ...tool.applied]
        : drawn?.applied ?? (isText ? [{ field: 'text' as const }] : created.applied);
      return { ok: true, nodeIds: [nodeId], applied: [...addedApplied, ...listNameChange(name || undefined)], refused: [...(tool?.refused ?? drawn?.refused ?? []), ...unusedChanges, ...refusePin(found && 'source' in found ? found.node : undefined, pinItemId)], ...(wires[0] && others.length === 0 ? { port: wires[0].to.port } : {}), ...links };
    },
  };
};

const changedWhilePreparing = () => problem('node_changed', 'The user changed this node while the settings were being prepared, so nothing was changed. Read it again with node_graph get and retry.');

const refusePort = (port: NodeInputPortId, modes: readonly AgentPortMode[] = []): AgentNodeRefusal => ({
  field: 'port', value: port, reason: modes.length === 0 ? 'not_offered_by_model' : modes.length === 1 ? 'would_drop_inputs' : 'several_modes_have_it', ...(modes.length > 0 ? { modes: [...modes] } : {}),
});

const prepareGenerateSet = async (
  tools: NodeEditTools, reading: NodeGraphReading, node: ProducingNodeView, changes: AgentNodeChanges & { port?: NodeInputPortId },
): Promise<PreparedNodeEdit> => {
  const { recipe } = node.node;
  const { modelId, ...toolChanges } = changes;
  const chosen = node.node.kind === 'imageTool' ? chooseToolRecipe(tools.models, node.node, modelId) : { recipe, applied: [] };
  if ('ok' in chosen) return chosen;
  const toolPlan: PortPlan = { recipe: NO_RECIPE, applied: [], refused: refuseOthers(toolChanges, ['pickedItemId'], 'not_used_by_tool') };
  const planned = chosen.recipe ? await planRecipe(tools, reading, node, chosen.recipe, node.node.kind === 'imageTool' ? toolChanges : changes) : toolPlan;
  if ('ok' in planned) return planned;
  const plan: PortPlan = { ...planned, applied: [...chosen.applied, ...planned.applied] };
  const { pickedItemId, port, title } = changes;
  const isPortThere = port !== undefined && hasPort(node, plan.recipe, port);
  const resultIds = node.results.flatMap(({ itemIds }) => itemIds);
  const isResult = pickedItemId !== undefined && resultIds.includes(pickedItemId);
  return {
    ok: true,
    commit: () => {
      const current = tools.edits.read();
      if (current.version !== reading.version) return projectChanged();
      const now = findNodeView(current, toFlowId(reading, node.id));
      if (!now || !isProducingView(now) || stableJson(now.node.recipe) !== stableJson(recipe)) return changedWhilePreparing();
      const planned = recipe && hasDrawingChanges(changes) ? planDrawings(current, now, plan, changes, tools.getCanvasMarks()) : plan;
      const isRecipeChanged = recipe !== undefined && stableJson(planned.recipe) !== stableJson(recipe);
      const isPickChanged = isResult && now.pickedItemId !== pickedItemId;
      const update = { title, ...(isRecipeChanged ? { recipe: planned.recipe } : {}), ...(isPickChanged ? { pickedItemId } : {}) };
      if ((isRecipeChanged || isPickChanged || title !== undefined) && !tools.edits.update(now.id, update)) return unknownNode(toFlowId(reading, node.id));
      return {
        ok: true,
        nodeIds: [toFlowId(current, now.id)],
        applied: [...planned.applied, ...(isPortThere ? [{ field: 'port' as const, value: port }] : []), ...(isResult ? [{ field: 'pickedItemId' as const, value: pickedItemId }] : []), ...listNameChange(title)],
        refused: [
          ...planned.refused,
          ...(port && !isPortThere ? [refusePort(port, plan.portModes)] : []),
          ...(pickedItemId !== undefined && !isResult ? [{ field: 'pickedItemId' as const, value: pickedItemId, reason: 'not_a_result', allowed: resultIds.slice(0, MAX_LISTED_RESULTS) }] : []),
          ...(recipe ? refuseOthers(changes, RECIPE_FIELDS, 'use_prompt') : []),
        ],
      };
    },
  };
};

const prepareToolSet = (
  { edits, models }: NodeEditTools, reading: NodeGraphReading, view: GraphNodeView, node: ToolNode, changes: AgentNodeChanges & { port?: NodeInputPortId },
): PreparedNodeEdit => {
  const { id } = view;
  const stemModel = node.kind === 'separateStems' ? resolveStemModel(models, changes.modelId) : { applied: [] as AgentNodeApplied[] };
  if ('ok' in stemModel) return stemModel;
  const stemStart: ToolNode = node.kind === 'separateStems'
    ? {
      ...node,
      settings: {
        ...node.settings,
        ...('modelId' in stemModel && stemModel.modelId ? { modelId: stemModel.modelId } : {}),
        ...(changes.prompt === undefined ? {} : { prompt: changes.prompt.slice(0, SEED_AUDIO_15_MAX_PROMPT_CHARS) }),
      },
    }
    : node;
  const { node: changed, applied, refused } = applyToolChanges(stemStart, changes.settings ?? [], getToolNodeInput(reading, id));
  const { title, pickedItemId } = changes;
  const resultIds = isProducingView(view) ? view.results.flatMap(({ itemIds }) => itemIds) : [];
  const isResult = node.kind === 'separateStems' && pickedItemId !== undefined && resultIds.includes(pickedItemId);
  const isChanged = stableJson(changed) !== stableJson(node);
  const stemApplied: AgentNodeApplied[] = node.kind === 'separateStems'
    ? [
      ...stemModel.applied,
      ...(changes.prompt === undefined ? [] : [{ field: 'prompt' as const }]),
      ...applied,
      ...(isResult ? [{ field: 'pickedItemId' as const, value: pickedItemId }] : []),
    ]
    : applied;
  const stemRefused: AgentNodeRefusal[] = node.kind === 'separateStems' && pickedItemId !== undefined && !isResult
    ? [{ field: 'pickedItemId', value: pickedItemId, reason: 'not_a_result', allowed: resultIds.slice(0, MAX_LISTED_RESULTS) }]
    : [];
  return {
    ok: true,
    commit: () => {
      const current = edits.read();
      if (current.version !== reading.version) return projectChanged();
      const now = findNodeView(current, toFlowId(reading, id));
      if (!now || stableJson(now.node) !== stableJson(node)) return changedWhilePreparing();
      const isPickChanged = isResult && isProducingView(now) && now.pickedItemId !== pickedItemId;
      if ((isChanged || isPickChanged || title !== undefined) && !edits.update(now.id, {
        title,
        ...(isChanged ? toToolContent(changed) : {}),
        ...(isPickChanged ? { pickedItemId } : {}),
      })) return unknownNode(toFlowId(reading, id));
      return {
        ok: true,
        nodeIds: [toFlowId(current, now.id)],
        applied: [...stemApplied, ...listNameChange(title)],
        refused: [
          ...refused,
          ...stemRefused,
          ...refuseOthers(changes, node.kind === 'separateStems' ? STEM_FIELDS : TOOL_FIELDS, 'not_used_by_tool'),
          ...(changes.port ? [refusePort(changes.port)] : []),
        ],
      };
    },
  };
};

const WRITING_FIELDS = ['instruction', 'prompt', 'modelId', 'text', 'draft'] as const satisfies readonly (keyof AgentNodeChanges)[];

const prepareWritingSet = ({ edits, models }: NodeEditTools, reading: NodeGraphReading, { id, node }: AiTextNodeView, changes: AgentNodeChanges & { port?: NodeInputPortId }): PreparedNodeEdit => {
  const model = checkWritingModel(models, changes.modelId);
  if ('ok' in model) return model;
  const { text, draft, title } = changes;
  const instruction = changes.instruction ?? changes.prompt;
  const isDraftThere = draft !== undefined && node.drafts[draft - 1] !== undefined;
  const isTextUsed = text !== undefined && (draft === undefined || isDraftThere);
  return {
    ok: true,
    commit: () => {
      if (edits.read().version !== reading.version) return projectChanged();
      const isThere = edits.update(id, { title, aiText: {
        ...model, ...(instruction === undefined ? {} : { instruction }), ...(isDraftThere ? { pickedDraft: draft - 1 } : {}), ...(isTextUsed ? { draft: text } : {}),
      } });
      if (!isThere) return unknownNode(id);
      return {
        ok: true, nodeIds: [toFlowId(reading, id)],
        applied: [...listWritingChanges({ ...model, instruction }), ...(isDraftThere ? [{ field: 'draft' as const, value: `${draft}` }] : []), ...(isTextUsed ? [{ field: 'text' as const }] : []), ...listNameChange(title)],
        refused: [
          ...(draft !== undefined && !isDraftThere ? [{ field: 'draft' as const, value: `${draft}`, reason: 'no_such_draft', allowed: node.drafts.map((_, index) => `${index + 1}`) }] : []),
          ...(text !== undefined && !isTextUsed ? [{ field: 'text' as const, reason: 'no_such_draft' }] : []),
          ...refuseOthers(changes, WRITING_FIELDS, 'not_used_by_aiText_nodes'), ...(changes.port ? [refusePort(changes.port)] : []),
        ],
      };
    },
  };
};

const prepareSet = async (tools: NodeEditTools, { nodeId, ...changes }: EditOf<'set'>): Promise<PreparedNodeEdit> => {
  const reading = tools.edits.read();
  const node = findNodeView(reading, nodeId);
  if (!node) return unknownNode(nodeId);
  if (isToolNode(node.node)) return prepareToolSet(tools, reading, node, node.node, changes);
  if (isProducingView(node)) return prepareGenerateSet(tools, reading, node, changes);
  if (node.kind === 'aiText') return prepareWritingSet(tools, reading, node, changes);
  const { title } = changes;
  const isText = node.node?.kind === 'text';
  if (node.kind === 'autoDownload' && title === undefined) return problem('not_editable', 'Only the title of an autoDownload node can be set here. Its folder is chosen by the user: canvas_files choose_save_folder opens the folder picker.');
  if (!isText && title === undefined) return problem('not_editable', 'This node shows a canvas item, so only its title can be set. Wire it into another node instead.');
  const text = isText ? changes.text ?? changes.prompt : undefined;
  return {
    ok: true,
    commit: () => {
      if (tools.edits.read().version !== reading.version) return projectChanged();
      if ((text !== undefined || title !== undefined) && !tools.edits.update(node.id, { text, title })) return unknownNode(nodeId);
      return {
        ok: true, nodeIds: [toFlowId(reading, node.id)], applied: [...(text === undefined ? [] : [{ field: 'text' as const }]), ...listNameChange(title)],
        refused: [...refuseOthers(changes, isText ? ['text', 'prompt'] : [], isText ? 'not_used_by_text_nodes' : 'not_used_by_media_nodes'), ...(changes.port ? [refusePort(changes.port)] : [])],
      };
    },
  };
};

type PortRecipe = { before: NodeRecipe; recipe: NodeRecipe; applied: AgentNodeApplied[] };
type ConnectPlan = { portRecipe?: PortRecipe; portModes?: AgentPortMode[] };

const planConnectMode = async (tools: NodeEditTools, { to, port }: EditOf<'connect'>): Promise<ConnectPlan> => {
  const reading = tools.edits.read();
  const target = findNodeView(reading, to);
  if (!target || !isProducingView(target) || !target.node.recipe) return {};
  const { recipe } = target.node;
  const { portModes, ...planned } = await planPort(tools, reading, target, { recipe, applied: [], refused: [] }, port, {});
  return planned.recipe === recipe ? { portModes } : { portRecipe: { before: recipe, recipe: planned.recipe, applied: planned.applied } };
};

const describeReplaced = (reading: NodeGraphReading, replacedEdgeIds: readonly string[]): Pick<AgentNodeEditOutcome, 'replaced'> => {
  const flowIds = buildFlowIds(reading.view);
  const replaced = reading.view.edges.filter(({ id }) => replacedEdgeIds.includes(id)).map(edge => describeWire(reading, flowIds, edge));
  return replaced.length > 0 ? { replaced } : {};
};

const commitConnect = (
  { edits, models }: NodeEditTools, { from, alsoFrom = [], to, port, pinItemId }: EditOf<'connect'>, { portRecipe, portModes }: ConnectPlan,
): Committed => {
  const reading = edits.read();
  const target = findNodeView(reading, to);
  const found = findSource(reading, from, pinItemId, target?.kind === 'autoDownload');
  if ('ok' in found) return found;
  if (!target) return unknownNode(to);
  if (getViewPorts(target).length === 0) return problem('takes_no_inputs', 'The node in to has no inputs. Wires go into generate, aiText, tool and autoDownload nodes.', { to });
  const others = findOtherSources(reading, alsoFrom, target.kind === 'autoDownload');
  if ('ok' in others) return others;
  if (others.length > 0) {
    if (portRecipe && (!isProducingView(target) || stableJson(target.node.recipe) !== stableJson(portRecipe.before))) return changedWhilePreparing();
    const linked = edits.connectAll([found.source, ...others.map(({ source }) => source)], { nodeId: target.id, port }, portRecipe?.recipe);
    if (linked.connected.length === 0) return refuseConnection(reading, linked.skipped[0].refusal, target, port, models, portModes);
    return {
      ok: true, nodeIds: [toFlowId(reading, target.id)], refused: refusePin(found.node, pinItemId), ...(portRecipe ? { applied: portRecipe.applied } : {}),
      ...describeLinks(linked, [{ name: from, source: found.source }, ...others]),
      ...describeReplaced(reading, linked.connected.flatMap(({ replacedEdgeIds }) => replacedEdgeIds)),
    };
  }
  const portId = port ?? findCompatiblePort(reading.view, found.source, target.id)?.id;
  if (!portId) return refuseConnection(reading, explainNoPort(reading.view, found.source, target.id), target, undefined, models);
  if (portRecipe && (!isProducingView(target) || stableJson(target.node.recipe) !== stableJson(portRecipe.before))) return changedWhilePreparing();
  const result = edits.connect(found.source, { nodeId: target.id, port: portId }, portRecipe?.recipe);
  if (result.ok === false) return refuseConnection(reading, result, target, port, models, portModes);
  return { ok: true, nodeIds: [toFlowId(reading, target.id)], port: portId, refused: refusePin(found.node, pinItemId), ...(portRecipe ? { applied: portRecipe.applied } : {}), ...describeReplaced(reading, result.replacedEdgeIds) };
};

type FoundWire = { target: GraphNodeView; edge: GraphEdgeView; describe: (edges: readonly GraphEdgeView[]) => AgentNodeWire[] };

const findWire = (reading: NodeGraphReading, { from, to, port, pinItemId }: Omit<EditOf<'disconnect'>, 'action'>): FoundWire | AgentNodeProblem => {
  const { view } = reading;
  const target = findNodeView(reading, to);
  if (!target) return unknownNode(to);
  const flowIds = buildFlowIds(view);
  const sourceId = from === undefined ? undefined : findNodeView(reading, from)?.id ?? from;
  const inputs = listNodeInputs(reading, target.id);
  const matches = inputs.filter(edge => (
    (port === undefined || edge.to.port === port)
    && (sourceId === undefined || edge.from.nodeId === sourceId)
    && (pinItemId === undefined || edge.from.itemId === pinItemId || describeWire(reading, flowIds, edge).itemId === pinItemId)
  ));
  const describe = (edges: readonly GraphEdgeView[]) => edges.map(edge => describeWire(reading, flowIds, edge));
  const [edge, ...others] = matches;
  if (!edge) return problem('not_connected', 'No wire like that goes into this node. Nothing was changed.', { inputs: describe(inputs) });
  if (others.length > 0) return problem('several_wires', 'More than one wire matches. Say which with port, from or pinItemId. Nothing was changed.', { matches: describe(matches) });
  return { target, edge, describe };
};

const commitDisconnect = ({ edits }: NodeEditTools, edit: EditOf<'disconnect'>): Committed => {
  const reading = edits.read();
  const found = findWire(reading, edit);
  if ('ok' in found) return found;
  edits.disconnect(found.edge.id);
  return { ok: true, nodeIds: [toFlowId(reading, found.target.id)], disconnected: found.describe([found.edge]) };
};

const commitReorder = ({ edits }: NodeEditTools, { position, ...wire }: EditOf<'reorder'>): Committed => {
  const reading = edits.read();
  const found = findWire(reading, wire);
  if ('ok' in found) return found;
  const { target, edge, describe } = found;
  const { port } = edge.to;
  const wires = listNodeInputs(reading, target.id).filter(({ to }) => to.port === port);
  if (position < 1 || position > wires.length) {
    return problem('position_out_of_range', `This port has ${wires.length} wire${wires.length === 1 ? '' : 's'}, so position goes from 1 to ${wires.length}. Nothing was changed.`, { port, wires: describe(wires) });
  }
  const offset = position - 1 - wires.findIndex(({ id }) => id === edge.id);
  if (offset !== 0 && !edits.reorder(edge.id, offset)) return problem('not_moved', 'This wire could not be moved. Nothing was changed. Read the node again with node_graph get.');
  return { ok: true, nodeIds: [toFlowId(reading, target.id)], port };
};

const commitDuplicate = ({ edits }: NodeEditTools, { nodeId }: EditOf<'duplicate'>): Committed => {
  const node = findNodeView(edits.read(), nodeId);
  if (!node) return unknownNode(nodeId);
  const copyId = edits.duplicate(node.id, DUPLICATE_OFFSET);
  return copyId === null
    ? problem('not_copyable', 'This node only shows a canvas item. Use edit_items duplicate to copy the item. Nothing was changed.', { nodeId })
    : { ok: true, nodeIds: [copyId] };
};

const findUnknown = (reading: NodeGraphReading, ids: readonly string[]): AgentNodeProblem | undefined => {
  const unknownIds = ids.filter(id => !findNodeView(reading, id));
  return unknownIds.length > 0 ? problem('unknown_node', 'Some node ids are not in the node view. Nothing was changed.', { unknownIds }) : undefined;
};

const resolveIds = (reading: NodeGraphReading, ids: readonly string[]): string[] => [...new Set(ids.flatMap(id => findNodeView(reading, id)?.id ?? []))];

const commitMove = ({ edits }: NodeEditTools, { positions }: EditOf<'move'>): Committed => {
  const reading = edits.read();
  const unknown = findUnknown(reading, positions.map(({ nodeId }) => nodeId));
  if (unknown) return unknown;
  const moved = new Map(positions.map(({ nodeId, x, y }) => [findNodeView(reading, nodeId)?.id ?? nodeId, { x, y }]));
  edits.move(moved);
  return { ok: true, nodeIds: [...moved.keys()].map(id => toFlowId(reading, id)) };
};

const commitTidy = ({ edits }: NodeEditTools, { nodeIds }: EditOf<'tidy'>): Committed => {
  const reading = edits.read();
  const unknown = findUnknown(reading, nodeIds ?? []);
  if (unknown) return unknown;
  const ids = nodeIds && resolveIds(reading, nodeIds);
  edits.tidy(ids);
  return { ok: true, nodeIds: (ids ?? reading.view.nodes.map(({ id }) => id)).map(id => toFlowId(reading, id)) };
};

const commitRemove = ({ edits }: NodeEditTools, { nodeIds }: EditOf<'remove'>): Committed => {
  const reading = edits.read();
  const { removedIds, skippedIds } = edits.remove(resolveIds(reading, nodeIds));
  return { ok: true, nodeIds: removedIds.map(id => toFlowId(reading, id)), skippedIds: skippedIds.map(id => toFlowId(reading, id)) };
};

export const prepareNodeEdit = async (tools: NodeEditTools, edit: AgentNodeEdit): Promise<PreparedNodeEdit> => {
  switch (edit.action) {
    case 'add': return prepareAdd(tools, edit);
    case 'set': return prepareSet(tools, edit);
    case 'connect': {
      const plan = await planConnectMode(tools, edit);
      return { ok: true, commit: () => commitConnect(tools, edit, plan) };
    }
    case 'disconnect': return { ok: true, commit: () => commitDisconnect(tools, edit) };
    case 'reorder': return { ok: true, commit: () => commitReorder(tools, edit) };
    case 'duplicate': return { ok: true, commit: () => commitDuplicate(tools, edit) };
    case 'move': return { ok: true, commit: () => commitMove(tools, edit) };
    case 'tidy': return { ok: true, commit: () => commitTidy(tools, edit) };
    case 'group': return { ok: true, commit: () => commitGroup(tools.edits, edit, tools.t) };
    case 'update_group': return { ok: true, commit: () => commitGroupUpdate(tools.edits, edit) };
    case 'ungroup': return { ok: true, commit: () => commitUngroup(tools.edits, edit) };
    case 'bypass':
    case 'unbypass': return { ok: true, commit: () => commitBypass(tools.edits, edit) };
    case 'insert_workflow': return prepareWorkflowInsert(tools, edit);
    default: return { ok: true, commit: () => commitRemove(tools, edit) };
  }
};
