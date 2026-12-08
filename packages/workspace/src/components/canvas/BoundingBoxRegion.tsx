import type { KeyboardEvent, PointerEvent } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { FluxImageBoundingBox, Point } from '../../types';
import type { BoundingBoxAdjustment } from './boundingBoxGeometry';

const REGION_COLORS = ['#67e8f9', '#fbbf77', '#c4b5fd', '#86efac', '#fda4af', '#fde68a'];

const CORNERS = [
  { horizontal: 'left', vertical: 'top', position: '-left-2 -top-2 cursor-nwse-resize', label: 'boundingBoxes.resizeTopLeft' },
  { horizontal: 'right', vertical: 'top', position: '-right-2 -top-2 cursor-nesw-resize', label: 'boundingBoxes.resizeTopRight' },
  { horizontal: 'left', vertical: 'bottom', position: '-bottom-2 -left-2 cursor-nesw-resize', label: 'boundingBoxes.resizeBottomLeft' },
  { horizontal: 'right', vertical: 'bottom', position: '-bottom-2 -right-2 cursor-nwse-resize', label: 'boundingBoxes.resizeBottomRight' },
] as const;

const ARROW_DIRECTIONS = new Map<string, Point>([
  ['ArrowLeft', { x: -1, y: 0 }],
  ['ArrowRight', { x: 1, y: 0 }],
  ['ArrowUp', { x: 0, y: -1 }],
  ['ArrowDown', { x: 0, y: 1 }],
]);

interface BoundingBoxRegionProps {
  box: FluxImageBoundingBox['box'];
  label: string;
  colorIndex: number;
  interactive: boolean;
  active?: boolean;
  editDisabled?: boolean;
  onEdit?: () => void;
  onAdjustStart?: (event: PointerEvent<HTMLButtonElement>, adjustment: BoundingBoxAdjustment) => void;
  onNudge?: (adjustment: BoundingBoxAdjustment, delta: Point) => void;
}

export function BoundingBoxRegion({
  box, label, colorIndex, interactive, active, editDisabled, onEdit, onAdjustStart, onNudge,
}: BoundingBoxRegionProps) {
  const { t } = useLocale();
  const color = REGION_COLORS[colorIndex % REGION_COLORS.length];
  const labelClassName = 'absolute left-1.5 -top-0.5 max-w-40 truncate rounded-b bg-neutral-900 px-1.5 py-0.5 text-xs font-medium';
  const move: BoundingBoxAdjustment = { kind: 'move' };
  const handleArrow = (event: KeyboardEvent<HTMLButtonElement>, adjustment: BoundingBoxAdjustment) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = ARROW_DIRECTIONS.get(event.key);
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 0.05 : 0.01;
    onNudge?.(adjustment, { x: direction.x * step, y: direction.y * step });
  };
  return (
    <div
      className={`absolute border-2 ${active ? 'z-10' : ''}`}
      style={{
        left: `${box.xMin * 100}%`,
        top: `${box.yMin * 100}%`,
        width: `${(box.xMax - box.xMin) * 100}%`,
        height: `${(box.yMax - box.yMin) * 100}%`,
        borderColor: color,
        backgroundColor: `${color}1f`,
        color,
      }}
    >
      {interactive && onAdjustStart && (
        <button
          type="button"
          aria-label={t('boundingBoxes.moveLabel', { label })}
          title={t('boundingBoxes.moveHint')}
          className="pointer-events-auto absolute -inset-0.5 rounded-none touch-none cursor-move focus-visible:outline focus-visible:outline-white"
          onPointerDown={event => onAdjustStart(event, move)}
          onKeyDown={event => handleArrow(event, move)}
        />
      )}
      {onEdit && (interactive ? (
        <button
          type="button"
          disabled={editDisabled}
          className={`${labelClassName} pointer-events-auto focus-visible:outline`}
          aria-label={t('boundingBoxes.editLabel', { label })}
          onClick={onEdit}
        >
          @{label}
        </button>
      ) : <span className={labelClassName}>@{label}</span>)}
      {interactive && onAdjustStart && CORNERS.map(corner => {
        const resize: BoundingBoxAdjustment = { kind: 'resize', horizontal: corner.horizontal, vertical: corner.vertical };
        return (
          <button
            key={corner.label}
            type="button"
            aria-label={t(corner.label, { label })}
            className={`pointer-events-auto absolute grid size-3 touch-none place-items-center focus-visible:outline focus-visible:outline-white ${corner.position}`}
            onPointerDown={event => onAdjustStart(event, resize)}
            onKeyDown={event => handleArrow(event, resize)}
          >
            <span className="pointer-events-none size-2 rounded-[2px] border border-neutral-900 bg-current" />
          </button>
        );
      })}
    </div>
  );
}
