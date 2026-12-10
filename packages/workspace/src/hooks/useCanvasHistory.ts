import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { CanvasImage, CanvasNote, CanvasVideoPromptArea, CanvasVideoPromptBar, FluxImageBoundingBox, FluxImageLayoutAnchor, Path } from '../types';
import { addDebugLog } from '../services/debugLog';
import { getVideoObjectUrl } from '../services/mediaService';
import { getAudioObjectUrl } from '../services/audioService';
import { isPromptMentionPrefix, isPromptMentionSuffix, replaceFluxImageBoxMentions, restoreFluxImageBoxMention } from '../services/flux3ImageConfig';
import { DEFAULT_VIDEO_PROMPT_AREA_BORDER_COLOR } from '../utils/canvasColorOptions';
import { extendCanvasImageDraftBaseline, mergeCanvasImageDraft } from '../utils/canvasImageDraftMerge';

export type AppState = {
  images: CanvasImage[];
  paths: Path[];
  notes: CanvasNote[];
  videoPromptAreas: CanvasVideoPromptArea[];
  videoPromptBars: CanvasVideoPromptBar[];
  fluxImageLayout?: { anchor?: FluxImageLayoutAnchor; regions: readonly FluxImageBoundingBox[] };
};
// CommitOverrides let callers provide already-updated slices (e.g., when state is staged elsewhere)
// so the history snapshot captures that exact data instead of the last committed baseline.
export type CommitOverrides = Partial<Pick<AppState, 'images' | 'paths' | 'notes' | 'videoPromptAreas' | 'videoPromptBars'>>;

const DEFAULT_MAX_HISTORY_SIZE = 30;
const getTextSignature = (value: string | undefined): string => JSON.stringify(value ?? ''); // Preserve exact text edits in compact history signatures.

// Compact string signature lets us skip storing identical states while keeping undo/redo fast.
const getStateSignature = (state: AppState): string => {
  const getFileSignature = (file?: File) => (
    file
      ? `${file.name},${file.size},${file.lastModified}`
      : 'nofile'
  );
  const imageSignature = state.images
    .map(img => `${img.id},${img.mediaType},${img.isPlaying ? 1 : 0},${img.isFavorite ? 1 : 0},${img.mediaType === 'audio' ? img.currentPlaybackTime ?? '' : ''},${img.x.toFixed(2)},${img.y.toFixed(2)},${img.width},${img.height},${(img.rotation ?? 0).toFixed(3)},${getFileSignature(img.file)}`)
    .join(';');
  const pathSignature = state.paths.map(p => `${p.points.length},${p.tool}`).join(',');
  const noteSignature = state.notes.map(n => `${n.id},${n.label ?? ''},${n.anchor ? `${n.anchor.x.toFixed(2)},${n.anchor.y.toFixed(2)}` : 'na'},${getTextSignature(n.text)}`).join(';');
  const videoPromptAreaSignature = state.videoPromptAreas
    .map(area => `${area.id},${area.sequence},${area.x.toFixed(2)},${area.y.toFixed(2)},${area.width.toFixed(2)},${area.height.toFixed(2)},${area.borderColor ?? DEFAULT_VIDEO_PROMPT_AREA_BORDER_COLOR},${area.promptBarId ?? ''},${area.orderedMediaIds.join(',')},${JSON.stringify(area.mediaRoles ?? {})}`)
    .join(';');
  const videoPromptBarSignature = state.videoPromptBars
    .map(bar => `${bar.id},${bar.assignedAreaId ?? ''},${bar.modelId ?? ''},${bar.x.toFixed(2)},${bar.y.toFixed(2)},${bar.width.toFixed(2)},${bar.height.toFixed(2)},${getTextSignature(bar.prompt)},${getTextSignature(bar.negativePrompt)},${JSON.stringify(bar.falOptions ?? {})},${getTextSignature(bar.klingV3MultiPrompt)},${bar.klingV3Duration ?? ''},${bar.klingV3GenerateAudio ? 1 : 0},${bar.klingV3CfgScale ?? ''},${bar.klingV3MultiPromptEnabled ? 1 : 0},${bar.klingV3Shot1Duration ?? ''},${bar.klingV3Shot2Duration ?? ''},${bar.seedance2Variant},${bar.seedance2AspectRatio},${bar.seedance2Resolution},${bar.seedance2Duration},${bar.seedance2GenerateAudio ? 1 : 0},${bar.seedance2CameraFixed ? 1 : 0},${bar.seedance2OutputFormat ?? ''},${bar.seedance2VolcengineModel},${bar.seedance2JimengModelVersion ?? ''},${JSON.stringify(bar.seedanceArkSettings ?? {})}`)
    .join(';');
  return `${imageSignature}|${pathSignature}|${noteSignature}|${videoPromptAreaSignature}|${videoPromptBarSignature}|${JSON.stringify(state.fluxImageLayout)}`;
};

type UseCanvasHistoryOptions = {
  maxHistory?: number;
};

type CanvasImageDraft = {
  images: CanvasImage[];
  baseline: CanvasImage[];
  initialIds: Set<string>;
}; // One draft owns the staged slice and both merge checkpoints.

export type MentionEdit = { from: string; to: string } | { remove: readonly string[] };
type PromptEdit = { before: string; after: string; mentions?: MentionEdit };

type CanvasHistoryState = {
  history: AppState[];
  index: number;
  prompt: string;
  promptEdits: (PromptEdit | undefined)[];
};

const stampAddedImages = (prevState: AppState, nextState: AppState): AppState => {
  const previousIds = new Set(prevState.images.map(image => image.id));
  if (nextState.images.every(image => previousIds.has(image.id))) return nextState;
  const addedAt = Date.now();
  return { ...nextState, images: nextState.images.map(image => previousIds.has(image.id) ? image : { ...image, addedAt }) };
};

const appendHistory = (current: CanvasHistoryState, nextState: AppState, prompt: string, maxHistory: number, mentions?: MentionEdit): CanvasHistoryState => {
  const history = current.history.slice(0, current.index + 1);
  const promptEdits = current.promptEdits.slice(0, current.index + 1);
  history.push(nextState);
  promptEdits.push(prompt === current.prompt && !mentions ? undefined : { before: current.prompt, after: prompt, mentions });
  if (history.length > maxHistory) {
    history.shift();
    promptEdits.shift();
  }
  return { history, promptEdits, prompt, index: history.length - 1 };
};

const applyMentionEdit = (prompt: string, edit: MentionEdit): string => 'remove' in edit
  ? edit.remove.reduce((text, label) => replaceFluxImageBoxMentions(text, label, label), prompt)
  : replaceFluxImageBoxMentions(prompt, edit.from, `@${edit.to}`);

const restorePromptEdit = (prompt: string, edit: PromptEdit, direction: 'undo' | 'redo'): string => {
  const expected = direction === 'undo' ? edit.after : edit.before;
  const replacement = direction === 'undo' ? edit.before : edit.after;
  if (prompt === expected) return replacement;
  if (expected && prompt.startsWith(expected) && isPromptMentionSuffix(prompt.slice(expected.length))) {
    return replacement + prompt.slice(expected.length);
  }
  if (expected && prompt.endsWith(expected) && isPromptMentionPrefix(prompt.slice(0, -expected.length))) {
    return prompt.slice(0, -expected.length) + replacement;
  }
  const mentions = edit.mentions;
  if (!mentions) return prompt;
  if ('remove' in mentions) {
    return direction === 'undo' ? mentions.remove.reduce(
      (text, label) => restoreFluxImageBoxMention(text, label, edit.before, edit.after), prompt,
    ) : applyMentionEdit(prompt, mentions);
  }
  const { from, to } = direction === 'undo' ? { from: mentions.to, to: mentions.from } : mentions;
  if (from.toLowerCase() === to.toLowerCase() || replaceFluxImageBoxMentions(replacement, from, '') === replacement) {
    return replaceFluxImageBoxMentions(prompt, from, `@${to}`);
  }
  if (direction === 'undo') return restoreFluxImageBoxMention(prompt, to, edit.before, edit.after, from);
  return prompt;
};

export const useCanvasHistory = (
  initialState: AppState = { images: [], paths: [], notes: [], videoPromptAreas: [], videoPromptBars: [] },
  options: UseCanvasHistoryOptions = {},
) => {
  const maxHistory = options.maxHistory ?? DEFAULT_MAX_HISTORY_SIZE;
  const [historyState, setHistoryState] = useState<CanvasHistoryState>(() => ({
    history: [initialState],
    index: 0,
    prompt: '',
    promptEdits: [undefined],
  }));
  const setPrompt = useCallback<Dispatch<SetStateAction<string>>>(value => {
    setHistoryState(current => ({ ...current, prompt: typeof value === 'function' ? value(current.prompt) : value }));
  }, []);

  const historyStatesRef = useRef(historyState.history);
  useLayoutEffect(() => { historyStatesRef.current = historyState.history; }, [historyState.history]);
  const historyPositionRef = useRef(historyState);
  useLayoutEffect(() => { historyPositionRef.current = historyState; }, [historyState]);
  const getHistoryNeighbors = useCallback((): { undo?: AppState; redo?: AppState } => {
    const { history, index } = historyPositionRef.current;
    return { undo: history[index - 1], redo: history[index + 1] };
  }, []);
  const mountedRef = useRef(false);
  const retainedStates = useRef(new Set<AppState>());
  const prevMediaObjectUrlsRef = useRef<Set<string>>(new Set());

  const [imageDraft, setImageDraftState] = useState<CanvasImageDraft | null>(null);
  const [livePaths, setLivePaths] = useState<Path[] | null>(null);
  const [liveNotes, setLiveNotes] = useState<CanvasNote[] | null>(null);
  const [liveVideoPromptAreas, setLiveVideoPromptAreas] = useState<CanvasVideoPromptArea[] | null>(null);
  const [liveVideoPromptBars, setLiveVideoPromptBars] = useState<CanvasVideoPromptBar[] | null>(null);
  const imageDraftRef = useRef<CanvasImageDraft | null>(null);
  const currentImagesRef = useRef<CanvasImage[]>(initialState.images);
  const currentStateRef = useRef<AppState>(initialState);
  const documentVersion = useRef(0);
  const getCanvasDocument = useCallback(() => ({
    version: documentVersion.current,
    images: currentImagesRef.current,
    state: currentStateRef.current,
  }), []);
  const pendingImageMergeLogRef = useRef<{ baselineIds: Set<string> } | null>(null);

  const currentState = historyState.history[historyState.index];
  const displayedImages = useMemo(() => {
    return imageDraft
      ? mergeCanvasImageDraft(imageDraft.baseline, imageDraft.images, currentState.images)
      : currentState.images;
  }, [currentState.images, imageDraft]);
  const displayedPaths = livePaths ?? currentState.paths;
  const displayedNotes = liveNotes ?? currentState.notes;
  const displayedVideoPromptAreas = liveVideoPromptAreas ?? currentState.videoPromptAreas;
  const displayedVideoPromptBars = liveVideoPromptBars ?? currentState.videoPromptBars;

  useLayoutEffect(() => {
    currentStateRef.current = currentState;
  }, [currentState]);
  useLayoutEffect(() => {
    currentImagesRef.current = currentState.images; // Event handlers only read image state from a committed render.
    const currentDraft = imageDraftRef.current;
    if (!currentDraft) {
      return;
    }
    const baseline = extendCanvasImageDraftBaseline(currentDraft.baseline, currentState.images);
    if (baseline === currentDraft.baseline) {
      return;
    }
    const nextDraft = { ...currentDraft, baseline };
    imageDraftRef.current = nextDraft;
    setImageDraftState(nextDraft); // Render from the same stable baseline used by immediate commits.
  }, [currentState.images]);

  // Use functional updates so callers can mutate canvas slices without worrying about stale closures.
  const setState = useCallback((updater: (prevState: AppState) => AppState, editPrompt?: ((prompt: string) => string) | MentionEdit) => {
    setHistoryState(current => {
      const prevState = current.history[current.index];
      const nextState = updater(prevState);
      const mentions = typeof editPrompt === 'object' ? editPrompt : undefined;
      const prompt = typeof editPrompt === 'function' ? editPrompt(current.prompt)
        : mentions ? applyMentionEdit(current.prompt, mentions) : current.prompt;

      if (getStateSignature(nextState) === getStateSignature(prevState)) {
        return prompt === current.prompt ? current : { ...current, prompt };
      }

      return appendHistory(current, stampAddedImages(prevState, nextState), prompt, maxHistory, mentions);
    });
  }, [maxHistory]);

  const replaceState = useCallback((updater: (prevState: AppState) => AppState) => {
    setHistoryState(current => {
      const prevState = current.history[current.index];
      const nextState = updater(prevState);

      if (getStateSignature(nextState) === getStateSignature(prevState)) {
        return current;
      }

      const newHistory = [...current.history]; // Keep undo depth unchanged.
      newHistory[current.index] = stampAddedImages(prevState, nextState); // Replace current snapshot only.

      return {
        ...current,
        history: newHistory,
      };
    });
  }, []);

  const updateImagesMetadata = useCallback((update: (metadata: CanvasImage['metadata'], image: CanvasImage) => CanvasImage['metadata']) => {
    setHistoryState(current => ({
      ...current,
      history: current.history.map(state => {
        const images = state.images.map(image => {
          const metadata = update(image.metadata, image);
          return metadata === image.metadata ? image : { ...image, metadata };
        });
        return images.some((image, index) => image !== state.images[index]) ? { ...state, images } : state;
      }),
    }));
  }, []);

  const setLiveImages = useCallback<Dispatch<SetStateAction<CanvasImage[] | null>>>((value) => {
    const currentDraft = imageDraftRef.current;
    const nextImages = typeof value === 'function' ? value(currentDraft?.images ?? null) : value;
    if (nextImages === null) {
      imageDraftRef.current = null;
      setImageDraftState(null);
      return;
    }
    const nextDraft: CanvasImageDraft = currentDraft
      ? { ...currentDraft, images: nextImages }
      : {
          images: nextImages,
          baseline: currentImagesRef.current,
          initialIds: new Set(currentImagesRef.current.map(image => image.id)),
        };
    imageDraftRef.current = nextDraft;
    setImageDraftState(nextDraft); // Keep render state aligned with the synchronous event-handler snapshot.
  }, []);

  const clearLiveImages = useCallback(() => {
    imageDraftRef.current = null;
    setImageDraftState(null);
  }, []);

  // Merge any optimistic/live edits into history and clear the staging buffers.
  // Optional overrides are used when a caller already has the next slice handy (e.g., video play toggles)
  // and wants to snapshot that immediately without waiting for live state to sync.
  const commit = useCallback((overrides?: CommitOverrides) => {
    const currentDraft = imageDraftRef.current;
    const stagedImages = overrides?.images ?? currentDraft?.images ?? null;
    const imageBaseline = currentDraft?.baseline
      ?? (overrides?.images ? currentImagesRef.current : null);
    const initialImageIds = currentDraft?.initialIds
      ?? (overrides?.images ? new Set(currentImagesRef.current.map(image => image.id)) : null);
    const hasOverrides = Boolean(overrides && (
      overrides.images
      || overrides.paths
      || overrides.notes
      || overrides.videoPromptAreas
      || overrides.videoPromptBars
    ));
    if (
      !hasOverrides
      && currentDraft === null
      && livePaths === null
      && liveNotes === null
      && liveVideoPromptAreas === null
      && liveVideoPromptBars === null
    ) {
      return;
    }

    setHistoryState(current => {
      const prevState = current.history[current.index];
      const nextState: AppState = {
        ...prevState,
        images: stagedImages && imageBaseline
          ? mergeCanvasImageDraft(imageBaseline, stagedImages, prevState.images)
          : stagedImages ?? prevState.images,
        paths: overrides?.paths ?? livePaths ?? prevState.paths,
        notes: overrides?.notes ?? liveNotes ?? prevState.notes,
        videoPromptAreas: overrides?.videoPromptAreas ?? liveVideoPromptAreas ?? prevState.videoPromptAreas,
        videoPromptBars: overrides?.videoPromptBars ?? liveVideoPromptBars ?? prevState.videoPromptBars,
      };

      if (getStateSignature(nextState) === getStateSignature(prevState)) {
        return current;
      }

      if (stagedImages && imageBaseline && initialImageIds) {
        pendingImageMergeLogRef.current = {
          baselineIds: initialImageIds,
        }; // The post-commit effect reports only additions that arrived during this draft.
      }

      return appendHistory(current, stampAddedImages(prevState, nextState), current.prompt, maxHistory);
    });

    clearLiveImages();
    setLivePaths(null);
    setLiveNotes(null);
    setLiveVideoPromptAreas(null);
    setLiveVideoPromptBars(null);
  }, [clearLiveImages, liveNotes, livePaths, liveVideoPromptAreas, liveVideoPromptBars, maxHistory]);

  const undo = useCallback(() => {
    commit();
    setHistoryState(prev => {
      if (prev.index === 0) {
        return prev;
      }
      const edit = prev.promptEdits[prev.index];
      return { ...prev, index: prev.index - 1, prompt: edit ? restorePromptEdit(prev.prompt, edit, 'undo') : prev.prompt };
    });
  }, [commit]);

  const redo = useCallback(() => {
    commit();
    setHistoryState(prev => {
      if (prev.index >= prev.history.length - 1) {
        return prev;
      }
      const edit = prev.promptEdits[prev.index + 1];
      return { ...prev, index: prev.index + 1, prompt: edit ? restorePromptEdit(prev.prompt, edit, 'redo') : prev.prompt };
    });
  }, [commit]);

  const resetHistory = useCallback((nextState: AppState) => {
    documentVersion.current += 1;
    clearLiveImages();
    setLivePaths(null);
    setLiveNotes(null);
    setLiveVideoPromptAreas(null);
    setLiveVideoPromptBars(null);
    setHistoryState(current => ({ ...current, history: [nextState], index: 0, promptEdits: [undefined] }));
  }, [clearLiveImages]);

  useEffect(() => {
    const pendingMerge = pendingImageMergeLogRef.current;
    if (!pendingMerge) {
      return;
    }
    pendingImageMergeLogRef.current = null;
    const preservedIds = currentState.images
      .filter(image => !pendingMerge.baselineIds.has(image.id))
      .map(image => image.id);
    if (preservedIds.length === 0) {
      return;
    }
    addDebugLog({
      direction: 'info',
      source: 'canvas',
      title: 'Canvas draft merged',
      message: 'Preserved media added while a canvas edit was active.',
      data: { preservedMediaIds: preservedIds, imageCount: currentState.images.length },
    });
  }, [currentState.images]);

  const canUndo = historyState.index > 0;
  const canRedo = historyState.index < historyState.history.length - 1;

  // Revoke owned playback URLs once history and checkpoints no longer reference them.
  useEffect(() => {
    const nextUrls = new Set<string>();
    [...historyState.history, ...retainedStates.current].forEach(state => {
      state.images.forEach(img => {
        const url = img.mediaType === 'video' && img.element instanceof HTMLVideoElement
          ? getVideoObjectUrl(img.element)
          : img.mediaType === 'audio' && img.audioElement instanceof HTMLAudioElement
            ? getAudioObjectUrl(img.audioElement)
            : undefined; // Shared snapshot audio URLs are not owned by the element and have no tracked object URL.
        if (url) {
          nextUrls.add(url);
        }
      });
    });

    const prevUrls = prevMediaObjectUrlsRef.current;
    prevUrls.forEach(url => {
      if (!nextUrls.has(url)) {
        URL.revokeObjectURL(url);
      }
    });
    prevMediaObjectUrlsRef.current = nextUrls;
  }, [historyState.history]);

  // Best-effort cleanup on tab close without breaking StrictMode remounts.
  useEffect(() => {
    mountedRef.current = true;
    const handleBeforeUnload = () => {
      prevMediaObjectUrlsRef.current.forEach(url => {
        URL.revokeObjectURL(url);
      });
      prevMediaObjectUrlsRef.current.clear();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      queueMicrotask(() => { if (!mountedRef.current) handleBeforeUnload(); }); // StrictMode can remount synchronously; real unmounts release playback URLs.
    };
  }, []);

  return {
    prompt: historyState.prompt,
    setPrompt,
    fluxImageLayout: currentState.fluxImageLayout,
    images: currentState.images,
    paths: currentState.paths,
    notes: currentState.notes,
    videoPromptAreas: currentState.videoPromptAreas,
    videoPromptBars: currentState.videoPromptBars,
    displayedImages,
    displayedPaths,
    displayedNotes,
    displayedVideoPromptAreas,
    displayedVideoPromptBars,
    setState,
    setLiveImages,
    setLivePaths,
    setLiveNotes,
    setLiveVideoPromptAreas,
    setLiveVideoPromptBars,
    commit,
    replaceState,
    updateImagesMetadata,
    getCanvasDocument,
    undo,
    redo,
    getHistoryNeighbors,
    canUndo,
    canRedo,
    resetHistory,
    retainedStates,
    historyStatesRef,
  };
};
