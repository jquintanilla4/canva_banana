import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ApiProviderId, CanvasImage, CanvasNote, CanvasVideoPromptBar, FalQueueJob, FluxImageBoundingBox, GenerationInputs, VideoPromptAreaMembership } from '../types';
import { buildVideoPromptAreaMembership } from '../utils/videoPromptAreas';
import { getVideoPromptAreaProfiles, syncVideoPromptAreas } from '../utils/videoPromptAreaEdits';
import { buildEmbeddedVideoRunInputs, describeEmbeddedVideoPromptBar, isEmbeddedVideoPromptBarSubmitBlocked, normalizeEmbeddedPromptBarForModel } from '../utils/embeddedVideoPromptBarView';
import type { NewVideoPromptBarDefaults } from '../utils/videoPromptBarDefaults';
import type { VolcengineAssetMention } from '../services/volcengineSettings';
import type { SeedanceFinalResolution } from '../services/seedanceDraft/draft';
import type { BlindTestMapping } from '../services/blindTestService';
import { blindModelNames, PLAIN_MODEL_NAMES, type ModelNames } from '../services/canvasAgent/modelNames';
import { getModelUiCapabilities } from '../services/modelCapabilities';
import type { AppState, MentionEdit } from './useCanvasHistory';
import { getPromptBarControlSignature, type PromptBarControl, type PromptBarControlOption } from '../components/promptBarControls';
import { englishMessage, renderUiMessage } from '../localization/uiMessage';
import { applyModelPickerChoice, type ModelPickerTarget } from '../services/seedanceVideoPicker';
import type { AgentBoundingBoxes, AgentChrome, AgentChromeState, AgentFiles, AgentDebugLogView, AgentItemPreview, AgentMode, AgentOption, AgentSettingsControl, AgentView, AgentViewOption, AgentViewRequest, CanvasAgentHost, CanvasAgentSnapshot } from '../services/canvasAgent/types';
import type { CanvasViewApi } from '../components/Canvas';
import type { GenerationRunObserver } from './useGeneration';
import { createJobTracker } from '../services/canvasAgent/jobTracker';
import type { FluxBatchResultRow } from '../services/fluxBatchService';
import { createCanvasEditLog } from '../services/canvasAgent/canvasEditLog';
import { createItemThumbnail } from '../services/canvasAgent/thumbnails';
import { applyPositions } from '../services/canvasAgent/arrangeLayout';
import type { UiMessage } from '../localization/uiMessage';
import { localizeModelOption, localizeModelText } from '../localization/modelUiCopy';
import type { Translate } from '../../../localization/index.mjs';
import type { ApprovalDetail } from '../services/canvasAgent/transcriptTypes';
import type { useFalSettings } from './useFalSettings';
import type { useSelectionState } from './useSelectionState';
import { clearDebugLogs, getDebugLogs } from '../services/debugLog';
import { getMediaDurationSeconds, type TranscribeItemResult } from './useItemTranscription';
import { WIZPER_PRICE_PER_COMPUTE_SECOND_USD } from '../services/fal/transcribe';
import { formatDuration } from '../services/audioService';
import { HAPPY_WAN_SUBMIT_LABELS, type HappyWanSettings } from '../services/happyWanConfig';
import { cropCanvasImage, removeImageBackground, resizeCanvasImage } from '../services/imageOperations';
import { EMPTY_CAMERA_SELECTION, type CameraSettingsSelection } from '../utils/cameraSettings';
import type { CanvasDownloadOutcome } from './useCanvasMediaActions';
import type { LastFrameOutcome } from './useSeedanceDraftFinalization';
import { captureVideoFrame, placeFrameBeside } from '../services/videoFrame';
import { downloadCanvasMedia } from '../services/canvasMediaDownloadService';
import { exportTrimmedVideo } from '../services/videoTrimExport';
import type { VideoFrameRole } from '../utils/videoFrameRoles';
import { getVideoScrubTime } from '../components/canvas/render/videoScrub';
import { getClipDuration, getClipElement } from '../services/mediaPosition';
import { isGifImage } from '../services/gifMedia';
import { preservesOriginalImage } from '../services/stillImagePolicy';
import { expandSettingControls, formatSeconds, type SettingControl } from '../services/canvasAgent/settingControls';
import { svgLayerActions } from '../services/canvasAgent/svgLayerActions';
import { createIdentityTokens, describeItemContent, type PathsDigest } from '../services/canvasAgent/runInputsDigest';

const RENDER_WAIT_MS = 150;

type UpdateVideoBar = (barId: string, updater: (bar: CanvasVideoPromptBar) => CanvasVideoPromptBar) => void;

export type AgentVideoBars = {
  canCreateAreas: boolean;
  modelOptions: ReadonlyArray<{ value: string; label: string; disabled?: boolean }>;
  newBarDefaults: () => NewVideoPromptBarDefaults;
  buildControls: (
    bar: CanvasVideoPromptBar,
    membership: VideoPromptAreaMembership | undefined,
    arkAssetMentions: readonly VolcengineAssetMention[],
    updateBar: UpdateVideoBar,
  ) => ReadonlyArray<PromptBarControl>;
  getSubmitError: (bar: CanvasVideoPromptBar, membership: VideoPromptAreaMembership | undefined) => string | null;
  submit: (inputs: GenerationInputs, observer: GenerationRunObserver) => Promise<unknown>;
};

const NO_VIDEO_BARS: AgentVideoBars = {
  canCreateAreas: false,
  modelOptions: [],
  newBarDefaults: () => { throw new Error('Video prompt bars are not available.'); },
  buildControls: () => [],
  getSubmitError: () => null,
  submit: async () => {},
};

type AgentFalSettings = ModelPickerTarget & Pick<ReturnType<typeof useFalSettings>, 'falImageModelId' | 'falVideoModelId' | 'isVideoMode' | 'setFlux3KeyframeTimings'>;
type AgentSelection = Pick<ReturnType<typeof useSelectionState>,
  'selectedImageIds' | 'primaryImageId' | 'referenceImageIds' | 'referenceVideoIds' | 'referenceAudioIds'
  | 'videoLastFrameImageId' | 'elementImageIds' | 'sourceVideoId' | 'sourceAudioId' | 'replaceCanvasSelection'
  | 'setVideoLastFrameImageId' | 'setSeedanceReferenceOrderIds' | 'handleImageSelection' | 'assignVideoFrame' | 'removeVideoFrame'>;

const CROP_COPY_GAP = 32;

export type CanvasAgentHostInput = {
  getCanvasDocument: () => { version: number; images: readonly CanvasImage[]; state: AppState };
  mutateCanvas: (update: (state: AppState) => AppState) => void;
  boundingBoxes?: AgentBoundingBoxes & { update: (update: (regions: readonly FluxImageBoundingBox[]) => readonly FluxImageBoundingBox[], mentions?: MentionEdit) => void };
  undoCanvas: () => void;
  redoCanvas?: () => void;
  canvasBusy?: boolean;
  blindTestMapping?: BlindTestMapping;
  videoBars?: AgentVideoBars;
  runSavedGeneration?: (inputs: GenerationInputs, observer: GenerationRunObserver) => Promise<unknown>;
  getSavedRunFallbacks?: () => unknown;
  chrome?: AgentChrome;
  files?: AgentFiles;
  layerize?: { sourceId: string | undefined; modelIds: readonly string[]; run: (observer: GenerationRunObserver) => Promise<unknown> };
  renderSeedanceDraft?: (id: string, resolution: SeedanceFinalResolution, observer: GenerationRunObserver) => Promise<unknown>;
  retryLastFrame?: (id: string) => Promise<LastFrameOutcome>;
  duplicateImages?: (ids: readonly string[]) => Promise<Array<CanvasImage | null>>;
  downloadItems?: (ids: readonly string[]) => Promise<CanvasDownloadOutcome>;
  openUploadPicker?: () => 'opened' | 'needs_user_click';
  camera?: { available: boolean; selection: CameraSettingsSelection; set: (selection: CameraSettingsSelection) => void };
  notes?: {
    current: readonly CanvasNote[];
    commit: (update: (notes: readonly CanvasNote[]) => CanvasNote[]) => void;
    nextLabel: () => number;
    show: (note: CanvasNote) => void;
  };
  getHistoryNeighbors?: () => { undo?: AppState; redo?: AppState };
  dismissJob: (jobId: string) => void;
  placeBatchImage: (batchId: string, row: FluxBatchResultRow) => Promise<boolean>;
  batchCapabilities: { batches: boolean; pickCsv: boolean };
  runInputs: AgentRunInputs;
  prompt: string;
  setPrompt: (text: string) => void;
  apiProvider: ApiProviderId;
  fal: AgentFalSettings;
  selection: AgentSelection;
  videoFrameRoles?: readonly VideoFrameRole[];
  falJobs: readonly FalQueueJob[];
  selectedModelId: string;
  modelControls: ReadonlyArray<PromptBarControl>;
  getModelOptions: (mode: AgentMode) => ReadonlyArray<PromptBarControlOption>;
  onModeChange: (mode: AgentMode) => void;
  generationReady: boolean;
  generationBlockedReason?: UiMessage | null;
  happyWanAction?: HappyWanSettings['action'];
  openDebugLog: (view: AgentDebugLogView) => void;
  viewApiRef?: { current: CanvasViewApi | null };
  viewOptions?: { values: Record<AgentViewOption, boolean>; set: (option: AgentViewOption, enabled: boolean) => void };
  negativePrompt?: { available: boolean; value: string; set: (text: string) => void };
  soundCaptions: boolean;
  setSoundCaptions: (enabled: boolean) => void;
  transcribeItem: (id: string, options: { language: string | null }) => Promise<TranscribeItemResult>;
  submitPromptBar: (runObserver: GenerationRunObserver) => Promise<void>;
  deleteItems: (ids: readonly string[]) => void;
  ensureSelectionTool: () => void;
  retryJob: (jobId: string, runObserver: GenerationRunObserver) => Promise<boolean>;
  loadItemSettings: (id: string) => boolean;
  t: Translate;
  locale: string;
};

export type AgentRunInputs = {
  promptPrefix: string;
  boundingBoxes: readonly FluxImageBoundingBox[] | undefined;
  negativePrompt: string;
  secondShotPrompt: string;
  referenceOrder: readonly string[];
  edit: { appMode: string; strokes: PathsDigest | null } | null;
};

export const toAgentOption = (option: PromptBarControlOption): AgentOption => ({
  value: option.value,
  label: option.labelKey ? englishMessage(option.labelKey) : option.label,
  ...(option.disabled ? { disabled: true as const } : {}),
});

export const describeSettingsControls = (controls: ReadonlyArray<PromptBarControl>): AgentSettingsControl[] => expandSettingControls(controls)
  .map(({ id, label, value, options, disabled, accepts, itemId, problem }) => ({
    id,
    label: renderUiMessage(label, englishMessage),
    value,
    options: options.map(toAgentOption),
    disabled,
    ...(accepts ? { accepts } : {}),
    ...(itemId ? { itemId } : {}),
    ...(problem ? { problem } : {}),
  }));

export const describeSettingsForDisplay = (controls: ReadonlyArray<PromptBarControl>, t: Translate, locale: string): ApprovalDetail[] => {
  const modelText = (source: string) => (locale === 'en' ? source : localizeModelText(source, t));
  const optionText = (source: string) => (locale === 'en' ? source : localizeModelOption(source, t));
  const describe = (control: SettingControl): ApprovalDetail => {
    const option = control.options.find(candidate => candidate.value === control.value);
    const value = !option ? control.value : option.labelKey ? t(option.labelKey) : optionText(option.label);
    return { key: typeof control.label === 'string' ? modelText(control.label) : renderUiMessage(control.label, t), value };
  };
  const keyframes = controls.flatMap(control => (control.kind === 'keyframes' && !control.disabled && control.entries.length > 0 ? [{
    key: t('flux.timing'),
    value: control.entries.map(entry => optionText(`${formatSeconds(entry.timestampSeconds)}s`)).join(', '),
  }] : []));
  const advanced = controls.filter(control => control.kind === 'volcengine-settings');
  const popovers = controls.filter(control => control.kind === 'settings-popover');
  const standard = controls.filter(control => control.kind !== 'keyframes' && control.kind !== 'volcengine-settings' && control.kind !== 'settings-popover');
  const visible = (control: SettingControl) => !control.disabled;
  const isNonDefaultPopoverField = (control: SettingControl) => (
    visible(control) && control.value.trim() !== (control.defaultValue ?? '')
  );
  return [
    ...expandSettingControls(standard).filter(visible).map(describe),
    ...keyframes,
    ...expandSettingControls(advanced).filter(control => visible(control) && control.value === 'true').map(describe),
    ...expandSettingControls(popovers).filter(isNonDefaultPopoverField).map(describe),
  ];
};

const BLIND_SETTING_ID = /^setting-(\d+)$/;
const BLIND_CHOICE = /^choice-(\d+)$/;

const blindIndex = (pattern: RegExp, text: string) => {
  const match = pattern.exec(text);
  return match ? Number(match[1]) - 1 : -1;
};

const exposeSettingsControls = (names: ModelNames, controls: AgentSettingsControl[]): AgentSettingsControl[] => (!names.hidden ? controls
  : controls.map((control, index) => {
    const choiceIndex = control.options.findIndex(option => option.value === control.value);
    return {
      ...control,
      id: `setting-${index + 1}`,
      label: names.scrub(control.label),
      value: choiceIndex < 0 ? names.scrub(control.value) : `choice-${choiceIndex + 1}`,
      ...(control.accepts ? { accepts: names.scrub(control.accepts) } : {}),
      ...(control.problem ? { problem: names.scrub(control.problem) } : {}),
      options: control.options.map((option, optionIndex) => ({ ...option, value: `choice-${optionIndex + 1}`, label: names.scrub(option.label) })),
    };
  }));

const findSettingControl = (names: ModelNames, controls: ReadonlyArray<PromptBarControl>, agentId: string, idOf: (control: SettingControl) => string) => {
  const settings = expandSettingControls(controls);
  return names.hidden ? settings[blindIndex(BLIND_SETTING_ID, agentId)] : settings.find(control => idOf(control) === agentId);
};

const resolveSettingValue = (names: ModelNames, control: SettingControl, value: string) => {
  const actual = names.hidden && control.options.length > 0 ? control.options[blindIndex(BLIND_CHOICE, value)]?.value : value;
  return actual === undefined ? null : control.parse(actual);
};

const scrubDetails = (names: ModelNames, details: ApprovalDetail[]): ApprovalDetail[] => (
  names.hidden ? details.map(detail => ({ key: names.scrub(detail.key), value: names.scrub(detail.value) })) : details
);

const NO_CHROME_STATE: AgentChromeState = {
  panels: { notes: false, queue: false, backups: false, debug_log: false, manage_keys: false, app_icon: false, jimeng_setup: false },
  availablePanels: [],
  blockingPanels: [],
  presentation: false,
  language: 'en',
  languages: [],
  canSetLanguage: false,
  drawing: { appMode: 'CANVAS', canAnnotate: false, tool: 'PAN', tools: [], brushSize: 20, eraserSize: 20, brushColor: '#ff0000' },
};

const videoBarsOf = (input: Pick<CanvasAgentHostInput, 'videoBars'>) => input.videoBars ?? NO_VIDEO_BARS;

const stripBarPrefix = (bar: CanvasVideoPromptBar, controlId: string) => (
  controlId.startsWith(`${bar.id}-`) ? controlId.slice(bar.id.length + 1) : controlId
);

const videoBarContext = (input: CanvasAgentHostInput, bar: CanvasVideoPromptBar) => {
  const { videoPromptAreas: areas, videoPromptBars: bars, images } = input.getCanvasDocument().state;
  const area = areas.find(candidate => candidate.id === bar.assignedAreaId);
  const withBar = bars.map(candidate => (candidate.id === bar.id ? bar : candidate));
  const membership = area ? buildVideoPromptAreaMembership(area, images, getVideoPromptAreaProfiles(areas, withBar)[area.id]) : undefined;
  return { images, membership };
};

const buildVideoBarControls = (input: CanvasAgentHostInput, bar: CanvasVideoPromptBar, updateBar: UpdateVideoBar) => {
  const { images, membership } = videoBarContext(input, bar);
  const { arkAssetMentions } = describeEmbeddedVideoPromptBar(bar, membership, images);
  return videoBarsOf(input).buildControls(bar, membership, arkAssetMentions, updateBar);
};

const modelNamesOf = ({ blindTestMapping }: Pick<CanvasAgentHostInput, 'blindTestMapping'>): ModelNames => (
  blindTestMapping ? blindModelNames(blindTestMapping) : PLAIN_MODEL_NAMES
);

export const buildCanvasAgentSnapshot = (input: CanvasAgentHostInput): CanvasAgentSnapshot => {
  const { getCanvasDocument, prompt, apiProvider, fal, selection, falJobs } = input;
  const document = getCanvasDocument();
  return {
    documentVersion: document.version,
    items: document.images,
    prompt,
    provider: apiProvider,
    mode: apiProvider === 'fal' && fal.isVideoMode ? 'video' : 'image',
    imageModelId: fal.falImageModelId,
    videoModelId: fal.falVideoModelId,
    selectedModelId: input.selectedModelId,
    settings: exposeSettingsControls(modelNamesOf(input), describeSettingsControls(input.modelControls)),
    selection: {
      selectedIds: [...selection.selectedImageIds],
      primaryId: selection.primaryImageId,
      referenceIds: [...selection.referenceImageIds, ...selection.referenceVideoIds, ...selection.referenceAudioIds],
      tailFrameId: selection.videoLastFrameImageId,
      elementIds: [...selection.elementImageIds],
      sourceVideoId: selection.sourceVideoId,
      sourceAudioId: selection.sourceAudioId,
    },
    jobs: falJobs,
    generation: {
      ready: input.generationReady,
      ...(!input.generationReady && input.generationBlockedReason ? { blockedReason: modelNamesOf(input).scrub(renderUiMessage(input.generationBlockedReason, englishMessage)) } : {}),
      ...(input.happyWanAction ? { happyWanAction: input.happyWanAction } : {}),
    },
  };
};

type IdentityTokens = ReturnType<typeof createIdentityTokens>;

const selectionRoleIds = ({ selection }: CanvasAgentSnapshot) => [
  ...selection.selectedIds, ...selection.referenceIds, ...selection.elementIds,
  selection.primaryId, selection.tailFrameId, selection.sourceVideoId, selection.sourceAudioId,
].filter((id): id is string => Boolean(id));

export const buildRunInputsSignature = (input: CanvasAgentHostInput, tokenOf: IdentityTokens) => {
  const document = input.getCanvasDocument();
  const snapshot = buildCanvasAgentSnapshot(input);
  return JSON.stringify({
    ...input.runInputs,
    documentVersion: document.version,
    items: describeItemContent(document.images, [...selectionRoleIds(snapshot), ...input.runInputs.referenceOrder], tokenOf),
    controls: input.modelControls.map(getPromptBarControlSignature),
  });
};

export const readAgentView = (api: CanvasViewApi | null | undefined): AgentView | null => {
  const view = api?.getView();
  if (!view || view.scale <= 0) return null;
  return {
    scale: view.scale,
    visible: { x: -view.pan.x / view.scale, y: -view.pan.y / view.scale, width: view.width / view.scale, height: view.height / view.scale },
  };
};

const applyViewRequest = (api: CanvasViewApi | null | undefined, request: AgentViewRequest): boolean => {
  if (!api || !api.getView()) return false;
  switch (request.kind) {
    case 'items': return api.zoomToItems(request.ids);
    case 'fit': return api.zoomToFit();
    case 'step':
      api.zoomBy(request.direction);
      return true;
    default:
      api.setScale(request.scale);
      return true;
  }
};

const NO_VIEW_OPTIONS: Record<AgentViewOption, boolean> = { metadataOverlay: false, fileNames: false, trackpadMode: false, zoomBadge: false };

export const describeTranscription = (images: readonly CanvasImage[], id: string, language: string | null, t: Translate): ApprovalDetail[] => {
  const item = images.find(candidate => candidate.id === id);
  const duration = item ? getMediaDurationSeconds(item) : undefined;
  return [
    { key: t('agent.approval.price'), value: t('agent.approval.pricePerComputeSecond', { rate: `$${WIZPER_PRICE_PER_COMPUTE_SECOND_USD}` }) },
    ...(duration === undefined ? [] : [{ key: t('agent.approval.clipLength'), value: formatDuration(duration) }]),
    { key: t('agent.approval.language'), value: language ?? t('agent.approval.languageAuto') },
  ];
};

export const describeRunInputs = ({ runInputs, happyWanAction, t }: CanvasAgentHostInput): ApprovalDetail[] => [
  ...(happyWanAction ? [{ key: t('agent.approval.videoAction'), value: t(HAPPY_WAN_SUBMIT_LABELS[happyWanAction]) }] : []),
  ...(runInputs.negativePrompt ? [{ key: t('agent.approval.negativePrompt'), value: runInputs.negativePrompt }] : []),
  ...(runInputs.secondShotPrompt ? [{ key: t('agent.approval.secondShot'), value: runInputs.secondShotPrompt }] : []),
  ...(runInputs.edit?.strokes?.count ? [{ key: t('agent.approval.annotations'), value: String(runInputs.edit.strokes.count) }] : []),
  ...(runInputs.boundingBoxes?.length ? [{ key: t('boundingBoxes.tool'), value: runInputs.boundingBoxes.map(({ label }) => `@${label}`).join(', ') }] : []),
  ...(runInputs.promptPrefix.trim() ? [{ key: t('agent.approval.camera'), value: runInputs.promptPrefix.trim() }] : []),
];

const stillPreviews = new WeakMap<object, string>();

const getStillPreview = (item: CanvasImage) => {
  const known = stillPreviews.get(item.element);
  if (known) return known;
  const thumbnail = createItemThumbnail(item);
  if (!thumbnail.ok) return undefined;
  const src = `data:${thumbnail.mimeType};base64,${thumbnail.data}`;
  stillPreviews.set(item.element, src);
  return src;
};

export const getItemPreview = (items: readonly CanvasImage[], id: string): AgentItemPreview | null => {
  const item = items.find(candidate => candidate.id === id);
  if (!item) return null;
  const element = item.element as HTMLImageElement | HTMLVideoElement | undefined;
  const src = element?.currentSrc || element?.src || '';
  const isReleasedStill = element instanceof HTMLImageElement && src.startsWith('blob:');
  return { mediaType: item.mediaType, src: (isReleasedStill ? getStillPreview(item) : undefined) ?? src };
};

export const useCanvasAgentHost = (input: CanvasAgentHostInput): CanvasAgentHost => {
  const latest = useRef(input);
  const renderWaiters = useRef<Array<() => void>>([]);
  const [jobTracker] = useState(createJobTracker);
  const [canvasEdits] = useState(() => createCanvasEditLog<AppState>());
  const [tokenOf] = useState(createIdentityTokens);
  const pendingRedo = useRef<{ editId: string; version: number; after: AppState; restored: AppState } | null>(null);
  const expectedHistoryState = useRef<AppState | null>(null);
  useEffect(() => {
    jobTracker.notify();
  }, [input.falJobs, jobTracker]);
  const canvasState = input.getCanvasDocument().state;
  useEffect(() => {
    canvasEdits.notify();
  }, [canvasState, canvasEdits]);
  useLayoutEffect(() => {
    latest.current = input;
  });
  useEffect(() => {
    const waiters = renderWaiters.current;
    renderWaiters.current = [];
    waiters.forEach(resolve => resolve());
  });
  return useMemo<CanvasAgentHost>(() => {
    const findCommittedImage = (id: string) => {
      const image = latest.current.getCanvasDocument().state.images.find(item => item.id === id);
      if (!image) throw new Error('The item is no longer on the canvas.');
      return image;
    };
    const waitForRender = () => new Promise<void>(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      renderWaiters.current.push(finish);
      setTimeout(finish, RENDER_WAIT_MS);
    });
    return {
    getSnapshot: () => {
      const snapshot = buildCanvasAgentSnapshot(latest.current);
      const { exposeId } = modelNamesOf(latest.current);
      return { ...snapshot, imageModelId: exposeId(snapshot.imageModelId), videoModelId: exposeId(snapshot.videoModelId), selectedModelId: exposeId(snapshot.selectedModelId) };
    },
    getModelOptions: mode => {
      const names = modelNamesOf(latest.current);
      return latest.current.getModelOptions(mode).map(toAgentOption).map(option => (
        names.hidden ? { ...option, value: names.exposeId(option.value), label: names.exposeId(option.value) } : option
      ));
    },
    describeModel: (modelId, label) => modelNamesOf(latest.current).describe(modelId, label),
    modelNamesHidden: () => modelNamesOf(latest.current).hidden,
    setPrompt: text => latest.current.setPrompt(text),
    select: ids => {
      if (ids.length > 0) latest.current.ensureSelectionTool();
      const { selection, fal, runInputs } = latest.current;
      const keepsOrder = ids.length === runInputs.referenceOrder.length && ids.every((id, index) => id === runInputs.referenceOrder[index]);
      selection.replaceCanvasSelection(ids);
      if (keepsOrder) return;
      selection.setSeedanceReferenceOrderIds([...ids]);
      fal.setFlux3KeyframeTimings([]);
    },
    setMode: mode => latest.current.onModeChange(mode),
    setModel: modelId => {
      const resolved = modelNamesOf(latest.current).resolveId(modelId);
      if (resolved) applyModelPickerChoice(latest.current.fal, resolved);
    },
    setControl: (controlId, value) => {
      const names = modelNamesOf(latest.current);
      const control = findSettingControl(names, latest.current.modelControls, controlId, candidate => candidate.id);
      const resolved = control ? resolveSettingValue(names, control, value) : null;
      if (!control || control.disabled || resolved === null) return false;
      control.apply(resolved);
      return true;
    },
    runGeneration: observer => latest.current.submitPromptBar(jobTracker.wrap(observer)),
    retryJob: (jobId, observer) => latest.current.retryJob(jobId, jobTracker.wrap(observer)),
    getJob: jobId => latest.current.falJobs.find(job => job.id === jobId),
    isAwaitingPlacement: jobId => jobTracker.isAwaitingPlacement(jobId),
    getPlacedMediaIds: jobId => jobTracker.getPlacedMediaIds(jobId),
    subscribeJobs: listener => jobTracker.subscribe(listener),
    loadItemSettings: id => {
      const item = latest.current.getCanvasDocument().images.find(candidate => candidate.id === id);
      if (!item?.metadata?.generation) return 'no_saved_settings';
      return latest.current.loadItemSettings(id) ? 'loaded' : 'unavailable';
    },
    applyCanvasEdit: async edit => {
      pendingRedo.current = null;
      const before = latest.current.getCanvasDocument().state;
      if (edit.kind === 'move' || edit.kind === 'images') {
        latest.current.mutateCanvas(state => {
          const images = edit.kind === 'move' ? applyPositions(state.images, edit.positions) : edit.update(state.images);
          return { ...state, images, videoPromptAreas: syncVideoPromptAreas(state.videoPromptAreas, state.videoPromptBars, images) };
        });
      } else if (edit.kind === 'videoAreas') {
        latest.current.mutateCanvas(state => {
          const next = edit.update({ areas: state.videoPromptAreas, bars: state.videoPromptBars }, state.images);
          return { ...state, videoPromptAreas: next.areas, videoPromptBars: next.bars };
        });
      } else if (edit.kind === 'notes') {
        const notes = latest.current.notes;
        if (notes) notes.commit(edit.update);
        else latest.current.mutateCanvas(state => ({ ...state, notes: edit.update(state.notes) }));
      } else if (edit.kind === 'clearStrokes') {
        latest.current.mutateCanvas(state => ({ ...state, paths: [] }));
      } else if (edit.kind === 'addStrokes') {
        latest.current.mutateCanvas(state => ({ ...state, paths: [...state.paths, ...edit.paths] }));
      } else if (edit.kind === 'boundingBoxes') {
        latest.current.boundingBoxes?.update(edit.update, edit.mentions);
      } else {
        latest.current.deleteItems(edit.ids);
      }
      await waitForRender();
      const after = latest.current.getCanvasDocument().state;
      return after === before ? null : canvasEdits.record(after);
    },
    canUndoEdit: editId => canvasEdits.stateOf(editId) === latest.current.getCanvasDocument().state,
    undoEdit: (editId, source = 'user') => {
      const document = latest.current.getCanvasDocument();
      const after = canvasEdits.stateOf(editId);
      if (!after || after !== document.state) return false;
      const restored = latest.current.getHistoryNeighbors?.().undo;
      pendingRedo.current = source === 'agent' && restored ? { editId, version: document.version, after, restored } : null;
      expectedHistoryState.current = restored ?? null;
      latest.current.undoCanvas();
      return true;
    },
    redoEdit: () => {
      const record = pendingRedo.current;
      pendingRedo.current = null;
      if (!record) return 'nothing_to_redo';
      const { redoCanvas, getHistoryNeighbors, getCanvasDocument } = latest.current;
      const document = getCanvasDocument();
      if (!redoCanvas || document.version !== record.version || document.state !== record.restored || getHistoryNeighbors?.().redo !== record.after) return 'canvas_changed';
      expectedHistoryState.current = record.after;
      redoCanvas();
      return 'redone';
    },
    historyMoveLanded: () => {
      const expected = expectedHistoryState.current;
      expectedHistoryState.current = null;
      if (expected && latest.current.getCanvasDocument().state === expected) return true;
      pendingRedo.current = null;
      return false;
    },
    forgetRedo: () => { pendingRedo.current = null; },
    isCanvasBusy: () => latest.current.canvasBusy === true,
    prepareDuplicates: async ids => latest.current.duplicateImages?.(ids) ?? ids.map(() => null),
    listSvgLayers: id => svgLayerActions(findCommittedImage, tokenOf, latest.current.t).listSvgLayers(id),
    prepareSvgLayers: (id, revision, edits) => svgLayerActions(findCommittedImage, tokenOf, latest.current.t).prepareSvgLayers(id, revision, edits),
    prepareCrop: async (id, rect) => {
      const image = findCommittedImage(id);
      const cropped = await cropCanvasImage(image, rect);
      if (!isGifImage(image)) return { image: cropped, asCopy: false };
      return { image: { ...cropped, id: crypto.randomUUID(), x: image.x + image.width + CROP_COPY_GAP, y: image.y }, asCopy: true };
    },
    prepareVideoFrame: async (id, position) => {
      const video = findCommittedImage(id);
      if (position === 'current' && video.element instanceof HTMLVideoElement
        && (video.element.seeking || getVideoScrubTime(video.element) !== undefined)) {
        throw new Error('Wait for the video to finish seeking.');
      }
      const { frame, atSeconds } = await captureVideoFrame(video, position);
      return { image: placeFrameBeside(frame, video, latest.current.getCanvasDocument().state.images), atSeconds };
    },
    getVideoFrameRoles: () => latest.current.videoFrameRoles ?? [],
    assignVideoFrame: (role, image, videoId) => {
      const { selection, videoFrameRoles } = latest.current;
      return Boolean(videoFrameRoles?.includes(role) && selection.assignVideoFrame(role, image, videoId) !== null);
    },
    removeVideoFrame: (role, id) => latest.current.selection.removeVideoFrame(role, id),
    downloadFrame: downloadCanvasMedia,
    downloadVideoTrim: async (id, start, end, signal) => {
      const video = findCommittedImage(id);
      const file = await exportTrimmedVideo({ source: video.file, start, end, signal });
      signal.throwIfAborted();
      await downloadCanvasMedia({ ...video, file });
      return file.name;
    },
    retryLastFrame: async id => {
      const outcome = await latest.current.retryLastFrame?.(id) ?? { status: 'nothing_to_retry' as const };
      return outcome.status === 'failed' ? { ...outcome, message: modelNamesOf(latest.current).scrub(outcome.message) } : outcome;
    },
    getPlayback: id => {
      const item = latest.current.getCanvasDocument().state.images.find(candidate => candidate.id === id);
      const media = item && getClipElement(item);
      return item && media ? { playing: item.isPlaying === true, atSeconds: media.currentTime, durationSeconds: getClipDuration(item) ?? null } : null;
    },
    setPlaying: async (id, playing) => latest.current.viewApiRef?.current?.setMediaPlaying(id, playing) ?? false,
    seekMedia: async (id, seconds) => latest.current.viewApiRef?.current?.seekMedia(id, seconds) ?? null,
    getNotes: () => latest.current.notes?.current ?? latest.current.getCanvasDocument().state.notes,
    nextNoteLabel: () => latest.current.notes?.nextLabel() ?? latest.current.getCanvasDocument().state.notes.reduce((max, note) => Math.max(max, note.label ?? 0), 0) + 1,
    showNote: id => {
      const note = latest.current.notes?.current.find(candidate => candidate.id === id);
      if (note) latest.current.notes?.show(note);
    },
    getStrokeCount: () => latest.current.getCanvasDocument().state.paths.length,
    getStrokes: () => latest.current.getCanvasDocument().state.paths,
    modelTakesStrokes: agentModelId => {
      const modelId = modelNamesOf(latest.current).resolveId(agentModelId);
      return modelId !== null && getModelUiCapabilities(modelId).supportsAnnotate;
    },
    getBoundingBoxes: () => {
      const { available, aspectRatio, regions } = latest.current.boundingBoxes ?? { available: false, aspectRatio: '1:1', regions: [] };
      return { available, aspectRatio, regions };
    },
    getCameraSettings: () => {
      const camera = latest.current.camera;
      return { available: camera?.available ?? false, selection: camera?.selection ?? EMPTY_CAMERA_SELECTION, promptPrefix: latest.current.runInputs.promptPrefix };
    },
    setCameraSettings: selection => { latest.current.camera?.set(selection); },
    downloadItems: async ids => latest.current.downloadItems?.(ids) ?? { status: 'busy', downloaded: 0, skipped: [] },
    openUploadPicker: () => latest.current.openUploadPicker?.() ?? 'needs_user_click',
    prepareResize: async (id, width, height) => {
      const image = findCommittedImage(id);
      return preservesOriginalImage(image) ? null : resizeCanvasImage(image, width, height);
    },
    getLastEditId: () => canvasEdits.lastId(),
    subscribeCanvas: listener => canvasEdits.subscribe(listener),
    getVideoAreaState: () => {
      const { videoPromptAreas: areas, videoPromptBars: bars, images } = latest.current.getCanvasDocument().state;
      const profiles = getVideoPromptAreaProfiles(areas, bars);
      const memberships = Object.fromEntries(areas.map(area => [area.id, buildVideoPromptAreaMembership(area, images, profiles[area.id])]));
      return { areas, bars, memberships, canCreate: videoBarsOf(latest.current).canCreateAreas };
    },
    newVideoBarDefaults: () => videoBarsOf(latest.current).newBarDefaults(),
    getVideoBarModelOptions: () => {
      const names = modelNamesOf(latest.current);
      return videoBarsOf(latest.current).modelOptions.filter(option => !option.disabled)
        .map(option => ({ value: names.exposeId(option.value), label: names.hidden ? names.exposeId(option.value) : option.label }));
    },
    setVideoBarModel: (bar, agentModelId) => {
      const pickerId = modelNamesOf(latest.current).resolveId(agentModelId);
      const known = pickerId !== null && videoBarsOf(latest.current).modelOptions.some(option => option.value === pickerId && !option.disabled);
      return known ? normalizeEmbeddedPromptBarForModel(bar, pickerId) : null;
    },
    describeVideoBar: bar => {
      const context = videoBarContext(latest.current, bar);
      const view = describeEmbeddedVideoPromptBar(bar, context.membership, context.images, latest.current.t);
      const names = modelNamesOf(latest.current);
      const optionLabel = videoBarsOf(latest.current).modelOptions.find(option => option.value === view.selectedPickerId)?.label;
      const submitError = videoBarsOf(latest.current).getSubmitError(bar, context.membership);
      const agentControls = describeSettingsControls(buildVideoBarControls(latest.current, bar, () => {})).map(control => ({ ...control, id: stripBarPrefix(bar, control.id) }));
      return {
        model: {
          id: names.exposeId(view.selectedPickerId),
          label: names.hidden ? names.exposeId(view.selectedPickerId) : view.removedEmbeddedModelOption?.label ?? optionLabel ?? view.selectedPickerId,
        },
        controls: exposeSettingsControls(names, agentControls),
        usesNegativePrompt: view.showEmbeddedNegativePrompt,
        usesSecondShotPrompt: view.isKlingV3EmbeddedModel && Boolean(bar.klingV3MultiPromptEnabled),
        submitError: submitError && names.scrub(submitError),
        submitBlocked: isEmbeddedVideoPromptBarSubmitBlocked(bar, context.membership, context.images, submitError),
      };
    },
    setVideoBarSetting: (bar, controlId, value) => {
      let next = bar;
      const controls = buildVideoBarControls(latest.current, bar, (barId, updater) => { if (barId === bar.id) next = updater(next); });
      const names = modelNamesOf(latest.current);
      const control = findSettingControl(names, controls, controlId, candidate => stripBarPrefix(bar, candidate.id));
      if (!control) return 'unknown_control';
      if (control.disabled) return 'control_disabled';
      const resolved = resolveSettingValue(names, control, value);
      if (resolved === null) return 'invalid_value';
      control.apply(resolved);
      return next;
    },
    prepareVideoBarRun: barId => {
      const input = latest.current;
      const { videoPromptAreas: areas, videoPromptBars: bars } = input.getCanvasDocument().state;
      const bar = bars.find(candidate => candidate.id === barId);
      const area = areas.find(candidate => candidate.id === bar?.assignedAreaId);
      if (!bar || !area) return { ok: false, reason: 'no_bar' };
      const { images, membership } = videoBarContext(input, bar);
      const submitError = videoBarsOf(input).getSubmitError(bar, membership);
      const inputs = membership && !isEmbeddedVideoPromptBarSubmitBlocked(bar, membership, images, submitError) ? buildEmbeddedVideoRunInputs(bar, membership) : null;
      if (!membership || !inputs) return { ok: false, reason: 'not_ready', ...(submitError ? { message: modelNamesOf(input).scrub(submitError) } : {}) };
      const controls = buildVideoBarControls(input, bar, () => {});
      const inputIds = area.orderedMediaIds.filter(id => !membership.ignoredMediaIds.includes(id));
      const { x: _x, y: _y, width: _width, height: _height, ...barSettings } = bar;
      const signature = JSON.stringify({
        inputs,
        bar: barSettings,
        area: { members: area.orderedMediaIds, roles: area.mediaRoles ?? {} },
        membership,
        controls: controls.map(getPromptBarControlSignature),
        items: describeItemContent(images, area.orderedMediaIds, tokenOf),
        submitError,
      });
      return { ok: true, inputs, inputIds, details: scrubDetails(modelNamesOf(input), describeSettingsForDisplay(controls, input.t, input.locale)), signature };
    },
    rerunItem: async (id, observer) => {
      const generation = latest.current.getCanvasDocument().state.images.find(item => item.id === id)?.metadata?.generation;
      if (!generation || !latest.current.runSavedGeneration) return;
      await latest.current.runSavedGeneration(generation, jobTracker.wrap(observer));
    },
    getChromeState: () => latest.current.chrome?.state ?? NO_CHROME_STATE,
    setPanelOpen: (panel, open) => {
      const chrome = latest.current.chrome;
      if (!chrome || !chrome.state.availablePanels.includes(panel)) return 'unavailable';
      chrome.setPanelOpen(panel, open);
      return 'ok';
    },
    setPresentationMode: enabled => latest.current.chrome?.setPresentationMode(enabled),
    setLanguage: async language => {
      const chrome = latest.current.chrome;
      if (!chrome?.state.canSetLanguage) return 'unavailable';
      return await chrome.setLanguage(language) ? 'ok' : 'failed';
    },
    setDrawing: change => latest.current.chrome?.setDrawing(change),
    getFileState: () => latest.current.files?.state ?? { fileName: null, savesToFile: false, autosave: false },
    saveSnapshotNow: async () => latest.current.files ? latest.current.files.saveNow() : { status: 'no_target' },
    exportSnapshot: async () => latest.current.files ? latest.current.files.exportSnapshot() : { status: 'failed' },
    setAutosave: enabled => latest.current.files?.setAutosave(enabled),
    listBackups: async () => latest.current.files ? latest.current.files.listBackups() : [],
    saveSafetyBackup: async keepIds => {
      if (!latest.current.files) throw new Error('Backups are unavailable.');
      return latest.current.files.saveSafetyBackup(keepIds);
    },
    replaceCanvas: async (request, beforeReplace, assertUnchanged) => latest.current.files ? latest.current.files.replaceCanvas(request, beforeReplace, assertUnchanged) : { status: 'unavailable' },
    isFileOperationBusy: () => latest.current.files?.isImporting() ?? false,
    isCanvasEmpty: () => latest.current.files?.isCanvasEmpty() ?? false,
    canvasFilePickerNeedsClick: () => latest.current.files?.pickerNeedsClick() ?? false,
    getCanvasStateToken: () => latest.current.files?.getContentToken() ?? latest.current.getCanvasDocument().state,
    getSavedRunFallbackSignature: () => JSON.stringify(latest.current.getSavedRunFallbacks?.() ?? null),
    prepareBackgroundRemoval: async id => {
      const image = findCommittedImage(id);
      const result = await removeImageBackground(image);
      if (!preservesOriginalImage(image)) return { image: result, asCopy: false };
      return { image: { ...result, id: crypto.randomUUID(), x: image.x + image.width + CROP_COPY_GAP, y: image.y }, asCopy: true };
    },
    getLayerizeState: () => {
      const { layerize } = latest.current;
      const { exposeId } = modelNamesOf(latest.current);
      return { sourceId: layerize?.sourceId ?? null, modelIds: (layerize?.modelIds ?? []).map(exposeId) };
    },
    layerize: async observer => {
      await latest.current.layerize?.run(jobTracker.wrap(observer));
    },
    renderSeedanceDraft: async (id, resolution, observer) => {
      await latest.current.renderSeedanceDraft?.(id, resolution, jobTracker.wrap(observer));
    },
    submitVideoBarRun: (inputs, observer) => videoBarsOf(latest.current).submit(inputs, jobTracker.wrap(observer)),
    getVideoPromptAreas: () => latest.current.getCanvasDocument().state.videoPromptAreas.map(({ id, x, y, width, height, orderedMediaIds }) => ({ id, x, y, width, height, memberIds: orderedMediaIds })),
    dismissJobs: jobIds => jobIds.forEach(jobId => latest.current.dismissJob(jobId)),
    getBatchCapabilities: () => latest.current.batchCapabilities,
    placeBatchImage: (batchId, row) => latest.current.placeBatchImage(batchId, row),
    setLastFrame: id => {
      if (id) latest.current.selection.handleImageSelection(id, { lastFrame: true });
      else latest.current.selection.setVideoLastFrameImageId(null);
    },
    removeItems: ids => latest.current.deleteItems(ids),
    getItemPreview: id => getItemPreview(latest.current.getCanvasDocument().images, id),
    getRunInputsSignature: () => buildRunInputsSignature(latest.current, tokenOf),
    getItemsSignature: ids => JSON.stringify({
      documentVersion: latest.current.getCanvasDocument().version,
      items: describeItemContent(latest.current.getCanvasDocument().images, ids, tokenOf),
    }),
    getItemThumbnail: (id, options) => {
      const item = latest.current.getCanvasDocument().images.find(candidate => candidate.id === id);
      return item ? createItemThumbnail(item, latest.current.getCanvasDocument().state.paths, options) : null;
    },
    getSettingsDisplay: () => {
      const { modelControls, t, locale } = latest.current;
      return scrubDetails(modelNamesOf(latest.current), [...describeRunInputs(latest.current), ...describeSettingsForDisplay(modelControls, t, locale)]);
    },
    getDebugLogEntries: getDebugLogs,
    openDebugLog: view => latest.current.openDebugLog(view),
    clearDebugLog: clearDebugLogs,
    getView: () => readAgentView(latest.current.viewApiRef?.current),
    setView: request => applyViewRequest(latest.current.viewApiRef?.current, request),
    getViewOptions: () => ({ ...(latest.current.viewOptions?.values ?? NO_VIEW_OPTIONS) }),
    setViewOption: (option, enabled) => latest.current.viewOptions?.set(option, enabled),
    getNegativePrompt: () => {
      const negative = latest.current.negativePrompt;
      return { available: negative?.available ?? false, value: negative?.value ?? '' };
    },
    setNegativePrompt: text => {
      const negative = latest.current.negativePrompt;
      if (!negative?.available) return false;
      negative.set(text);
      return true;
    },
    getSoundCaptionsEnabled: () => latest.current.soundCaptions,
    setSoundCaptionsEnabled: enabled => latest.current.setSoundCaptions(enabled),
    describeTranscription: (id, language) => describeTranscription(latest.current.getCanvasDocument().images, id, language, latest.current.t),
    transcribeItem: (id, options) => latest.current.transcribeItem(id, options),
    waitForRender,
    };
  }, [canvasEdits, jobTracker, tokenOf]);
};
