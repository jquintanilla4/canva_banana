import React, { useEffect, useState, type PointerEvent } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import {
  IDEOGRAM_46_CONTEXT_BOX_MAX_AREA,
  IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO,
  IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE,
} from '../../services/ideogram46Config';
import type { CanvasImage, Ideogram46ContextWindowBox, Point } from '../../types';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';

type HandleKind = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export interface IdeogramContextWindowOverlayProps {
  image: CanvasImage;
  box: Ideogram46ContextWindowBox;
  scale: number;
  pan: Point;
  interactive: boolean;
  onChange: (box: Ideogram46ContextWindowBox) => void;
  onReset: () => void;
  onCommit?: () => void;
}

interface DragState {
  pointerId: number;
  handle: HandleKind;
  originClient: Point;
  originBox: Ideogram46ContextWindowBox;
}

const HANDLES: ReadonlyArray<{ kind: Exclude<HandleKind, 'move'>; className: string; cursor: string }> = [
  { kind: 'nw', className: '-left-1.5 -top-1.5 h-3 w-3 rounded-full', cursor: 'nwse-resize' },
  { kind: 'ne', className: '-right-1.5 -top-1.5 h-3 w-3 rounded-full', cursor: 'nesw-resize' },
  { kind: 'sw', className: '-bottom-1.5 -left-1.5 h-3 w-3 rounded-full', cursor: 'nesw-resize' },
  { kind: 'se', className: '-bottom-1.5 -right-1.5 h-3 w-3 rounded-full', cursor: 'nwse-resize' },
  { kind: 'n', className: 'left-1/2 -top-1 h-2 w-6 -translate-x-1/2 rounded-full', cursor: 'ns-resize' },
  { kind: 's', className: 'left-1/2 -bottom-1 h-2 w-6 -translate-x-1/2 rounded-full', cursor: 'ns-resize' },
  { kind: 'w', className: '-left-1 top-1/2 h-6 w-2 -translate-y-1/2 rounded-full', cursor: 'ew-resize' },
  { kind: 'e', className: '-right-1 top-1/2 h-6 w-2 -translate-y-1/2 rounded-full', cursor: 'ew-resize' },
];

const clampSingleAxisSpan = (rawSpan: number, otherSide: number, availableSpan: number): number => {
  const minSpan = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.ceil(otherSide / IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO));
  const maxSpan = Math.min(
    availableSpan,
    otherSide * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO,
    Math.floor(IDEOGRAM_46_CONTEXT_BOX_MAX_AREA / otherSide),
  );
  return Math.max(minSpan, Math.min(maxSpan, Math.round(rawSpan)));
};

const clampCornerDimensions = (
  rawWidth: number,
  rawHeight: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } => {
  let width = Math.min(maxWidth, Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.round(rawWidth)));
  let height = Math.min(maxHeight, Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.round(rawHeight)));
  if (width > height * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO) {
    width = Math.min(maxWidth, height * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO);
  }
  if (height > width * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO) {
    height = Math.min(maxHeight, width * IDEOGRAM_46_CONTEXT_BOX_MAX_RATIO);
  }
  if (width * height > IDEOGRAM_46_CONTEXT_BOX_MAX_AREA) {
    const scale = Math.sqrt(IDEOGRAM_46_CONTEXT_BOX_MAX_AREA / (width * height));
    width = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(width * scale));
    height = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(height * scale));
    if (width * height > IDEOGRAM_46_CONTEXT_BOX_MAX_AREA) {
      if (width >= height) {
        width = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(IDEOGRAM_46_CONTEXT_BOX_MAX_AREA / height));
      } else {
        height = Math.max(IDEOGRAM_46_CONTEXT_BOX_MIN_SIDE, Math.floor(IDEOGRAM_46_CONTEXT_BOX_MAX_AREA / width));
      }
    }
  }
  return { width, height };
};

const applyBoxGesture = (
  origin: Ideogram46ContextWindowBox,
  handle: HandleKind,
  dx: number,
  dy: number,
  sourceWidth: number,
  sourceHeight: number,
): Ideogram46ContextWindowBox => {
  const originWidth = origin.xMax - origin.xMin;
  const originHeight = origin.yMax - origin.yMin;
  if (handle === 'move') {
    const xMin = Math.max(0, Math.min(sourceWidth - originWidth, Math.round(origin.xMin + dx)));
    const yMin = Math.max(0, Math.min(sourceHeight - originHeight, Math.round(origin.yMin + dy)));
    return { xMin, yMin, xMax: xMin + originWidth, yMax: yMin + originHeight };
  }
  if (handle === 'w') {
    const width = clampSingleAxisSpan(originWidth - dx, originHeight, origin.xMax);
    return { ...origin, xMin: origin.xMax - width };
  }
  if (handle === 'e') {
    const width = clampSingleAxisSpan(originWidth + dx, originHeight, sourceWidth - origin.xMin);
    return { ...origin, xMax: origin.xMin + width };
  }
  if (handle === 'n') {
    const height = clampSingleAxisSpan(originHeight - dy, originWidth, origin.yMax);
    return { ...origin, yMin: origin.yMax - height };
  }
  if (handle === 's') {
    const height = clampSingleAxisSpan(originHeight + dy, originWidth, sourceHeight - origin.yMin);
    return { ...origin, yMax: origin.yMin + height };
  }
  const movesWest = handle.includes('w');
  const movesNorth = handle.includes('n');
  const maxWidth = movesWest ? origin.xMax : sourceWidth - origin.xMin;
  const maxHeight = movesNorth ? origin.yMax : sourceHeight - origin.yMin;
  const rawWidth = movesWest ? originWidth - dx : originWidth + dx;
  const rawHeight = movesNorth ? originHeight - dy : originHeight + dy;
  const { width, height } = clampCornerDimensions(rawWidth, rawHeight, maxWidth, maxHeight);
  return {
    xMin: movesWest ? origin.xMax - width : origin.xMin,
    xMax: movesWest ? origin.xMax : origin.xMin + width,
    yMin: movesNorth ? origin.yMax - height : origin.yMin,
    yMax: movesNorth ? origin.yMax : origin.yMin + height,
  };
};

export const IdeogramContextWindowOverlay: React.FC<IdeogramContextWindowOverlayProps> = ({
  image,
  box,
  scale,
  pan,
  interactive,
  onChange,
  onReset,
  onCommit,
}) => {
  const { t } = useLocale();
  const [drag, setDrag] = useState<DragState | null>(null);

  useEffect(() => {
    setDrag(null);
  }, [interactive, image.id]);

  const sourceWidth = Math.max(1, Math.floor(image.naturalWidth || image.width || 1));
  const sourceHeight = Math.max(1, Math.floor(image.naturalHeight || image.height || 1));
  const screenLeft = image.x * scale + pan.x;
  const screenTop = image.y * scale + pan.y;
  const screenWidth = image.width * scale;
  const screenHeight = image.height * scale;

  if (screenWidth <= 0 || screenHeight <= 0) return null;

  const leftPct = (box.xMin / sourceWidth) * 100;
  const topPct = (box.yMin / sourceHeight) * 100;
  const widthPct = ((box.xMax - box.xMin) / sourceWidth) * 100;
  const heightPct = ((box.yMax - box.yMin) / sourceHeight) * 100;
  const boxWidth = box.xMax - box.xMin;
  const boxHeight = box.yMax - box.yMin;

  const toImagePixelDelta = (clientDx: number, clientDy: number): Point => {
    const radians = -(image.rotation || 0);
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const localScreenDx = clientDx * cos - clientDy * sin;
    const localScreenDy = clientDx * sin + clientDy * cos;
    return {
      x: (localScreenDx / screenWidth) * sourceWidth,
      y: (localScreenDy / screenHeight) * sourceHeight,
    };
  };

  const startGesture = (handle: HandleKind) => (event: PointerEvent<HTMLElement>) => {
    if (!interactive || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDrag({
      pointerId: event.pointerId,
      handle,
      originClient: { x: event.clientX, y: event.clientY },
      originBox: box,
    });
  };

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!interactive || !drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const delta = toImagePixelDelta(
      event.clientX - drag.originClient.x,
      event.clientY - drag.originClient.y,
    );
    onChange(applyBoxGesture(drag.originBox, drag.handle, delta.x, delta.y, sourceWidth, sourceHeight));
  };

  const handlePointerEnd = (event: PointerEvent<HTMLElement>) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDrag(null);
    onCommit?.();
  };

  return (
    <div
      data-testid="ideogram-context-window-overlay"
      className="pointer-events-none absolute z-30 select-none"
      style={{
        left: `${screenLeft}px`,
        top: `${screenTop}px`,
        width: `${screenWidth}px`,
        height: `${screenHeight}px`,
        transform: image.rotation ? `rotate(${image.rotation}rad)` : undefined,
        transformOrigin: 'center center',
      }}
    >
      <div
        className="pointer-events-none absolute left-0 right-0 top-0 bg-black/45"
        style={{ height: `${topPct}%` }}
      />
      <div
        className="pointer-events-none absolute left-0 right-0 bottom-0 bg-black/45"
        style={{ height: `${Math.max(0, 100 - topPct - heightPct)}%` }}
      />
      <div
        className="pointer-events-none absolute left-0 bg-black/45"
        style={{ top: `${topPct}%`, height: `${heightPct}%`, width: `${leftPct}%` }}
      />
      <div
        className="pointer-events-none absolute right-0 bg-black/45"
        style={{ top: `${topPct}%`, height: `${heightPct}%`, width: `${Math.max(0, 100 - leftPct - widthPct)}%` }}
      />

      <div
        {...(interactive ? CANVAS_INTERACTION_BOUNDARY_PROPS : {})}
        data-testid="ideogram-context-window-box"
        className={`absolute border-2 border-sky-400 shadow-[0_0_0_1px_rgba(15,23,42,0.75)] ${interactive ? 'pointer-events-auto cursor-move' : 'pointer-events-none border-dashed'}`}
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
        }}
        onPointerDown={startGesture('move')}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
      >
        <div
          className={`absolute -top-7 left-0 flex items-center gap-1.5 whitespace-nowrap rounded-md border border-sky-400/60 bg-slate-950/90 px-2 py-0.5 text-[11px] font-medium text-sky-100 shadow ${interactive ? 'pointer-events-auto' : 'pointer-events-none'}`}
          onPointerDown={event => event.stopPropagation()}
        >
          <span>{t('model.label.ideogramContextBox')}</span>
          <span className="font-mono text-sky-300">{`${boxWidth}×${boxHeight}`}</span>
          {interactive && (
            <button
              type="button"
              onClick={event => {
                event.stopPropagation();
                onReset();
              }}
              className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white hover:bg-white/20"
            >
              {t('model.label.reset')}
            </button>
          )}
        </div>

        {interactive && HANDLES.map(handle => (
          <button
            key={handle.kind}
            type="button"
            aria-label={t('model.access.ideogramResizeContextBox', { handle: handle.kind.toUpperCase() })}
            data-testid={`ideogram-context-handle-${handle.kind}`}
            className={`absolute border border-slate-900 bg-sky-300 shadow ${handle.className}`}
            style={{ cursor: handle.cursor }}
            onPointerDown={startGesture(handle.kind)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onLostPointerCapture={handlePointerEnd}
          />
        ))}
      </div>
    </div>
  );
};
