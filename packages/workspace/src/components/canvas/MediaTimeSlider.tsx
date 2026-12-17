import { useEffect, useState, type FC } from 'react';
import type { CanvasImage } from '../../types';
import { useLocale } from '../../localization/LocaleProvider';
import { formatDuration } from '../../services/audioService';
import { getClipDuration, getClipElement } from '../../services/mediaPosition';

const TIME_EVENTS = ['timeupdate', 'pause', 'seeked', 'loadedmetadata', 'durationchange'] as const;

export const MediaTimeSlider: FC<{ item: CanvasImage; onSeek: (seconds: number) => Promise<unknown> }> = ({ item, onSeek }) => {
  const { t } = useLocale();
  const media = getClipElement(item);
  const duration = getClipDuration(item);
  const [seconds, setSeconds] = useState(() => media?.currentTime ?? 0);
  const [spokenSeconds, setSpokenSeconds] = useState(seconds);
  const [, setLoadedDuration] = useState(duration);

  useEffect(() => {
    if (!media) return;
    const update = () => {
      setSeconds(media.currentTime);
      if (media.paused) setSpokenSeconds(media.currentTime);
      setLoadedDuration(media.duration);
    };
    update();
    TIME_EVENTS.forEach(event => media.addEventListener(event, update));
    return () => TIME_EVENTS.forEach(event => media.removeEventListener(event, update));
  }, [media]);

  if (!media || duration === undefined) return null;
  const position = Math.min(seconds, duration);
  const describe = (time: number) => `${formatDuration(Math.min(time, duration))} / ${formatDuration(duration)}`;
  return (
    <div className="flex items-center gap-2 rounded-md bg-gray-700 px-2.5 py-2 text-white shadow-lg">
      <input
        type="range"
        min={0}
        max={duration}
        step="any"
        value={position}
        aria-label={t('canvas.clipPosition')}
        aria-valuetext={describe(spokenSeconds)}
        title={t('canvas.clipPosition')}
        onFocus={() => setSpokenSeconds(media.currentTime)}
        onChange={event => {
          const next = Number(event.target.value);
          setSeconds(next);
          setSpokenSeconds(next);
          onSeek(next).catch(() => setSeconds(media.currentTime));
        }}
        className="h-4 w-28 cursor-pointer accent-cyan-400"
      />
      <span aria-hidden="true" className="whitespace-nowrap text-xs tabular-nums">{describe(position)}</span>
    </div>
  );
};
