import { useLocale } from '../localization/LocaleProvider';
import React from 'react';
import type { GenerationCanvasNotification } from '../hooks/useGenerationCanvasNotifications';
import { getBlindTestModelLabel, type BlindTestMapping } from '../services/blindTestService';
import { CrosshairIcon } from './Icons';
import type { Translate } from '../../../localization/index.mjs';

type GenerationCanvasNotificationsProps = {
  notifications: GenerationCanvasNotification[];
  blindTestMapping?: BlindTestMapping;
  onActivate: (notification: GenerationCanvasNotification) => void;
  onDismiss: (notificationId: string) => void;
};

type GenerationNoticePillProps = Omit<GenerationCanvasNotificationsProps, 'blindTestMapping'>;

const getNotificationTitle = (notification: GenerationCanvasNotification, t: Translate): string => {
  const count = notification.mediaIds.length;
  if (notification.mediaType === 'video') {
    return t('queue.videoAdded');
  }
  return count === 1 ? t('queue.imageAdded') : t('queue.imagesAdded', { count });
};

export const GenerationNoticePill: React.FC<GenerationNoticePillProps> = ({ notifications, onActivate, onDismiss }) => {
  const { t } = useLocale();
  const [newest, ...older] = notifications;
  const title = newest && getNotificationTitle(newest, t);
  return (
    <div className="pointer-events-auto flex min-w-0 shrink" aria-live="polite" aria-label={t('queue.canvasHeading')} role="region">
      {newest && (
        <div className="flex h-9 min-w-0 items-center rounded-full border border-emerald-300/35 bg-gray-950/95 text-[12.5px] text-emerald-50 shadow-lg shadow-black/40" data-testid="generation-notice-pill">
          <button
            type="button"
            onClick={() => onActivate(newest)}
            title={title}
            className="flex h-full min-w-0 items-center gap-2 rounded-l-full pl-3 pr-1.5 font-medium transition-colors hover:bg-emerald-300/10 focus-visible:outline-2 focus-visible:outline-emerald-300"
          >
            <CrosshairIcon className="h-3 w-3 shrink-0 text-emerald-200" aria-hidden="true" />
            <span className="truncate">{title}</span>
            {older.length > 0 && <span className="shrink-0 tabular-nums text-emerald-200/80">+{older.length}</span>}
          </button>
          <button
            type="button"
            onClick={() => onDismiss(newest.id)}
            aria-label={t('queue.dismiss')}
            className="flex h-full w-7 shrink-0 items-center justify-center rounded-r-full pr-1 text-base leading-none text-gray-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-300"
          >
            &times;
          </button>
        </div>
      )}
    </div>
  );
};

export const GenerationCanvasNotifications: React.FC<GenerationCanvasNotificationsProps> = ({
  notifications,
  blindTestMapping,
  onActivate,
  onDismiss,
}) => {
  const { t } = useLocale();
  if (notifications.length === 0) {
    return null;
  }

  return (
    <aside
      className="pointer-events-none fixed right-4 top-24 z-40 w-80 max-w-[calc(100vw-2rem)]"
      aria-live="polite"
      aria-label={t('queue.canvasHeading')}
    >
      <ul className="space-y-2">
        {notifications.map(notification => (
          <li
            key={notification.id}
            className="pointer-events-auto relative overflow-hidden rounded-md border border-emerald-300/25 bg-gray-950/92 shadow-2xl shadow-black/40 backdrop-blur-md"
          >
            <button
              type="button"
              onClick={() => onActivate(notification)}
              className="flex w-full items-start gap-3 px-3 py-3 pr-9 text-left transition-colors hover:bg-emerald-300/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-400/14 text-emerald-200">
                <CrosshairIcon className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-emerald-50">
                  {getNotificationTitle(notification, t)}
                </span>
                <span className="mt-1 block truncate text-xs text-gray-300">
                  {blindTestMapping && notification.modelId
                    ? getBlindTestModelLabel(notification.modelId, blindTestMapping)
                    : notification.modelLabel ?? t('queue.ready')}
                </span>
                <span className="mt-1 block text-[11px] font-medium uppercase tracking-[0.12em] text-emerald-200/80">
                  {t('queue.click')}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => onDismiss(notification.id)}
              className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-md text-lg leading-none text-gray-300 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              aria-label={t('queue.dismiss')}
            >
              &times;
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
};
