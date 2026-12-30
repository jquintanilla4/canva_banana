import { useSyncExternalStore } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { ValueStore } from '../../utils/valueStore';

const formatZoomPercentage = (scale: number): string => {
  const percentage = scale * 100;
  return percentage < 10 ? `${percentage.toFixed(1).replace(/\.0$/, '')}%` : `${Math.round(percentage)}%`;
};

type ZoomLevelBadgeProps = { store: ValueStore<number>; trackpadMode: boolean; forNodes: boolean };

export const ZoomLevelBadge = ({ store, trackpadMode, forNodes }: ZoomLevelBadgeProps) => {
  const { t } = useLocale();
  const zoom = formatZoomPercentage(useSyncExternalStore(store.subscribe, store.get));
  const [plainLabel, trackpadLabel] = forNodes
    ? ['view.nodesZoom', 'view.nodesZoomTrackpad'] as const
    : ['view.canvasZoom', 'view.canvasZoomTrackpad'] as const;
  return (
    <div
      className="pointer-events-none flex shrink-0 items-center rounded-full border border-white/10 bg-gray-900/78 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-gray-100 shadow-lg backdrop-blur-sm"
      aria-label={t(trackpadMode ? trackpadLabel : plainLabel, { zoom })}
    >
      {trackpadMode && (
        <span className="mr-2 border-r border-cyan-300/30 pr-2 text-[10px] tracking-[0.12em] text-cyan-200">
          {t('view.trackpadBadge')}
        </span>
      )}
      <span>{t('view.zoomBadge', { zoom })}</span>
    </div>
  );
};
