import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { playVideoFromUserGesture } from '../../services/mediaService';
import { exportTrimmedVideo } from '../../services/videoTrimExport';
import { downloadCanvasMedia } from '../../services/canvasMediaDownloadService';
import type { CanvasImage } from '../../types';
import type { VideoFrameRole } from '../../utils/videoFrameRoles';
import { CANVAS_INTERACTION_BOUNDARY_PROPS } from '../../utils/canvasInteractionBoundary';
import { CancelIcon, ChevronDownIcon, DownloadIcon, PauseIcon, PlayIcon } from '../Icons';
import { useVideoTimelineLayout } from './hooks/useVideoTimelineLayout';
import { useVideoFilmstrip } from './hooks/useVideoFilmstrip';
import { VideoTrimPreview } from './VideoTrimPreview';
import { cancelVideoScrub, getVideoScrubTime, requestVideoScrub } from './render/videoScrub';
import { LuSkipBack, LuSkipForward } from 'react-icons/lu';

interface VideoTimelineProps {
  image: CanvasImage;
  video: HTMLVideoElement;
  onCapture: (time: number, action: VideoFrameRole | 'canvas' | 'download') => Promise<boolean>;
  frameRoles: readonly VideoFrameRole[];
  onClose: () => void;
  isCapturing: boolean;
}

type FrameAction = VideoFrameRole | 'canvas';
type ExportState = 'idle' | 'exporting' | 'failed';
type TrimRange = { start: number; end: number };
type TrimBoundary = keyof TrimRange;
type TrimDrag = { boundary: TrimBoundary; pointerId: number; originX: number; originTime: number };

const validDuration = (video: HTMLVideoElement): number => Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
const getLastTrimFrameTime = ({ start, end }: TrimRange): number => end - Math.min(0.000001, (end - start) / 2);
const formatTime = (time: number): string => {
  const milliseconds = Math.round(time * 1000);
  return `${Math.floor(milliseconds / 60000).toString().padStart(2, '0')}:${((milliseconds % 60000) / 1000).toFixed(3).padStart(6, '0')}`;
};

export function VideoTimeline({ image, video, onCapture, frameRoles, onClose, isCapturing }: VideoTimelineProps) {
  const { t } = useLocale();
  const dialogRef = useVideoTimelineLayout();
  const backdropPressRef = useRef(false);
  const [frameAction, setFrameAction] = useState<FrameAction | null>(null);
  const [duration, setDuration] = useState(() => validDuration(video));
  const [time, setTime] = useState(video.currentTime || 0);
  const [seeking, setSeeking] = useState(video.seeking);
  const [playing, setPlaying] = useState(!video.paused);
  const [range, setRange] = useState<TrimRange>(() => ({ start: 0, end: validDuration(video) }));
  const [exportState, setExportState] = useState<ExportState>('idle');
  const [seekFailed, setSeekFailed] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(Boolean(video.error));
  const filmstrip = useVideoFilmstrip(video, duration, image.file);
  const activeAction = frameAction === 'canvas' || (frameAction !== null && frameRoles.includes(frameAction)) ? frameAction : frameRoles[0] ?? 'canvas';
  const scrubPointerRef = useRef<number | null>(null);
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<TrimDrag | null>(null);
  const exportRef = useRef<AbortController | null>(null);
  const minimumRange = Math.min(0.001, duration);
  const available = duration > 0 && !mediaFailed;
  const busy = exportState === 'exporting';

  const sync = useCallback(() => {
    const currentRange = rangeRef.current;
    if (!video.paused && video.currentTime >= currentRange.end && currentRange.end > 0) {
      video.pause();
      video.currentTime = getLastTrimFrameTime(currentRange);
    }
    const target = getVideoScrubTime(video);
    setTime(target ?? (video.currentTime || 0));
    setPlaying(!video.paused);
    setSeeking(target !== undefined || video.seeking);
  }, [video]);

  useEffect(() => {
    let frame: number | null = null;
    let seekTimeout: ReturnType<typeof setTimeout> | null = null;
    const clearSeekTimeout = () => {
      if (seekTimeout !== null) clearTimeout(seekTimeout);
      seekTimeout = null;
    };
    const metadata = () => {
      const nextDuration = validDuration(video);
      setDuration(nextDuration);
      setRange(previous => previous.end === 0 ? { start: 0, end: nextDuration } : {
        start: Math.min(previous.start, Math.max(0, nextDuration - Math.min(0.001, nextDuration))),
        end: Math.min(previous.end, nextDuration),
      });
      setMediaFailed(Boolean(video.error));
      sync();
    };
    const seekingStarted = () => {
      setSeeking(true);
      setSeekFailed(false);
      clearSeekTimeout();
      seekTimeout = setTimeout(() => {
        setSeekFailed(true);
        setSeeking(video.seeking);
      }, 15000);
    };
    const seekCompleted = () => {
      clearSeekTimeout();
      sync();
      setSeekFailed(false);
    };
    const failed = () => {
      clearSeekTimeout();
      setMediaFailed(true);
      sync();
    };
    const tick = () => {
      sync();
      frame = video.paused ? null : requestAnimationFrame(tick);
    };
    const playbackChanged = () => {
      sync();
      if (frame === null && !video.paused) frame = requestAnimationFrame(tick);
    };
    video.addEventListener('loadedmetadata', metadata);
    video.addEventListener('durationchange', metadata);
    video.addEventListener('loadeddata', seekCompleted);
    video.addEventListener('timeupdate', sync);
    video.addEventListener('seeking', seekingStarted);
    video.addEventListener('seeked', seekCompleted);
    video.addEventListener('play', playbackChanged);
    video.addEventListener('pause', playbackChanged);
    video.addEventListener('ended', playbackChanged);
    video.addEventListener('error', failed);
    setFrameAction(null);
    dragRef.current = null;
    scrubPointerRef.current = null;
    setRange({ start: 0, end: validDuration(video) });
    setExportState('idle');
    setSeekFailed(false);
    metadata();
    playbackChanged();
    return () => {
      clearSeekTimeout();
      cancelVideoScrub(video);
      if (frame !== null) cancelAnimationFrame(frame);
      exportRef.current?.abort();
      exportRef.current = null;
      video.removeEventListener('loadedmetadata', metadata);
      video.removeEventListener('durationchange', metadata);
      video.removeEventListener('loadeddata', seekCompleted);
      video.removeEventListener('timeupdate', sync);
      video.removeEventListener('seeking', seekingStarted);
      video.removeEventListener('seeked', seekCompleted);
      video.removeEventListener('play', playbackChanged);
      video.removeEventListener('pause', playbackChanged);
      video.removeEventListener('ended', playbackChanged);
      video.removeEventListener('error', failed);
    };
  }, [video, image.file, sync]);

  useLayoutEffect(() => {
    const previousLoop = video.loop;
    video.loop = false;
    return () => {
      video.pause();
      video.loop = previousLoop;
      video.muted = true;
      video.volume = 0;
    };
  }, [video]);

  const pause = () => {
    video.pause();
    setPlaying(false);
  };

  const seek = (requestedTime: number) => {
    if (!available || busy || !Number.isFinite(requestedTime)) return;
    if (!video.paused) pause();
    const next = Math.max(0, Math.min(duration - Math.min(0.000001, duration / 2), requestedTime));
    setSeekFailed(false);
    setTime(next);
    setSeeking(true);
    requestVideoScrub(video, next, sync, {
      retainFrame: false,
      sameTimeToleranceSeconds: 0.000001,
      onError: () => setSeekFailed(true),
    });
  };

  const updateBoundary = (boundary: TrimBoundary, value: number) => {
    if (!available || busy || !Number.isFinite(value)) return;
    const next = boundary === 'start'
      ? { start: Math.max(0, Math.min(range.end - minimumRange, value)), end: range.end }
      : { start: range.start, end: Math.min(duration, Math.max(range.start + minimumRange, value)) };
    setRange(next);
    setExportState('idle');
    seek(boundary === 'start' ? next.start : getLastTrimFrameTime(next));
  };

  const moveBoundary = (event: PointerEvent<HTMLButtonElement>, boundary: TrimBoundary) => {
    const drag = dragRef.current;
    const width = trackRef.current?.getBoundingClientRect().width;
    if (!drag || drag.boundary !== boundary || drag.pointerId !== event.pointerId || !width) return;
    updateBoundary(boundary, drag.originTime + (event.clientX - drag.originX) / width * duration);
  };

  const exportCopy = async () => {
    if (!image.file || !available || exportRef.current || range.end <= range.start) return;
    const controller = new AbortController();
    exportRef.current = controller;
    setExportState('exporting');
    try {
      const file = await exportTrimmedVideo({ source: image.file, start: range.start, end: range.end, signal: controller.signal });
      if (controller.signal.aborted) return;
      await downloadCanvasMedia({ ...image, file });
      if (!controller.signal.aborted) setExportState('idle');
    } catch {
      if (!controller.signal.aborted) setExportState('failed');
    } finally {
      if (exportRef.current === controller) exportRef.current = null;
    }
  };

  const buttonClass = 'inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-medium text-gray-300 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--video-timeline-accent) disabled:cursor-not-allowed disabled:opacity-40';
  const secondaryClass = `${buttonClass} hover:bg-white/8`;
  const primaryClass = `${buttonClass} bg-(--video-timeline-accent) px-3 text-white hover:brightness-110`;
  const captureDisabled = !available || seeking || getVideoScrubTime(video) !== undefined || video.seeking || video.readyState < 2 || seekFailed || isCapturing || busy;
  const left = duration ? range.start / duration * 100 : 0;
  const right = duration ? range.end / duration * 100 : 100;
  const actionLabel = activeAction === 'canvas' ? 'canvas.videoTimeline.addToCanvas'
    : activeAction === 'start' ? 'canvas.videoTimeline.useStart'
      : activeAction === 'end' ? 'canvas.videoTimeline.useEnd' : 'canvas.videoTimeline.useReference';
  const roleLabel = (role: VideoFrameRole) => role === 'start' ? 'canvas.videoTimeline.startFrame'
    : role === 'end' ? 'canvas.videoTimeline.endFrame' : 'canvas.videoTimeline.referenceImage';

  const togglePlayback = () => {
    if (!video.paused) {
      pause();
      return;
    }
    const target = getVideoScrubTime(video) ?? video.currentTime;
    cancelVideoScrub(video);
    const start = range.end > 0 && (target < range.start || target >= getLastTrimFrameTime(range)) ? range.start : target;
    if (video.currentTime !== start) {
      video.currentTime = start;
      setTime(start);
    }
    video.muted = false;
    video.volume = 1;
    void playVideoFromUserGesture(video, { keepUnavailablePreview: image.metadata?.generation?.provider === 'volcengine' }).catch(() => {
      setPlaying(!video.paused);
      setMediaFailed(Boolean(video.error));
    });
  };

  const close = () => {
    cancelVideoScrub(video);
    pause();
    onClose();
  };

  const scrub = (clientX: number) => {
    const bounds = trackRef.current?.getBoundingClientRect();
    if (!bounds?.width) return;
    const next = (clientX - bounds.left) / bounds.width * duration;
    seek(next);
  };

  const seekWithKeyboard = (event: KeyboardEvent<HTMLElement>, boundary?: TrimBoundary) => {
    const step = event.shiftKey ? 1 : 0.01;
    let next: number;
    const current = boundary ? range[boundary] : getVideoScrubTime(video) ?? video.currentTime;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = current - step;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = current + step;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = duration;
    else return;
    event.preventDefault();
    if (boundary) updateBoundary(boundary, next);
    else seek(next);
  };

  return (
    <dialog
      {...CANVAS_INTERACTION_BOUNDARY_PROPS}
      ref={dialogRef}
      aria-modal="true"
      aria-label={t('canvas.videoTimeline.label')}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-32px)] w-[min(744px,calc(100%-32px))] max-w-none overflow-y-auto rounded-2xl border border-white/10 bg-(--video-timeline-surface) p-0 text-gray-200 shadow-2xl backdrop:bg-black/40 [--video-timeline-accent:#145dfb] [--video-timeline-surface:#04060b]"
      onPointerDown={event => {
        backdropPressRef.current = event.target === event.currentTarget;
        event.stopPropagation();
      }}
      onClick={event => {
        const clickedBackdrop = backdropPressRef.current && event.target === event.currentTarget;
        backdropPressRef.current = false;
        if (clickedBackdrop) close();
      }}
      onPointerCancel={() => { backdropPressRef.current = false; }}
      onCancel={event => { event.preventDefault(); close(); }}
      onMouseDown={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}
      onWheel={event => event.stopPropagation()}
    >
      <div className="px-4.5 pb-1.5 pt-2.5">
        <div className="relative mx-2 mb-2 flex justify-center px-9">
          <div className="relative min-w-0 max-w-full">
            <select
              aria-label={t('canvas.videoTimeline.frameDestination')}
              value={activeAction}
              disabled={isCapturing || busy}
              onChange={event => {
                const value = event.target.value;
                if (value === 'canvas' || value === 'start' || value === 'end' || value === 'reference') setFrameAction(value);
              }}
              className="h-9 max-w-full cursor-pointer appearance-none rounded-lg border border-white/10 bg-transparent py-1 pl-2.5 pr-7 text-[13px] text-gray-100 outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-(--video-timeline-accent) [&>option]:bg-(--video-timeline-surface)"
            >
              {frameRoles.map(role => <option key={role} value={role}>{t(roleLabel(role))}</option>)}
              <option value="canvas">{t('canvas.videoTimeline.canvasImage')}</option>
            </select>
            <ChevronDownIcon aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-gray-400" />
          </div>
          <button
            type="button"
            className={`${secondaryClass} absolute right-0 top-1/2 h-8 w-8 -translate-y-1/2 px-0 text-gray-400`}
            onClick={close}
            aria-label={t('canvas.videoTimeline.close')}
          ><CancelIcon className="h-4 w-4" /></button>
        </div>
        <VideoTrimPreview video={video} label={t('canvas.videoTimeline.trimPreview')} />
        <div className="px-2 pt-1">
          <div ref={trackRef} className="relative h-20">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex overflow-hidden rounded-lg bg-white/5">
              {Array.from({ length: 10 }, (_, index) => (
                <div key={index} className="relative h-full min-w-0 flex-1">
                  {filmstrip.frames[index] ? <img src={filmstrip.frames[index]} alt="" draggable={false} className="h-full w-full object-cover" /> : <div className="h-full w-full bg-white/[0.025]" />}
                </div>
              ))}
              {filmstrip.frames.length === 0 && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-gray-400">{t(filmstrip.status === 'unavailable' ? 'canvas.videoTimeline.previewUnavailable' : 'canvas.videoTimeline.loadingPreview')}</span>}
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-1.5 -top-1.5 z-10 w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.45),0_0_8px_rgba(0,0,0,0.5)]" style={{ left: `${duration ? time / duration * 100 : 0}%` }}>
                <div className="absolute -top-0.5 left-1/2 h-1.5 w-2 -translate-x-1/2 rounded-sm bg-white" />
            </div>
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-black/70" style={{ width: `${left}%` }} />
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 rounded-r-md bg-black/70" style={{ width: `${100 - right}%` }} />
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 rounded-[3px] border-y-2 border-white/65" style={{ left: `${left}%`, width: `${right - left}%` }} />
            <div
              role="slider"
              tabIndex={available && !busy ? 0 : undefined}
              aria-label={t('canvas.videoTimeline.playhead')}
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={Math.min(time, duration)}
              aria-valuetext={formatTime(time)}
              aria-disabled={!available || busy}
              onKeyDown={event => seekWithKeyboard(event)}
              onPointerDown={event => {
                if (!available || busy || event.button > 0 || scrubPointerRef.current !== null) return;
                event.preventDefault();
                event.currentTarget.focus();
                scrubPointerRef.current = event.pointerId;
                event.currentTarget.setPointerCapture(event.pointerId);
                scrub(event.clientX);
              }}
              onPointerMove={event => { if (scrubPointerRef.current === event.pointerId) scrub(event.clientX); }}
              onPointerUp={event => {
                if (scrubPointerRef.current !== event.pointerId) return;
                scrub(event.clientX);
                scrubPointerRef.current = null;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
              }}
              onPointerCancel={() => { scrubPointerRef.current = null; }}
              onLostPointerCapture={() => { scrubPointerRef.current = null; }}
              className="absolute inset-0 z-[5] cursor-ew-resize touch-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-(--video-timeline-accent)"
            />
            {(['start', 'end'] as const).map(boundary => (
              <button
                key={boundary}
                type="button"
                role="slider"
                aria-label={t(boundary === 'start' ? 'canvas.videoTimeline.trimStart' : 'canvas.videoTimeline.trimEnd')}
                aria-valuemin={boundary === 'start' ? 0 : range.start + minimumRange}
                aria-valuemax={boundary === 'start' ? range.end - minimumRange : duration}
                aria-valuenow={range[boundary]}
                aria-valuetext={formatTime(range[boundary])}
                disabled={!available || busy}
                onPointerDown={event => {
                  if (dragRef.current || event.button > 0) return;
                  event.stopPropagation();
                  event.preventDefault();
                  event.currentTarget.focus();
                  dragRef.current = { boundary, pointerId: event.pointerId, originX: event.clientX, originTime: range[boundary] };
                  event.currentTarget.setPointerCapture(event.pointerId);
                  seek(boundary === 'start' ? range.start : getLastTrimFrameTime(range));
                }}
                onPointerMove={event => moveBoundary(event, boundary)}
                onPointerUp={event => {
                  if (dragRef.current?.pointerId !== event.pointerId) return;
                  if (event.clientX !== dragRef.current.originX) moveBoundary(event, boundary);
                  dragRef.current = null;
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                }}
                onPointerCancel={() => { dragRef.current = null; }}
                onLostPointerCapture={() => { dragRef.current = null; }}
                onKeyDown={event => seekWithKeyboard(event, boundary)}
                className="absolute -inset-y-0.5 z-20 flex w-7 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40"
                style={{ left: `${boundary === 'start' ? left : right}%` }}
              ><span aria-hidden="true" className="absolute inset-y-0 left-1/2 flex w-3 -translate-x-1/2 items-center justify-center rounded-[3px] bg-white/85"><span className="h-5 w-0.5 rounded-full bg-black/40" /></span></button>
            ))}
          </div>
        </div>
        <div className="mx-2 mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs tabular-nums text-gray-400">
          <output>{formatTime(range.start)} – {formatTime(range.end)}</output>
          <output>{t('canvas.videoTimeline.selectedDuration', { seconds: (range.end - range.start).toFixed(3) })}</output>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <div className="flex items-center gap-1">
            <button type="button" className={`${secondaryClass} w-8 px-0`} disabled={!available || busy} onClick={() => seek(0)} aria-label={t('canvas.videoTimeline.jumpStart')}><LuSkipBack className="h-4 w-4" /></button>
            <button type="button" className={`${secondaryClass} w-9 px-0 text-white`} disabled={busy} onClick={togglePlayback} aria-label={t(playing ? 'common.pause' : 'common.play')}>
              {playing ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
            </button>
            <button type="button" className={`${secondaryClass} w-8 px-0`} disabled={!available || busy} onClick={() => seek(duration)} aria-label={t('canvas.videoTimeline.jumpEnd')}><LuSkipForward className="h-4 w-4" /></button>
            <output className="ml-2 whitespace-nowrap text-[13px] tabular-nums text-gray-400"><span className="text-gray-100">{formatTime(time)}</span><span className="px-1.5 text-gray-600">/</span>{formatTime(duration)}</output>
          </div>
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
            <button type="button" className={`${secondaryClass} w-8 px-0 text-gray-400`} disabled={captureDisabled} title={t('canvas.videoTimeline.exportFrame')} aria-label={t('canvas.videoTimeline.exportFrame')} onClick={() => { pause(); void onCapture(video.currentTime, 'download'); }}><DownloadIcon className="h-4 w-4" /></button>
            <button type="button" className={primaryClass} disabled={captureDisabled} onClick={() => { pause(); void onCapture(video.currentTime, activeAction); }}>
              {t(isCapturing ? 'canvas.capturingFrame' : actionLabel)}
            </button>
            <button type="button" className={primaryClass} disabled={!available || !image.file || isCapturing || busy || range.end <= range.start} onClick={() => void exportCopy()}>
              {t(busy ? 'canvas.videoTimeline.exporting' : 'canvas.videoTimeline.exportTrim')}
            </button>
          </div>
        </div>
        <div role="status" aria-live="polite" className="mt-0.5 min-h-3 text-xs leading-3 text-gray-400">
          {!available && t(mediaFailed ? 'canvas.videoTimeline.unavailable' : playing ? 'canvas.videoTimeline.loading' : 'canvas.videoTimeline.loadWithPlay')}
          {available && !image.file && t('canvas.videoTimeline.missingSource')}
          {seekFailed && t('canvas.videoTimeline.seekFailed')}
          {!seekFailed && seeking && t('canvas.videoTimeline.seeking')}
          {exportState === 'failed' && <span className="text-red-300">{t('canvas.videoTimeline.exportFailed')}</span>}
        </div>
      </div>
    </dialog>
  );
}
