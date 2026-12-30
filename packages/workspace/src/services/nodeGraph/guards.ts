import type { CanvasMediaType, Path, Point } from '../../types';
import { Tool } from '../../types';
import { normalizeCameraSettings } from '../../utils/cameraSettings';
import { isFalModelMode, isGenerationProvider } from '../modelConfig';
import { normalizeStemSeparationSettings } from '../stemSeparationConfig';
import { TRANSCRIPT_LANGUAGE_PATTERN } from '../transcript';
import { cleanGroups, MAX_GROUP_TITLE_CHARS } from './groups';
import { normalizeToolSettings } from './mediaTools';
import { groupKeyOfNodeId, isDerivedNodeId } from './nodeIds';
import { cleanNodeName } from './nodeNames';
import { MAX_DRAFTS, MAX_DRAFT_CHARS, MAX_INSTRUCTION_CHARS, trimToLimit } from './textDrafts';
import { buildToolLookup, followToolNodes } from './toolWires';
import {
  EMPTY_NODE_GRAPH,
  isProducingNode,
  type AiTextNode,
  type DrawingKind,
  type DrawingOwner,
  type GraphEdge,
  type GraphNode,
  type ImageToolKind,
  type NodeGraphState,
  type NodeGroup,
  type NodeGroupColor,
  type NodeInputPortId,
  type NodeRecipe,
  type NodeRecipeExtras,
  type NodeRunRecord,
  type SaveFolder,
  type TextDraftInfo,
} from './types';
import { isRecord } from '../../utils/isRecord';

type JsonRecord = Record<string, unknown>;

const INPUT_PORTS: Record<NodeInputPortId, true> = {
  prompt: true, source: true, start: true, end: true, references: true,
  elements: true, sourceVideo: true, sourceAudio: true, text: true, pictures: true, files: true, media: true,
};
const IMAGE_TOOLS: Record<ImageToolKind, true> = { upscale: true, removeBackground: true, layerize: true };
const MEDIA_TYPES: Record<CanvasMediaType, true> = { image: true, video: true, audio: true };

const GROUP_COLORS: Record<NodeGroupColor, true> = { ...MEDIA_TYPES, text: true };

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPoint = (value: unknown): value is Point => isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y);
const isKeyOf = <Key extends string>(keys: Record<Key, true>, value: unknown): value is Key => (
  typeof value === 'string' && Object.hasOwn(keys, value)
);
const isTool = (value: unknown): value is Tool => Object.values(Tool).some(tool => tool === value);
const isEditTool = (value: unknown): value is NonNullable<NodeRecipeExtras['editTool']> => (
  value === Tool.SELECTION || value === Tool.FREE_SELECTION || value === Tool.ANNOTATE
);

const toList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const toText = (value: unknown): string => (typeof value === 'string' ? value : '');
const toIds = (value: unknown): string[] => toList(value).filter(isId);

const keepFirstById = <Item extends { id: string }>(items: readonly Item[]): Item[] => {
  const seen = new Set<string>();
  return items.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
};

const normalizePath = (value: unknown): Path[] => {
  if (!isRecord(value) || !isTool(value.tool) || typeof value.color !== 'string' || !isFiniteNumber(value.size)) return [];
  const points = toList(value.points).filter(isPoint).map(({ x, y }) => ({ x, y }));
  return [{ points, color: value.color, size: value.size, tool: value.tool }];
};

const DRAWING_KINDS: readonly DrawingKind[] = ['strokes', 'regions', 'contextWindow'];

const normalizeDrawnOn = (value: unknown): NodeRecipeExtras['drawnOn'] => {
  if (!isRecord(value)) return undefined;
  const owners = DRAWING_KINDS.flatMap((kind): [DrawingKind, DrawingOwner][] => {
    const owner = value[kind];
    if (!isRecord(owner) || !isId(owner.itemId)) return [];
    const { itemId, width, height } = owner;
    return [[kind, { itemId, ...(isFiniteNumber(width) && isFiniteNumber(height) ? { width, height } : {}) }]];
  });
  return owners.length > 0 ? Object.fromEntries(owners) : undefined;
};

const normalizeExtras = (value: unknown): NodeRecipeExtras | undefined => {
  if (!isRecord(value)) return undefined;
  const { editAppMode, editTool, editPaths, editPathSpace, originalSourceImageId } = value;
  const drawnOn = normalizeDrawnOn(value.drawnOn);
  const cameraSettings = normalizeCameraSettings(value.cameraSettings);
  const extras: NodeRecipeExtras = {
    ...(editAppMode === 'CANVAS' || editAppMode === 'ANNOTATE' ? { editAppMode } : {}),
    ...(isEditTool(editTool) ? { editTool } : {}),
    ...(Array.isArray(editPaths) ? { editPaths: editPaths.flatMap(normalizePath) } : {}),
    ...(Array.isArray(editPaths) && editPathSpace === 'picture' ? { editPathSpace } : {}),
    ...(isId(originalSourceImageId) ? { originalSourceImageId } : {}),
    ...(drawnOn ? { drawnOn } : {}),
    ...(cameraSettings ? { cameraSettings } : {}),
  };
  return Object.keys(extras).length > 0 ? extras : undefined;
};

const normalizeRecipe = (value: unknown): NodeRecipe | undefined => {
  if (!isRecord(value) || !isGenerationProvider(value.provider) || !isFalModelMode(value.modelMode) || typeof value.modelId !== 'string') {
    return undefined;
  }
  const extras = normalizeExtras(value.extras);
  return {
    provider: value.provider,
    modelId: value.modelId,
    modelMode: value.modelMode,
    prompt: toText(value.prompt),
    options: isRecord(value.options) ? value.options : {},
    ...(extras ? { extras } : {}),
  };
};

const normalizeDraftInfo = (value: unknown): TextDraftInfo => {
  if (!isRecord(value)) return {};
  return {
    ...(typeof value.signature === 'string' ? { signature: value.signature } : {}),
    ...(typeof value.modelId === 'string' ? { modelId: value.modelId } : {}),
    ...(value.isEdited === true ? { isEdited: true } : {}),
  };
};

const normalizeDrafts = ({ drafts, draftInfo, pickedDraft }: JsonRecord): Pick<AiTextNode, 'drafts' | 'draftInfo' | 'pickedDraft'> => {
  const info = toList(draftInfo);
  const all = toList(drafts).flatMap((draft, index) => (
    typeof draft === 'string' ? [{ index, text: trimToLimit(draft, MAX_DRAFT_CHARS), info: normalizeDraftInfo(info[index]) }] : []
  ));
  const picked = all.findIndex(({ index }) => index === pickedDraft);
  const start = picked < 0 ? all.length - MAX_DRAFTS : Math.min(picked, all.length - MAX_DRAFTS);
  const kept = all.slice(Math.max(0, start), Math.max(0, start) + MAX_DRAFTS);
  return {
    drafts: kept.map(({ text }) => text),
    pickedDraft: Math.max(0, kept.findIndex(({ index }) => index === pickedDraft)),
    ...(info.length > 0 && kept.length > 0 ? { draftInfo: kept.map(draft => draft.info) } : {}),
  };
};

const MAX_FOLDER_CHARS = 255;

const normalizeFolder = (value: unknown): SaveFolder | undefined => (
  isRecord(value) && isId(value.id) && value.id.length <= MAX_FOLDER_CHARS && isId(value.name)
    ? { id: value.id, name: value.name.slice(0, MAX_FOLDER_CHARS) }
    : undefined
);

const normalizeNode = (value: unknown): GraphNode[] => {
  if (!isRecord(value) || !isId(value.id) || isDerivedNodeId(value.id)) return [];
  const base = {
    id: value.id,
    ...(typeof value.title === 'string' ? { title: value.title } : {}),
    ...(isFiniteNumber(value.createdAt) ? { createdAt: value.createdAt } : {}),
  };
  const step = { ...base, ...(value.bypassed === true ? { bypassed: true as const } : {}) };
  const result = {
    ...(isId(value.adoptedGroupKey) ? { adoptedGroupKey: value.adoptedGroupKey } : {}),
    ...(isId(value.pickedItemId) ? { pickedItemId: value.pickedItemId } : {}),
  };
  const recipe = normalizeRecipe(value.recipe);
  const folder = normalizeFolder(value.folder);
  switch (value.kind) {
    case 'media':
      return [{ ...base, kind: 'media', itemId: null, ...(isKeyOf(MEDIA_TYPES, value.accepts) ? { accepts: value.accepts } : {}) }];
    case 'text':
      return [{ ...base, kind: 'text', text: toText(value.text) }];
    case 'aiText':
      return [{
        ...step, kind: 'aiText', instruction: trimToLimit(toText(value.instruction), MAX_INSTRUCTION_CHARS), llmModelId: toText(value.llmModelId), ...normalizeDrafts(value),
      }];
    case 'autoDownload':
      return [{ ...step, kind: 'autoDownload', ...(folder ? { folder } : {}) }];
    case 'generate':
      return recipe ? [{ ...step, ...result, kind: 'generate', recipe }] : [];
    case 'imageTool':
      return isKeyOf(IMAGE_TOOLS, value.tool)
        ? [{ ...step, ...result, kind: 'imageTool', tool: value.tool, ...(recipe ? { recipe } : {}) }]
        : [];
    case 'mediaTool': {
      const settings = normalizeToolSettings(value.settings);
      return settings ? [{ ...step, kind: 'mediaTool', settings, ...(isId(value.pickedItemId) ? { pickedItemId: value.pickedItemId } : {}) }] : [];
    }
    case 'separateStems':
      return [{
        ...step,
        kind: 'separateStems',
        settings: normalizeStemSeparationSettings(value.settings),
        ...(isId(value.pickedItemId) ? { pickedItemId: value.pickedItemId } : {}),
      }];
    case 'transcribe': {
      const { language } = value;
      return [{ ...step, kind: 'transcribe', ...(typeof language === 'string' && TRANSCRIPT_LANGUAGE_PATTERN.test(language) ? { language } : {}) }];
    }
    default:
      return [];
  }
};

const normalizeEdge = (value: unknown, nodeIds: ReadonlySet<string>): GraphEdge[] => {
  if (!isRecord(value) || !isId(value.id) || !isRecord(value.from) || !isRecord(value.to)) return [];
  const { from, to } = value;
  if (!isId(from.nodeId) || !isId(to.nodeId) || !nodeIds.has(to.nodeId) || from.nodeId === to.nodeId || !isKeyOf(INPUT_PORTS, to.port)) return [];
  const hasSource = isId(from.itemId) || nodeIds.has(from.nodeId) || isDerivedNodeId(from.nodeId);
  if (!hasSource) return [];
  return [{
    id: value.id,
    from: { nodeId: from.nodeId, ...(isId(from.itemId) ? { itemId: from.itemId } : {}) },
    to: { nodeId: to.nodeId, port: to.port, order: isFiniteNumber(to.order) ? to.order : 0 },
  }];
};

const normalizeRun = (value: unknown): NodeRunRecord[] => {
  if (!isRecord(value) || !isId(value.runId)) return [];
  const itemIds = toIds(value.itemIds);
  return itemIds.length > 0 ? [{
    runId: value.runId, itemIds, signature: toText(value.signature), at: isFiniteNumber(value.at) ? value.at : 0,
    ...(isId(value.resultRevision) ? { resultRevision: value.resultRevision } : {}),
  }] : [];
};

const keepOneResult = (records: readonly NodeRunRecord[]): NodeRunRecord[] => {
  const [first, ...others] = records;
  if (!first) return [];
  const newest = others.reduce((latest, record) => (record.at >= latest.at ? record : latest), first);
  return [{ ...newest, itemIds: newest.itemIds.slice(0, 1) }];
};

const normalizeGroup = (value: unknown): NodeGroup[] => (
  isRecord(value) && isId(value.id) ? [{
    id: value.id,
    title: toText(value.title).slice(0, MAX_GROUP_TITLE_CHARS),
    color: isKeyOf(GROUP_COLORS, value.color) ? value.color : 'image',
    nodeIds: toIds(value.nodeIds),
  }] : []
);

export const normalizeNodeGraph = (value: unknown): NodeGraphState => {
  if (!isRecord(value) || value.version !== 1) return EMPTY_NODE_GRAPH;
  const nodes = keepFirstById(toList(value.nodes).flatMap(normalizeNode));
  const nodeIds = new Set(nodes.map(node => node.id));
  const producingNodes = new Map(nodes.filter(isProducingNode).map(node => [node.id, node]));
  const positions = Object.entries(isRecord(value.positions) ? value.positions : {}).flatMap(([nodeId, point]) => (
    isPoint(point) && (nodeIds.has(nodeId) || isDerivedNodeId(nodeId)) ? [[nodeId, { x: point.x, y: point.y }] as const] : []
  ));
  const runs = Object.entries(isRecord(value.runs) ? value.runs : {}).flatMap(([nodeId, records]) => {
    const node = producingNodes.get(nodeId);
    const valid = node ? toList(records).flatMap(normalizeRun) : [];
    const kept = node?.kind === 'mediaTool' ? keepOneResult(valid) : valid;
    return kept.length > 0 ? [[nodeId, kept] as const] : [];
  });
  const folded = Object.entries(isRecord(value.folded) ? value.folded : {}).flatMap(([nodeId, isFolded]) => (
    isFolded === true && (nodeIds.has(nodeId) || isDerivedNodeId(nodeId)) ? [[nodeId, true] as const] : []
  ));
  const mediaNames = Object.entries(isRecord(value.mediaNames) ? value.mediaNames : {}).flatMap(([nodeId, name]) => (
    cleanNodeName(toText(name)) && isDerivedNodeId(nodeId) && !groupKeyOfNodeId(nodeId) ? [[nodeId, cleanNodeName(toText(name))] as const] : []
  ));
  const groups = cleanGroups(keepFirstById(toList(value.groups).flatMap(normalizeGroup)), nodeIds);
  return {
    version: 1,
    nodes,
    edges: followToolNodes(keepFirstById(toList(value.edges).flatMap(edge => normalizeEdge(edge, nodeIds))), buildToolLookup(nodes)),
    positions: Object.fromEntries(positions),
    runs: Object.fromEntries(runs),
    ...(folded.length > 0 ? { folded: Object.fromEntries(folded) } : {}),
    ...(mediaNames.length > 0 ? { mediaNames: Object.fromEntries(mediaNames) } : {}),
    ...(groups.length > 0 ? { groups } : {}),
  };
};
