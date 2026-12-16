import type { CSSProperties, ReactNode, Ref } from 'react';
import type { RailFit } from '../../hooks/useTopRailFit';
import type { WorkspaceView } from '../../hooks/useWorkspaceView';
import { useLocale } from '../../localization/LocaleProvider';
import { NO_WINDOW_DRAG_STYLE } from '../../utils/windowDrag';
import type { WorkspacePane } from '../../utils/workspaceLayout';
import { getPaneFrames } from './WorkspaceSplit';

type TopRailProps = {
  railRef: Ref<HTMLDivElement>;
  fit: RailFit;
  view: WorkspaceView;
  isToolbarHidden: boolean;
  leadingClassName: string;
  style: CSSProperties;
  leading: ReactNode;
  notice: ReactNode;
  canvasToolbar: ReactNode;
  nodeToolbar: ReactNode;
  trailing: ReactNode;
};

const getScaleStyle = (scale: number): CSSProperties | undefined => (scale < 1 ? { transform: `scale(${scale})` } : undefined);

export const TopRail = ({ railRef, fit, view, isToolbarHidden, leadingClassName, style, leading, notice, canvasToolbar, nodeToolbar, trailing }: TopRailProps) => {
  const { t } = useLocale();
  const { isStacked, toolbarScale } = fit;
  const isSplit = view.layout.effectiveMode === 'split';
  const frames = getPaneFrames(view);
  const hiding = { 'aria-hidden': isToolbarHidden || undefined, inert: isToolbarHidden };
  const hiddenClassName = isToolbarHidden ? 'invisible' : '';

  const renderPaneToolbar = (pane: WorkspacePane, toolbar: ReactNode) => (
    <div
      key={pane}
      role="group"
      aria-label={t(pane === 'canvas' ? 'view.modeCanvas' : 'view.modeNodes')}
      {...hiding}
      className={`absolute flex h-12 items-center justify-center ${isStacked ? 'top-14' : 'top-0'} ${hiddenClassName}`}
      style={frames[pane]}
      data-testid={`top-control-rail-${pane}-toolbar`}
      data-rail-part={pane}
      onPointerDownCapture={() => view.setActivePane(pane)}
      onFocusCapture={() => view.setActivePane(pane)}
    >
      <div className="shrink-0" style={{ ...NO_WINDOW_DRAG_STYLE, transform: `translateX(var(--rail-${pane}-shift, 0px)) scale(var(--rail-${pane}-scale, 1))` }}>
        {toolbar}
        {view.activePane === pane && <div aria-hidden="true" className="pane-focus-glow pointer-events-none absolute inset-0 rounded-lg" data-testid="pane-focus-glow" />}
      </div>
    </div>
  );

  const splitClassName = `flex items-start justify-between ${isStacked ? 'h-[6.5rem]' : 'h-12'}`;
  const wideClassName = isStacked ? 'grid items-center grid-cols-[minmax(0,1fr)_auto] gap-y-2' : 'grid items-center h-12 grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)]';
  return (
    <div
      data-testid="top-control-rail"
      ref={railRef}
      className={`pointer-events-none absolute inset-x-0 top-4 z-30 ${isSplit ? splitClassName : wideClassName}`}
      style={style}
    >
      <div
        className={`flex min-w-0 items-center ${isSplit ? 'h-12 justify-start' : leadingClassName}`}
        style={isSplit ? { maxWidth: 'var(--rail-leading-room)' } : undefined}
        data-testid="top-control-rail-leading"
        data-rail-part="leading"
      >
        {leading}
        {!isSplit && notice}
      </div>
      {isSplit && <div className={`absolute flex ${isStacked ? 'top-28' : 'top-14'}`} data-testid="top-control-rail-notice">{notice}</div>}
      {isSplit ? [
        renderPaneToolbar('canvas', canvasToolbar),
        renderPaneToolbar('nodes', nodeToolbar),
      ] : (
        <div
          {...hiding}
          className={`flex items-center justify-center ${isStacked ? 'col-span-2 row-start-2 origin-top' : ''} ${hiddenClassName}`}
          style={{ ...NO_WINDOW_DRAG_STYLE, ...getScaleStyle(toolbarScale) }}
          data-testid="top-control-rail-toolbar"
          data-rail-part="toolbar"
        >
          {view.activePane === 'nodes' ? nodeToolbar : canvasToolbar}
        </div>
      )}
      <div className={`flex items-center justify-end gap-2 pl-2 ${isSplit ? 'h-12 shrink-0' : 'justify-self-end'}`} style={NO_WINDOW_DRAG_STYLE} data-rail-part="trailing">
        {trailing}
      </div>
    </div>
  );
};
