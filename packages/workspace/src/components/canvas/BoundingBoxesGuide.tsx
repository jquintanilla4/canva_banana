import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { FLUX_IMAGE_MAX_BOUNDING_BOXES } from '../../services/flux3ImageConfig';
import type { CanvasImage, CanvasNote, CanvasRect, FluxImageBoundingBox, FluxImageLayoutAnchor, Point } from '../../types';
import { DeleteIcon, PanIcon } from '../Icons';
import { BoundingBoxEditor } from './BoundingBoxEditor';
import { BoundingBoxRegion } from './BoundingBoxRegion';
import { adjustBoundingBox, getBoundingBoxEdges, getBoundingBoxFrame, getBoundingBoxLayoutViewport, getBoundingBoxPoint, resizeBoundingBoxFrameWidth, type BoundingBoxAdjustment } from './boundingBoxGeometry';
import { CanvasActionButton } from './CanvasActionButton';
import { getImageBounds } from './geometry';

type Box = FluxImageBoundingBox['box'];

const MIN_BOX_SIZE_PX = 5;

export interface BoundingBoxesControls {
  ratio: number;
  maxWidth: number;
  ratioLabel: string;
  regions: readonly FluxImageBoundingBox[];
  frame?: CanvasRect;
  onChangeFrame: (anchor: FluxImageLayoutAnchor) => void;
  onMoveFrame: (position: Point) => void;
  onSave: (region: FluxImageBoundingBox, index: number | null) => void;
  onDelete: (index: number) => void;
  onChangeBounds: (label: string, box: Box) => void;
  onDeleteLayout: () => void;
}

interface BoundingBoxesGuideProps extends BoundingBoxesControls {
  containerRef: RefObject<HTMLDivElement | null>;
  promptFooterRef?: RefObject<HTMLElement | null>;
  scale: number;
  pan: Point;
  images: readonly CanvasImage[];
  notes: readonly CanvasNote[];
  promptAreas: readonly CanvasRect[];
  isToolActive: boolean;
  canDraw: boolean;
  canDeleteLayout?: boolean;
}

type GestureAction =
  | { kind: 'draw' }
  | { kind: 'adjust'; label: string | null; box: Box; adjustment: BoundingBoxAdjustment };

type Gesture = GestureAction & { pointerId: number; origin: Point; point: Point };
type FrameGesture = { kind: 'move' | 'resize'; pointerId: number; origin: Point; anchor: FluxImageLayoutAnchor; preview: FluxImageLayoutAnchor };
type Editor = { kind: 'new'; region: FluxImageBoundingBox } | { kind: 'saved'; label: string };

const readPointer = (event: PointerEvent<HTMLElement>, guide: HTMLElement, clip: boolean): Point => {
  const rect = guide.getBoundingClientRect();
  if (clip) return getBoundingBoxPoint({ x: event.clientX, y: event.clientY }, rect);
  return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
};

const getGestureBox = (gesture: Gesture, point: Point, minimumSize: Point): Box => gesture.kind === 'draw'
  ? getBoundingBoxEdges(gesture.origin, point)
  : adjustBoundingBox(gesture.box, gesture.adjustment, {
    x: point.x - gesture.origin.x,
    y: point.y - gesture.origin.y,
  }, minimumSize);

const getEditorStyle = (frame: CanvasRect, box: Box, viewportWidth: number, bottom: number): CSSProperties => {
  const width = Math.min(270, viewportWidth - 24);
  const right = frame.x + frame.width * box.xMax + 10;
  const left = frame.x + frame.width * box.xMin - width - 10;
  const rightEdge = viewportWidth - width - 12;
  const x = right <= rightEdge ? right : left;
  const y = frame.y + frame.height * box.yMin;
  const minTop = Math.max(0, Math.min(30, bottom - 1));
  const top = Math.max(minTop, Math.min(y, bottom - 280));
  return {
    width,
    maxHeight: Math.max(0, bottom - top),
    left: Math.min(rightEdge, Math.max(12, x)),
    top,
  };
};

const getDefaultLabel = (regions: readonly FluxImageBoundingBox[]) => {
  const labels = new Set(regions.map(({ label }) => label.toLowerCase()));
  let number = regions.length + 1;
  while (labels.has(`region_${number}`)) number += 1;
  return `region_${number}`;
};

export function BoundingBoxesGuide({
  containerRef, promptFooterRef, scale, pan, ratio, maxWidth, ratioLabel, images, notes, promptAreas, isToolActive, canDraw, canDeleteLayout = true,
  regions, frame: world, onChangeFrame, onMoveFrame, onSave, onDelete, onChangeBounds, onDeleteLayout,
}: BoundingBoxesGuideProps) {
  const { t } = useLocale();
  const guideRef = useRef<HTMLDivElement>(null);
  const setGuideRef = useCallback((guide: HTMLDivElement | null) => {
    guideRef.current = guide;
    if (!guide) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      event.preventDefault();
      event.stopPropagation();
    };
    guide.addEventListener('keydown', handleKeyDown);
    return () => {
      guide.removeEventListener('keydown', handleKeyDown);
      guideRef.current = null;
    };
  }, []);
  const frameHandleRef = useRef<HTMLButtonElement>(null);
  const [viewport, setViewport] = useState<{ width: number; height: number; editorBottom: number }>();
  const [editor, setEditor] = useState<Editor>();
  const [gesture, setGesture] = useState<Gesture>();
  const [frameGesture, setFrameGesture] = useState<FrameGesture>();
  const editorOpen = Boolean(editor);
  const editingIndex = editor?.kind === 'saved' ? regions.findIndex(({ label }) => label === editor.label) : null;
  const getInitialAnchor = useCallback((width: number, height: number): FluxImageLayoutAnchor => {
    const toScreen = (rect: CanvasRect): CanvasRect => ({
      x: rect.x * scale + pan.x, y: rect.y * scale + pan.y, width: rect.width * scale, height: rect.height * scale,
    });
    const occupied = images.map(image => {
      const { minX, minY, maxX, maxY } = getImageBounds(image);
      return toScreen({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
    });
    occupied.push(...promptAreas.map(toScreen));
    for (const { anchor } of notes) {
      if (anchor) occupied.push({ x: anchor.x * scale + pan.x - 13, y: anchor.y * scale + pan.y - 28, width: 26, height: 28 });
    }
    const screen = getBoundingBoxFrame(getBoundingBoxLayoutViewport(width, height), ratio, occupied, maxWidth * scale);
    return { x: (screen.x - pan.x) / scale, y: (screen.y - pan.y) / scale, width: screen.width / scale };
  }, [images, maxWidth, notes, pan, promptAreas, ratio, scale]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const footer = editorOpen ? promptFooterRef?.current : undefined;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = container;
      const footerTop = footer ? footer.getBoundingClientRect().top - container.getBoundingClientRect().top : height - 4;
      const editorBottom = Math.min(footerTop, height) - 8;
      setViewport(current => current?.width === width && current.height === height && current.editorBottom === editorBottom
        ? current : { width, height, editorBottom });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(container);
    if (footer) observer?.observe(footer);
    return () => observer?.disconnect();
  }, [containerRef, editorOpen, promptFooterRef]);

  useLayoutEffect(() => {
    if (!world && viewport?.width && viewport.height) onChangeFrame(getInitialAnchor(viewport.width, viewport.height));
  }, [getInitialAnchor, onChangeFrame, viewport, world]);

  useLayoutEffect(() => {
    if (isToolActive && editingIndex !== -1) return;
    if (gesture) {
      const guide = guideRef.current;
      if (guide?.hasPointerCapture(gesture.pointerId)) guide.releasePointerCapture(gesture.pointerId);
      setGesture(undefined);
    }
    if (editor) setEditor(undefined);
  }, [isToolActive, gesture, editor, editingIndex]);

  useLayoutEffect(() => {
    if (isToolActive && canDraw && !editor) return;
    if (frameGesture) {
      const handle = frameHandleRef.current;
      if (handle?.hasPointerCapture(frameGesture.pointerId)) handle.releasePointerCapture(frameGesture.pointerId);
      setFrameGesture(undefined);
    }
  }, [isToolActive, canDraw, editor, frameGesture]);

  if (!world || !viewport?.width || !viewport.height) return null;
  const { width: viewportWidth, editorBottom } = viewport;
  const canAddRegion = canDraw && !editor && !frameGesture && regions.length < FLUX_IMAGE_MAX_BOUNDING_BOXES;
  const canTransformFrame = isToolActive && canDraw && !editor;
  const previewAnchor = frameGesture?.preview ?? world;
  const frame = { x: previewAnchor.x * scale + pan.x, y: previewAnchor.y * scale + pan.y, width: previewAnchor.width * scale, height: previewAnchor.width / ratio * scale };
  const minimumSize = { x: MIN_BOX_SIZE_PX / frame.width, y: MIN_BOX_SIZE_PX / frame.height };
  const preview = gesture && getGestureBox(gesture, gesture.point, minimumSize);
  const adjusting = gesture?.kind === 'adjust' ? gesture : undefined;
  const editingRegion = editor?.kind === 'new' ? editor.region : editingIndex === null ? undefined : regions[editingIndex];
  const draftRegion = editor?.kind === 'new' ? editor.region : undefined;
  const visibleDraftBox = draftRegion && (adjusting?.label === null && preview ? preview : draftRegion.box);

  const closeEditor = () => {
    setEditor(undefined);
    setGesture(undefined);
    containerRef.current?.focus({ preventScroll: true });
  };

  const commitBounds = (label: string | null, box: Box) => {
    if (label === null) {
      setEditor(current => current?.kind === 'new' ? { ...current, region: { ...current.region, box } } : current);
    } else {
      onChangeBounds(label, box);
    }
  };

  const startGesture = (event: PointerEvent<HTMLElement>, action: GestureAction) => {
    const guide = guideRef.current;
    if (!guide || !canDraw || gesture || frameGesture || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    guide.setPointerCapture(event.pointerId);
    const origin = readPointer(event, guide, action.kind === 'draw');
    setGesture({ ...action, pointerId: event.pointerId, origin, point: origin });
  };

  const startAdjustment = (event: PointerEvent<HTMLElement>, label: string | null, box: Box, adjustment: BoundingBoxAdjustment) => {
    startGesture(event, adjustment.kind === 'move' && event.shiftKey && canAddRegion
      ? { kind: 'draw' } : { kind: 'adjust', label, box, adjustment });
  };

  const nudge = (label: string | null, box: Box, adjustment: BoundingBoxAdjustment, delta: Point) => {
    if (!gesture) commitBounds(label, adjustBoundingBox(box, adjustment, delta, minimumSize));
  };

  const getFramePreview = (event: PointerEvent<HTMLButtonElement>, current: FrameGesture): FluxImageLayoutAnchor => {
    const delta = { x: (event.clientX - current.origin.x) / scale, y: (event.clientY - current.origin.y) / scale };
    return current.kind === 'move'
      ? { ...current.anchor, x: current.anchor.x + delta.x, y: current.anchor.y + delta.y }
      : { ...current.anchor, width: resizeBoundingBoxFrameWidth({ width: current.anchor.width, ratio, delta, maxWidth }) };
  };

  const commitFrameWidth = (width: number) => {
    if (width !== world.width) onChangeFrame({ x: world.x, y: world.y, width });
  };

  const commitFramePosition = ({ x, y }: Point) => {
    if (x !== world.x || y !== world.y) onMoveFrame({ x, y });
  };

  const startFrameGesture = (event: PointerEvent<HTMLButtonElement>, kind: FrameGesture['kind']) => {
    event.stopPropagation();
    if (!canTransformFrame || gesture || frameGesture || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    frameHandleRef.current = event.currentTarget;
    event.currentTarget.setPointerCapture(event.pointerId);
    const anchor = { x: world.x, y: world.y, width: world.width };
    setFrameGesture({ kind, pointerId: event.pointerId, origin: { x: event.clientX, y: event.clientY }, anchor, preview: anchor });
  };

  const cancelFrameGesture = (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (frameGesture?.pointerId !== event.pointerId) return;
    setFrameGesture(undefined);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const framePointerHandlers = {
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      if (frameGesture?.pointerId !== event.pointerId) return;
      setFrameGesture({ ...frameGesture, preview: getFramePreview(event, frameGesture) });
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      if (frameGesture?.pointerId !== event.pointerId) return;
      const anchor = getFramePreview(event, frameGesture);
      setFrameGesture(undefined);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      if (!canTransformFrame) return;
      if (frameGesture.kind === 'move') commitFramePosition(anchor);
      else commitFrameWidth(anchor.width);
    },
    onPointerCancel: cancelFrameGesture,
    onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      const pointerId = event.pointerId;
      setFrameGesture(current => current?.pointerId === pointerId ? undefined : current);
    },
  };

  const nudgeFrame = (event: KeyboardEvent<HTMLButtonElement>, kind: FrameGesture['kind']) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    if (!canTransformFrame || frameGesture || gesture) return;
    const step = direction * (event.shiftKey ? 32 : 8);
    if (kind === 'move') {
      const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      commitFramePosition({ x: world.x + (horizontal ? step : 0), y: world.y + (horizontal ? 0 : step) });
    } else {
      commitFrameWidth(resizeBoundingBoxFrameWidth({ width: world.width, ratio, delta: { x: step, y: step / ratio }, maxWidth }));
    }
  };

  return (
    <>
      <div
        ref={setGuideRef}
        role="group"
        aria-label={t('boundingBoxes.guide', { ratio: ratioLabel })}
        className={`pointer-events-none absolute outline-2 outline-neutral-600 bg-neutral-900/40 ${isToolActive ? 'z-[104]' : 'z-[11]'}`}
        style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
        onPointerMove={event => {
          if (gesture?.pointerId !== event.pointerId) return;
          setGesture({ ...gesture, point: readPointer(event, event.currentTarget, gesture.kind === 'draw') });
        }}
        onPointerUp={event => {
          if (gesture?.pointerId !== event.pointerId) return;
          const point = readPointer(event, event.currentTarget, gesture.kind === 'draw');
          const box = getGestureBox(gesture, point, minimumSize);
          setGesture(undefined);
          if (!canDraw) return;
          if (gesture.kind === 'adjust') {
            if (point.x !== gesture.origin.x || point.y !== gesture.origin.y) commitBounds(gesture.label, box);
          } else if (box.xMax - box.xMin >= minimumSize.x && box.yMax - box.yMin >= minimumSize.y) {
            setEditor({ kind: 'new', region: { label: getDefaultLabel(regions), description: '', box } });
          }
        }}
        onLostPointerCapture={event => {
          const pointerId = event.pointerId;
          setGesture(current => current?.pointerId === pointerId ? undefined : current);
        }}
      >
        <div
          className={`absolute inset-0 ${canAddRegion ? 'pointer-events-auto touch-none cursor-crosshair' : ''}`}
          onPointerDown={event => startGesture(event, { kind: 'draw' })}
        />
        {canTransformFrame ? (
          <button
            type="button"
            aria-label={t('boundingBoxes.moveLayout')}
            title={t('boundingBoxes.moveLayout')}
            disabled={Boolean(gesture)}
            className="pointer-events-auto absolute -top-7 left-0 flex touch-none cursor-move items-center gap-1 rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-xs tabular-nums text-neutral-300 focus-visible:outline focus-visible:outline-white"
            onPointerDown={event => startFrameGesture(event, 'move')}
            {...framePointerHandlers}
            onKeyDown={event => nudgeFrame(event, 'move')}
          >
            <PanIcon aria-hidden="true" className="size-3" />
            {ratioLabel}
          </button>
        ) : (
          <span className="absolute -top-7 left-0 rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-xs tabular-nums text-neutral-300">
            {ratioLabel}
          </span>
        )}
        {regions.length === 0 && !editor && !gesture && !frameGesture && (
          <span className="absolute inset-2 flex items-center justify-center text-center text-xs text-neutral-300">
            {t('boundingBoxes.draw')}
          </span>
        )}
        {isToolActive && regions.length >= FLUX_IMAGE_MAX_BOUNDING_BOXES && (
          <span className="absolute -top-7 right-0 rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-xs text-neutral-300">
            {t('boundingBoxes.limit', { count: FLUX_IMAGE_MAX_BOUNDING_BOXES })}
          </span>
        )}
        {regions.map((region, index) => (
          <BoundingBoxRegion
            key={region.label}
            box={adjusting?.label === region.label && preview ? preview : region.box}
            label={region.label}
            colorIndex={index}
            active={adjusting?.label === region.label || editingIndex === index}
            interactive={canDraw && !frameGesture}
            editDisabled={Boolean(editor || gesture || frameGesture)}
            onEdit={() => setEditor({ kind: 'saved', label: region.label })}
            onAdjustStart={(event, adjustment) => startAdjustment(event, region.label, region.box, adjustment)}
            onNudge={(adjustment, delta) => nudge(region.label, region.box, adjustment, delta)}
          />
        ))}
        {gesture?.kind === 'draw' && preview && (
          <BoundingBoxRegion box={preview} label="" colorIndex={regions.length} interactive={false} active />
        )}
        {draftRegion && visibleDraftBox && (
          <BoundingBoxRegion
            box={visibleDraftBox}
            label={draftRegion.label}
            colorIndex={regions.length}
            interactive={canDraw && !frameGesture}
            active
            onAdjustStart={(event, adjustment) => startAdjustment(event, null, draftRegion.box, adjustment)}
            onNudge={(adjustment, delta) => nudge(null, draftRegion.box, adjustment, delta)}
          />
        )}
        {canTransformFrame && (
          <button
            type="button"
            aria-label={t('boundingBoxes.resizeLayout')}
            title={t('boundingBoxes.resizeLayout')}
            disabled={Boolean(gesture)}
            className="pointer-events-auto absolute -bottom-3 -right-3 z-20 grid size-6 touch-none cursor-nwse-resize place-items-center rounded focus-visible:outline focus-visible:outline-white"
            onPointerDown={event => startFrameGesture(event, 'resize')}
            {...framePointerHandlers}
            onKeyDown={event => nudgeFrame(event, 'resize')}
          >
            <span className="pointer-events-none size-3 rounded-sm border-2 border-neutral-300 bg-neutral-700 shadow" />
          </button>
        )}
        {canDeleteLayout && regions.length > 0 && (
          <div className="pointer-events-auto absolute left-1/2 top-full mt-3.5 -translate-x-1/2">
            <CanvasActionButton title={t('boundingBoxes.deleteLayout')} onClick={() => {
              onDeleteLayout();
              containerRef.current?.focus({ preventScroll: true });
            }}>
              <DeleteIcon aria-hidden="true" className="h-4 w-4" />
            </CanvasActionButton>
          </div>
        )}
      </div>
      {editingRegion && (
        <BoundingBoxEditor
          key={editingRegion.label}
          region={editingRegion}
          existingLabels={regions.filter((_, regionIndex) => regionIndex !== editingIndex).map(region => region.label)}
          style={getEditorStyle(frame, editingRegion.box, viewportWidth, editorBottom)}
          onCancel={closeEditor}
          onSave={region => {
            onSave(region, editingIndex);
            closeEditor();
          }}
          onDelete={editingIndex === null ? undefined : () => {
            onDelete(editingIndex);
            closeEditor();
          }}
        />
      )}
    </>
  );
}
