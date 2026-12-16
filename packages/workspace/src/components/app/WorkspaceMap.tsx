import { memo, useMemo, useRef, type PointerEvent, type ReactNode } from 'react';
import type { CanvasRect, Point } from '../../types';
import { getMapContent, getMapFrame, getRectCenter, type MapBox, type MapPin } from '../../utils/mapGeometry';
import { FLOATING_EDGE_CONTROL_BOTTOM_OFFSET, FLOATING_EDGE_CONTROL_SIDE_OFFSET } from '../../utils/promptBarFooterLayout';
import type { MapState } from '../../utils/workspaceLayout';
import { NOTE_PIN_FILL } from '../canvas/constants';

const MAP_SIZE = { width: 190, height: 118 };
const VIEW_BUTTONS_HEIGHT = 44;
const MAP_CLEARANCE = 10;
const CORNER_SHARE = 0.06;
const DRAG_THRESHOLD = 3;

const SHOWN_HEIGHTS: Record<MapState, number> = {
  open: MAP_SIZE.height + MAP_CLEARANCE,
  off: 0,
};

export const getPlaceAboveMap = ({ map, insetRight, lift }: { map: MapState; insetRight: number; lift: number }): { bottom: string; right: string } => ({
  bottom: `calc(${FLOATING_EDGE_CONTROL_BOTTOM_OFFSET} + ${VIEW_BUTTONS_HEIGHT + SHOWN_HEIGHTS[map] + lift}px)`,
  right: `calc(${FLOATING_EDGE_CONTROL_SIDE_OFFSET} + ${insetRight}px)`,
});

const MapContents = memo(({ boxes, pins }: { boxes: readonly MapBox[]; pins: readonly MapPin[] }) => (
  <>
    {boxes.map(({ id, x, y, width, height, color, rotation = 0 }) => (
      <rect
        key={id}
        x={x}
        y={y}
        width={width}
        height={height}
        rx={Math.min(width, height) * CORNER_SHARE}
        fill={color}
        stroke={color}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
        transform={rotation ? `rotate(${(rotation * 180) / Math.PI} ${x + width / 2} ${y + height / 2})` : undefined}
        data-map-item={id}
      />
    ))}
    {pins.map(({ id, x, y }) => (
      <line key={id} x1={x} y1={y} x2={x} y2={y} stroke={NOTE_PIN_FILL} strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" data-map-pin={id} />
    ))}
  </>
));
MapContents.displayName = 'MapContents';

const NO_PINS: readonly MapPin[] = [];

export type MapMove = (center: Point, isDragging: boolean) => void;

type MapDrawingProps = {
  label: string;
  boxes: readonly MapBox[];
  pins?: readonly MapPin[];
  visible: CanvasRect;
  onMove: MapMove;
};

type MapDrag = { pointer: Point; center: Point; worldPerPixel: number; hasMoved: boolean };

export const MapDrawing = ({ label, boxes, pins = NO_PINS, visible, onMove }: MapDrawingProps) => {
  const drag = useRef<MapDrag | null>(null);
  const content = useMemo(() => getMapContent(boxes, pins), [boxes, pins]);
  const frame = getMapFrame(content, visible, MAP_SIZE);

  const startDrag = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      pointer: { x: event.clientX, y: event.clientY },
      center: getRectCenter(visible),
      worldPerPixel: frame.width / (event.currentTarget.getBoundingClientRect().width || MAP_SIZE.width),
      hasMoved: false,
    };
  };

  const moveDrag = (event: PointerEvent<SVGSVGElement>) => {
    const current = drag.current;
    if (!current) return;
    const moved = { x: event.clientX - current.pointer.x, y: event.clientY - current.pointer.y };
    if (!current.hasMoved && Math.hypot(moved.x, moved.y) < DRAG_THRESHOLD) return;
    current.hasMoved = true;
    onMove({ x: current.center.x + moved.x * current.worldPerPixel, y: current.center.y + moved.y * current.worldPerPixel }, true);
  };

  const finishDrag = (event: PointerEvent<SVGSVGElement>) => {
    const current = drag.current;
    drag.current = null;
    if (!current || current.hasMoved) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onMove({
      x: frame.x + (event.clientX - bounds.left) * current.worldPerPixel,
      y: frame.y + (event.clientY - bounds.top) * current.worldPerPixel,
    }, false);
  };

  return (
    <svg
      role="img"
      aria-label={label}
      width={MAP_SIZE.width}
      height={MAP_SIZE.height}
      viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={() => { drag.current = null; }}
      className="block cursor-grab touch-none active:cursor-grabbing"
    >
      <MapContents boxes={boxes} pins={pins} />
      <rect {...visible} fill="none" stroke="#67e8f9" strokeWidth={1.5} vectorEffect="non-scaling-stroke" data-testid="map-visible-area" />
    </svg>
  );
};

type WorkspaceMapProps = { map: MapState; lift?: number; children: ReactNode };

export const WorkspaceMap = ({ map, lift = 0, children }: WorkspaceMapProps) => (map === 'off' ? null : (
  <div
    className="absolute z-10 overflow-hidden rounded-[8px] border border-[#343a44] bg-[#0b0d11]/95"
    style={{ bottom: `calc(${FLOATING_EDGE_CONTROL_BOTTOM_OFFSET} + ${VIEW_BUTTONS_HEIGHT + lift}px)`, right: FLOATING_EDGE_CONTROL_SIDE_OFFSET }}
    data-testid="workspace-map"
    data-node-obstacle
  >
    {children}
  </div>
));
