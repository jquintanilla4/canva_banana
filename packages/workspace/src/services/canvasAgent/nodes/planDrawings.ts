import type { NodeGraphReading } from '../../../hooks/useNodeGraphEdits';
import type { ProducingNodeView } from '../../nodeGraph/deriveGraph';
import { changeCameraSelection, EMPTY_CAMERA_SELECTION } from '../../../utils/cameraSettings';
import { captureCanvasMarks, type CanvasMarks } from '../../nodeGraph/canvasMarks';
import { getMisplacedDrawings, moveDrawingsTo } from '../../nodeGraph/drawings';
import { getSourceItem } from '../../nodeGraph/editTargets';
import { clearChip, listNodeChips, setCamera, type NodeChipKind } from '../../nodeGraph/nodeChips';
import type { NodeRecipe } from '../../nodeGraph/types';
import type { AgentNodeApplied, AgentNodeChanges, AgentNodeRefusal } from '../types';
import { previewRecipe } from './previewRecipe';

export type PlannedRecipe = { recipe: NodeRecipe; applied: AgentNodeApplied[]; refused: AgentNodeRefusal[] };
type DrawingChanges = Pick<AgentNodeChanges, 'clear' | 'moveDrawings' | 'useCanvasStrokes' | 'camera'>;
type Step = (planned: PlannedRecipe) => PlannedRecipe;

const listDrawingFields = ({ clear, moveDrawings, useCanvasStrokes, camera }: DrawingChanges): Array<keyof DrawingChanges> => [
  ...(clear ? ['clear' as const] : []),
  ...(moveDrawings ? ['moveDrawings' as const] : []),
  ...(useCanvasStrokes ? ['useCanvasStrokes' as const] : []),
  ...(camera === undefined ? [] : ['camera' as const]),
];

export const hasDrawingChanges = (changes: DrawingChanges): boolean => listDrawingFields(changes).length > 0;

const apply = ({ applied, refused }: PlannedRecipe, recipe: NodeRecipe, change: AgentNodeApplied): PlannedRecipe => (
  { recipe, applied: [...applied, change], refused }
);
const refuse = (planned: PlannedRecipe, ...refusals: AgentNodeRefusal[]): PlannedRecipe => ({ ...planned, refused: [...planned.refused, ...refusals] });

const clearKinds = (kinds: readonly NodeChipKind[]): Step => planned => kinds.reduce((current, kind) => {
  const count = listNodeChips(current.recipe).find(chip => chip.kind === kind)?.count ?? 0;
  return count === 0 ? refuse(current, { field: 'clear', kind, reason: 'nothing_to_clear' }) : apply(current, clearChip(current.recipe, kind), { field: 'clear', kind, count });
}, planned);

const changeCamera = (camera: NonNullable<DrawingChanges['camera']> | null): Step => planned => {
  if (camera === null) return clearKinds(['camera'])(planned);
  const { recipe } = planned;
  if (!listNodeChips(recipe).some(({ kind, isUsed }) => kind === 'camera' && isUsed)) return refuse(planned, { field: 'camera', reason: 'not_used_by_model' });
  return apply(planned, setCamera(recipe, changeCameraSelection(recipe.extras?.cameraSettings ?? EMPTY_CAMERA_SELECTION, camera)), { field: 'camera' });
};

export const planDrawings = (
  reading: NodeGraphReading, node: ProducingNodeView, planned: PlannedRecipe, changes: DrawingChanges, marks: CanvasMarks,
): PlannedRecipe => {
  if (node.kind !== 'generate') return refuse(planned, ...listDrawingFields(changes).map(field => ({ field, reason: 'not_used_by_model' })));
  const { clear, moveDrawings, useCanvasStrokes, camera } = changes;
  const { images } = reading;
  const preview = previewRecipe(reading, node, planned.recipe);
  const source = getSourceItem(preview.reading.view, preview.node.id, images);

  const moveToSource: Step = current => {
    const kinds = getMisplacedDrawings(current.recipe, source);
    if (kinds.length === 0) return refuse(current, { field: 'moveDrawings', reason: 'already_on_this_image' });
    if (!source) return refuse(current, { field: 'moveDrawings', reason: 'no_source_image' });
    return apply(current, moveDrawingsTo(current.recipe, kinds, source, images), { field: 'moveDrawings', value: source.id });
  };
  const takeCanvasMarks: Step = current => {
    const { recipe, captured, refused } = captureCanvasMarks(current.recipe, marks, source, images);
    return {
      recipe,
      applied: [...current.applied, ...captured.map(mark => ({ field: 'useCanvasStrokes' as const, ...mark }))],
      refused: [...current.refused, ...refused.map(refusal => ({ field: 'useCanvasStrokes' as const, ...refusal }))],
    };
  };
  const steps: Step[] = [
    ...(clear ? [clearKinds(clear)] : []),
    ...(moveDrawings ? [moveToSource] : []),
    ...(useCanvasStrokes ? [takeCanvasMarks] : []),
    ...(camera === undefined ? [] : [changeCamera(camera)]),
  ];
  return steps.reduce((current, step) => step(current), planned);
};
