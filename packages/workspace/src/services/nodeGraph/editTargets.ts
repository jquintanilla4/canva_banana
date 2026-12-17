import type { CanvasImage, CanvasRect } from '../../types';
import { getFlux3ImageLayoutWidthLimit } from '../flux3ImageConfig';
import type { VideoFrameRole } from '../../utils/videoFrameRoles';
import { getVideoDraft } from '../seedanceDraft/draft';
import { isSvgImage } from '../svgMedia';
import { getViewPorts } from './connections';
import type { GraphNodeView, GraphView } from './deriveGraph';
import { getPictureSize, supportsDrawing } from './drawings';
import { resolveNodeInputs } from './recipe';
import type { DrawingKind, NodeRecipe } from './types';

export type NodeEditPurpose = 'mask' | 'regions' | 'contextWindow' | 'freeSelect' | 'crop' | 'transform' | 'svg' | 'timeline';

const PURPOSE_BY_DRAWING: Record<DrawingKind, NodeEditPurpose> = { strokes: 'mask', regions: 'regions', contextWindow: 'contextWindow' };

export const getDrawingPurpose = (kind: DrawingKind): NodeEditPurpose => PURPOSE_BY_DRAWING[kind];

export const getPurposeDrawing = (purpose: NodeEditPurpose): DrawingKind | undefined => {
  switch (purpose) {
    case 'mask': return 'strokes';
    case 'regions': return 'regions';
    case 'contextWindow': return 'contextWindow';
    default: return undefined;
  }
};

export const getSourceItem = (view: GraphView, nodeId: string, images: readonly CanvasImage[]): CanvasImage | undefined => {
  const { ids: { primaryImageId } } = resolveNodeInputs(view, nodeId, images);
  return primaryImageId === undefined ? undefined : images.find(({ id }) => id === primaryImageId);
};

export type NodeEditTarget = { node: GraphNodeView; recipe?: NodeRecipe; item?: CanvasImage };

const getRecipe = (node: GraphNodeView): NodeRecipe | undefined => (
  node.kind === 'generate' || node.kind === 'imageTool' ? node.node.recipe : undefined
);

export const canDrawOn = (view: GraphView, nodeId: string, kind: DrawingKind): boolean => {
  const node = view.nodes.find(({ id }) => id === nodeId);
  const recipe = node && getRecipe(node);
  return recipe !== undefined && supportsDrawing(recipe, kind);
};

export const listItemPurposes = (item: CanvasImage): NodeEditPurpose[] => [
  ...(item.mediaType === 'image' ? ['crop', 'freeSelect'] as const : []),
  ...(isSvgImage(item) ? ['svg'] as const : []),
  ...(item.mediaType === 'video' && !getVideoDraft(item) ? ['timeline'] as const : []),
  ...(item.mediaType === 'audio' ? [] : ['transform'] as const),
];

export const findEditTarget = (
  view: GraphView, nodeId: string | undefined, purpose: NodeEditPurpose, itemId: string | undefined, images: readonly CanvasImage[],
): NodeEditTarget | null => {
  const node = view.nodes.find(({ id }) => id === nodeId);
  if (!node) return null;
  const drawing = getPurposeDrawing(purpose);
  if (!drawing) {
    const item = images.find(({ id }) => id === itemId);
    return item ? { node, item } : null;
  }
  const recipe = getRecipe(node);
  if (!recipe || !supportsDrawing(recipe, drawing)) return null;
  const item = getSourceItem(view, node.id, images);
  return item || drawing === 'regions' ? { node, recipe, item } : null;
};

type RegionGuide = { ratio: number; ratioLabel: string | null; maxWidth: number; frame?: CanvasRect };

export const getRegionGuide = ({ options }: NodeRecipe, item: CanvasImage | undefined): RegionGuide => {
  const setting = options.flux3ImageAspectRatio ?? 'auto';
  const [width, height] = setting.split(':').map(Number);
  const size = item && getPictureSize(item);
  const ratio = setting === 'auto' ? (size ? size.width / size.height : 1) : width / height;
  const limit = getFlux3ImageLayoutWidthLimit(options.flux3ImageResolution ?? '1k', ratio);
  const ratioLabel = setting === 'auto' ? (item ? null : '1:1') : setting;
  if (!item) return { ratio, ratioLabel, maxWidth: limit };
  const fittedWidth = Math.min(item.width, item.height * ratio);
  const fittedHeight = fittedWidth / ratio;
  return {
    ratio,
    ratioLabel,
    maxWidth: Math.max(limit, item.width),
    frame: { x: item.x + (item.width - fittedWidth) / 2, y: item.y + (item.height - fittedHeight) / 2, width: fittedWidth, height: fittedHeight },
  };
};

const PORT_BY_ROLE = { start: 'start', end: 'end', reference: 'references' } as const satisfies Record<VideoFrameRole, string>;
const FRAME_ROLES: readonly VideoFrameRole[] = ['start', 'end', 'reference'];

type FrameTarget = { nodeId: string; roles: readonly VideoFrameRole[] };

const getFrameRoles = (node: GraphNodeView): VideoFrameRole[] => {
  const ports = getViewPorts(node);
  return FRAME_ROLES.filter(role => ports.some(({ id, accepts }) => id === PORT_BY_ROLE[role] && accepts.includes('image')));
};

export const getFramePort = (role: VideoFrameRole): typeof PORT_BY_ROLE[VideoFrameRole] => PORT_BY_ROLE[role];

export const findFrameTarget = (view: GraphView, nodeId: string): FrameTarget | null => {
  const own = view.nodes.find(({ id }) => id === nodeId);
  const fedIds = new Set(view.edges.filter(edge => edge.from.nodeId === nodeId && !edge.missing).map(edge => edge.to.nodeId));
  const candidates = [...(own ? [own] : []), ...view.nodes.filter(({ id }) => fedIds.has(id) && id !== nodeId)];
  return candidates.map(node => ({ nodeId: node.id, roles: getFrameRoles(node) })).find(({ roles }) => roles.length > 0) ?? null;
};
