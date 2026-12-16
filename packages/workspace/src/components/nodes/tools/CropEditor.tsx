import { useEffect, useEffectEvent, useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useNodeThumbnail } from '../../../hooks/useNodeThumbnail';
import { useToolDraft } from '../../../hooks/useToolDraft';
import { useLocale } from '../../../localization/LocaleProvider';
import { CROP_HANDLES, moveCropRect, resizeCropRect, type CropHandle } from '../../../services/nodeGraph/cropBox';
import { getCropStage, NODE_PARTS } from '../../../services/nodeGraph/nodeMetrics';
import { describeCropPlace, getCropInput, getShownCropRect, getToolInput } from '../../../services/nodeGraph/toolSettings';
import type { CropRect } from '../../../services/nodeGraph/types';
import type { Point } from '../../../types';
import { useNodeActions } from '../NodeViewContext';
import { ToolFieldRow, type ToolEditorProps } from './ToolFields';

type Grip = CropHandle | 'box';
type Drag = { pointerId: number; grip: Grip; start: Point; rect: CropRect };

const ARROW_STEP = 0.01;
const LARGE_ARROW_STEP = 0.1;
const MIN_SIDE_FOR_EDGE_GRIPS = 40;
const ARROWS: Partial<Record<string, Point & { handle: CropHandle }>> = {
  ArrowLeft: { x: -1, y: 0, handle: 'e' }, ArrowRight: { x: 1, y: 0, handle: 'e' }, ArrowUp: { x: 0, y: -1, handle: 's' }, ArrowDown: { x: 0, y: 1, handle: 's' },
};
const CURSORS: Record<CropHandle, string> = {
  nw: 'cursor-nwse-resize', se: 'cursor-nwse-resize', ne: 'cursor-nesw-resize', sw: 'cursor-nesw-resize',
  n: 'cursor-ns-resize', s: 'cursor-ns-resize', e: 'cursor-ew-resize', w: 'cursor-ew-resize',
};

const getGripPlace = (handle: CropHandle) => ({
  left: handle.includes('w') ? '0%' : handle.includes('e') ? '100%' : '50%',
  top: handle.includes('n') ? '0%' : handle.includes('s') ? '100%' : '50%',
});

const isShownGrip = (handle: CropHandle, width: number, height: number): boolean => {
  if (handle === 'n' || handle === 's') return width >= MIN_SIDE_FOR_EDGE_GRIPS;
  return handle === 'e' || handle === 'w' ? height >= MIN_SIDE_FOR_EDGE_GRIPS : true;
};

const isSameRect = (left: CropRect, right: CropRect): boolean => (
  left.x === right.x && left.y === right.y && left.width === right.width && left.height === right.height
);

const GripMark = ({ handle }: { handle: CropHandle }) => {
  const shape = handle.length === 2 ? 'size-[9px]' : handle === 'n' || handle === 's' ? 'h-[5px] w-[18px]' : 'h-[18px] w-[5px]';
  return <span className={`rounded-[2px] border border-black/60 bg-white ${shape}`} aria-hidden="true" />;
};

export const CropEditor = ({ id, settings, item }: ToolEditorProps<'crop'>) => {
  const { t } = useLocale();
  const { edits, editors } = useNodeActions();
  const { getZoom } = useReactFlow();
  const hintId = useId();
  const url = useNodeThumbnail(item);
  const [drag, setDrag] = useState<Drag | null>(null);
  const isDragging = drag !== null;
  const { height: stageHeight, image } = getCropStage(item);
  const shape = { aspect: settings.aspect, input: getCropInput(item) };
  const stored = getShownCropRect(settings, getToolInput(item));
  const draft = useToolDraft({
    nodeId: id, editors, value: stored,
    onCommit: rect => {
      if (!isSameRect(rect, stored)) edits.updateTool(id, current => (current.tool === 'crop' ? { ...current, rect } : current));
    },
  });
  const rect = draft.shown;
  const shown = { ...settings, rect };
  const place = describeCropPlace(shown, getToolInput(item));

  const cancelDrag = () => {
    setDrag(null);
    draft.cancel();
  };
  const cancelOnEscape = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancelDrag();
  });
  useEffect(() => {
    if (!isDragging) return undefined;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => cancelOnEscape(event);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isDragging]);

  const startDrag = (grip: Grip) => (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({ pointerId: event.pointerId, grip, start: { x: event.clientX, y: event.clientY }, rect });
  };
  const continueDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag?.pointerId !== event.pointerId) return;
    const zoom = getZoom();
    const shift = { x: (event.clientX - drag.start.x) / zoom / image.width, y: (event.clientY - drag.start.y) / zoom / image.height };
    draft.set(drag.grip === 'box' ? moveCropRect(drag.rect, shift) : resizeCropRect(drag.rect, drag.grip, shift, shape));
  };
  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag?.pointerId !== event.pointerId) return;
    setDrag(null);
    draft.commit();
  };
  const dragHandlers = (grip: Grip) => ({
    onPointerDown: startDrag(grip), onPointerMove: continueDrag, onPointerUp: finishDrag,
    onPointerCancel: () => { if (drag) cancelDrag(); },
  });

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && draft.isDrafting) {
      event.stopPropagation();
      draft.cancel();
      return;
    }
    const arrow = ARROWS[event.key];
    if (!arrow || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? LARGE_ARROW_STEP : ARROW_STEP;
    const shift = { x: arrow.x * step, y: arrow.y * step };
    draft.set(event.altKey ? resizeCropRect(rect, arrow.handle, shift, shape) : moveCropRect(rect, shift));
  };

  const boxStyle = { left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` };
  return (
    <>
      <div
        className="nodrag nopan relative mx-[10px] shrink-0 touch-none select-none rounded-[6px] bg-[#0c0e12]"
        style={{ height: stageHeight, marginTop: NODE_PARTS.toolTop, marginBottom: NODE_PARTS.toolStageMargin }}
        data-testid="node-crop-stage"
      >
        <div className="absolute" style={image}>
          <div className={`absolute inset-0 overflow-hidden rounded-[4px] ${item ? '' : 'border border-dashed border-[#343a44]'}`}>
            {url && <img src={url} alt="" draggable={false} className="absolute inset-0 h-full w-full" />}
            <div className="absolute shadow-[0_0_0_9999px_rgb(0_0_0_/_0.6)]" style={boxStyle} aria-hidden="true" />
          </div>
          <div
            role="slider"
            tabIndex={0}
            aria-label={t('nodes.crop.box')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(rect.x * 100)}
            aria-valuetext={t(place.unit === 'px' ? 'nodes.crop.place' : 'nodes.crop.placePercent', place)}
            aria-describedby={hintId}
            data-testid="node-crop-box"
            data-dragging={isDragging || undefined}
            onKeyDown={handleKeyDown}
            onKeyUp={event => { if (ARROWS[event.key]) draft.commit(); }}
            onBlur={() => { if (!isDragging) draft.commit(); }}
            {...dragHandlers('box')}
            className="group/crop absolute cursor-move outline-1 outline-white/90 focus-visible:outline-2 focus-visible:outline-sky-300"
            style={boxStyle}
          >
            <span className={`pointer-events-none absolute inset-0 transition-opacity group-hover/crop:opacity-100 motion-reduce:transition-none ${draft.isDrafting ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true">
              <span className="absolute inset-y-0 left-1/3 right-1/3 border-x border-white/35" />
              <span className="absolute inset-x-0 bottom-1/3 top-1/3 border-y border-white/35" />
            </span>
            {draft.isDrafting && (
              <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-[5px] bg-black/75 px-[7px] py-[2px] text-[11px] leading-[15px] tabular-nums text-white" aria-hidden="true" data-testid="node-crop-size">
                {place.unit === 'px' ? `${place.width} × ${place.height}` : `${place.width}% × ${place.height}%`}
              </span>
            )}
            {CROP_HANDLES.filter(handle => isShownGrip(handle, rect.width * image.width, rect.height * image.height)).map(handle => (
              <div
                key={handle}
                {...dragHandlers(handle)}
                className={`absolute flex size-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center ${CURSORS[handle]}`}
                style={getGripPlace(handle)}
                aria-hidden="true"
                data-crop-handle={handle}
              >
                <GripMark handle={handle} />
              </div>
            ))}
          </div>
        </div>
        <span id={hintId} className="sr-only">{t('nodes.crop.keys')}</span>
      </div>
      <ToolFieldRow id={id} settings={shown} item={item} names={['aspect']} />
      <ToolFieldRow id={id} settings={shown} item={item} names={['x', 'y']} />
      <ToolFieldRow id={id} settings={shown} item={item} names={['width', 'height']} />
    </>
  );
};
