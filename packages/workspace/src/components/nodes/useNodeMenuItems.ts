import { useLocale } from '../../localization/LocaleProvider';
import { canBypass, isBypassed } from '../../services/nodeGraph/bypass';
import { getDrawingPurpose } from '../../services/nodeGraph/editTargets';
import { isRunnableView } from '../../services/nodeGraph/deriveGraph';
import type { FlowNodeData } from '../../services/nodeGraph/flowElements';
import { describeNodeChip, listNodeChips } from '../../services/nodeGraph/nodeChips';
import type { DrawingKind } from '../../services/nodeGraph/types';
import {
  BoundingBoxesIcon, BrushIcon, BypassIcon, CanvasViewIcon, CropIcon, DeleteIcon, DuplicateIcon, GenerateImageNodeIcon, GenerateVideoNodeIcon, MapPinIcon, MinimizeIcon,
  GroupIcon, PlayIcon, RemoveBackgroundNodeIcon, RenameIcon, ShowSettingsIcon, UngroupIcon, WorkflowsIcon,
} from '../Icons';
import type { NodeMenuItem } from './NodeMenu';
import { useNodeActions } from './NodeViewContext';

const DRAWING_ICONS = { strokes: BrushIcon, regions: BoundingBoxesIcon, contextWindow: CropIcon } as const satisfies Record<DrawingKind, unknown>;

export const useNodeMenuItems = (id: string, data: FlowNodeData): NodeMenuItem[] => {
  const { t } = useLocale();
  const { changeMode, duplicateNode, edits, groupNodes, items, removeNode, runWithInputs, saveWorkflow, setBypass, startEdit, startRenaming, toggleFold, ungroup } = useNodeActions();
  const { view, pickedItem, inputs, isOpen, run, groupId } = data;
  const isOff = isBypassed(view);
  const isStored = view.origin === 'stored';
  const isVideo = view.kind === 'generate' && view.node.recipe?.modelMode === 'video';
  const hasSource = inputs.some(({ id: port, wires }) => port === 'source' && wires.some(({ item, isUnused }) => item && !isUnused));
  const chips = view.kind === 'generate' ? listNodeChips(view.node.recipe) : [];
  const drawingItems = chips.flatMap(({ kind, isUsed }): NodeMenuItem[] => (kind === 'camera' || !isUsed ? [] : [{
    id: kind, label: describeNodeChip({ kind, count: 0 }, t), Icon: DRAWING_ICONS[kind], disabled: !hasSource && kind !== 'regions',
    detail: hasSource || kind === 'regions' ? undefined : t('nodes.edit.needsImage'), onSelect: () => startEdit({ flowId: id, purpose: getDrawingPurpose(kind) }),
  }]));
  const hasUnusedWires = inputs.some(port => port.wires.some(wire => wire.isUnused));
  return [
    ...(isRunnableView(view) ? [{
      id: 'runWithInputs', label: t('nodes.menu.runWithInputs'), Icon: PlayIcon, disabled: isOff || run?.status === 'running' || run?.status === 'waiting', onSelect: () => runWithInputs(id),
    }] : []),
    ...(canBypass(view) ? [{
      id: 'bypass', label: t(isOff ? 'nodes.bypass.turnOff' : 'nodes.bypass.turnOn'), Icon: BypassIcon, onSelect: () => setBypass(id, !isOff),
    }] : []),
    { id: 'fold', label: t(isOpen ? 'nodes.menu.fold' : 'nodes.menu.unfold'), Icon: isOpen ? MinimizeIcon : ShowSettingsIcon, onSelect: () => toggleFold(id) },
    ...(view.kind === 'generate' ? [{
      id: 'mode', label: t(isVideo ? 'nodes.menu.makeImage' : 'nodes.menu.makeVideo'), Icon: isVideo ? GenerateImageNodeIcon : GenerateVideoNodeIcon,
      onSelect: () => changeMode(id, isVideo ? 'image' : 'video'),
    }] : []),
    { id: 'rename', label: t('nodes.menu.rename'), Icon: RenameIcon, onSelect: () => startRenaming(id) },
    ...drawingItems,
    ...(view.node ? [{ id: 'duplicate', label: t('nodes.menu.duplicate'), Icon: DuplicateIcon, onSelect: () => duplicateNode(id) }] : []),
    groupId !== undefined
      ? { id: 'ungroup', label: t('nodes.group.ungroup'), Icon: UngroupIcon, onSelect: () => ungroup(groupId) }
      : { id: 'group', label: t('nodes.group.create'), Icon: GroupIcon, onSelect: () => groupNodes(id) },
    { id: 'saveWorkflow', label: t('nodes.workflows.save'), Icon: WorkflowsIcon, onSelect: () => saveWorkflow(id) },
    ...(hasUnusedWires ? [{ id: 'unused', label: t('nodes.menu.removeUnused'), Icon: RemoveBackgroundNodeIcon, onSelect: () => edits.removeUnusedWires(id) }] : []),
    { id: 'note', label: t('notes.add'), Icon: MapPinIcon, onSelect: () => items.addNote(id) },
    ...(pickedItem ? [
      { id: 'canvas', label: t('nodes.menu.showOnCanvas'), Icon: CanvasViewIcon, onSelect: () => items.showOnCanvas(pickedItem.id) },
    ] : []),
    {
      id: 'delete', label: t('nodes.menu.delete'), Icon: DeleteIcon, isDanger: true, startsGroup: true,
      disabled: !isStored, detail: isStored ? undefined : t('nodes.showsCanvasItems'), onSelect: () => removeNode(id),
    },
  ];
};
