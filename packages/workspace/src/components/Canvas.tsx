import type { UiMessage } from '../localization/uiMessage';
import { useLocale } from '../localization/LocaleProvider';
import { localizeModelStatus } from '../localization/modelUiCopy';
import { BoundingBoxesGuide, type BoundingBoxesControls } from './canvas/BoundingBoxesGuide';
import { IdeogramContextWindowOverlay } from './canvas/IdeogramContextWindowOverlay';
import { getBoundingBoxLayoutViewport } from './canvas/boundingBoxGeometry';
import { CanvasActionButton as ActionButton } from './canvas/CanvasActionButton';
import { TranscriptPopover } from './canvas/TranscriptPopover';
import { StemSeparationPopover } from './canvas/StemSeparationPopover';
import { getMediaDurationSeconds } from '../hooks/useItemTranscription';
import { WIZPER_PRICE_PER_COMPUTE_SECOND_USD } from '../services/fal/transcribe';
import { isSvgImage } from '../services/svgMedia';
import { formatDuration } from '../services/audioService';
import { CanvasVideoTransport } from './canvas/CanvasVideoTransport';
import { VideoTimeline } from './canvas/VideoTimeline';
import { downloadCanvasMedia } from '../services/canvasMediaDownloadService';
import type { VideoFrameAction, VideoFrameRole } from '../utils/videoFrameRoles';
import { LuScissors } from 'react-icons/lu';
import { SeedanceDraftActions } from './SeedanceDraftActions';
import { hasVolcengineLastFrame } from '../services/volcengineMedia';
import type { BlindTestMapping } from '../services/blindTestService';
import { blindModelNames } from '../services/canvasAgent/modelNames';
import { getVideoDraft } from '../services/seedanceDraft/draft';
import React, { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react';
import type { ValueStore } from '../utils/valueStore';
import { Tool, Path, Point, CanvasImage, CanvasNote, AppMode, type CanvasRect } from '../types';
import { getClipElement } from '../services/mediaPosition';
import { captureVideoFrame, placeFrameBeside } from '../services/videoFrame';
import type { CanvasItemActions } from '../hooks/useCanvasItemActions';
import { useMediaPlayback } from './canvas/hooks/useMediaPlayback';
import { LayerUpIcon, LayerDownIcon, LayersIcon, CropIcon, CancelIcon, ConfirmIcon, CopyIcon, MetadataToPromptBarIcon, TransformIcon, RerunIcon, DuplicateIcon, NodeViewIcon, PlayIcon, PauseIcon, SeparateStemsNodeIcon, SnapshotIcon, StarIcon } from './Icons';
import {
  getDotGridGeometry,
  KEYBOARD_ZOOM_MULTIPLIER,
  KEYBOARD_ZOOM_OUT_MULTIPLIER,
  MAX_SCALE,
  MIN_SCALE,
} from './canvas/constants';
import { getImageBounds, getNotePinGeometry } from './canvas/geometry';
import { getCanvasWheelZoomMultiplier } from './canvas/wheelZoom';
import { isAudioImage, isVideoImage } from './canvas/mediaGuards';
import { createCanvasRenderCache, drawCanvas, drawDotGridLayer } from './canvas/render/drawCanvas';
import { cancelMediaScrub, getVideoScrubTime } from './canvas/render/videoScrub';
import { registerPreviewCache } from '../services/previewMemory';
import { createImageLodCache, disposeImageLodCache, prewarmImageLodCache, pruneImageLodCache, type ImageLodCache } from './canvas/render/imageLodCache';
import { drainCanvasPerfStats, isCanvasPerfHudEnabled, recordCanvasDraw } from './canvas/render/perfHud';
import { useCanvasInteractions } from './canvas/hooks/useCanvasInteractions';
import { useGifPlayback } from './canvas/hooks/useGifPlayback';
import { useCanvasPlaybackLoop } from './canvas/hooks/useCanvasPlaybackLoop';
import { Tooltip } from './Tooltip';
import { stopCanvasMediaPlayback, syncCanvasMediaElementPlayback } from '../utils/canvasMediaPlayback';
import { getCanvasImagePrompt } from '../utils/canvasImagePrompt';
import { KEYBOARD_SHORTCUT_LABELS } from '../utils/keyboardShortcutLabels';
import { createCanvasInteractionGuard, isCanvasInteractionBoundaryTarget, isCanvasInteractiveTarget } from '../utils/canvasInteractionBoundary';

// One-shot request to center a world point; a new token marks a fresh request.
export type PanToAnchorRequest = Point & { token: number };

export type CanvasViewState = { scale: number; pan: Point; width: number; height: number };

export type SoundFocus = { clipId: string } | 'preview' | null;

export type CanvasViewApi = {
  getView: () => CanvasViewState | null;
  zoomToItems: (ids: readonly string[]) => boolean;
  zoomToFit: () => boolean;
  zoomBy: (direction: 'in' | 'out') => void;
  setScale: (scale: number) => number;
  keepCentered: () => void;
  centerOn: (center: Point, isDragging: boolean) => void;
  revealItem: (id: string) => void;
  setMediaPlaying: (id: string, playing: boolean) => Promise<boolean>;
  seekMedia: (id: string, seconds: number) => Promise<number | null>;
  setSoundFocus: (focus: SoundFocus) => void;
};

export type CanvasEditApi = CanvasViewApi & {
  showPlace: (place: { scale: number; center: Point }) => void;
  focus: () => void;
  openTimeline: (id: string) => boolean;
  captureFrame: (id: string) => Promise<boolean>;
};

interface CanvasProps {
  images: CanvasImage[];
  onImagesChange: (images: CanvasImage[]) => void;
  // onCommit accepts optional state overrides so callers can snapshot freshly-updated slices immediately.
  onCommit: (overrides?: { images?: CanvasImage[]; paths?: Path[]; notes?: CanvasNote[] }) => void;
  notes: CanvasNote[];
  onNotesChange: (notes: CanvasNote[]) => void;
  tool: Tool;
  boundingBoxes?: BoundingBoxesControls;
  ideogramContextWindow?: {
    image: CanvasImage;
    box: import('../types').Ideogram46ContextWindowBox;
    onChange: (box: import('../types').Ideogram46ContextWindowBox) => void;
    onReset: () => void;
    onCommit?: () => void;
  };
  drawingKey?: string;
  documentVersion?: number;
  promptFooterRef?: React.RefObject<HTMLElement | null>;
  appMode: AppMode;
  paths: Path[];
  onPathsChange: (paths: Path[]) => void;
  brushSize: number;
  eraserSize: number;
  brushColor: string;
  selectedImageIds: string[];
  referenceImageIds: string[];
  referenceVideoIds: string[];
  referenceAudioIds: string[];
  referenceImageOrderLabels?: Record<string, string> | null;
  disabledMediaIds?: string[];
  elementImageIds: string[];
  elementImageOrderLabels?: Record<string, string> | null;
  videoLastFrameImageId: string | null;
  sourceVideoId: string | null;
  tailSelectionEnabled: boolean;
  frameRoleLabelsEnabled?: boolean; // Frame badges can differ from the available selection gestures.
  isKlingO3VideoInputMode: boolean;
  isKlingO3ReferenceMode: boolean;
  isSeedance15FflfMode: boolean;
  isKlingV3ControlVideoInputMode: boolean;
  isVeo31ExtendMode: boolean;
  isWanAnimateVideoInputMode: boolean;
  isWan27VideoMode: boolean;
  onError?: (message: UiMessage) => void;
  onMediaPlaybackRejected?: (imageId: string) => void;
  onMediaSeek?: (imageId: string, seconds: number) => void;
  onImageSelect: (id: string | null, options?: { multi?: boolean; reference?: boolean; lastFrame?: boolean; element?: boolean }) => void;
  videoFrameRoles?: readonly VideoFrameRole[];
  onVideoFrameAssign?: (role: VideoFrameRole, image: CanvasImage, videoId: string) => string[] | null;
  onFrameCapture?: (image: CanvasImage, action: VideoFrameAction) => boolean;
  onTimelineOpenChange?: (open: boolean) => void;
  onSelectionReplace: (imageIds: string[]) => void;
  zoomToFitTrigger: number;
  zoomToSelectionTrigger: number;
  zoomInTrigger: number;
  zoomOutTrigger: number;
  trackpadMode: boolean;
  panToAnchorRequest: PanToAnchorRequest | null;
  onFilesDrop: (files: ArrayLike<File>, point: Point) => void;
  onLinkDrop: () => void;
  onAnchorNoteCreate: (point: Point) => void;
  onAnchorClick: (noteId: string) => void;
  itemActions: CanvasItemActions;
  isImageOverlapping: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  cropMode: { imageId: string; rect: { x: number; y: number; width: number; height: number; }; } | null;
  onCropRectChange: (rect: { x: number; y: number; width: number; height: number; }) => void;
  onConfirmCrop: () => void;
  onCancelCrop: () => void;
  outlinedItemIds?: ReadonlySet<string>;
  showMetadataOverlay: boolean;
  soundItemIds?: ReadonlySet<string> | null;
  blindTestMapping?: BlindTestMapping;
  transformMode: { imageId: string; } | null;
  onExitTransform: () => void;
  onScaleChange?: (scale: number) => void;
  viewStore?: ValueStore<CanvasViewState | null>;
  viewApiRef?: React.MutableRefObject<CanvasEditApi | null>;
  isPresentationMode?: boolean;
}

// A pan/zoom event marks the view gesture live for ACTIVE_MS; the settle frame fires
// SETTLE_MS after the last event, just past the window, so exactly one non-gesture
// frame reconciles the deferred work (LOD tiers, path raster).
const VIEW_GESTURE_ACTIVE_MS = 150;
const VIEW_GESTURE_SETTLE_MS = 160;

// Upper bound on wheel-rect staleness; one layout read per burst window keeps wheel
// handling cheap while container moves invisible to resize/scroll listeners self-heal.
const WHEEL_RECT_TTL_MS = 300;

const SELECTION_TOOLBAR_GAP_PX = 14;
const SELECTION_TOP_BADGE_CLEARANCE_PX = 52;
const SELECTION_TOP_TOOLBAR_MIN_BOTTOM_PX = 120;

// Core canvas surface: renders images/notes, handles drawing tools, selection, transforms, and emits updates to parents.
export const Canvas: React.FC<CanvasProps> = ({
  images,
  onImagesChange,
  notes,
  onNotesChange,
  tool,
  boundingBoxes,
  ideogramContextWindow,
  drawingKey,
  documentVersion,
  promptFooterRef,
  appMode,
  paths,
  onPathsChange,
  brushSize,
  eraserSize,
  brushColor,
  selectedImageIds,
  referenceImageIds,
  referenceVideoIds,
  referenceAudioIds,
  referenceImageOrderLabels,
  disabledMediaIds = [],
  elementImageIds,
  elementImageOrderLabels,
  videoLastFrameImageId,
  sourceVideoId,
  tailSelectionEnabled,
  frameRoleLabelsEnabled = tailSelectionEnabled,
  isKlingO3VideoInputMode,
  isKlingO3ReferenceMode,
  isSeedance15FflfMode,
  isKlingV3ControlVideoInputMode,
  isVeo31ExtendMode,
  isWanAnimateVideoInputMode,
  isWan27VideoMode,
  onError,
  onMediaPlaybackRejected,
  onMediaSeek,
  onImageSelect,
  videoFrameRoles,
  onVideoFrameAssign,
  onFrameCapture,
  onTimelineOpenChange,
  onSelectionReplace,
  onCommit,
  zoomToFitTrigger,
  zoomToSelectionTrigger,
  zoomInTrigger,
  zoomOutTrigger,
  trackpadMode,
  panToAnchorRequest,
  onFilesDrop,
  onLinkDrop,
  onAnchorNoteCreate,
  onAnchorClick,
  itemActions,
  isImageOverlapping,
  canMoveUp,
  canMoveDown,
  cropMode,
  onCropRectChange,
  onConfirmCrop,
  onCancelCrop,
  outlinedItemIds,
  showMetadataOverlay,
  soundItemIds = null,
  blindTestMapping,
  transformMode,
  onExitTransform,
  onScaleChange,
  viewStore,
  viewApiRef,
  isPresentationMode = false,
}) => {
  const {
    onImageOrderChange, onEditSvg, onStartCrop, onStartTransform, onImagePromptCopy, onMetadataToPromptBar, getMetadataTransferBlockReason,
    onImageDuplicate, onToggleFavorite, onOpenInNodes, onRerunGeneration, onRenderSeedanceDraft, onClearUnconfirmedSeedanceRender,
    onRetryVolcengineLastFrame, downloadingLastFrames, transcribingIds, onTranscribeItem, separatingStemIds, stemProgressByItemId, onSeparateStems, mapStemModels,
  } = itemActions;
  const { locale, t } = useLocale();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The dot grid gets its own canvas beneath the DOM overlays, matching the paint order
  // of the CSS background it replaced. Painting it into the scene canvas (which sits
  // above those overlays) would show dots through opaque panels.
  const gridCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasInteractionGuardRef = useRef<ReturnType<typeof createCanvasInteractionGuard> | null>(null);
  const renderCacheRef = useRef(createCanvasRenderCache());
  const audioPlaybackTimesRef = useRef<Record<string, number>>({});

  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);

  const prevZoomToFitTrigger = useRef(zoomToFitTrigger);
  const prevZoomToSelectionTrigger = useRef(zoomToSelectionTrigger);
  const prevZoomInTrigger = useRef(zoomInTrigger);
  const prevZoomOutTrigger = useRef(zoomOutTrigger);
  const prevImagesLength = useRef(images.length);
  const prevDocumentVersion = useRef(documentVersion);
  const previousMediaImagesRef = useRef<CanvasImage[]>([]);
  const imagesRef = useRef(images);
  useLayoutEffect(() => { imagesRef.current = images; }, [images]); // Stable callbacks read the last committed image array.
  const scaleRef = useRef(scale);
  const panRef = useRef(pan);
  const drawRef = useRef<() => void>(() => {});
  const frameRequestRef = useRef<number | null>(null);
  const hasSizedCanvasRef = useRef(false);
  const resizeCanvasRef = useRef<((keepCentered?: boolean) => void) | null>(null);
  const lastNotifiedScaleRef = useRef<number | null>(null);
  const onScaleChangeRef = useRef(onScaleChange);
  const scheduleFrameRef = useRef<() => void>(() => {});
  // View-gesture window (pan or zoom): draw frames before this timestamp defer LOD tier
  // jobs and path re-rasterization; the settle timeout fires one reconciling frame after
  // the gesture.
  const viewGestureUntilRef = useRef(0);
  const viewSettleTimeoutRef = useRef<number | null>(null);
  // Wheel events arrive at trackpad rate and getBoundingClientRect forces layout, so the
  // rect is cached across a wheel burst. Resize/scroll invalidate it eagerly, and a short
  // TTL bounds staleness from container moves those listeners cannot see (CSS transforms,
  // sibling layout shifts).
  const wheelRectRef = useRef<{ rect: DOMRect; time: number } | null>(null);
  const imageLodCacheRef = useRef<ImageLodCache | null>(null);
  const prewarmedElementsRef = useRef<Array<HTMLImageElement | HTMLVideoElement>>([]);
  const buildImageLodCache = () => createImageLodCache({
    requestRedraw: () => scheduleFrameRef.current(), // Repaint once freshly downscaled bitmaps land.
  });

  if (canvasInteractionGuardRef.current === null) {
    canvasInteractionGuardRef.current = createCanvasInteractionGuard(); // Keeps click-through state stable across Canvas renders.
  }

  const primarySelectedImageId = selectedImageIds[0] ?? null;
  const selectedImage = useMemo(() => {
    if (selectedImageIds.length !== 1) return null;
    const targetId = primarySelectedImageId;
    if (!targetId) return null;
    return images.find(img => img.id === targetId) || null;
  }, [images, primarySelectedImageId, selectedImageIds.length]);
  const selectedImageIsSvg = selectedImage && isSvgImage(selectedImage);
  const selectedImageIsVideo = selectedImage?.mediaType === 'video';
  const selectedDraft = getVideoDraft(selectedImage);
  const selectionKey = JSON.stringify(selectedImageIds);
  const [timelineSession, setTimelineSession] = useState<{
    documentVersion: number | undefined;
    selectionKey: string;
    sourceId: string;
    view: { kind: 'open' } | { kind: 'pinned'; role: VideoFrameRole | 'canvas'; frameId: string };
  } | null>(null);
  const currentTimelineSession = timelineSession?.documentVersion === documentVersion && timelineSession?.selectionKey === selectionKey
    ? timelineSession : null;
  useEffect(() => {
    setTimelineSession(session => session?.documentVersion === documentVersion && session?.selectionKey === selectionKey ? session : null);
  }, [documentVersion, selectionKey]);
  const timelineView = currentTimelineSession?.view;
  const pinnedFrameActive = timelineView?.kind === 'pinned' && (
    onFrameCapture ? images.some(({ id }) => id === timelineView.frameId) : timelineView.role === 'reference' ? referenceImageIds.includes(timelineView.frameId)
      : timelineView.role === 'end' ? videoLastFrameImageId === timelineView.frameId
        : selectedImageIds.includes(timelineView.frameId)
  );
  const timelineSource = pinnedFrameActive
    ? images.find(image => image.id === currentTimelineSession?.sourceId)
    : timelineView?.kind === 'open' && currentTimelineSession?.sourceId === selectedImage?.id ? selectedImage : null;
  const timelineVideo = timelineSource && isVideoImage(timelineSource) && !getVideoDraft(timelineSource) ? timelineSource : null;
  const isTimelineOpen = Boolean(timelineVideo && !isPresentationMode && !cropMode && !transformMode);
  const timelineOpenRef = useRef(isTimelineOpen);
  const onTimelineOpenChangeRef = useRef(onTimelineOpenChange);
  useLayoutEffect(() => { onTimelineOpenChangeRef.current = onTimelineOpenChange; }, [onTimelineOpenChange]);
  useLayoutEffect(() => {
    const wasOpen = timelineOpenRef.current;
    timelineOpenRef.current = isTimelineOpen;
    if (wasOpen && !isTimelineOpen) containerRef.current?.focus({ preventScroll: true });
  }, [isTimelineOpen]);
  useEffect(() => {
    onTimelineOpenChangeRef.current?.(isTimelineOpen);
  }, [isTimelineOpen]);
  useEffect(() => () => onTimelineOpenChangeRef.current?.(false), []);
  const effectiveTool = isPresentationMode ? Tool.PAN : tool; // Presentation mode keeps the canvas navigable only.
  const isBoundingBoxesToolActive = effectiveTool === Tool.BOUNDING_BOXES;
  const visibleBoundingBoxes = !isPresentationMode && boundingBoxes
    && (isBoundingBoxesToolActive || boundingBoxes.regions.length > 0) ? boundingBoxes : undefined;
  const savedLayoutFrame = visibleBoundingBoxes?.regions.length ? visibleBoundingBoxes.frame : undefined;
  const effectiveCropMode = isPresentationMode ? null : cropMode; // Hidden crop handles should not remain interactive.
  const effectiveTransformMode = isPresentationMode ? null : transformMode; // Hidden transform handles should not remain interactive.
  const isBoundingBoxInteractionSuspended = Boolean(effectiveCropMode || effectiveTransformMode);
  const hasCanvasVisualContent = images.length > 0 || notes.some(note => note.anchor); // Panel-only notes have no canvas footprint.

  const getCanvasContext = () => canvasRef.current?.getContext('2d');

  const perfHudEnabled = useMemo(() => isCanvasPerfHudEnabled(), []);
  const perfHudRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!perfHudEnabled) return;
    const interval = window.setInterval(() => {
      const hud = perfHudRef.current;
      if (!hud) return;
      const { draws, totalMs, maxMs } = drainCanvasPerfStats();
      const average = draws > 0 ? totalMs / draws : 0;
      hud.textContent = `${draws * 2} draws/s · avg ${average.toFixed(1)} ms · max ${maxMs.toFixed(1)} ms`;
    }, 500);
    return () => window.clearInterval(interval);
  }, [perfHudEnabled]);

  useEffect(() => {
    onScaleChangeRef.current = onScaleChange;
  }, [onScaleChange]);

  const publishView = useCallback(() => {
    const canvas = canvasRef.current;
    if (!viewStore || !canvas) return;
    const { width, height } = canvas;
    const shown = viewStore.get();
    const { x, y } = panRef.current;
    if (shown && shown.scale === scaleRef.current && shown.pan.x === x && shown.pan.y === y && shown.width === width && shown.height === height) return;
    viewStore.set({ scale: scaleRef.current, pan: { x, y }, width, height });
  }, [viewStore]);

  // Coalesce pan/zoom updates into one draw + one React state flush per animation frame.
  // panRef/scaleRef are the source of truth during gestures; React state trails by at most
  // one frame and only feeds the DOM overlays.
  const scheduleFrame = useCallback(() => {
    if (timelineOpenRef.current || frameRequestRef.current !== null) return;
    frameRequestRef.current = -1; // Mark scheduled before requesting so a synchronously-invoked rAF (tests) can clear it.
    const requestId = requestAnimationFrame(() => {
      frameRequestRef.current = null;
      if (timelineOpenRef.current) return;
      drawRef.current();
      setPan(panRef.current);
      setScale(scaleRef.current);
      publishView();
      if (lastNotifiedScaleRef.current !== scaleRef.current) {
        lastNotifiedScaleRef.current = scaleRef.current;
        onScaleChangeRef.current?.(scaleRef.current);
      }
    });
    if (frameRequestRef.current !== null) {
      frameRequestRef.current = requestId;
    }
  }, [publishView]);

  const { setMediaPlaying, seekMedia, commitAudioSeek } = useMediaPlayback({ images, onImagesChange, onCommit, onMediaPlaybackRejected, onMediaSeek, audioPlaybackTimesRef, scheduleDraw: scheduleFrame });

  const [audibleVideoId, setAudibleVideoId] = useState<string | null>(null);
  const [soundFocus, setSoundFocus] = useState<SoundFocus>(null);
  const [scrubbingMediaId, setScrubbingMediaId] = useState<string | null>(null);

  const setMediaPlayingWithSound = useCallback((mediaId: string, playing: boolean) => {
    setAudibleVideoId(playing ? mediaId : null);
    return setMediaPlaying(mediaId, playing);
  }, [setMediaPlaying]);

  const toggleMediaPlayback = useCallback((mediaId: string) => {
    setAudibleVideoId(null);
    void setMediaPlaying(mediaId, images.find(image => image.id === mediaId)?.isPlaying !== true);
  }, [images, setMediaPlaying]);
  useLayoutEffect(() => { scheduleFrameRef.current = scheduleFrame; }, [scheduleFrame]);

  useEffect(() => () => {
    if (frameRequestRef.current !== null) {
      cancelAnimationFrame(frameRequestRef.current);
      frameRequestRef.current = null;
    }
  }, []);

  // Marks a view gesture (pan or zoom) as live for the draw path (which defers LOD tier
  // jobs and path re-rasterization) and schedules one settle frame after the event
  // stream goes quiet to reconcile both in a single pass. Refs only: the pan/scale state
  // contract and draw's dependency list stay untouched.
  const markViewGesture = useCallback(() => {
    viewGestureUntilRef.current = performance.now() + VIEW_GESTURE_ACTIVE_MS;
    if (viewSettleTimeoutRef.current !== null) {
      window.clearTimeout(viewSettleTimeoutRef.current);
    }
    viewSettleTimeoutRef.current = window.setTimeout(() => {
      viewSettleTimeoutRef.current = null;
      scheduleFrameRef.current();
    }, VIEW_GESTURE_SETTLE_MS);
  }, []);

  useEffect(() => () => {
    if (viewSettleTimeoutRef.current !== null) {
      window.clearTimeout(viewSettleTimeoutRef.current);
      viewSettleTimeoutRef.current = null;
    }
  }, []);

  const setPanSmoothly = useCallback((nextPan: Point, opts?: { gesture?: boolean }) => {
    panRef.current = nextPan;
    // Interactive pans defer LOD tier churn the same way zooming does; programmatic
    // one-shot jumps opt out so the destination frame renders sharp immediately.
    if (opts?.gesture !== false) {
      markViewGesture();
    }
    scheduleFrame();
    return nextPan;
  }, [markViewGesture, scheduleFrame]);

  const {
    currentTool,
    hoveredMediaId,
    isPanning,
    isDragging,
    isMarqueeSelecting,
    isDraggingOver,
    brushPreviewPosition,
    marqueeRect,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleDoubleClick,
    handleDragOver,
    handleDragLeave,
    handleDrop,
  } = useCanvasInteractions({
    canvasRef,
    containerRef,
    tool: effectiveTool,
    drawingKey,
    canUpdateSelection: !isPresentationMode,
    appMode,
    images,
    notes,
    paths,
    pan,
    scale,
    panRef,
    scaleRef,
    brushSize,
    eraserSize,
    brushColor,
    selectedImageIds,
    tailSelectionEnabled,
    cropMode: effectiveCropMode,
    transformMode: effectiveTransformMode,
    onImagesChange,
    onNotesChange,
    onPathsChange,
    onCommit,
    onImageSelect,
    onSelectionReplace,
    onMediaPlaybackToggle: toggleMediaPlayback,
    onFilesDrop: isPresentationMode ? () => {} : onFilesDrop,
    onLinkDrop: isPresentationMode ? () => {} : onLinkDrop,
    onAnchorNoteCreate: isPresentationMode ? () => {} : onAnchorNoteCreate,
    onAnchorClick: isPresentationMode ? () => {} : onAnchorClick,
    onCropRectChange,
    setPanSmoothly,
  });

  const applyZoom = useCallback((multiplier: number, anchor?: { x: number; y: number }) => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const currentScale = scaleRef.current;
    const currentPan = panRef.current;
    const nextScale = currentScale * multiplier;
    const clampedScale = Math.max(MIN_SCALE, Math.min(nextScale, MAX_SCALE));
    const scaleRatio = currentScale === 0 ? 1 : clampedScale / currentScale;
    const anchorX = anchor?.x ?? container.clientWidth / 2;
    const anchorY = anchor?.y ?? container.clientHeight / 2;

    const updatedPan = {
      x: anchorX - (anchorX - currentPan.x) * scaleRatio,
      y: anchorY - (anchorY - currentPan.y) * scaleRatio,
    };

    scaleRef.current = clampedScale;
    panRef.current = updatedPan;
    markViewGesture();
    scheduleFrame();
  }, [markViewGesture, scheduleFrame]);

  const { playbackRef: gifPlaybackRef, reconcile: reconcileGifs } = useGifPlayback({ images, canvasRef, scaleRef, panRef, scheduleDraw: scheduleFrame, onError });

  const draw = useCallback(() => {
    if (isTimelineOpen) return;
    const canvas = canvasRef.current;
    const ctx = getCanvasContext();
    if (!canvas || !ctx) return;

    const drawStart = perfHudEnabled ? performance.now() : 0;

    const liveScale = scaleRef.current;
    const { spacing: gridSpacing, dotRadius: gridDotRadius } = getDotGridGeometry(liveScale);

    const gridCanvas = gridCanvasRef.current;
    const gridCtx = gridCanvas?.getContext('2d');
    if (gridCanvas && gridCtx) {
      drawDotGridLayer(gridCtx, gridCanvas, renderCacheRef.current, panRef.current, gridSpacing, gridDotRadius);
    }

    reconcileGifs();
    drawCanvas({
      canvas,
      ctx,
      pan: panRef.current,
      scale: liveScale,
      images,
      notes,
      paths,
      selectedImageIds,
      referenceImageIds,
      referenceVideoIds,
      referenceAudioIds,
      referenceImageOrderLabels,
      disabledMediaIds,
      elementImageIds,
      elementImageOrderLabels,
      videoLastFrameImageId,
      tailSelectionEnabled,
      frameRoleLabelsEnabled,
      sourceVideoId,
      isKlingO3VideoInputMode,
      isKlingO3ReferenceMode,
      isSeedance15FflfMode,
      isKlingV3ControlVideoInputMode,
      isVeo31ExtendMode,
      isWanAnimateVideoInputMode,
      isWan27VideoMode,
      showMetadataOverlay,
      translate: t,
      blindTestMapping,
      cropMode: effectiveCropMode,
      transformMode: effectiveTransformMode,
      renderCache: renderCacheRef.current,
      imageLodCache: imageLodCacheRef.current ?? undefined,
      gifPlayback: gifPlaybackRef.current ?? undefined,
      audioPlaybackTimes: audioPlaybackTimesRef.current,
      soundItemIds,
      outlinedItemIds,
      isPresentationMode,
      isViewGesture: performance.now() < viewGestureUntilRef.current,
    });

    if (perfHudEnabled) {
      recordCanvasDraw(performance.now() - drawStart);
    }
  }, [blindTestMapping, gifPlaybackRef, reconcileGifs, disabledMediaIds, effectiveCropMode, effectiveTransformMode, elementImageIds, elementImageOrderLabels, frameRoleLabelsEnabled, images, isKlingO3ReferenceMode, isPresentationMode, isTimelineOpen, isSeedance15FflfMode, isKlingO3VideoInputMode, isKlingV3ControlVideoInputMode, isVeo31ExtendMode, isWanAnimateVideoInputMode, isWan27VideoMode, notes, outlinedItemIds, paths, perfHudEnabled, referenceAudioIds, referenceImageIds, referenceImageOrderLabels, referenceVideoIds, selectedImageIds, showMetadataOverlay, soundItemIds, sourceVideoId, t, tailSelectionEnabled, videoLastFrameImageId]);

  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);

  const getBoundsForItems = useCallback((targetImages: CanvasImage[], targetNotes: CanvasNote[], layout?: CanvasRect) => {
    if (targetImages.length === 0 && targetNotes.length === 0 && !layout) {
      return null;
    }

    let minX = layout?.x ?? Infinity;
    let minY = layout?.y ?? Infinity;
    let maxX = layout ? layout.x + layout.width : -Infinity;
    let maxY = layout ? layout.y + layout.height : -Infinity;

    targetImages.forEach(img => {
      const bounds = getImageBounds(img);
      minX = Math.min(minX, bounds.minX);
      minY = Math.min(minY, bounds.minY);
      maxX = Math.max(maxX, bounds.maxX);
      maxY = Math.max(maxY, bounds.maxY);
    });

    // Pins are screen-constant, so their world footprint depends on the (yet unknown)
    // final zoom; treat them as anchor points and let zoomToBounds' padding frame them.
    targetNotes.forEach(note => {
      if (!note.anchor) return; // Panel-only notes have no canvas footprint.
      minX = Math.min(minX, note.anchor.x);
      minY = Math.min(minY, note.anchor.y);
      maxX = Math.max(maxX, note.anchor.x);
      maxY = Math.max(maxY, note.anchor.y);
    });

    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return null;
    }

    return { minX, minY, maxX, maxY };
  }, [getImageBounds]);

  const zoomToBounds = useCallback((bounds: { minX: number; minY: number; maxX: number; maxY: number; }, fitLayout = false) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const bboxWidth = bounds.maxX - bounds.minX;
    const bboxHeight = bounds.maxY - bounds.minY;

    const canvasWidth = canvas.clientWidth;
    const canvasHeight = canvas.clientHeight;

    if (canvasWidth === 0 || canvasHeight === 0) {
      return;
    }

    if (bboxWidth === 0 || bboxHeight === 0) {
      // Degenerate bounds (a single pin, or collinear pins): center them at the current
      // zoom instead of fitting a zero-area box.
      setPanSmoothly({
        x: canvasWidth / 2 - (bounds.minX + bboxWidth / 2) * scaleRef.current,
        y: canvasHeight / 2 - (bounds.minY + bboxHeight / 2) * scaleRef.current,
      }, { gesture: false });
      return;
    }

    const viewport = fitLayout ? getBoundingBoxLayoutViewport(canvasWidth, canvasHeight)
      : { x: 0, y: 0, width: canvasWidth, height: canvasHeight };
    const padding = 0.9; // 10% padding
    const scaleX = viewport.width / bboxWidth;
    const scaleY = viewport.height / bboxHeight;
    const newScale = Math.min(scaleX, scaleY) * padding;
    const clampedScale = Math.max(MIN_SCALE, Math.min(newScale, MAX_SCALE));

    const bboxCenterX = bounds.minX + bboxWidth / 2;
    const bboxCenterY = bounds.minY + bboxHeight / 2;

    const newPanX = viewport.x + viewport.width / 2 - bboxCenterX * clampedScale;
    const newPanY = viewport.y + viewport.height / 2 - bboxCenterY * clampedScale;

    scaleRef.current = clampedScale;
    panRef.current = { x: newPanX, y: newPanY };
    scheduleFrame();
  }, [scheduleFrame]);

  const zoomToFit = useCallback(() => {
    const bounds = getBoundsForItems(images, notes, savedLayoutFrame);
    if (!bounds) {
      return;
    }
    zoomToBounds(bounds, Boolean(savedLayoutFrame));
  }, [getBoundsForItems, images, notes, savedLayoutFrame, zoomToBounds]);

  const zoomToSelection = useCallback(() => {
    if (selectedImageIds.length === 0) {
      return;
    }

    const selectedImageSet = new Set(selectedImageIds);
    const selectedImages = images.filter(img => selectedImageSet.has(img.id));
    const bounds = getBoundsForItems(selectedImages, []);
    if (!bounds) {
      return;
    }
    zoomToBounds(bounds);
  }, [getBoundsForItems, images, selectedImageIds, zoomToBounds]);

  useEffect(() => {
    if (zoomToFitTrigger > prevZoomToFitTrigger.current) {
      zoomToFit();
    }
    prevZoomToFitTrigger.current = zoomToFitTrigger;
  }, [zoomToFitTrigger, zoomToFit]);

  useEffect(() => {
    if (zoomToSelectionTrigger > prevZoomToSelectionTrigger.current) {
      zoomToSelection();
    }
    prevZoomToSelectionTrigger.current = zoomToSelectionTrigger;
  }, [zoomToSelectionTrigger, zoomToSelection]);

  useEffect(() => {
    if (zoomInTrigger > prevZoomInTrigger.current) {
      applyZoom(KEYBOARD_ZOOM_MULTIPLIER);
    }
    prevZoomInTrigger.current = zoomInTrigger;
  }, [zoomInTrigger, applyZoom]);

  useEffect(() => {
    if (zoomOutTrigger > prevZoomOutTrigger.current) {
      applyZoom(KEYBOARD_ZOOM_OUT_MULTIPLIER);
    }
    prevZoomOutTrigger.current = zoomOutTrigger;
  }, [zoomOutTrigger, applyZoom]);

  const videoToolsRef = useRef<Pick<CanvasEditApi, 'openTimeline' | 'captureFrame'> | null>(null);
  useLayoutEffect(() => {
    if (!viewApiRef) return;
    viewApiRef.current = {
      getView: () => {
        const canvas = canvasRef.current;
        if (!canvas || canvas.clientWidth === 0 || canvas.clientHeight === 0) return null;
        return { scale: scaleRef.current, pan: { ...panRef.current }, width: canvas.clientWidth, height: canvas.clientHeight };
      },
      zoomToItems: ids => {
        const idSet = new Set(ids);
        const bounds = getBoundsForItems(imagesRef.current.filter(image => idSet.has(image.id)), []);
        if (!bounds) return false;
        zoomToBounds(bounds);
        return true;
      },
      zoomToFit: () => {
        if (!getBoundsForItems(images, notes, savedLayoutFrame)) return false;
        zoomToFit();
        return true;
      },
      zoomBy: direction => applyZoom(direction === 'in' ? KEYBOARD_ZOOM_MULTIPLIER : KEYBOARD_ZOOM_OUT_MULTIPLIER),
      setScale: scale => {
        if (scaleRef.current > 0 && Number.isFinite(scale) && scale > 0) applyZoom(scale / scaleRef.current);
        return scaleRef.current;
      },
      keepCentered: () => resizeCanvasRef.current?.(true),
      centerOn: (center, isDragging) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        setPanSmoothly({
          x: canvas.clientWidth / 2 - center.x * scaleRef.current,
          y: canvas.clientHeight / 2 - center.y * scaleRef.current,
        }, { gesture: isDragging });
      },
      revealItem: id => {
        const canvas = canvasRef.current;
        const bounds = getBoundsForItems(imagesRef.current.filter(image => image.id === id), []);
        if (!canvas || !bounds) return;
        const currentScale = scaleRef.current;
        const left = bounds.minX * currentScale + panRef.current.x;
        const top = bounds.minY * currentScale + panRef.current.y;
        const right = bounds.maxX * currentScale + panRef.current.x;
        const bottom = bounds.maxY * currentScale + panRef.current.y;
        if (left >= 0 && top >= 0 && right <= canvas.clientWidth && bottom <= canvas.clientHeight) return;
        setPanSmoothly({
          x: canvas.clientWidth / 2 - ((bounds.minX + bounds.maxX) / 2) * currentScale,
          y: canvas.clientHeight / 2 - ((bounds.minY + bounds.maxY) / 2) * currentScale,
        }, { gesture: false });
      },
      setMediaPlaying: setMediaPlayingWithSound,
      seekMedia,
      setSoundFocus,
      showPlace: ({ scale: placeScale, center }) => {
        const canvas = canvasRef.current;
        if (!canvas || canvas.clientWidth === 0) return;
        scaleRef.current = placeScale;
        panRef.current = { x: canvas.clientWidth / 2 - center.x * placeScale, y: canvas.clientHeight / 2 - center.y * placeScale };
        scheduleFrame();
      },
      focus: () => containerRef.current?.focus({ preventScroll: true }),
      openTimeline: id => videoToolsRef.current?.openTimeline(id) ?? false,
      captureFrame: async id => await videoToolsRef.current?.captureFrame(id) ?? false,
    };
    return () => { viewApiRef.current = null; };
  }, [applyZoom, getBoundsForItems, images, notes, savedLayoutFrame, scheduleFrame, seekMedia, setMediaPlayingWithSound, setPanSmoothly, viewApiRef, zoomToBounds, zoomToFit]);

  const prevPanToAnchorToken = useRef(0);
  useEffect(() => {
    if (!panToAnchorRequest || panToAnchorRequest.token === prevPanToAnchorToken.current) {
      return;
    }
    prevPanToAnchorToken.current = panToAnchorRequest.token;
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const currentScale = scaleRef.current; // Center the anchor without changing zoom.
    setPanSmoothly({
      x: canvas.clientWidth / 2 - panToAnchorRequest.x * currentScale,
      y: canvas.clientHeight / 2 - panToAnchorRequest.y * currentScale,
    }, { gesture: false });
  }, [panToAnchorRequest, setPanSmoothly]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      if (isCanvasInteractionBoundaryTarget(event.target)) return;
      event.preventDefault();

      const now = performance.now();
      let cached = wheelRectRef.current;
      if (!cached || now - cached.time > WHEEL_RECT_TTL_MS) {
        cached = { rect: container.getBoundingClientRect(), time: now };
        wheelRectRef.current = cached;
      }
      const rect = cached.rect;
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;

      const multiplier = getCanvasWheelZoomMultiplier({
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        pageHeight: rect.height,
        trackpadMode,
      });
      applyZoom(multiplier, { x: mouseX, y: mouseY });
    };

    const invalidateWheelRect = () => {
      wheelRectRef.current = null;
    };

    // Attach a non-passive wheel listener so we can prevent the browser's default scroll.
    container.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('resize', invalidateWheelRect);
    window.addEventListener('scroll', invalidateWheelRect, true); // Capture: any scrolling ancestor moves the container.

    return () => {
      container.removeEventListener('wheel', handleWheel);
      window.removeEventListener('resize', invalidateWheelRect);
      window.removeEventListener('scroll', invalidateWheelRect, true);
    };
  }, [applyZoom, trackpadMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || isTimelineOpen) return;

    const resizeCanvas = (keepCentered = false) => {
      wheelRectRef.current = null; // Container size changes move the wheel-anchor rect.
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (keepCentered && hasSizedCanvasRef.current && width > 0 && canvas.width > 0 && canvas.width !== width) {
        panRef.current = { x: panRef.current.x + (width - canvas.width) / 2, y: panRef.current.y };
        setPan(panRef.current);
      }
      hasSizedCanvasRef.current = true;
      // Assigning canvas.width/height reallocates the backing bitmap and resets the 2D
      // context even when the value is unchanged, so only touch it on a real size change.
      const gridCanvas = gridCanvasRef.current;
      let gridResized = false;
      if (gridCanvas && (gridCanvas.width !== width || gridCanvas.height !== height)) {
        gridCanvas.width = width;
        gridCanvas.height = height;
        gridResized = true;
      }
      if (canvas.width !== width || canvas.height !== height || gridResized) {
        canvas.width = width;
        canvas.height = height;
        drawRef.current();
      }
      publishView();
    };

    resizeCanvas();
    resizeCanvasRef.current = resizeCanvas;

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => resizeCanvas())
      : null; // Supported modern browsers and Electron provide ResizeObserver, so no resize fallback is needed.
    observer?.observe(container);

    return () => {
      resizeCanvasRef.current = null;
      observer?.disconnect();
    };
  }, [isTimelineOpen]);

  useEffect(() => {
    scheduleFrame();
  }, [draw, scheduleFrame]);

  useEffect(() => {
    const currentImageIds = new Set(images.map(img => img.id)); // Track media that still exists on the canvas.
    previousMediaImagesRef.current.forEach(img => {
      if (!currentImageIds.has(img.id)) {
        const clip = getClipElement(img);
        if (clip) cancelMediaScrub(clip);
        stopCanvasMediaPlayback(img);
      }
    });
    previousMediaImagesRef.current = images.filter(img => img.mediaType === 'video' || img.mediaType === 'audio');
    if (imageLodCacheRef.current) {
      pruneImageLodCache(imageLodCacheRef.current, images); // Drop bitmaps for removed/replaced media.
      // Backfill the smallest tier for anything cold on idle decode capacity, so panning
      // a zoomed-out document never falls back to full-resolution drawImage calls. Drags
      // replace item objects every pointermove without touching elements, so skip the
      // O(n) prewarm scan unless the element list actually changed.
      const prevElements = prewarmedElementsRef.current;
      const elementsUnchanged = prevElements.length === images.length
        && images.every((img, index) => img.element === prevElements[index]);
      if (!elementsUnchanged) {
        prewarmedElementsRef.current = images.map(img => img.element);
        prewarmImageLodCache(imageLodCacheRef.current, images);
      }
    }
  }, [images]);

  useLayoutEffect(() => {
    // StrictMode's simulated unmount/remount runs the cleanup below against the same ref
    // object, so a cache disposed by that dry run must be replaced — otherwise `disposed`
    // stays true for the session and the LOD path never produces a bitmap in dev.
    if (!imageLodCacheRef.current || imageLodCacheRef.current.disposed) {
      imageLodCacheRef.current = buildImageLodCache();
      prewarmedElementsRef.current = imagesRef.current.map(image => image.element);
      prewarmImageLodCache(imageLodCacheRef.current, imagesRef.current); // The replacement cache starts cold even though its elements are unchanged.
      scheduleFrameRef.current();
    }
    const unregister = registerPreviewCache({
      bytes: () => imageLodCacheRef.current?.totalBytes ?? 0,
      clear: () => {
        if (imageLodCacheRef.current) disposeImageLodCache(imageLodCacheRef.current);
        imageLodCacheRef.current = buildImageLodCache();
        scheduleFrameRef.current();
      },
    });
    return () => {
      unregister();
      previousMediaImagesRef.current.forEach(img => {
        const clip = getClipElement(img);
        if (clip) cancelMediaScrub(clip);
        stopCanvasMediaPlayback(img);
      });
      if (imageLodCacheRef.current) {
        disposeImageLodCache(imageLodCacheRef.current);
      }
    };
  }, []); // Mount-only: buildImageLodCache only reads refs, so it needs no dependency tracking.

  useEffect(() => {
    let isCurrentSync = true; // Ignore stale autoplay failures after history moves again.
    images.forEach(image => {
      if (isTimelineOpen) {
        if (image.element !== timelineVideo?.element && getClipElement(image)?.paused === false) stopCanvasMediaPlayback(image);
        return;
      }
      syncCanvasMediaElementPlayback(image, failedImage => {
        if (isCurrentSync) {
          onMediaPlaybackRejected?.(failedImage.id); // Keep restored history state honest when autoplay fails.
        }
      });
    }); // Reconcile restored history state with paused DOM media.
    return () => {
      isCurrentSync = false;
    };
  }, [images, isTimelineOpen, onMediaPlaybackRejected, timelineVideo?.element]);

  // Gate the playback redraw loop on viewport visibility so offscreen playing media
  // doesn't force full-scene repaints at display rate.
  const isPlayingMediaVisible = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const liveScale = Math.max(scaleRef.current, 0.0001);
    const livePan = panRef.current;
    const viewport = {
      minX: -livePan.x / liveScale,
      minY: -livePan.y / liveScale,
      maxX: (canvas.width - livePan.x) / liveScale,
      maxY: (canvas.height - livePan.y) / liveScale,
    };
    return imagesRef.current.some(img => {
      if (!img.isPlaying || (img.mediaType !== 'video' && img.mediaType !== 'audio')) {
        return false;
      }
      const bounds = getImageBounds(img);
      return bounds.minX <= viewport.maxX && bounds.maxX >= viewport.minX
        && bounds.minY <= viewport.maxY && bounds.maxY >= viewport.minY;
    });
  }, []);

  useCanvasPlaybackLoop({ images, scheduleDraw: scheduleFrame, isPlayingMediaVisible, audioPlaybackTimesRef, suspended: isTimelineOpen });

  const hoveredMedia = hoveredMediaId ? images.find(image => image.id === hoveredMediaId) : undefined;
  const hoveredVideoId = hoveredMedia && isVideoImage(hoveredMedia) ? hoveredMedia.id : null;

  const unmutedVideoIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (isTimelineOpen) {
      unmutedVideoIdRef.current = null;
      return;
    }
    const soundVideoId = soundFocus === 'preview' ? null : soundFocus?.clipId ?? hoveredVideoId ?? audibleVideoId;
    const nextUnmuted = soundVideoId
      ? images.find(img => img.id === soundVideoId && isVideoImage(img) && img.isPlaying && img.hasAudio !== false)
      : undefined;
    const prevId = unmutedVideoIdRef.current;
    if (prevId && prevId !== nextUnmuted?.id) {
      const prev = images.find(img => img.id === prevId);
      if (prev && isVideoImage(prev)) {
        prev.element.muted = true;
        prev.element.volume = 0;
      }
    }
    if (nextUnmuted && isVideoImage(nextUnmuted)) {
      nextUnmuted.element.muted = false;
      nextUnmuted.element.volume = 1;
    }
    unmutedVideoIdRef.current = nextUnmuted?.id ?? null;
  }, [audibleVideoId, hoveredVideoId, images, isTimelineOpen, soundFocus]);

  // Auto-fit and center images when first dropped onto an empty canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Detect when images are first added to an empty canvas (works for single or multiple images)
    const isFirstDrop = images.length > 0 && prevImagesLength.current === 0;
    const openedLayout = documentVersion !== prevDocumentVersion.current && images.length === 0 && savedLayoutFrame;
    prevDocumentVersion.current = documentVersion;

    // Cap at 80% so users can see the full image with breathing room.
    if (isFirstDrop || openedLayout) {
      const MAX_INITIAL_ZOOM = 0.8;
      const bounds = getBoundsForItems(images, [], savedLayoutFrame);

      if (bounds) {
        const bboxWidth = bounds.maxX - bounds.minX;
        const bboxHeight = bounds.maxY - bounds.minY;
        const canvasWidth = canvas.clientWidth;
        const canvasHeight = canvas.clientHeight;

        // Calculate scale to fit all images in view, with 10% padding around edges
        if (bboxWidth > 0 && bboxHeight > 0 && canvasWidth > 0 && canvasHeight > 0) {
          const viewport = savedLayoutFrame ? getBoundingBoxLayoutViewport(canvasWidth, canvasHeight)
            : { x: 0, y: 0, width: canvasWidth, height: canvasHeight };
          const padding = 0.9;
          const scaleX = viewport.width / bboxWidth;
          const scaleY = viewport.height / bboxHeight;
          const fitScale = Math.min(scaleX, scaleY) * padding; // Apply the 80% max zoom cap
          const newScale = Math.min(fitScale, MAX_INITIAL_ZOOM);
          const clampedScale = Math.max(MIN_SCALE, Math.min(newScale, MAX_SCALE));

          // Center the bounding box of all images on the canvas
          const bboxCenterX = bounds.minX + bboxWidth / 2;
          const bboxCenterY = bounds.minY + bboxHeight / 2;
          const newPanX = viewport.x + viewport.width / 2 - bboxCenterX * clampedScale;
          const newPanY = viewport.y + viewport.height / 2 - bboxCenterY * clampedScale;

          scaleRef.current = clampedScale;
          panRef.current = { x: newPanX, y: newPanY };
          scheduleFrame();
        }
      }
    }

    prevImagesLength.current = images.length;
  }, [documentVersion, images, getBoundsForItems, savedLayoutFrame, scheduleFrame]);

  useEffect(() => {
    if (containerRef.current) {
      let cursor;
      if (effectiveCropMode) {
        cursor = 'crosshair'; // Default for crop mode
      } else if (effectiveTransformMode) {
        cursor = 'default'; // Default for transform mode, will be updated on mouse move
      } else if (isMarqueeSelecting) {
        cursor = 'crosshair';
      } else {
        switch (currentTool) {
          case Tool.PAN: cursor = isPanning ? 'grabbing' : 'grab'; break;
          case Tool.FREE_SELECTION: cursor = isPanning || isDragging ? 'grabbing' : 'grab'; break;
          case Tool.NOTE: cursor = 'cell'; break;
          case Tool.BRUSH:
          case Tool.ERASE:
            cursor = 'crosshair'; break;
          case Tool.SELECTION: cursor = isDragging ? 'grabbing' : 'default'; break;
          default: cursor = 'default';
        }
      }
      containerRef.current.style.cursor = cursor;
    }
  }, [currentTool, effectiveCropMode, effectiveTransformMode, isPanning, isDragging, isMarqueeSelecting]);

  const handleMouseDownCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    canvasInteractionGuardRef.current?.shouldIgnoreMouseDown(e.nativeEvent); // Record the capture decision for the same native event.
  }, []);

  const handleMouseDownWithInteractionGuard = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (canvasInteractionGuardRef.current?.shouldIgnoreMouseDown(e.nativeEvent)) { // Reuses the capture decision for the same native event.
      return;
    }
    handleMouseDown(e);
  }, [handleMouseDown]);

  const handleDoubleClickWithInteractionGuard = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (canvasInteractionGuardRef.current?.shouldIgnoreDoubleClick(e.nativeEvent)) {
      return; // Completes suppression of a picker click retargeted onto Canvas.
    }
    handleDoubleClick(e);
  }, [handleDoubleClick]);

  const handleContextMenu = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (currentTool !== Tool.FREE_SELECTION) {
      return;
    }
    if (isCanvasInteractiveTarget(event.target)) {
      return;
    }
    event.preventDefault(); // Keep free-select right-click deselect from opening the browser menu.
  }, [currentTool]);

  const openTimeline = (sourceId: string) => {
    const pausedImages = images.map(image => {
      const media = getClipElement(image);
      if (!media) return image;
      if (!media.paused || image.isPlaying) media.pause();
      cancelMediaScrub(media);
      if (isVideoImage(image)) {
        media.muted = true;
        media.volume = 0;
      }
      if (!image.isPlaying) return image;
      return { ...image, isPlaying: false, ...(image.mediaType === 'audio' ? { currentPlaybackTime: media.currentTime } : {}) };
    });
    if (pausedImages.some((image, index) => image !== images[index])) {
      onImagesChange(pausedImages);
      onCommit({ images: pausedImages });
    }
    setAudibleVideoId(null);
    setScrubbingMediaId(null);
    setTimelineSession({ documentVersion, selectionKey, sourceId, view: { kind: 'open' } });
  };
  const isPlayableMedia = (image: CanvasImage): boolean => isVideoImage(image) || isAudioImage(image);
  const isMovingCanvas = isPanning || isDragging || isMarqueeSelecting;
  const hoverTransportId = isMovingCanvas ? null : hoveredMediaId;
  const scrubbedMedia = scrubbingMediaId ? images.find(image => image.id === scrubbingMediaId) : undefined;
  const hoveredTransportMedia = hoverTransportId ? images.find(image => image.id === hoverTransportId) : undefined;
  const isCovered = (media: CanvasImage): boolean => {
    const area = getImageBounds(media);
    const overlaps = (bounds: typeof area) => bounds.minX < area.maxX && bounds.maxX > area.minX && bounds.minY < area.maxY && bounds.maxY > area.minY;
    return images.slice(images.findIndex(image => image.id === media.id) + 1).some(image => overlaps(getImageBounds(image)))
      || notes.some(note => note.anchor && overlaps(getNotePinGeometry(note.anchor, scale).bounds));
  };
  const isSelecting = (activeTool: Tool): boolean => activeTool === Tool.SELECTION || activeTool === Tool.FREE_SELECTION;
  const canHoldTransport = (media: CanvasImage): boolean => (
    isSelecting(tool)
    && media.width * scale >= 80
    && media.height * scale >= (isAudioImage(media) ? 32 : 48)
    && !isCovered(media)
  );
  const transportItems = timelineVideo || isMovingCanvas || !isSelecting(currentTool) ? [] : [...new Set([selectedImage, scrubbedMedia ?? hoveredTransportMedia])]
    .filter((image): image is CanvasImage => image != null)
    .filter(isPlayableMedia)
    .filter(canHoldTransport);
  const selectedMediaId = selectedImage && isPlayableMedia(selectedImage) ? selectedImage.id : null;
  const [toolbarTransport, setToolbarTransport] = useState<{ mediaId: string | null; isNeeded: boolean }>({ mediaId: null, isNeeded: false });
  if (!isMovingCanvas || toolbarTransport.mediaId !== selectedMediaId) {
    const isNeeded = selectedImage !== null && selectedMediaId !== null && !canHoldTransport(selectedImage);
    if (toolbarTransport.mediaId !== selectedMediaId || toolbarTransport.isNeeded !== isNeeded) setToolbarTransport({ mediaId: selectedMediaId, isNeeded });
  }
  const selectedImageHasTopBadge = Boolean(selectedImage && (
    referenceImageOrderLabels?.[selectedImage.id]
    || (isKlingO3VideoInputMode && sourceVideoId === selectedImage.id)
  ));
  const lastFrameTaskId = selectedImageIsVideo ? selectedImage.metadata?.volcengineLastFrameTaskId : undefined;
  const isDownloadingLastFrame = !!lastFrameTaskId && downloadingLastFrames?.has(lastFrameTaskId) === true;
  const canRetryLastFrame = onRetryVolcengineLastFrame && lastFrameTaskId && !hasVolcengineLastFrame(images, lastFrameTaskId);
  const selectedImageIsAudio = selectedImage?.mediaType === 'audio';
  const selectedVideoIsPlaying = selectedImageIsVideo && selectedImage?.isPlaying;
  const selectedAudioIsPlaying = selectedImageIsAudio && selectedImage?.isPlaying;
  const selectedMediaIsPlaying = selectedVideoIsPlaying || selectedAudioIsPlaying;
  const selectedImagePrompt = getCanvasImagePrompt(selectedImage);
  const selectedImageHasGeneration = Boolean(selectedImage?.metadata?.generation);
  const metadataTransferBlockReason = selectedImage && getMetadataTransferBlockReason
    ? getMetadataTransferBlockReason(selectedImage.id)
    : null; // Without the callback the button keeps its plain saved-metadata gate.
  const imageBeingCropped = useMemo(() => cropMode ? images.find(img => img.id === cropMode.imageId) : null, [images, cropMode]);
  const imageBeingTransformed = useMemo(() => transformMode ? images.find(img => img.id === transformMode.imageId) : null, [images, transformMode]);
  const selectedImageBounds = useMemo(() => selectedImage ? getImageBounds(selectedImage) : null, [getImageBounds, selectedImage]);
  const croppingBounds = useMemo(() => imageBeingCropped ? getImageBounds(imageBeingCropped) : null, [getImageBounds, imageBeingCropped]);
  const transformingBounds = useMemo(() => imageBeingTransformed ? getImageBounds(imageBeingTransformed) : null, [getImageBounds, imageBeingTransformed]);

  const brushPreviewDiameter = currentTool === Tool.ERASE ? eraserSize : brushSize;
  const shouldRenderBrushPreview = !isPresentationMode && brushPreviewPosition && (currentTool === Tool.BRUSH || currentTool === Tool.ERASE) && brushPreviewDiameter > 0;

  const [isCapturingFrame, setIsCapturingFrame] = useState(false);
  const [transcriptOpenId, setTranscriptOpenId] = useState<string | null>(null);
  const [stemsOpenId, setStemsOpenId] = useState<string | null>(null);
  const captureInProgressRef = useRef(false);
  const captureScopeRef = useRef({ documentVersion, selectionKey, timelineSession });
  const frameAssignmentRef = useRef({ videoFrameRoles, onVideoFrameAssign, onFrameCapture });
  useLayoutEffect(() => {
    captureScopeRef.current = { documentVersion, selectionKey, timelineSession };
  }, [documentVersion, selectionKey, timelineSession]);
  useLayoutEffect(() => {
    frameAssignmentRef.current = { videoFrameRoles, onVideoFrameAssign, onFrameCapture };
  }, [videoFrameRoles, onVideoFrameAssign, onFrameCapture]);

  const captureTimelineFrame = useCallback(async (videoId: string, expectedTime?: number, action: VideoFrameAction = 'canvas'): Promise<boolean> => {
    const target = imagesRef.current.find(img => img.id === videoId);
    if (!target || !isVideoImage(target) || captureInProgressRef.current) return false;
    const videoElement = target.element;
    const scope = captureScopeRef.current;
    const isCurrent = () => captureScopeRef.current === scope
      && imagesRef.current.some(image => image.id === videoId && image.element === videoElement && image.file === target.file);
    if (getVideoScrubTime(videoElement) !== undefined || videoElement.seeking
      || (expectedTime !== undefined && (videoElement.readyState < 2 || Math.abs(videoElement.currentTime - expectedTime) > 0.003))) {
      onError?.({ key: 'canvas.videoTimeline.waitForSeek' });
      return false;
    }

    captureInProgressRef.current = true;
    setIsCapturingFrame(true);
    try {
      const { frame } = await captureVideoFrame(target, 'current');
      if (!isCurrent()) return false;
      const latestTarget = imagesRef.current.find(image => image.id === videoId);
      if (!latestTarget) return false;
      const newImage = placeFrameBeside(frame, latestTarget, imagesRef.current);
      if (action === 'download') {
        await downloadCanvasMedia(newImage);
        return true;
      }
      const showPinned = (selection: string) => {
        if (expectedTime === undefined) return;
        setTimelineSession({
          documentVersion: scope.documentVersion,
          selectionKey: selection,
          sourceId: videoId,
          view: { kind: 'pinned', role: action, frameId: newImage.id },
        });
      };
      if (frameAssignmentRef.current.onFrameCapture) {
        if (!frameAssignmentRef.current.onFrameCapture(newImage, action)) return false;
        showPinned(scope.selectionKey);
        return true;
      }
      let nextSelection: string[] | null;
      if (action === 'canvas') {
        nextSelection = [newImage.id];
      } else {
        const assignment = frameAssignmentRef.current;
        if (!assignment.videoFrameRoles?.includes(action)) return false;
        nextSelection = assignment.onVideoFrameAssign?.(action, newImage, videoId) ?? null;
      }
      if (!nextSelection) return false;
      const updatedImages = [...imagesRef.current, newImage];
      onImagesChange(updatedImages);
      onCommit({ images: updatedImages });
      if (action === 'canvas') onImageSelect(newImage.id);
      showPinned(JSON.stringify(nextSelection));
      return true;
    } catch {
      if (isCurrent()) onError?.({ key: expectedTime === undefined ? 'canvas.captureFailed' : 'canvas.videoTimeline.frameFailed' });
      return false;
    } finally {
      captureInProgressRef.current = false;
      setIsCapturingFrame(false);
    }
  }, [onCommit, onError, onImageSelect, onImagesChange]);

  useLayoutEffect(() => {
    videoToolsRef.current = {
      openTimeline: id => {
        const source = images.find(image => image.id === id);
        if (!source || !isVideoImage(source) || getVideoDraft(source)) return false;
        openTimeline(id);
        return true;
      },
      captureFrame: id => captureTimelineFrame(id),
    };
  });

  /* eslint-disable jsx-a11y/no-noninteractive-tabindex */
  return (
    <>
    {/* Canvas needs focus for keyboard shortcuts (ESC deselect) */}
    <div
      ref={containerRef}
      className="relative z-0 w-full h-full min-h-0 bg-black overflow-hidden outline-none focus:outline-none"
      tabIndex={0}
      inert={isTimelineOpen}
      data-canvas-root="true"
      data-canvas-pan={`${pan.x} ${pan.y}`}
      onMouseDownCapture={handleMouseDownCapture}
      onMouseDown={handleMouseDownWithInteractionGuard}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onContextMenu={handleContextMenu}
      onDoubleClick={handleDoubleClickWithInteractionGuard}
      onKeyDown={(e) => {
        if (!isPresentationMode && e.key === 'Escape') {
          onImageSelect(null);
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <canvas ref={gridCanvasRef} className="pointer-events-none absolute inset-0 block h-full w-full z-0" />
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full z-10" />
      {visibleBoundingBoxes && (
        <BoundingBoxesGuide
          key={documentVersion}
          {...visibleBoundingBoxes}
          containerRef={containerRef}
          promptFooterRef={promptFooterRef}
          scale={scale}
          pan={pan}
          images={images}
          notes={notes}
          isToolActive={isBoundingBoxesToolActive && !isBoundingBoxInteractionSuspended}
          canDraw={currentTool === Tool.BOUNDING_BOXES && !isBoundingBoxInteractionSuspended}
          canDeleteLayout={!isBoundingBoxInteractionSuspended}
        />
      )}
      {!isPresentationMode && !effectiveCropMode && !effectiveTransformMode && ideogramContextWindow && (
        <IdeogramContextWindowOverlay
          image={ideogramContextWindow.image}
          box={ideogramContextWindow.box}
          scale={scale}
          pan={pan}
          interactive={appMode === 'CANVAS'}
          onChange={ideogramContextWindow.onChange}
          onReset={ideogramContextWindow.onReset}
          onCommit={ideogramContextWindow.onCommit}
        />
      )}
      {perfHudEnabled && (
        <div
          ref={perfHudRef}
          className="pointer-events-none absolute bottom-2 left-2 z-50 rounded bg-black/70 px-2 py-1 font-mono text-[11px] text-lime-300"
        />
      )}
      {shouldRenderBrushPreview && (
        <div
          className="pointer-events-none absolute rounded-full border border-white/80"
          style={{
            left: `${brushPreviewPosition.x - brushPreviewDiameter / 2}px`,
            top: `${brushPreviewPosition.y - brushPreviewDiameter / 2}px`,
            width: `${brushPreviewDiameter}px`,
            height: `${brushPreviewDiameter}px`,
            zIndex: 60,
            boxShadow: '0 0 0 1px rgba(0,0,0,0.45), 0 0 8px rgba(255,255,255,0.35)',
          }}
        />
      )}
      {marqueeRect && (
        <div
          className="absolute border border-sky-500/80 bg-sky-500/10 pointer-events-none"
          style={{
            left: `${marqueeRect.left}px`,
            top: `${marqueeRect.top}px`,
            width: `${marqueeRect.width}px`,
            height: `${marqueeRect.height}px`,
            zIndex: 40,
          }}
        />
      )}
      {!isPresentationMode && !cropMode && !transformMode && selectedImage && ((selectedDraft && onRenderSeedanceDraft) || canRetryLastFrame) && (
        <div
          className="flex items-center gap-2"
          style={{
            position: 'absolute',
            left: `${((selectedImageBounds ? (selectedImageBounds.minX + selectedImageBounds.maxX) / 2 : selectedImage.x + selectedImage.width / 2) * scale) + pan.x}px`,
            top: `${Math.max(SELECTION_TOP_TOOLBAR_MIN_BOTTOM_PX, ((selectedImageBounds ? selectedImageBounds.minY : selectedImage.y) * scale) + pan.y - (selectedImageHasTopBadge ? SELECTION_TOP_BADGE_CLEARANCE_PX : SELECTION_TOOLBAR_GAP_PX))}px`,
            transform: 'translate(-50%, -100%)',
            zIndex: 101,
          }}
        >
          {selectedDraft && onRenderSeedanceDraft && (
            <SeedanceDraftActions
              key={selectedImage.id}
              draft={selectedDraft}
              modelId={selectedImage.metadata?.generation?.modelId}
              images={images}
              scrub={blindTestMapping ? text => blindModelNames(blindTestMapping).scrub(text) : undefined}
              onRender={(resolution, recoveryId) => onRenderSeedanceDraft(selectedImage.id, resolution, recoveryId)}
              onClearPending={onClearUnconfirmedSeedanceRender
                ? resolution => onClearUnconfirmedSeedanceRender(selectedImage.id, resolution)
                : undefined}
            />
          )}
          {canRetryLastFrame && (
            <ActionButton
              onClick={() => onRetryVolcengineLastFrame(selectedImage.id)}
              disabled={isDownloadingLastFrame}
              title={isDownloadingLastFrame ? t('canvas.downloadingFrame') : t('canvas.retryFrame')}
              ariaLabel={t('canvas.retryFrame')}
            >
              <span className="whitespace-nowrap text-xs">{t(isDownloadingLastFrame ? 'canvas.downloadingFrameShort' : 'canvas.retryFrame')}</span>
            </ActionButton>
          )}
        </div>
      )}
      {!isPresentationMode && !cropMode && !transformMode && transportItems.map(transportItem => {
        const clip = getClipElement(transportItem);
        if (!clip) return null;
        const isAudio = isAudioImage(transportItem);
        return (
          <div
            key={transportItem.id}
            className="pointer-events-none absolute z-[99] overflow-hidden"
            style={{
              left: (transportItem.x + transportItem.width / 2) * scale + pan.x,
              top: (transportItem.y + transportItem.height / 2) * scale + pan.y,
              width: transportItem.width * scale,
              height: transportItem.height * scale,
              borderRadius: isAudio ? 8 * scale : undefined,
              transform: `translate(-50%, -50%) rotate(${transportItem.rotation ?? 0}rad)`,
            }}
          >
            <CanvasVideoTransport
              video={clip}
              savedDuration={isAudio ? transportItem.audioDuration : transportItem.videoDuration}
              isPlaying={Boolean(transportItem.isPlaying)}
              visible={transportItem.id === hoverTransportId || transportItem.id === scrubbingMediaId}
              compact={transportItem.width * scale < 144}
              onTogglePlayback={() => toggleMediaPlayback(transportItem.id)}
              onDraw={scheduleFrame}
              onScrubbingChange={scrubbing => setScrubbingMediaId(current => (
                scrubbing ? transportItem.id : current === transportItem.id ? null : current
              ))}
              onSeekSettled={isAudio ? seconds => commitAudioSeek(transportItem.id, seconds) : undefined}
            />
          </div>
        );
      })}
      {!isPresentationMode && selectedImage && !cropMode && !transformMode && (
        <div
          role="group"
          aria-label={selectedImageIsSvg ? t('canvas.svg') : undefined}
          className="flex items-center space-x-2"
          style={{
            position: 'absolute',
            left: `${((selectedImageBounds ? (selectedImageBounds.minX + selectedImageBounds.maxX) / 2 : selectedImage.x + selectedImage.width / 2) * scale) + pan.x}px`,
            top: `${((selectedImageBounds ? selectedImageBounds.maxY : (selectedImage.y + selectedImage.height)) * scale) + pan.y + 14}px`,
            transform: 'translateX(-50%)',
            zIndex: 100,
          }}
        >
          {isImageOverlapping && (
            <>
              <ActionButton onClick={() => onImageOrderChange(selectedImage.id, 'down')} disabled={!canMoveDown} title={t('canvas.layerBack')}>
                <LayerDownIcon className="w-4 h-4" />
              </ActionButton>
              <ActionButton onClick={() => onImageOrderChange(selectedImage.id, 'up')} disabled={!canMoveUp} title={t('canvas.layerForward')}>
                <LayerUpIcon className="w-4 h-4" />
              </ActionButton>
            </>
          )}
          {(selectedImageIsAudio || selectedImageIsVideo) && toolbarTransport.isNeeded && !timelineVideo && (
            <ActionButton
              onClick={() => toggleMediaPlayback(selectedImage.id)}
              disabled={false}
              title={selectedMediaIsPlaying ? t('common.pause') : t('common.play')}
            >
              {selectedMediaIsPlaying ? <PauseIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
            </ActionButton>
          )}
          {soundItemIds && onTranscribeItem && (selectedImageIsVideo || selectedImageIsAudio) && (() => {
            const transcript = selectedImage.metadata?.transcript;
            if (transcript) {
              return (
                <div className="relative">
                  <ActionButton
                    onClick={() => setTranscriptOpenId(current => (current === selectedImage.id ? null : selectedImage.id))}
                    title={t('canvas.showTranscript')}
                  >
                    <span className="whitespace-nowrap text-xs">{t('canvas.captionsBadge')}</span>
                  </ActionButton>
                  {transcriptOpenId === selectedImage.id && <TranscriptPopover transcript={transcript} onClose={() => setTranscriptOpenId(null)} />}
                </div>
              );
            }
            const isTranscribing = transcribingIds?.has(selectedImage.id) ?? false;
            const duration = getMediaDurationSeconds(selectedImage);
            const rate = `$${WIZPER_PRICE_PER_COMPUTE_SECOND_USD}`;
            const costHint = duration === undefined
              ? t('canvas.transcribeCost', { rate })
              : t('canvas.transcribeCostWithLength', { rate, length: formatDuration(duration) });
            return (
              <ActionButton
                onClick={() => onTranscribeItem(selectedImage.id)}
                disabled={isTranscribing}
                title={isTranscribing ? t('canvas.transcribing') : costHint}
                ariaLabel={t('canvas.transcribe')}
              >
                <span className="whitespace-nowrap text-xs">{t(isTranscribing ? 'canvas.transcribing' : 'canvas.transcribe')}</span>
              </ActionButton>
            );
          })()}
          {onSeparateStems && (selectedImageIsVideo || selectedImageIsAudio) && (() => {
            const stemProgress = stemProgressByItemId?.get(selectedImage.id);
            const isSeparating = Boolean(stemProgress) || (separatingStemIds?.has(selectedImage.id) ?? false);
            const tooltipLabel = isSeparating
              ? stemProgress?.message
                ? `${locale === 'en' ? stemProgress.message : localizeModelStatus(stemProgress.message, t)} (${Math.round(stemProgress.progress)}%)`
                : t('canvas.separatingStems')
              : t('canvas.separateStems');
            return (
              <ActionButton
                onClick={() => setStemsOpenId(current => (current === selectedImage.id ? null : selectedImage.id))}
                title={tooltipLabel}
                ariaLabel={t('canvas.separateStems')}
              >
                {isSeparating ? (
                  <span className="flex w-4 h-4 items-center justify-center" aria-hidden="true">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  </span>
                ) : (
                  <SeparateStemsNodeIcon className="w-4 h-4" aria-hidden="true" />
                )}
              </ActionButton>
            );
          })()}
          {selectedImageIsVideo && (
            <ActionButton
              onClick={() => void captureTimelineFrame(selectedImage.id)}
              disabled={isCapturingFrame}
              title={isCapturingFrame ? t('canvas.capturingFrame') : t('canvas.captureFrame')}
            >
              <SnapshotIcon className="w-4 h-4" />
            </ActionButton>
          )}
          {selectedImageIsVideo && !selectedDraft && (
            <ActionButton
              onClick={() => openTimeline(selectedImage.id)}
              title={t('canvas.videoTimeline.open')}
            >
              <LuScissors className="size-4" aria-hidden="true" />
            </ActionButton>
          )}
          {selectedImageIsSvg && onEditSvg && (
            <ActionButton onClick={() => onEditSvg(selectedImage)} title={t('svgEditor.open')}>
              <LayersIcon className="w-4 h-4" />
            </ActionButton>
          )}
          <ActionButton
            onClick={() => onStartTransform(selectedImage.id)}
            disabled={selectedImageIsAudio}
            title={selectedImageIsAudio ? t('canvas.noAudioTransform') : t('canvas.transformImage')}
          >
            <TransformIcon className="w-4 h-4" />
          </ActionButton>
          <ActionButton
            onClick={() => onStartCrop(selectedImage.id)}
            disabled={selectedImageIsVideo || selectedImageIsAudio}
            title={selectedImageIsVideo || selectedImageIsAudio ? t('canvas.noMediaCrop') : t('canvas.crop')}
          >
            <CropIcon className="w-4 h-4" />
          </ActionButton>
          <ActionButton
            onClick={() => onRerunGeneration(selectedImage.id)}
            disabled={!selectedImageHasGeneration}
            title={selectedImageHasGeneration ? t('canvas.rerun') : t('canvas.noRunData')}
          >
            <RerunIcon className="w-4 h-4" />
          </ActionButton>
          <ActionButton
            onClick={() => onMetadataToPromptBar(selectedImage.id)}
            disabled={!selectedImageHasGeneration || Boolean(metadataTransferBlockReason)}
            title={metadataTransferBlockReason
              ? locale === 'en' ? metadataTransferBlockReason : localizeModelStatus(metadataTransferBlockReason, t)
              : t('canvas.transferMetadata')}
            ariaLabel={t('canvas.transferMetadata')}
          >
            <MetadataToPromptBarIcon className="w-4 h-4 translate-x-px" />
          </ActionButton>
          <ActionButton
            onClick={() => onImagePromptCopy(selectedImage.id)}
            disabled={!selectedImagePrompt}
            title={selectedImagePrompt ? t('canvas.copyPrompt') : t('canvas.noPrompt')}
          >
            <CopyIcon className="w-4 h-4" />
          </ActionButton>
          <ActionButton
            onClick={() => onImageDuplicate(selectedImage.id)}
            disabled={false}
            title={t('canvas.duplicate')}
          >
            <DuplicateIcon className="w-4 h-4" />
          </ActionButton>
          {onOpenInNodes && (
            <ActionButton onClick={() => onOpenInNodes(selectedImage.id)} title={t('canvas.openInNodes')}>
              <NodeViewIcon className="w-4 h-4" />
            </ActionButton>
          )}
          <ActionButton
            onClick={() => onToggleFavorite(selectedImage.id)}
            disabled={false}
            title={selectedImage.isFavorite ? t('canvas.removeFavorite') : t('canvas.addFavorite')}
          >
            <StarIcon className={`w-4 h-4${selectedImage.isFavorite ? ' text-yellow-400' : ''}`} />
          </ActionButton>
        </div>
      )}
      {!isPresentationMode && imageBeingCropped && (
        <div
          className="flex items-center space-x-2"
          style={{
            position: 'absolute',
            left: `${((croppingBounds ? (croppingBounds.minX + croppingBounds.maxX) / 2 : imageBeingCropped.x + imageBeingCropped.width / 2) * scale) + pan.x}px`,
            top: `${((croppingBounds ? croppingBounds.maxY : imageBeingCropped.y + imageBeingCropped.height) * scale) + pan.y + 14}px`,
            transform: 'translateX(-50%)',
            zIndex: 100,
          }}
        >
          <Tooltip label={t('canvas.cancelCrop')} shortcut={KEYBOARD_SHORTCUT_LABELS.cancel}>
            <button
              onClick={onCancelCrop}
              aria-label={t('canvas.cancelCropKeyboard')}
              className="p-2.5 rounded-md transition-colors duration-200 bg-red-600 hover:bg-red-500 text-white shadow-lg"
            >
              <CancelIcon className="w-4 h-4" />
            </button>
          </Tooltip>
          <Tooltip label={t('canvas.confirmCrop')} shortcut={KEYBOARD_SHORTCUT_LABELS.confirm}>
            <button
              onClick={onConfirmCrop}
              aria-label={t('canvas.confirmCropKeyboard')}
              className="p-2.5 rounded-md transition-colors duration-200 bg-green-600 hover:bg-green-500 text-white shadow-lg"
            >
              <ConfirmIcon className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>
      )}
      {!isPresentationMode && imageBeingTransformed && (
        <div
          className="flex items-center space-x-2"
          style={{
            position: 'absolute',
            left: `${((transformingBounds ? (transformingBounds.minX + transformingBounds.maxX) / 2 : imageBeingTransformed.x + imageBeingTransformed.width / 2) * scale) + pan.x}px`,
            top: `${((transformingBounds ? transformingBounds.maxY : imageBeingTransformed.y + imageBeingTransformed.height) * scale) + pan.y + 14}px`,
            transform: 'translateX(-50%)',
            zIndex: 100,
          }}
        >
          <Tooltip label={t('canvas.exitTransform')} shortcut={KEYBOARD_SHORTCUT_LABELS.confirm} detail="Hold Shift for free transform">
            <button
              onClick={onExitTransform}
              aria-label={t('canvas.exitTransformKeyboard')}
              className="p-2.5 rounded-md transition-colors duration-200 bg-orange-500 hover:bg-orange-400 text-white shadow-lg"
            >
              <TransformIcon className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>
      )}
      {!isPresentationMode && !hasCanvasVisualContent && !isDraggingOver && !visibleBoundingBoxes && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-4 sm:px-6">
          <div className="w-full max-w-xl text-center p-6 sm:p-8 bg-black/30 rounded-lg backdrop-blur-sm">
            <h2 className="text-xl sm:text-2xl font-bold text-white">{t('canvas.welcome')}</h2>
            <p className="text-sm sm:text-base text-gray-300 mt-2">{t('canvas.start')}</p>
          </div>
        </div>
      )}
      {!isPresentationMode && isDraggingOver && (
        <div className="absolute inset-0 bg-sky-500/30 border-4 border-dashed border-sky-300 rounded-2xl flex items-center justify-center pointer-events-none z-20 m-4">
          <div className="text-center p-8 bg-black/50 rounded-lg">
            <h2 className="text-3xl font-bold text-white">{t('canvas.dropUpload')}</h2>
            <p className="text-gray-200 mt-2">{t('canvas.releaseImages')}</p>
          </div>
        </div>
      )}
    </div>
      {isTimelineOpen && timelineVideo && (
        <VideoTimeline
          key={`${documentVersion}:${timelineVideo.id}`}
          image={timelineVideo}
          video={timelineVideo.element}
          onCapture={(time, action) => captureTimelineFrame(timelineVideo.id, time, action)}
          frameRoles={videoFrameRoles ?? []}
          onClose={() => setTimelineSession(null)}
          isCapturing={isCapturingFrame}
        />
      )}
      {onSeparateStems && selectedImage && stemsOpenId === selectedImage.id && (selectedImageIsVideo || selectedImageIsAudio) && !isPresentationMode && !cropMode && !transformMode && (
        <StemSeparationPopover
          key={`${documentVersion}:${selectedImage.id}`}
          item={selectedImage}
          isRunning={separatingStemIds?.has(selectedImage.id) ?? false}
          progress={stemProgressByItemId?.get(selectedImage.id)}
          mapModels={mapStemModels}
          scrub={blindTestMapping ? text => blindModelNames(blindTestMapping).scrub(text) : undefined}
          onRun={settings => onSeparateStems(selectedImage.id, settings)}
          onClose={() => setStemsOpenId(null)}
        />
      )}
    </>
  );
};

/* eslint-enable jsx-a11y/no-noninteractive-tabindex */
