import type { CanvasImage } from '../../types';
import { getOutputType, getViewPorts } from './connections';
import { getMisplacedDrawings } from './drawings';
import { listNodeChips } from './nodeChips';
import { isProducingView, type AiTextNodeView, type GraphEdgeView, type GraphNodeView, type ProducingNodeView } from './deriveGraph';
import { buildNodeModelControls, buildStoredControlsInput, getExtraPromptFields, type NodeControlsContext } from './nodeControls';
import { resolveNodeInputs } from './recipe';
import type { RecipeInputIds } from './recipeOptions';
import { arrangeSettings, hasSectionTitle } from './settingRows';
import { getPickedDraft } from './textDrafts';
import { findUnfinishedWork } from './unfinishedWork';
import { getToolInput, listToolNotes, UNKNOWN_INPUT } from './toolSettings';
import { listStemControls, type StemSeparationSettings } from '../stemSeparationConfig';
import type { ImageToolKind, MediaToolSettings, NodeGraphState, NodeInputPortId, NodeRecipe } from './types';

export type NodeSize = { width: number; height: number };
export type NodeOpenState = { showSettings: boolean; reopenedIds: ReadonlySet<string> };

export const ALL_OPEN: NodeOpenState = { showSettings: true, reopenedIds: new Set() };

export const isNodeOpen = (graph: NodeGraphState, { showSettings, reopenedIds }: NodeOpenState, { nodeId, flowId }: { nodeId: string; flowId: string }): boolean => (
  showSettings ? !graph.folded?.[nodeId] : reopenedIds.has(flowId)
);

export const NODE_PARTS = {
  header: 32,
  portRow: 23,
  portsTop: 6,
  portsBottom: 4,
  row: 28,
  sectionTitle: 24,
  textMargin: 12,
  textSource: 18,
  fieldLabel: 18,
  previewMargin: 12,
  strip: 48,
  footer: 45,
  draftStrip: 32,
  side: 10,
  emptySlot: 132,
  folded: 76,
  chips: 32,
  drawingNotice: 88,
  unfinished: 40,
  toolTop: 4,
  toolStageMargin: 8,
  toolLine: 22,
  trimBar: 42,
} as const;

const {
  header, portRow, portsTop, portsBottom, row, sectionTitle, textMargin, textSource, fieldLabel, previewMargin, strip, footer, draftStrip, side, emptySlot, folded, chips,
  drawingNotice, unfinished, toolTop, toolStageMargin, toolLine, trimBar,
} = NODE_PARTS;

type TextBox = { charactersPerLine: number; minLines: number; maxLines: number };

const TEXT_LINE = 18;
const TEXT_PADDING = 18;
const WIDE_CHARACTER = /[ᄀ-ᇿ⺀-鿿가-힯豈-﫿＀-｠]/g;
const PROMPT_BOX: TextBox = { charactersPerLine: 48, minLines: 3, maxLines: 7 };
const ADDED_PROMPT_BOX: TextBox = { ...PROMPT_BOX, minLines: 2 };
const WIRED_TEXT_BOX: TextBox = { ...PROMPT_BOX, minLines: 1, maxLines: 3 };
const EXTRA_PROMPT_BOX: TextBox = { ...PROMPT_BOX, minLines: 2, maxLines: 3 };
const INSTRUCTION_BOX: TextBox = { ...PROMPT_BOX, minLines: 3, maxLines: 6 };
const DRAFT_BOX: TextBox = { ...PROMPT_BOX, minLines: 4, maxLines: 12 };
const TEXT_BOX: TextBox = { charactersPerLine: 40, minLines: 5, maxLines: 14 };

const NARROW_WIDTH = 290;
const IMAGE_WIDTH = 336;
const VIDEO_WIDTH = 360;
const MIN_PREVIEW_HEIGHT = 100;
const SOUND_PREVIEW_HEIGHT = 76;
const MAX_KNOWN_SHAPES = 8;

export const getNodeWidth = (view: GraphNodeView): number => {
  if (view.kind === 'aiText' || view.kind === 'mediaTool' || view.kind === 'transcribe' || view.kind === 'separateStems') return IMAGE_WIDTH;
  if (view.kind !== 'generate') return NARROW_WIDTH;
  return getOutputType(view) === 'video' ? VIDEO_WIDTH : IMAGE_WIDTH;
};

const getTextHeight = (text: string, { charactersPerLine, minLines, maxLines }: TextBox): number => {
  const lines = text.split('\n').reduce((count, line) => {
    const width = line.length + (line.match(WIDE_CHARACTER)?.length ?? 0);
    return count + Math.max(1, Math.ceil(width / charactersPerLine));
  }, 0);
  return Math.min(maxLines, Math.max(minLines, lines)) * TEXT_LINE + TEXT_PADDING;
};

export const getExtraPromptHeight = (text: string): number => getTextHeight(text, EXTRA_PROMPT_BOX);

export const getInstructionHeight = (text: string): number => getTextHeight(text, INSTRUCTION_BOX);

export const getDraftHeight = (text = ''): number => getTextHeight(text, DRAFT_BOX);

export const getPreviewHeight = ({ naturalWidth, naturalHeight, mediaType }: CanvasImage, nodeWidth: number): number => {
  if (mediaType === 'audio') return SOUND_PREVIEW_HEIGHT;
  if (naturalWidth <= 0 || naturalHeight <= 0) return MIN_PREVIEW_HEIGHT;
  const width = nodeWidth - side * 2;
  return Math.round(Math.min(width, Math.max(MIN_PREVIEW_HEIGHT, (width * naturalHeight) / naturalWidth)));
};

export const TOOL_STAGE_WIDTH = IMAGE_WIDTH - side * 2;

export type CropStage = { height: number; image: { left: number; top: number; width: number; height: number } };

export const getCropStage = (item: CanvasImage | undefined): CropStage => {
  const isKnown = item !== undefined && item.naturalWidth > 0 && item.naturalHeight > 0;
  const size = isKnown ? { width: item.naturalWidth, height: item.naturalHeight } : UNKNOWN_INPUT;
  const height = isKnown ? getPreviewHeight(item, IMAGE_WIDTH) : Math.round(TOOL_STAGE_WIDTH * size.height / size.width);
  const scale = Math.min(TOOL_STAGE_WIDTH / size.width, height / size.height);
  const image = { width: size.width * scale, height: size.height * scale };
  return { height, image: { ...image, left: (TOOL_STAGE_WIDTH - image.width) / 2, top: (height - image.height) / 2 } };
};

export const getPortCenter = (index: number, count: number, isOpen: boolean): number => (
  isOpen ? header + portsTop + portRow * (index + 0.5) : folded * ((index + 1) / (count + 1))
);

export const listInputPortIds = (view: GraphNodeView, edges: readonly GraphEdgeView[]): NodeInputPortId[] => [
  ...new Set([...getViewPorts(view).map(({ id }) => id), ...edges.map(({ to }) => to.port)]),
];

const shapesByRecipe = new WeakMap<NodeRecipe, Map<string, number>>();

const measureSettings = (context: NodeControlsContext): number => {
  const { recipe } = context;
  const controls = buildStoredControlsInput(context);
  const { secondShot, negative } = getExtraPromptFields(recipe, controls);
  const extras = [...(secondShot ? [recipe.options.klingV3MultiPrompt ?? ''] : []), ...(negative ? [recipe.options.negativePrompt ?? ''] : [])];
  return extras.reduce((height, text) => height + fieldLabel + getExtraPromptHeight(text) + textMargin, 0)
    + arrangeSettings(buildNodeModelControls(context, controls)).reduce((height, section) => (
      height + (hasSectionTitle(section) ? sectionTitle : 0) + section.rows.length * row
    ), 0);
};

const measureKnownSettings = (recipe: NodeRecipe, prompt: string, ids: RecipeInputIds, tool: ImageToolKind | undefined): number => {
  const known = shapesByRecipe.get(recipe) ?? new Map<string, number>();
  const key = JSON.stringify([ids, prompt === recipe.prompt ? null : prompt]);
  const height = known.get(key) ?? measureSettings({ recipe, prompt, ids, tool });
  if (known.size >= MAX_KNOWN_SHAPES) known.clear();
  known.set(key, height);
  shapesByRecipe.set(recipe, known);
  return height;
};

type MeasureContext = {
  edges: readonly GraphEdgeView[];
  itemsById: ReadonlyMap<string, CanvasImage>;
  nodesById: ReadonlyMap<string, GraphNodeView>;
  edgesByTarget: ReadonlyMap<string, readonly GraphEdgeView[]>;
};

const NO_INPUTS: ReturnType<typeof resolveNodeInputs> = {
  wiredPorts: new Set(), ids: { referenceImageIds: [], referenceVideoIds: [], referenceAudioIds: [], elementImageIds: [] },
};

const getPossibleItemIds = (edge: GraphEdgeView, source: GraphNodeView | undefined): (string | null | undefined)[] => {
  if (edge.from.itemId !== undefined) return [edge.from.itemId];
  if (source?.kind === 'media') return [source.itemId];
  return source && 'pickedItemId' in source ? [source.pickedItemId] : [];
};

const readInputs = (view: ProducingNodeView, { edges: ownEdges, itemsById, nodesById, edgesByTarget }: MeasureContext) => {
  if (ownEdges.length === 0) return NO_INPUTS;
  const transcribedEdges = ownEdges.flatMap(({ from }) => (nodesById.get(from.nodeId)?.kind === 'transcribe' ? edgesByTarget.get(from.nodeId) ?? [] : []));
  const edges = [...ownEdges, ...transcribedEdges];
  const sources = new Set<GraphNodeView>([view, ...edges.flatMap(({ from }) => nodesById.get(from.nodeId) ?? [])]);
  const items = edges.flatMap(edge => getPossibleItemIds(edge, nodesById.get(edge.from.nodeId))).flatMap(id => itemsById.get(id ?? '') ?? []);
  return resolveNodeInputs({ nodes: [...sources], runEdges: edges }, view.id, items);
};

const measureDrawings = (recipe: NodeRecipe, { primaryImageId }: RecipeInputIds, { itemsById }: MeasureContext): number => (
  (listNodeChips(recipe).length > 0 ? chips : 0)
  + (getMisplacedDrawings(recipe, itemsById.get(primaryImageId ?? '')).length > 0 ? drawingNotice : 0)
);

const measureRecipe = (view: ProducingNodeView, recipe: NodeRecipe, context: MeasureContext): number => {
  const { wiredText, promptText, ids } = readInputs(view, context);
  const prompt = promptText ?? recipe.prompt;
  const isPromptWired = context.edges.some(({ to, missing, active }) => to.port === 'prompt' && active && !missing);
  const hasPrompt = view.ports.some(({ id }) => id === 'prompt');
  const promptBox = isPromptWired
    ? textSource + (wiredText ? getTextHeight(wiredText, WIRED_TEXT_BOX) : 0) + getTextHeight(recipe.prompt, ADDED_PROMPT_BOX)
    : getTextHeight(recipe.prompt, PROMPT_BOX);
  return row + (hasPrompt ? promptBox + textMargin : 0) + measureKnownSettings(recipe, prompt, ids, view.node.kind === 'imageTool' ? view.node.tool : undefined)
    + (view.kind === 'generate' ? measureDrawings(recipe, ids, context) : 0);
};

const measurePreview = (item: CanvasImage | undefined, width: number): number => (
  (item ? getPreviewHeight(item, width) : MIN_PREVIEW_HEIGHT) + previewMargin
);

const measureUnfinished = (item: CanvasImage | undefined, itemsById: ReadonlyMap<string, CanvasImage>): number => (
  item && findUnfinishedWork(item, () => [...itemsById.values()]) ? unfinished : 0
);

const measureAiText = ({ node }: AiTextNodeView): number => (
  row + getInstructionHeight(node.instruction) + textMargin + sectionTitle + getDraftHeight(getPickedDraft(node)) + textMargin
    + (node.drafts.length > 1 ? draftStrip : 0)
);

const measureTranscribe = (item: CanvasImage | undefined): number => {
  const transcript = item?.metadata?.transcript;
  return row + (transcript ? 0 : toolLine) + sectionTitle + getDraftHeight(transcript?.text) + textMargin;
};

const measureToolRows = (settings: MediaToolSettings, item: CanvasImage | undefined): number => {
  switch (settings.tool) {
    case 'crop': return toolTop + getCropStage(item).height + toolStageMargin + row * 3;
    case 'resize': return row * (settings.mode === 'exact' ? 3 : 2) + (getToolInput(item)?.width ? toolLine : 0);
    case 'rotate': return row * 3;
    case 'captureFrame': return row * (settings.at === 'time' ? 3 : 1);
    case 'trim': return row + trimBar;
    case 'extractAudio': return 0;
  }
};

export const measureToolSettings = (settings: MediaToolSettings, item: CanvasImage | undefined): number => (
  measureToolRows(settings, item) + listToolNotes(settings, item).length * toolLine
);

const findInputItem = ({ edges, nodesById, itemsById }: MeasureContext): CanvasImage | undefined => {
  const edge = edges.find(({ active, missing }) => active && !missing);
  return edge && getPossibleItemIds(edge, nodesById.get(edge.from.nodeId)).flatMap(id => itemsById.get(id ?? '') ?? [])[0];
};

export const getStemPromptHeight = (text: string, hasWiredText: boolean): number => (
  getTextHeight(text, hasWiredText ? ADDED_PROMPT_BOX : PROMPT_BOX)
);

export const getWiredStemTextHeight = (text: string): number => getTextHeight(text, WIRED_TEXT_BOX);

const measureSeparateStems = (view: ProducingNodeView, settings: StemSeparationSettings, context: MeasureContext): number => {
  const { wiredText } = readInputs(view, context);
  const isPromptWired = context.edges.some(({ to, missing, active }) => to.port === 'prompt' && active && !missing);
  const promptBox = isPromptWired
    ? textSource + (wiredText ? getWiredStemTextHeight(wiredText) : 0) + getStemPromptHeight(settings.prompt, true)
    : getStemPromptHeight(settings.prompt, false);
  return row + promptBox + textMargin + listStemControls(settings).length * row + toolLine;
};

const measureProducingSettings = (view: ProducingNodeView, context: MeasureContext): number => {
  if (view.node.kind === 'mediaTool') return measureToolSettings(view.node.settings, findInputItem(context));
  if (view.node.kind === 'separateStems') return measureSeparateStems(view, view.node.settings, context);
  return view.node.recipe ? measureRecipe(view, view.node.recipe, context) : 0;
};

const measureOpenNode = (view: GraphNodeView, context: MeasureContext): number => {
  const { edges, itemsById } = context;
  const inputCount = listInputPortIds(view, edges).length;
  const ports = portsTop + portsBottom + portRow * Math.max(1, inputCount);
  const width = getNodeWidth(view);
  if (view.kind === 'media') {
    const item = itemsById.get(view.itemId ?? '');
    return header + ports + (view.itemId === null ? emptySlot : measurePreview(item, width) + measureUnfinished(item, itemsById) + footer);
  }
  if (view.kind === 'aiText') return header + ports + measureAiText(view) + footer;
  if (view.kind === 'autoDownload') return header + ports + row + textMargin + footer;
  if (view.kind === 'transcribe') return header + ports + measureTranscribe(findInputItem(context)) + footer;
  if (view.kind === 'text') return header + ports + getTextHeight(view.node.text, TEXT_BOX) + textMargin + footer;
  const picked = itemsById.get(view.pickedItemId ?? '');
  const resultCount = view.results.reduce((count, { itemIds }) => count + itemIds.length, 0);
  const results = picked ? sectionTitle + measurePreview(picked, width) + measureUnfinished(picked, itemsById) + (resultCount > 1 ? strip : 0) : textMargin;
  return header + ports + measureProducingSettings(view, context) + results + footer;
};

type MeasureInput = {
  nodes: readonly GraphNodeView[];
  edges: readonly GraphEdgeView[];
  itemsById: ReadonlyMap<string, CanvasImage>;
  openNodeIds: ReadonlySet<string>;
};

export const measureNodes = ({ nodes, edges, itemsById, openNodeIds }: MeasureInput): Record<string, NodeSize> => {
  const nodesById = new Map(nodes.map(node => [node.id, node]));
  const edgesByTarget = new Map<string, GraphEdgeView[]>();
  edges.forEach(edge => {
    const wired = edgesByTarget.get(edge.to.nodeId) ?? [];
    wired.push(edge);
    edgesByTarget.set(edge.to.nodeId, wired);
  });
  return Object.fromEntries(nodes.map(view => [view.id, {
    width: getNodeWidth(view),
    height: openNodeIds.has(view.id)
      ? measureOpenNode(view, { edges: edgesByTarget.get(view.id) ?? [], itemsById, nodesById, edgesByTarget })
      : folded,
  }]));
};

const getRoomForText = (text?: string): number => getTextHeight('', { ...DRAFT_BOX, minLines: DRAFT_BOX.maxLines }) - getDraftHeight(text);

const getRoomForResult = (view: GraphNodeView, width: number): number => {
  const largestPreview = width - side * 2 + previewMargin;
  if (view.kind === 'media') return view.itemId === null ? largestPreview + footer - emptySlot : 0;
  if (view.kind === 'aiText') return getRoomForText(getPickedDraft(view.node)) + (view.node.drafts.length > 1 ? 0 : draftStrip);
  if (view.kind === 'transcribe') return getRoomForText();
  return isProducingView(view) && !view.pickedItemId ? sectionTitle + largestPreview + strip - textMargin : 0;
};

export const withRoomForResults = (nodes: readonly GraphNodeView[], sizes: Readonly<Record<string, NodeSize>>): Record<string, NodeSize> => (
  Object.fromEntries(nodes.map(view => {
    const { width, height } = sizes[view.id];
    return [view.id, { width, height: height + getRoomForResult(view, width) }];
  }))
);
