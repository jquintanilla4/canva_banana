import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';
import { PauseIcon, PlayIcon } from '../Icons';
import { getMediaScrubTime, requestMediaScrub } from './render/videoScrub';

interface CanvasVideoTransportProps {
  video: HTMLMediaElement;
  savedDuration?: number;
  isPlaying: boolean;
  visible: boolean;
  compact: boolean;
  isPreview?: boolean;
  onTogglePlayback: () => void;
  onDraw: () => void;
  onScrubbingChange: (scrubbing: boolean) => void;
  onSeek?: (seconds: number) => void;
  onSeekSettled?: (seconds: number) => void;
}

const readPosition = (video: HTMLMediaElement, savedDuration?: number) => ({
  time: getMediaScrubTime(video) ?? (Number.isFinite(video.currentTime) ? video.currentTime : 0),
  duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : savedDuration && Number.isFinite(savedDuration) && savedDuration > 0 ? savedDuration : 0,
  playing: !video.paused,
  failed: Boolean(video.error),
});

const formatTime = (time: number) => `${Math.floor(time / 60)}:${Math.floor(time % 60).toString().padStart(2, '0')}`;

export function CanvasVideoTransport({ video, savedDuration, isPlaying, visible, compact, isPreview = false, onTogglePlayback, onDraw, onScrubbingChange, onSeek, onSeekSettled }: CanvasVideoTransportProps) {
  const { t } = useLocale();
  const [position, setPosition] = useState(() => readPosition(video, savedDuration));
  const drawRef = useRef(onDraw);
  drawRef.current = onDraw;
  const seekSettledRef = useRef(onSeekSettled);
  seekSettledRef.current = onSeekSettled;

  useEffect(() => {
    let animation: number | null = null;
    const sync = () => { setPosition(readPosition(video, savedDuration)); };
    const tick = () => {
      sync();
      animation = video.paused ? null : requestAnimationFrame(tick);
    };
    const playbackChanged = () => {
      sync();
      if (!video.paused && animation === null) animation = requestAnimationFrame(tick);
    };
    const frameReady = () => { sync(); drawRef.current(); };
    const positionEvents = ['timeupdate', 'durationchange', 'loadedmetadata', 'error'] as const;
    const playbackEvents = ['play', 'pause', 'ended'] as const;
    positionEvents.forEach(event => video.addEventListener(event, sync));
    playbackEvents.forEach(event => video.addEventListener(event, playbackChanged));
    video.addEventListener('seeked', sync);
    video.addEventListener('loadeddata', frameReady);
    playbackChanged();
    return () => {
      if (animation !== null) cancelAnimationFrame(animation);
      positionEvents.forEach(event => video.removeEventListener(event, sync));
      playbackEvents.forEach(event => video.removeEventListener(event, playbackChanged));
      video.removeEventListener('seeked', sync);
      video.removeEventListener('loadeddata', frameReady);
    };
  }, [video, savedDuration]);

  const seek = (requested: number) => {
    if (!Number.isFinite(requested) || position.duration <= 0 || position.failed) return;
    const lastFrameTime = position.duration - Math.min(0.000001, position.duration / 2);
    const next = Math.max(0, Math.min(lastFrameTime, requested));
    if (onSeek) onSeek(next);
    else requestMediaScrub(video, next, () => {
      setPosition(readPosition(video, savedDuration));
      drawRef.current();
    }, {
      onSettled: seconds => seekSettledRef.current?.(seconds),
    });
    setPosition(readPosition(video, savedDuration));
    if (video instanceof HTMLAudioElement) drawRef.current();
  };
  const playing = !isPreview && (position.playing || (video.readyState === 0 && isPlaying));
  const toggleLabel = t(isPreview ? 'nodes.preview.keepPlaying' : playing ? 'common.pause' : 'common.play');
  const playheadLabel = t(video instanceof HTMLAudioElement ? 'canvas.clipPosition' : 'canvas.videoTimeline.playhead');

  return (
    <div
      {...CANVAS_INTERACTION_BOUNDARY_PROPS}
      className={`absolute inset-x-0 bottom-0 flex h-8 max-h-full items-center overflow-hidden bg-black/55 text-white backdrop-blur-[2px] has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100 ${visible ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'} ${compact ? 'gap-1 px-1' : 'gap-2 px-2'}`}
      onPointerDown={event => event.stopPropagation()}
      onPointerUp={event => event.stopPropagation()}
      onPointerMove={event => event.stopPropagation()}
      onMouseDown={event => event.stopPropagation()}
      onMouseUp={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}
      onWheel={event => event.stopPropagation()}
    >
      <button
        type="button"
        onClick={onTogglePlayback}
        aria-label={toggleLabel}
        title={isPreview ? toggleLabel : undefined}
        className="flex h-7 w-6 max-w-full shrink-0 items-center justify-center rounded text-white/90 outline-none hover:text-white focus-visible:ring-1 focus-visible:ring-white"
      >
        {playing ? <PauseIcon className="h-3 w-3" /> : <PlayIcon className="h-3 w-3" />}
      </button>
      {!compact && <output className="shrink-0 text-[11px] tabular-nums text-white/85">{formatTime(position.time)}</output>}
      <input
        type="range"
        aria-label={playheadLabel}
        aria-valuetext={`${formatTime(position.time)} / ${formatTime(position.duration)}`}
        min={0}
        max={position.duration || 1}
        step="any"
        value={Math.max(0, Math.min(position.time, position.duration))}
        disabled={position.duration <= 0 || position.failed}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          onScrubbingChange(true);
        }}
        onLostPointerCapture={() => onScrubbingChange(false)}
        onChange={event => seek(Number(event.target.value))}
        onKeyDown={event => {
          const step = event.shiftKey ? 1 : 0.01;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
            event.preventDefault();
            seek(position.time - step);
          } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
            event.preventDefault();
            seek(position.time + step);
          } else if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            seek(event.key === 'Home' ? 0 : position.duration);
          }
        }}
        className="m-0 h-6 min-w-0 flex-1 cursor-pointer appearance-none rounded-sm bg-transparent outline-none focus-visible:ring-1 focus-visible:ring-white/70 disabled:cursor-default disabled:opacity-30 [&::-webkit-slider-runnable-track]:h-0.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-white/30 [&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-0.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-track]:h-0.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-white/30 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-0.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
      />
      {!compact && <output className="shrink-0 text-[11px] tabular-nums text-white/60">{formatTime(position.duration)}</output>}
    </div>
  );
}
