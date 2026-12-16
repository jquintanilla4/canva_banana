import { useCallback, useLayoutEffect, useRef, type HTMLAttributes, type KeyboardEvent, type MutableRefObject, type PointerEvent, type ReactNode } from 'react';
import type { WorkspaceView } from '../../hooks/useWorkspaceView';
import { useLocale } from '../../localization/LocaleProvider';
import { DEFAULT_SPLIT_RATIO, clampSplitRatio, getSplitRatioRange, type WorkspacePane } from '../../utils/workspaceLayout';
import type { CanvasViewApi } from '../Canvas';

const SPLIT_RATIO_VARIABLE = '--workspace-split';
const KEYBOARD_STEP = 0.02;
const LAYOUT_ROOT_SELECTOR = '[data-workspace-layout]';

const toPercent = (ratio: number): number => Math.round(ratio * 100);

const writeLiveRatio = (element: Element | null, ratio: number): void => {
  element?.closest<HTMLElement>(LAYOUT_ROOT_SELECTOR)?.style.setProperty(SPLIT_RATIO_VARIABLE, String(ratio));
};

const ActiveEdge = () => <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-cyan-300/40" />;

type DividerProps = {
  ratio: number;
  availableWidth: number;
  onDrag: () => void;
  onChange: (ratio: number) => void;
};

const SplitDivider = ({ ratio, availableWidth, onDrag, onChange }: DividerProps) => {
  const { t } = useLocale();
  const draggedRatio = useRef<number | null>(null);
  const { min, max } = getSplitRatioRange(availableWidth);

  const moveTo = (next: number) => onChange(clampSplitRatio(next, availableWidth));

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const frame = event.currentTarget.parentElement?.getBoundingClientRect();
    if (draggedRatio.current === null || !frame || frame.width === 0) return;
    const next = clampSplitRatio((event.clientX - frame.left) / frame.width, availableWidth);
    draggedRatio.current = next;
    writeLiveRatio(event.currentTarget, next);
    event.currentTarget.setAttribute('aria-valuenow', String(toPercent(next)));
    onDrag();
  };

  const finishDrag = () => {
    if (draggedRatio.current !== null) onChange(draggedRatio.current);
    draggedRatio.current = null;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    moveTo(ratio + (event.key === 'ArrowRight' ? KEYBOARD_STEP : -KEYBOARD_STEP));
  };

  const splitterControls: HTMLAttributes<HTMLDivElement> = {
    tabIndex: 0,
    onPointerDown: event => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      draggedRatio.current = ratio;
    },
    onPointerMove: handlePointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag,
    onDoubleClick: () => moveTo(DEFAULT_SPLIT_RATIO),
    onKeyDown: handleKeyDown,
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('view.divider')}
      aria-valuemin={toPercent(min)}
      aria-valuemax={toPercent(max)}
      aria-valuenow={toPercent(ratio)}
      {...splitterControls}
      className="group/divider absolute inset-y-0 z-30 flex w-[12px] -translate-x-1/2 cursor-col-resize touch-none justify-center outline-none"
      style={{ left: `calc(100% * var(${SPLIT_RATIO_VARIABLE}))` }}
    >
      <div className="flex h-full w-[8px] items-center justify-center bg-black transition-colors duration-150 group-hover/divider:bg-neutral-800 group-focus-visible/divider:bg-neutral-700 group-active/divider:bg-neutral-700" data-testid="split-bar">
        <div className="h-10 w-1 rounded-full bg-neutral-500 transition-colors duration-150 group-hover/divider:bg-neutral-200 group-focus-visible/divider:bg-white group-active/divider:bg-white" data-testid="split-handle" />
      </div>
    </div>
  );
};

type WorkspaceSplitProps = {
  view: WorkspaceView;
  canvasViewApiRef: MutableRefObject<CanvasViewApi | null>;
  canvas: ReactNode;
  nodes: ReactNode;
};

export const WorkspaceSplit = ({ view, canvasViewApiRef, canvas, nodes }: WorkspaceSplitProps) => {
  const { layout, splitRatio, activePane, focus, availableWidth, setActivePane, setSplitRatio } = view;
  const mode = layout.effectiveMode;
  const isSplit = mode === 'split';
  const recenterCanvas = useCallback(() => canvasViewApiRef.current?.keepCentered(), [canvasViewApiRef]);

  useLayoutEffect(() => {
    canvasViewApiRef.current?.keepCentered();
  }, [canvasViewApiRef, mode, splitRatio, layout.insetLeft, layout.insetRight]);

  const focusedItemId = focus?.itemId;
  const focusToken = focus?.token;
  useLayoutEffect(() => {
    if (isSplit && focusedItemId !== undefined) canvasViewApiRef.current?.revealItem(focusedItemId);
  }, [canvasViewApiRef, focusToken, focusedItemId, isSplit]);

  return (
    <>
      <div
        className={isSplit ? 'absolute inset-y-0 left-0 overflow-hidden' : `h-full w-full ${mode === 'nodes' ? 'invisible' : ''}`}
        style={isSplit ? { width: `calc(100% * var(${SPLIT_RATIO_VARIABLE}))` } : undefined}
        data-workspace-pane="canvas"
        inert={mode === 'nodes'}
        onPointerDownCapture={isSplit ? () => setActivePane('canvas') : undefined}
        onFocusCapture={isSplit ? () => setActivePane('canvas') : undefined}
      >
        {canvas}
        {isSplit && activePane === 'canvas' && <ActiveEdge />}
      </div>
      {mode !== 'canvas' && (
        <div
          className="absolute inset-y-0 right-0 overflow-hidden"
          style={{ left: isSplit ? `calc(100% * var(${SPLIT_RATIO_VARIABLE}))` : 0 }}
          data-workspace-pane="nodes"
          onPointerDownCapture={isSplit ? () => setActivePane('nodes') : undefined}
          onFocusCapture={isSplit ? () => setActivePane('nodes') : undefined}
        >
          {nodes}
          {isSplit && activePane === 'nodes' && <ActiveEdge />}
        </div>
      )}
      {isSplit && <SplitDivider ratio={splitRatio} availableWidth={availableWidth} onDrag={recenterCanvas} onChange={setSplitRatio} />}
    </>
  );
};

export const getWorkspaceLayoutStyle = ({ layout, splitRatio }: WorkspaceView): React.CSSProperties => (
  layout.effectiveMode === 'split' ? { [SPLIT_RATIO_VARIABLE as string]: splitRatio } : {}
);

export const CANVAS_PANE_WIDTH = `calc(100% * var(${SPLIT_RATIO_VARIABLE}))`;

export const getPaneFrames = ({ layout: { insetLeft, insetRight } }: WorkspaceView): Record<WorkspacePane, React.CSSProperties> => {
  const canvasWidth = `(100% - ${insetLeft + insetRight}px) * var(${SPLIT_RATIO_VARIABLE})`;
  return {
    canvas: { left: insetLeft, width: `calc(${canvasWidth})` },
    nodes: { left: `calc(${insetLeft}px + ${canvasWidth})`, right: insetRight },
  };
};

export const getFooterFrame = (view: WorkspaceView): { className: string; style?: React.CSSProperties } => (
  view.layout.footerScope === 'canvasPane' ? {
    className: 'pointer-events-none absolute inset-y-0 [&>*]:pointer-events-auto',
    style: getPaneFrames(view).canvas,
  } : { className: 'contents' }
);
