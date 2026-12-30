import { useState, type ComponentType, type SVGProps } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { getDrawingPurpose } from '../../services/nodeGraph/editTargets';
import { clearChip, describeNodeChip, listNodeChips, setCamera, type NodeChip, type NodeChipKind } from '../../services/nodeGraph/nodeChips';
import type { NodeRecipe } from '../../services/nodeGraph/types';
import { EMPTY_CAMERA_SELECTION } from '../../utils/cameraSettings';
import { CameraSettingsPanel } from '../CameraSettingsPopover';
import { BoundingBoxesIcon, BrushIcon, CameraSettingsIcon, CancelIcon, CropIcon } from '../Icons';
import { NodePopover } from './NodePopover';
import { useNodeActions } from './NodeViewContext';

const CHIP_ICONS: Record<NodeChipKind, ComponentType<SVGProps<SVGSVGElement>>> = {
  strokes: BrushIcon, regions: BoundingBoxesIcon, contextWindow: CropIcon, camera: CameraSettingsIcon,
};
const FOCUS_CLASS_NAME = 'focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-sky-300/70';

type ChipButtonProps = { chip: NodeChip; hasSource: boolean; isExpanded?: boolean; onOpen: (anchor: HTMLButtonElement) => void; onClear: () => void };

const ChipButton = ({ chip, hasSource, isExpanded, onOpen, onClear }: ChipButtonProps) => {
  const { t } = useLocale();
  const { kind, count, isUsed } = chip;
  const label = describeNodeChip(chip, t);
  const needsImage = !hasSource && (kind === 'strokes' || kind === 'contextWindow');
  const title = needsImage ? t('nodes.edit.needsImage') : isUsed ? label : t('nodes.chip.unused', { name: label });
  const Icon = CHIP_ICONS[kind];
  return (
    <span
      className={`nodrag flex h-[24px] min-w-0 items-center rounded-[6px] text-[11.5px] leading-[16px] transition-colors ${count > 0 ? 'bg-[#12364a] text-cyan-100' : 'bg-[#252a33] text-gray-300'} ${isUsed ? '' : 'opacity-55'}`}
      data-chip={kind}
    >
      <button
        type="button"
        disabled={needsImage || !isUsed}
        title={title}
        aria-haspopup={kind === 'camera' ? 'dialog' : undefined}
        aria-expanded={isExpanded}
        onClick={event => onOpen(event.currentTarget)}
        className={`flex h-full min-w-0 items-center gap-[6px] rounded-[6px] pl-[8px] hover:enabled:bg-white/10 disabled:cursor-default disabled:text-gray-500 ${count > 0 ? 'pr-[5px]' : 'pr-[9px]'} ${FOCUS_CLASS_NAME}`}
      >
        <Icon className="size-[11px] shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </button>
      {count > 0 && (
        <button
          type="button"
          aria-label={t('nodes.chip.clear', { name: label })}
          title={t('nodes.chip.clear', { name: label })}
          onClick={onClear}
          className={`flex h-full w-[20px] shrink-0 items-center justify-center rounded-[6px] text-cyan-100/70 hover:bg-white/10 hover:text-white ${FOCUS_CLASS_NAME}`}
        >
          <CancelIcon className="size-[8px]" aria-hidden="true" />
        </button>
      )}
    </span>
  );
};

export const NodeChips = ({ id, recipe, hasSource }: { id: string; recipe: NodeRecipe; hasSource: boolean }) => {
  const { t } = useLocale();
  const { edits, startEdit } = useNodeActions();
  const [cameraAnchor, setCameraAnchor] = useState<HTMLButtonElement | null>(null);
  const chips = listNodeChips(recipe);
  if (chips.length === 0) return null;
  const open = (kind: NodeChipKind, anchor: HTMLButtonElement) => {
    if (kind === 'camera') setCameraAnchor(current => (current ? null : anchor));
    else startEdit({ flowId: id, purpose: getDrawingPurpose(kind) });
  };
  const closeCamera = (restoreFocus: boolean) => {
    if (restoreFocus) cameraAnchor?.focus({ preventScroll: true });
    setCameraAnchor(null);
  };
  return (
    <div className="flex h-[32px] shrink-0 items-center gap-[6px] px-[10px] pb-[6px]" role="group" aria-label={t('nodes.chip.label')} data-testid="node-chips">
      {chips.map(chip => (
        <ChipButton
          key={chip.kind}
          chip={chip}
          hasSource={hasSource}
          isExpanded={chip.kind === 'camera' ? cameraAnchor !== null : undefined}
          onOpen={anchor => open(chip.kind, anchor)}
          onClear={() => edits.updateRecipe(id, current => clearChip(current, chip.kind))}
        />
      ))}
      {cameraAnchor && (
        <NodePopover anchor={cameraAnchor} label={t('camera.accessible')} className="w-[min(92vw,960px)] p-0! bg-black/95!" onClose={closeCamera}>
          <CameraSettingsPanel
            selection={recipe.extras?.cameraSettings ?? EMPTY_CAMERA_SELECTION}
            onApply={selection => edits.updateRecipe(id, current => setCamera(current, selection))}
            onClose={() => closeCamera(true)}
          />
        </NodePopover>
      )}
    </div>
  );
};
