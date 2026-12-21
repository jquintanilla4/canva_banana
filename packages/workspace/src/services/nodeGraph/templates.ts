import { canBypass } from './bypass';
import type { CanvasMediaType, Point } from '../../types';
import { canReach, getOutputType, getViewPorts } from './connections';
import { deriveGraphView, type GraphNodeView, type GraphView } from './deriveGraph';
import { clearDrawings, listDrawings, withExtras } from './drawings';
import type { CreateId } from './graphEdits';
import { getGroupFrame, listGroups } from './groups';
import { normalizeNodeGraph } from './guards';
import { isDerivedNodeId } from './nodeIds';
import { findFreePosition, spreadNodes } from './layout';
import { ALL_OPEN, withRoomForResults } from './nodeMetrics';
import { getNodeTitle } from './nodePresentation';
import { BASE_RECIPE_OPTIONS } from './recipeOptions';
import { getPickedDraft } from './textDrafts';
import { EMPTY_NODE_GRAPH, isProducingNode, type GraphEdge, type GraphNode, type MediaSlotNode, type NodeGraphState, type NodeGroup, type NodeRecipe } from './types';
import { isRecord } from '../../utils/isRecord';

export const TEMPLATE_LIMITS = Object.freeze({ templates: 100, bytes: 256 * 1024, nodes: 200, edges: 1_000, groups: 50, nameChars: 80, textChars: 20_000, depth: 12, titleChars: 200, reach: 1_000_000 });

const FILE_KIND = 'canva-banana-workflow';
const FILE_VERSION = 1;
const SLOT_COLUMN_STEP = 386;
const SLOT_ROW_STEP = 260;

export type WorkflowTemplate = {
  id: string;
  name: string;
  createdAt: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  positions: Record<string, Point>;
  groups: NodeGroup[];
};

export type TemplateProblem = 'nothing_to_save' | 'too_large' | 'malformed' | 'newer_version';
type TemplateResult = { ok: true; template: WorkflowTemplate } | { ok: false; reason: TemplateProblem };

type TemplateDetails = Pick<WorkflowTemplate, 'id' | 'name' | 'createdAt'>;
const refuse = (reason: TemplateProblem): TemplateResult => ({ ok: false, reason });

export const cleanTemplateName = (name: string): string => [...name.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()].slice(0, TEMPLATE_LIMITS.nameChars).join('').trim();

const cleanRecipe = (recipe: NodeRecipe): NodeRecipe => {
  const { cameraSettings } = recipe.extras ?? {};
  const cleared = withExtras(clearDrawings(recipe, listDrawings(recipe).map(({ kind }) => kind)), { cameraSettings });
  const { flux3KeyframeTimings: _timings, ideogram46ContextWindowBox: _box, sessionId: _session, seedanceArkSettings, ...options } = cleared.options;
  const { assets: _assets, ...arkSettings } = seedanceArkSettings ?? {};
  return { ...cleared, options: { ...options, ...(Object.keys(arkSettings).length > 0 ? { seedanceArkSettings: arkSettings } : {}) } };
};

const cleanNode = (node: GraphNode, id: string): GraphNode => {
  const base = { id, ...(node.title?.trim() ? { title: node.title } : {}), ...(node.bypassed && canBypass(node) ? { bypassed: node.bypassed } : {}) };
  switch (node.kind) {
    case 'media': return { ...base, kind: 'media', itemId: null, ...(node.accepts ? { accepts: node.accepts } : {}) };
    case 'text': return { ...base, kind: 'text', text: node.text };
    case 'aiText': return { ...base, kind: 'aiText', instruction: node.instruction, llmModelId: node.llmModelId, drafts: [], pickedDraft: 0 };
    case 'autoDownload': return { ...base, kind: 'autoDownload', ...(node.folder ? { folder: node.folder } : {}) };
    case 'imageTool': return { ...base, kind: 'imageTool', tool: node.tool, ...(node.recipe ? { recipe: cleanRecipe(node.recipe) } : {}) };
    case 'mediaTool': return { ...base, kind: 'mediaTool', settings: node.settings };
    case 'separateStems': return { ...base, kind: 'separateStems', settings: node.settings };
    case 'transcribe': return { ...base, kind: 'transcribe', ...(node.language ? { language: node.language } : {}) };
    default: return { ...base, kind: 'generate', recipe: cleanRecipe(node.recipe) };
  }
};

const createSlot = (id: string, accepts: CanvasMediaType | undefined, title?: string): MediaSlotNode => ({
  id, ...(title ? { title } : {}), kind: 'media', itemId: null, ...(accepts ? { accepts } : {}),
});

const toTemplateNode = (view: GraphNodeView, id: string): GraphNode => {
  if (view.kind !== 'media') return cleanNode(view.node, id);
  return createSlot(id, view.itemId === null ? view.node?.accepts : view.mediaType, getNodeTitle(view));
};

const toOutsideSource = (view: GraphNodeView, id: string): GraphNode => {
  const title = getNodeTitle(view);
  const named = title ? { title } : {};
  if (view.kind === 'text') return { id, ...named, kind: 'text', text: view.node.text };
  if (view.kind === 'aiText') return { id, ...named, kind: 'text', text: getPickedDraft(view.node) ?? '' };
  if (view.kind === 'transcribe') return { id, ...named, kind: 'text', text: '' };
  const type = getOutputType(view);
  if (view.kind === 'media' && view.itemId === null) return createSlot(id, view.node?.accepts, title);
  return createSlot(id, type === 'text' ? undefined : type, title);
};

const measure = (template: Pick<WorkflowTemplate, 'nodes' | 'edges' | 'positions' | 'groups'>): GraphView => deriveGraphView([], {
  ...EMPTY_NODE_GRAPH, nodes: template.nodes, edges: template.edges, positions: template.positions, groups: template.groups,
}, ALL_OPEN);

const countBytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

export const createTemplate = ({ nodes, edges, positions, groups }: GraphView, nodeIds: readonly string[], details: TemplateDetails): TemplateResult => {
  const chosen = nodes
    .filter(({ id }) => nodeIds.includes(id))
    .sort((first, second) => positions[first.id].x - positions[second.id].x || positions[first.id].y - positions[second.id].y);
  if (chosen.length === 0) return refuse('nothing_to_save');
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  const names = new Map(chosen.map(({ id }, index) => [id, `n${index + 1}`]));
  const outside = new Map<string, { node: GraphNode; position: Point }>();
  const left = Math.min(...chosen.map(({ id }) => positions[id].x));
  const top = Math.min(...chosen.map(({ id }) => positions[id].y));

  const getSourceName = ({ from }: GraphEdge): string | undefined => {
    const inside = names.get(from.nodeId);
    if (inside) return inside;
    const source = nodesById.get(from.nodeId);
    if (!source) return undefined;
    const key = JSON.stringify([from.nodeId, from.itemId ?? null]);
    const known = outside.get(key);
    if (known) return known.node.id;
    const name = `n${chosen.length + outside.size + 1}`;
    outside.set(key, { node: toOutsideSource(source, name), position: { x: left - SLOT_COLUMN_STEP, y: top + outside.size * SLOT_ROW_STEP } });
    return name;
  };

  const wires = new Set<string>();
  const kept = [...edges].sort((first, second) => first.to.order - second.to.order).flatMap((edge): GraphEdge[] => {
    const to = names.get(edge.to.nodeId);
    if (!to || edge.missing || nodesById.get(edge.to.nodeId)?.kind === 'media') return [];
    const from = getSourceName(edge);
    const key = `${from}>${to}.${edge.to.port}`;
    if (!from || wires.has(key)) return [];
    wires.add(key);
    return [{ id: `w${wires.size}`, from: { nodeId: from }, to: { nodeId: to, port: edge.to.port, order: edge.to.order } }];
  });

  const placed = new Map([...names].map(([id, name]) => [name, positions[id]] as const));
  outside.forEach(({ node, position }) => placed.set(node.id, position));
  const origin = { x: Math.min(...[...placed.values()].map(({ x }) => x)), y: Math.min(...[...placed.values()].map(({ y }) => y)) };
  const template: WorkflowTemplate = {
    ...details,
    nodes: [...chosen.map(view => toTemplateNode(view, names.get(view.id) ?? view.id)), ...[...outside.values()].map(({ node }) => node)],
    edges: kept,
    positions: Object.fromEntries([...placed].map(([name, { x, y }]) => [name, { x: Math.round(x - origin.x), y: Math.round(y - origin.y) }])),
    groups: groups.filter(group => group.nodeIds.every(id => names.has(id))).map(({ title, color, nodeIds: members }, index) => ({
      id: `g${index + 1}`, title, color, nodeIds: members.flatMap(id => names.get(id) ?? []),
    })),
  };
  return isWithinLimits(template) ? parseTemplate(template) : refuse('too_large');
};

const isWithinLimits = ({ nodes, edges, groups, ...template }: WorkflowTemplate): boolean => (
  nodes.length <= TEMPLATE_LIMITS.nodes && edges.length <= TEMPLATE_LIMITS.edges && groups.length <= TEMPLATE_LIMITS.groups
  && countBytes({ ...template, nodes, edges, groups }) <= TEMPLATE_LIMITS.bytes && isPlainData(nodes)
);

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const isPlainData = (value: unknown, depth = 0): boolean => {
  if (value === null || value === undefined || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return value.length <= TEMPLATE_LIMITS.textChars;
  if (depth >= TEMPLATE_LIMITS.depth || typeof value !== 'object') return false;
  return Object.entries(value).every(([key, entry]) => !UNSAFE_KEYS.has(key) && isPlainData(entry, depth + 1));
};

const hasSafePlaces = ({ nodes, positions }: NodeGraphState): boolean => nodes.every(({ id }) => (
  Object.hasOwn(positions, id) && Math.abs(positions[id].x) <= TEMPLATE_LIMITS.reach && Math.abs(positions[id].y) <= TEMPLATE_LIMITS.reach
));

const hasSoundWires = ({ nodes, edges }: NodeGraphState): boolean => {
  const kinds = new Map(nodes.map(({ id, kind }) => [id, kind]));
  return edges.every(({ from, to }) => {
    const target = kinds.get(to.nodeId);
    return kinds.has(from.nodeId) && from.itemId === undefined && target !== 'media' && target !== 'text' && !canReach(edges, to.nodeId, from.nodeId);
  });
};

const hasSoundGroups = (groups: readonly NodeGroup[], given: unknown): boolean => {
  if (given === undefined) return true;
  return Array.isArray(given) && given.length === groups.length
    && given.every((group: unknown, index) => isRecord(group) && Array.isArray(group.nodeIds) && group.nodeIds.length === groups[index].nodeIds.length);
};

const shapeOf = (value: unknown): string => (Array.isArray(value) ? 'array' : typeof value);

const hasExpectedOptions = ({ options }: NodeRecipe): boolean => {
  const known = new Map<string, unknown>(Object.entries(BASE_RECIPE_OPTIONS));
  return Object.entries(options).every(([key, value]) => {
    const usual = known.get(key);
    return value === null || value === undefined || usual === null || usual === undefined || shapeOf(value) === shapeOf(usual);
  });
};

const hasSoundNodes = ({ nodes, groups = [] }: NodeGraphState): boolean => (
  nodes.every(({ id, title = '' }) => !isDerivedNodeId(id) && title.length <= TEMPLATE_LIMITS.titleChars)
  && nodes.every(node => !isProducingNode(node) || !node.recipe || hasExpectedOptions(node.recipe))
  && groups.every(({ nodeIds }) => !nodeIds.some(isDerivedNodeId))
);

const canBeShown = (template: WorkflowTemplate): boolean => {
  try {
    const { nodes, sizes } = measure(template);
    return nodes.every(node => getViewPorts(node) && Number.isFinite(sizes[node.id].height));
  } catch {
    return false;
  }
};

export const parseTemplate = (value: unknown): TemplateResult => {
  if (!isRecord(value) || !isPlainData(value)) return refuse('malformed');
  const { id, name, createdAt, nodes, edges, positions, groups } = value;
  if (typeof id !== 'string' || !id || id.length > 100 || typeof name !== 'string' || typeof createdAt !== 'number' || !Array.isArray(nodes) || !Array.isArray(edges)) return refuse('malformed');
  const cleanName = cleanTemplateName(name);
  if (!cleanName || nodes.length === 0) return refuse('malformed');
  if (nodes.length > TEMPLATE_LIMITS.nodes || edges.length > TEMPLATE_LIMITS.edges || (Array.isArray(groups) && groups.length > TEMPLATE_LIMITS.groups) || countBytes(value) > TEMPLATE_LIMITS.bytes) return refuse('too_large');
  const graph = normalizeNodeGraph({ version: 1, nodes, edges, positions, groups });
  const isWhole = graph.nodes.length === nodes.length && graph.edges.length === edges.length && hasSoundGroups(listGroups(graph), groups);
  if (!isWhole || !hasSoundNodes(graph) || !hasSafePlaces(graph) || !hasSoundWires(graph)) return refuse('malformed');
  try {
    const template: WorkflowTemplate = {
      id, name: cleanName, createdAt, nodes: graph.nodes.map(node => cleanNode(node, node.id)), edges: graph.edges, positions: graph.positions, groups: [...listGroups(graph)],
    };
    return canBeShown(template) ? { ok: true, template } : refuse('malformed');
  } catch {
    return refuse('malformed');
  }
};

const withoutFolder = (node: GraphNode): GraphNode => {
  if (node.kind !== 'autoDownload') return node;
  const { folder: _folder, ...rest } = node;
  return rest;
};

export const serializeTemplateFile = ({ id: _id, nodes, ...template }: WorkflowTemplate): string => JSON.stringify({
  kind: FILE_KIND, version: FILE_VERSION, workflow: { ...template, nodes: nodes.map(withoutFolder) },
}, null, 2);

export const parseTemplateFile = (text: string, createId: CreateId): TemplateResult => {
  if (text.length > TEMPLATE_LIMITS.bytes * 2) return refuse('too_large');
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return refuse('malformed');
  }
  if (!isRecord(file) || file.kind !== FILE_KIND || !isRecord(file.workflow)) return refuse('malformed');
  if (typeof file.version === 'number' && file.version > FILE_VERSION) return refuse('newer_version');
  return file.version === FILE_VERSION ? parseTemplate({ ...file.workflow, id: createId() }) : refuse('malformed');
};

type Box = Point & { width: number; height: number };

const frameOf = (boxes: readonly Box[]): Box => {
  const x = Math.min(...boxes.map(box => box.x));
  const y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
};

const listBoxes = ({ nodes, positions, groups }: GraphView, sizes: GraphView['sizes']): Box[] => {
  const boxOf = (id: string): Box => ({ ...positions[id], ...sizes[id] });
  return [...nodes.map(({ id }) => boxOf(id)), ...groups.flatMap(({ nodeIds }) => getGroupFrame(nodeIds.map(boxOf)) ?? [])];
};

export const insertTemplate = (
  graph: NodeGraphState, view: GraphView, template: WorkflowTemplate, { center, at }: { center: Point; at: number }, createId: CreateId,
): { graph: NodeGraphState; nodeIds: string[] } => {
  const ids = new Map(template.nodes.map(({ id }) => [id, createId()]));
  const idOf = (id: string): string => ids.get(id) ?? id;
  const measured = measure(template);
  const roomy = withRoomForResults(measured.nodes, measured.sizes);
  const spread = { ...measured, positions: spreadNodes(measured, new Set(ids.keys())) };
  const frame = frameOf(listBoxes(spread, roomy));
  const visible = frameOf(listBoxes(spread, measured.sizes));
  const taken = listBoxes(view, view.sizes).map((box, index) => ({ id: `${index}`, box }));
  const spot = findFreePosition({
    nodes: taken, edges: [], positions: Object.fromEntries(taken.map(({ id, box: { x, y } }) => [id, { x, y }])),
    sizes: Object.fromEntries(taken.map(({ id, box: { width, height } }) => [id, { width, height }])),
  }, frame, { x: center.x - visible.width / 2, y: center.y - visible.height / 2 });
  const offset = { x: spot.x - frame.x, y: spot.y - frame.y };
  const groups = template.groups.map(({ title, color, nodeIds }): NodeGroup => ({ id: createId(), title, color, nodeIds: nodeIds.map(idOf) }));
  return {
    nodeIds: [...ids.values()],
    graph: {
      ...graph,
      nodes: [...graph.nodes, ...template.nodes.map((node, index) => ({ ...node, id: idOf(node.id), createdAt: at + index }))],
      edges: [...graph.edges, ...template.edges.map(({ from, to }) => ({ id: createId(), from: { nodeId: idOf(from.nodeId) }, to: { ...to, nodeId: idOf(to.nodeId) } }))],
      positions: { ...graph.positions, ...Object.fromEntries(template.nodes.map(({ id }) => [idOf(id), { x: spread.positions[id].x + offset.x, y: spread.positions[id].y + offset.y }])) },
      ...(graph.groups || groups.length > 0 ? { groups: [...listGroups(graph), ...groups] } : {}),
    },
  };
};
