import { useCallback, useEffect, useRef, useState } from 'react';
import { useClipState } from '../../hooks/useClipState';
import { useHoverPreview } from '../../hooks/useHoverPreview';
import { useLocale } from '../../localization/LocaleProvider';
import { formatDuration } from '../../services/audioService';
import { getClipDuration, getClipElement } from '../../services/mediaPosition';
import type { FlowNodeData } from '../../services/nodeGraph/flowElements';
import { isVideoPlaybackUnavailable } from '../../services/mediaService';
import { getPreviewHeight } from '../../services/nodeGraph/nodeMetrics';
import type { NotePin } from '../../services/nodeGraph/notePins';
import type { CanvasImage } from '../../types';
import { CanvasVideoTransport } from '../canvas/CanvasVideoTransport';
import { getVideoScrubFrame, requestVideoScrub } from '../canvas/render/videoScrub';
import { MapPinIcon, PlayIcon } from '../Icons';
import { FavoriteBadge } from './FavoriteBadge';
import { HoverVideo } from './HoverVideo';
import { NotePinBadges } from './NotePinBadges';
import { NodeDetailsOverlay, useNodeDetails } from './NodeDetails';
import { NodeItemActions } from './NodeItemActions';
import { getFitClassName, NodeThumbnail } from './NodeThumbnail';
import { useNodeActions, useNodeViewData } from './NodeViewContext';

const FRAME_DENSITY = 2;
const SHOWN_PINS = 3;
const NO_PINS: readonly NotePin[] = [];

const ClipFrame = ({ item, media, width, isPlaying, drawKey }: { item: CanvasImage; media: HTMLVideoElement; width: number; isPlaying: boolean; drawKey: number }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const frame = getVideoScrubFrame(media) ?? (media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? media : undefined);
    const { videoWidth, videoHeight } = media;
    if (!canvas || !frame || !videoWidth || !videoHeight) return;
    const scale = Math.min(1, (width * FRAME_DENSITY) / Math.max(videoWidth, videoHeight));
    const size = { width: Math.round(videoWidth * scale), height: Math.round(videoHeight * scale) };
    if (canvas.width !== size.width || canvas.height !== size.height) Object.assign(canvas, size);
    canvas.getContext('2d')?.drawImage(frame, 0, 0, size.width, size.height);
  }, [media, width]);
  useEffect(draw, [draw, drawKey]);
  useEffect(() => {
    media.addEventListener('seeked', draw);
    return () => media.removeEventListener('seeked', draw);
  }, [draw, media]);
  useEffect(() => {
    if (!isPlaying) return undefined;
    let frame = requestAnimationFrame(function paint() {
      draw();
      frame = requestAnimationFrame(paint);
    });
    return () => cancelAnimationFrame(frame);
  }, [draw, isPlaying]);
  return <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full ${getFitClassName(item)}`} aria-hidden="true" data-testid="node-clip-frame" />;
};

const ClipControls = ({ item, media, width, isPointed, frame }: { item: CanvasImage; media: HTMLMediaElement; width: number; isPointed: boolean; frame: HTMLElement | null }) => {
  const { t } = useLocale();
  const { items } = useNodeActions();
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [drawKey, setDrawKey] = useState(0);
  const state = useClipState(media);
  const isPlaying = state === 'playing';
  const isVisible = isPointed || isScrubbing || isPlaying;
  const duration = getClipDuration(item);
  const video = media instanceof HTMLVideoElement ? media : undefined;
  const hover = useHoverPreview(frame, video !== undefined && !isPlaying && !isScrubbing && !isVideoPlaybackUnavailable(video));
  const [hoverVideo, setHoverVideo] = useState<HTMLVideoElement | null>(null);
  const isHeard = video !== undefined && isPointed && isPlaying;
  useEffect(() => {
    if (!isHeard) return undefined;
    items.setSoundFocus({ clipId: item.id });
    return () => items.setSoundFocus(null);
  }, [isHeard, item.id, items]);
  const redraw = () => setDrawKey(key => key + 1);
  const seekHeldClip = (seconds: number) => {
    hover.stop();
    if (video) requestVideoScrub(video, seconds, redraw);
  };
  const changeScrubbing = (scrubbing: boolean) => {
    if (scrubbing) hover.stop();
    setIsScrubbing(scrubbing);
  };
  return (
    <>
      {video && (state !== 'resting' || isScrubbing) && (
        <ClipFrame item={item} media={video} width={width} isPlaying={isPlaying} drawKey={drawKey} />
      )}
      {video && hover.isActive && <HoverVideo source={video} className={getFitClassName(item)} onShown={setHoverVideo} onFailed={hover.stop} />}
      {!isVisible && (
        <span className="pointer-events-none absolute bottom-[8px] left-[8px] flex items-center gap-[5px] rounded-[6px] bg-black/65 px-[7px] py-[3px] text-[11px] leading-[14px] tabular-nums text-gray-100" aria-hidden="true">
          <PlayIcon className="size-[8px]" />
          {duration !== undefined && formatDuration(duration)}
        </span>
      )}
      <div className="nodrag nopan nowheel contents" data-testid="node-clip-controls" role="group" aria-label={t('canvas.clipPosition')}>
        <CanvasVideoTransport
          video={hoverVideo ?? media}
          savedDuration={duration}
          isPlaying={isPlaying}
          visible={isVisible}
          compact={false}
          isPreview={hoverVideo !== null}
          onTogglePlayback={() => items.setPlaying(item.id, media.paused, hoverVideo?.currentTime)}
          onDraw={redraw}
          onScrubbingChange={changeScrubbing}
          onSeek={video ? (hoverVideo ? seekHeldClip : undefined) : seconds => items.seek(item.id, seconds)}
        />
      </div>
    </>
  );
};

const ItemBadges = ({ item }: { item: CanvasImage }) => {
  const { t } = useLocale();
  const { itemStates: { notePins, soundItemIds } } = useNodeViewData();
  const pins = notePins[item.id] ?? NO_PINS;
  const hasSound = soundItemIds?.has(item.id) === true;
  const stemLabel = item.metadata?.audioStem?.label;
  if (!item.isFavorite && !hasSound && !stemLabel && pins.length === 0) return null;
  return (
    <div className="absolute left-[8px] top-[8px] flex max-w-[calc(100%-84px)] items-center gap-[4px]" data-testid="node-item-badges">
      {item.isFavorite && <FavoriteBadge size="full" />}
      {stemLabel && (
        <span className="flex h-[20px] max-w-[140px] items-center truncate rounded-[6px] border border-amber-400/70 bg-gray-900/85 px-[6px] text-[11px] font-semibold leading-[14px] text-amber-100" title={item.metadata?.audioStem?.description ?? stemLabel}>
          {stemLabel}
        </span>
      )}
      {hasSound && (
        <span className="flex h-[20px] items-center rounded-[6px] border border-sky-400/80 bg-gray-900/85 px-[6px] text-[11px] font-semibold leading-[14px] text-sky-100">
          {t(item.metadata?.transcript ? 'canvas.captionsBadge' : 'canvas.soundBadge')}
        </span>
      )}
      <NotePinBadges pins={pins} max={SHOWN_PINS} />
    </div>
  );
};

export const NodePreview = ({ id, data, item, width }: { id: string; data: FlowNodeData; item: CanvasImage; width: number }) => {
  const details = useNodeDetails(data);
  const [isPointed, setIsPointed] = useState(false);
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const media = getClipElement(item);
  return (
    <div
      ref={setFrame}
      className="group/preview relative mx-[10px] mb-[12px] flex shrink-0 overflow-hidden rounded-[6px]"
      style={{ height: getPreviewHeight(item, width) }}
      data-testid="node-preview"
      onPointerEnter={() => setIsPointed(true)}
      onPointerLeave={() => setIsPointed(false)}
    >
      <NodeThumbnail item={item} kind={data.kindLabel} />
      {details && <NodeDetailsOverlay details={details} size="full" hasClip={media !== null} />}
      {media && <ClipControls key={item.id} item={item} media={media} width={width} isPointed={isPointed} frame={frame} />}
      <ItemBadges item={item} />
      <NodeItemActions flowId={id} item={item} isAtTop={media !== null} />
    </div>
  );
};
