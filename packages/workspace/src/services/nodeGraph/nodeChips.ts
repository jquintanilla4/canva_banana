import type { MessageKey, Translate } from '../../../../localization/index.mjs';
import { hasCameraSettings, type CameraSettingsSelection } from '../../utils/cameraSettings';
import { clearDrawing, listDrawings, supportsDrawing, withExtras } from './drawings';
import { getRecipeCapabilities } from './nodeCapabilities';
import type { DrawingKind, NodeRecipe } from './types';

export type NodeChipKind = DrawingKind | 'camera';
export type NodeChip = { kind: NodeChipKind; count: number; isUsed: boolean };

const DRAWING_KINDS: readonly DrawingKind[] = ['strokes', 'regions', 'contextWindow'];

const chipsByRecipe = new WeakMap<NodeRecipe, NodeChip[]>();

const readChips = (recipe: NodeRecipe): NodeChip[] => {
  const drawings = new Map(listDrawings(recipe).map(drawing => [drawing.kind, drawing.count]));
  const cameraCount = recipe.extras?.cameraSettings && hasCameraSettings(recipe.extras.cameraSettings) ? 1 : 0;
  const chips: NodeChip[] = [
    ...DRAWING_KINDS.map(kind => ({ kind, count: drawings.get(kind) ?? 0, isUsed: supportsDrawing(recipe, kind) })),
    { kind: 'camera', count: cameraCount, isUsed: getRecipeCapabilities(recipe).supportsCameraSettings },
  ];
  return chips.filter(({ count, isUsed }) => count > 0 || isUsed);
};

export const listNodeChips = (recipe: NodeRecipe): NodeChip[] => {
  const known = chipsByRecipe.get(recipe);
  if (known) return known;
  const chips = readChips(recipe);
  chipsByRecipe.set(recipe, chips);
  return chips;
};

export const setCamera = (recipe: NodeRecipe, selection: CameraSettingsSelection | undefined): NodeRecipe => (
  withExtras(recipe, { ...recipe.extras, cameraSettings: selection && hasCameraSettings(selection) ? selection : undefined })
);

export const clearChip = (recipe: NodeRecipe, kind: NodeChipKind): NodeRecipe => (
  kind === 'camera' ? setCamera(recipe, undefined) : clearDrawing(recipe, kind)
);

const ACTION_LABELS: Record<NodeChipKind, MessageKey> = {
  strokes: 'nodes.edit.mask', regions: 'nodes.edit.regions', contextWindow: 'nodes.edit.contextWindow', camera: 'nodes.chip.camera',
};

export const describeNodeChip = ({ kind, count }: Pick<NodeChip, 'kind' | 'count'>, t: Translate): string => {
  if (count === 0) return t(ACTION_LABELS[kind]);
  if (kind === 'strokes' || kind === 'regions') return count === 1 ? t(`nodes.chip.${kind}.one`) : t(`nodes.chip.${kind}`, { count });
  return t(kind === 'camera' ? 'nodes.chip.camera' : 'nodes.chip.contextWindow');
};
