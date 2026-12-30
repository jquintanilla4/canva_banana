import { getJimengCanvasVideoModel } from '../../services/jimengCanvasVideoModels';
import { SEEDREAM_55_MODEL_ID, SEEDREAM_55_VOLCENGINE_MODEL_ID } from '../../services/seedream55Config';
import * as falMedia from '../../services/fal/media';
import { GPT_IMAGE_26_MODEL_ID } from '../../services/gptImage26Config';
import * as gptImage26Policy from '../../services/gptImage26RunSettings';
import { beginWorkspaceSession } from '../../services/workspaceSession';
import { KREA_3_MODEL_ID } from '../../services/krea3Config';
import * as mediaService from '../../services/mediaService';
import * as nanoBananaPolicy from '../../services/nanoBananaRunSettings';
import { serializeNanoBananaInput } from '../../services/fal/nanoBanana';
import { NANO_BANANA_21_EDIT_MODEL_ID } from '../../services/nanoBananaConfig';
import { act, renderHook } from '@testing-library/react';
import type { Dispatch, SetStateAction } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FAL_SEEDANCE_2_VIDEO_MODEL_ID, FAL_SEEDANCE_25_VIDEO_MODEL_ID, MINIMAX_H3_VIDEO_MODEL_ID, KLING_V4_VIDEO_MODEL_ID, FLUX_3_VIDEO_MODEL_ID, JIMENG_SEEDANCE_2_VIDEO_MODEL_ID,
  FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
  HEYGEN_V3_LIPSYNC_MODEL_ID,
  IDEOGRAM_46_MODEL_ID,
  GPT_IMAGE_25_MODEL_ID,
  GROK_IMAGINE_IMAGE_MODEL_ID,
  RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID,
  NANO_BANANA_PRO_EDIT_MODEL_ID,
  SEEDANCE_2_VIDEO_MODEL_ID,
  WAN_VISION_ENHANCER_MODEL_ID,
} from '../../services/modelConfig';
import { generateImage as generateGoogleImage, generateImageEdit as generateGoogleImageEdit } from '../../services/geminiService';
import { generateImage as generateFalImage, generateImageEdit as generateFalImageEdit, generateImageToVideo as generateFalImageToVideo, layerizeSeedream55Image, uploadVideoToFal } from '../../services/falService';
import { generateSeedanceVideo } from '../../services/volcengineService';
import { loadMediaFromBlob } from '../../services/mediaService';
import { extractHeygenClipIntent } from '../../services/moonshotIntentService';
import { Tool, type CanvasImage, type FalQueueJob, type Path } from '../../types';
import type { AppState } from '../useCanvasHistory';
import type { UseFalSettingsResult } from '../useFalSettings';
import type { SelectionStateResult } from '../useSelectionState';
import { useGeneration } from '../useGeneration';
import * as ideogramPolicy from '../../services/ideogram46RunSettings';
import { serializeIdeogram46EditInput, serializeIdeogram46TextInput } from '../../services/fal/ideogram46';
import * as gptImage25Policy from '../../services/gptImage25RunSettings';
import { serializeGptImage25Input } from '../../services/fal/gptImage';
import { TOKENHUB_GPT_IMAGE_25_MODEL_ID } from '../../services/tokenHubGptImage25Config';
import * as tokenHubGptImage25Policy from '../../services/tokenHubGptImage25RunSettings';
import { generateTokenHubImage, generateTokenHubImageEdit } from '../../services/tokenHubImageService';
import { TOKENHUB_NANO_BANANA_21_MODEL_ID, TOKENHUB_NANO_BANANA_21_PROVIDER_MODEL } from '../../services/tokenHubNanoBananaConfig';
import { generateTokenHubNanoBanana, generateTokenHubNanoBananaEdit } from '../../services/tokenHubNanoBananaService';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

vi.mock('../../services/tokenHubImageService', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/tokenHubImageService')>(),
  generateTokenHubImage: vi.fn(),
  generateTokenHubImageEdit: vi.fn(),
}));

vi.mock('../../services/tokenHubNanoBananaService', () => ({
  generateTokenHubNanoBanana: vi.fn(),
  generateTokenHubNanoBananaEdit: vi.fn(),
}));

vi.mock('../../services/geminiService', async () => {
  const actual = await vi.importActual<typeof import('../../services/geminiService')>('../../services/geminiService');
  return {
    ...actual,
    generateImage: vi.fn(),
    generateImageEdit: vi.fn(),
  };
});

vi.mock('../../services/volcengineService', async () => {
  const actual = await vi.importActual<typeof import('../../services/volcengineService')>('../../services/volcengineService');
  return {
    ...actual,
    generateSeedanceVideo: vi.fn(),
  };
});

vi.mock('../../services/falService', async () => {
  const actual = await vi.importActual<typeof import('../../services/falService')>('../../services/falService');
  return {
    ...actual,
    generateImage: vi.fn(),
    generateImageEdit: vi.fn(),
    generateImageToVideo: vi.fn(),
    layerizeSeedream55Image: vi.fn(),
    uploadVideoToFal: vi.fn(),
  };
});

vi.mock('../../services/mediaService', async () => {
  const actual = await vi.importActual<typeof import('../../services/mediaService')>('../../services/mediaService');
  const loadMediaFromBlob = vi.fn(actual.loadMediaFromBlob);
  return {
    ...actual,
    loadMediaFromBlob,
    loadVolcengineVideoFromBlob: async (blob: Blob) => ({ element: await loadMediaFromBlob(blob, 'video'), canPlay: true }),
  };
});

vi.mock('../../services/moonshotIntentService', async () => {
  const actual = await vi.importActual<typeof import('../../services/moonshotIntentService')>('../../services/moonshotIntentService');
  return {
    ...actual,
    extractHeygenClipIntent: vi.fn(),
  };
});

const imageConstructor = globalThis.Image;
const uuid = (tail: string) => `00000000-0000-4000-8000-${tail}` as ReturnType<Crypto['randomUUID']>;

const buildCanvasImage = (id: string): CanvasImage & { element: HTMLImageElement } => ({
  id,
  element: new Image() as HTMLImageElement,
  mediaType: 'image',
  x: 0,
  y: 0,
  width: 64,
  height: 48,
  rotation: 0,
  naturalWidth: 64,
  naturalHeight: 48,
  file: new File(['image'], `${id}.png`, { type: 'image/png' }),
  isPlaying: false,
  hasAudio: false,
}); // Minimal still image for generation hook tests.

const buildCanvasMedia = (id: string, mediaType: 'video' | 'audio'): CanvasImage => ({
  id,
  element: document.createElement(mediaType === 'video' ? 'video' : 'img'),
  mediaType,
  x: 0,
  y: 0,
  width: 320,
  height: 180,
  rotation: 0,
  naturalWidth: 320,
  naturalHeight: 180,
  file: new File([mediaType], `${id}.${mediaType === 'video' ? 'mp4' : 'mp3'}`, {
    type: mediaType === 'video' ? 'video/mp4' : 'audio/mpeg',
  }),
  ...(mediaType === 'audio' ? { audioElement: document.createElement('audio') } : {}),
}); // Minimal source media exercises upload-backed video retries.

class TestImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 64;
  naturalHeight = 48;
  width = 64;
  height = 48;
  private currentSrc = '';

  set src(value: string) {
    this.currentSrc = value;
    queueMicrotask(() => this.onload?.());
  }

  get src() {
    return this.currentSrc;
  }
}

const createFalStub = (overrides: Partial<UseFalSettingsResult> = {}): UseFalSettingsResult => ({
  falModelMode: 'image',
  flux3KeyframeTimings: [],
  falImageModelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
  falVideoModelId: SEEDANCE_2_VIDEO_MODEL_ID,
  falImageSizeSelection: 'default',
  falAspectRatioSelection: 'default',
  falResolutionSelection: '1K',
  falNumImages: 1,
  falScaleFactor: 2,
  falNoiseScale: 0.5,
  falCreativity: 0.5,
  falVideoDuration: '5',
  klingVariant: 'standard',
  klingV3Duration: '5',
  klingV3GenerateAudio: false,
  klingV3CfgScale: '0.5',
  klingV3MultiPromptEnabled: false,
  klingV3MultiPrompt: '',
  klingV3Shot1Duration: '5',
  klingV3Shot2Duration: '5',
  klingO3Variant: 'reference',
  klingO3Duration: '5',
  klingO3GenerateAudio: false,
  klingO3KeepAudio: true,
  klingV3ControlKeepSound: false,
  klingV3ControlOrientation: 'video',
  wanTargetResolution: '720p',
  wanCreativity: 0,
  wanAnimateVariant: 'replace',
  wanAnimateSteps: '10',
  wanAnimateResolution: '480p',
  wanAnimateShift: '5.0',
  wanAnimateQuality: 'high',
  wanAnimateUseTurbo: false,
  lipsyncSyncMode: 'cut_off',
  heygenEnableCaption: false,
  heygenEnableDynamicDuration: true,
  heygenDisableMusicTrack: false,
  heygenEnableSpeechEnhancement: false,
  grokImagineVideoDuration: '5',
  grokImagineVideoResolution: '720p',
  grokImagineVideoAspectRatio: '16:9',
  veo31Variant: 'i2v-fflf',
  veo31Duration: '4s',
  veo31Resolution: '720p',
  veo31AspectRatio: 'auto',
  veo31GenerateAudio: false,
  wan27VideoResolution: '720p',
  wan27VideoDuration: '5',
  wan27VideoAspectRatio: '16:9',
  wan27VideoPromptExpansion: false,
  wan27VideoVariant: 'smart',
  wan27VideoAudioSetting: 'auto',
  isWan27VideoModel: false,
  seedance15AspectRatio: '16:9',
  seedance15Resolution: '720p',
  seedance15Duration: '5',
  seedance15CameraFixed: false,
  seedance15Audio: false,
  seedance2Variant: 'smart',
  seedance2JimengModelVersion: 'seedance2.0fast',
  seedance2VolcengineModel: 'standard',
  seedance2AspectRatio: '16:9',
  seedance2Resolution: '720p',
  seedance2Duration: '5',
  seedance2GenerateAudio: false,
  seedance2CameraFixed: false,
  isFalSeedance2VideoModel: false,
  isVolcengineSeedance2VideoModel: false,
  isJimengSeedance2VideoModel: false,
  isSeedance15VideoModel: false,
  flux3ImageAspectRatio: '16:9',
  flux3ImageResolution: '1k',
  isFlux3ImageModel: false,
  recraftImageSize: 'square_hd',
  recraftBackgroundColor: { r: 255, g: 255, b: 255 },
  recraftColors: [],
  setFalImageSizeSelection: vi.fn(),
  setFalAspectRatioSelection: vi.fn(),
  ...overrides,
} as unknown as UseFalSettingsResult);

const createSelectionStub = (overrides: Partial<SelectionStateResult> = {}): SelectionStateResult => ({
  selectedImageIds: ['selected-before-generation'],
  referenceImageIds: [],
  referenceVideoIds: [],
  referenceAudioIds: [],
  seedanceReferenceOrderIds: [],
  elementImageIds: [],
  videoLastFrameImageId: null,
  sourceVideoId: null,
  sourceAudioId: null,
  primaryImageId: null,
  primaryImage: null,
  primarySelectionMediaType: null,
  activePrimaryImage: null,
  hasSingleImageSelected: false,
  setSelectedImageIds: vi.fn(),
  setReferenceImageIds: vi.fn(),
  setReferenceVideoIds: vi.fn(),
  setReferenceAudioIds: vi.fn(),
  setSeedanceReferenceOrderIds: vi.fn(),
  setElementImageIds: vi.fn(),
  setVideoLastFrameImageId: vi.fn(),
  setSourceVideoId: vi.fn(),
  setSourceAudioId: vi.fn(),
  handleImageSelection: vi.fn(),
  replaceCanvasSelection: vi.fn(),
  ...overrides,
});

const createStateHarness = () => {
  let state: AppState = { images: [], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH };
  const setState = vi.fn((updater: (prevState: AppState) => AppState) => {
    state = updater(state);
  });
  return { get state() { return state; }, setState };
};

const expectPlacementCleanupLeftToApp = (
  selection: SelectionStateResult,
  setTool: ReturnType<typeof vi.fn>,
) => {
  expect(selection.setSelectedImageIds).not.toHaveBeenCalled();
  expect(selection.setReferenceImageIds).not.toHaveBeenCalled();
  expect(selection.setReferenceVideoIds).not.toHaveBeenCalled();
  expect(selection.setReferenceAudioIds).not.toHaveBeenCalled();
  expect(selection.setElementImageIds).not.toHaveBeenCalled();
  expect(selection.setVideoLastFrameImageId).not.toHaveBeenCalled();
  expect(setTool).not.toHaveBeenCalledWith(Tool.FREE_SELECTION);
};

describe('useGeneration placement notifications', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'Image', {
      value: TestImage,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'Image', {
      value: imageConstructor,
      configurable: true,
    });
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(['explicit', 'endpoint'] as const)('places Seedream 5.5 stacks in free space on a %s run and retry', async run => {
    const primary = { ...buildCanvasImage('seedream-source'), element: document.createElement('img'), x: 32, y: 45 };
    const occupied = { ...buildCanvasImage('earlier-edit'), x: 116, y: 45 };
    const state = createStateHarness();
    state.setState(prev => ({ ...prev, images: [primary, occupied] }));
    state.setState.mockClear();
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    const baseDataUrl = 'data:image/png;base64,YmFzZQ==';
    const layerDataUrl = 'data:image/png;base64,bGF5ZXI=';
    vi.mocked(layerizeSeedream55Image).mockResolvedValue({
      requestId: 'seedream-layers',
      layers: [
        { dataUrl: baseDataUrl, bounds: null },
        { dataUrl: layerDataUrl, bounds: { x: 6, y: 9, width: 26, height: 15 } },
      ],
    });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: '', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub(),
      selection: createSelectionStub({ primaryImageId: primary.id, selectedImageIds: [primary.id] }),
      images: [primary, occupied], paths: [], videoNegativePrompt: '', setError, setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));

    await act(async () => result.current.handleGenerate({
      kind: run === 'endpoint' ? 'image_edit' : 'layerize', prompt: '', provider: 'fal',
      modelId: run === 'endpoint' ? `${SEEDREAM_55_MODEL_ID}/layerize` : SEEDREAM_55_MODEL_ID,
      modelMode: 'image', primaryImageId: primary.id,
    }));

    expect(layerizeSeedream55Image).toHaveBeenCalledExactlyOnceWith({ image: primary.element, sourceFile: primary.file, prompt: '' }, expect.objectContaining({ jobId: expect.any(String) }));
    expect(setError).toHaveBeenCalledExactlyOnceWith(null);
    expect(state.setState).toHaveBeenCalledOnce();
    expect(state.state.images.slice(2).map(({ x, y, width, height }) => ({ x, y, width, height }))).toEqual([
      { x: 200, y: 45, width: 64, height: 48 },
      { x: 206, y: 54, width: 26, height: 15 },
    ]);
    expect(jobs[0]).toMatchObject({ status: 'COMPLETED', requestId: 'seedream-layers', retryInputs: {
      kind: 'layerize', prompt: '', primaryImageId: primary.id, falOptions: {},
    } });
    expect(state.state.images.slice(2).map(image => image.metadata?.generation)).toEqual([jobs[0]?.retryInputs, jobs[0]?.retryInputs]);
    await act(async () => result.current.handleGenerate(jobs[0].retryInputs, { retryJobId: jobs[0].id }));
    expect(layerizeSeedream55Image).toHaveBeenCalledTimes(2);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].status).toBe('COMPLETED');
    expect(state.state.images.map(image => image.x)).toEqual([32, 116, 200, 206, 284, 290]);
  });

  it.each(['snapshot switch', 'download failure'])('keeps Layerize active after provider completion and handles a %s', async outcome => {
    const primary = { ...buildCanvasImage('seedream-source'), element: document.createElement('img') };
    const setState = vi.fn();
    const onGenerationComplete = vi.fn();
    const onGenerationPlaced = vi.fn();
    let jobs: FalQueueJob[] = [];
    let version = 0;
    let finish = () => {};
    vi.mocked(layerizeSeedream55Image).mockImplementationOnce((_source, options) => {
      options?.onQueueUpdate?.({ status: 'COMPLETED', requestId: 'fal-ready' });
      options?.onPhaseUpdate?.({ phase: 'downloading', requestId: 'fal-ready' });
      return new Promise((resolve, reject) => {
        finish = outcome === 'snapshot switch'
          ? () => resolve({ requestId: 'fal-ready', layers: [{ dataUrl: 'data:image/png;base64,YmFzZQ==', bounds: null }] })
          : () => reject(new Error('layer download failed'));
      });
    });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: '', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub(), selection: createSelectionStub(),
      images: [primary], paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState, getCanvasDocument: () => ({ version }), setToastMessage: vi.fn(), setTool: vi.fn(),
      onGenerationComplete, onGenerationPlaced,
    }));
    const pending = result.current.handleGenerate({
      kind: 'layerize', prompt: '', provider: 'fal', modelId: SEEDREAM_55_MODEL_ID, modelMode: 'image', primaryImageId: primary.id,
    });
    expect(jobs[0]).toMatchObject({ status: 'IN_PROGRESS', phase: 'downloading', requestId: 'fal-ready' });
    if (outcome === 'snapshot switch') version += 1;
    finish();
    await act(async () => pending);
    expect(setState).not.toHaveBeenCalled();
    expect(onGenerationComplete).not.toHaveBeenCalled();
    expect(onGenerationPlaced).not.toHaveBeenCalled();
    if (outcome === 'snapshot switch') expect(jobs).toHaveLength(0);
    else expect(jobs[0]).toMatchObject({ status: 'FAILED', requestId: 'fal-ready', retryInputs: { kind: 'layerize' } });
  });

  it.each([true, false])('keeps a paid picture after the document changed only when the caller asks for it (%s)', async keepsResultAfterDocumentChange => {
    const primary = { ...buildCanvasImage('seedream-source'), element: document.createElement('img') };
    const state = createStateHarness();
    const onPlaced = vi.fn();
    let jobs: FalQueueJob[] = [];
    let version = 0;
    vi.mocked(layerizeSeedream55Image).mockImplementationOnce(async (_source, options) => {
      options?.onQueueUpdate?.({ status: 'COMPLETED', requestId: 'fal-ready' });
      version += 1;
      return { requestId: 'fal-ready', layers: [{ dataUrl: 'data:image/png;base64,YmFzZQ==', bounds: null }] };
    });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: '', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub(), selection: createSelectionStub(),
      images: [primary], paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState: state.setState, getCanvasDocument: () => ({ version }), setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => result.current.handleGenerate({
      kind: 'layerize', prompt: '', provider: 'fal', modelId: SEEDREAM_55_MODEL_ID, modelMode: 'image', primaryImageId: primary.id,
    }, { keepsResultAfterDocumentChange, runObserver: { onPlaced } }));
    expect(state.state.images).toHaveLength(keepsResultAfterDocumentChange ? 1 : 0);
    expect(onPlaced).toHaveBeenCalledTimes(keepsResultAfterDocumentChange ? 1 : 0);
  });

  it.each([false, true])('keeps ordinary Seedream 5.5 Generate on its image path with selected image %s', async selected => {
    const primary = buildCanvasImage('seedream-source');
    const state = createStateHarness();
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    vi.mocked(generateFalImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    vi.mocked(generateFalImageEdit).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Create a poster', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: SEEDREAM_55_MODEL_ID }),
      selection: createSelectionStub({ primaryImageId: selected ? primary.id : null, selectedImageIds: selected ? [primary.id] : [] }),
      images: [primary], paths: [], videoNegativePrompt: '', setError, setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => result.current.handleGenerate());
    expect(layerizeSeedream55Image).not.toHaveBeenCalled();
    expect(selected ? generateFalImageEdit : generateFalImage).toHaveBeenCalledOnce();
    expect(jobs[0].retryInputs?.kind).toBe(selected ? 'image_edit' : 'text_to_image');
    expect(jobs[0].status).toBe('COMPLETED');
  });

  it('reports the queued job, the placed media, and nothing else to a run observer', async () => {
    const state = createStateHarness();
    let jobs: FalQueueJob[] = [];
    vi.mocked(generateFalImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Create a poster', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: SEEDREAM_55_MODEL_ID }),
      selection: createSelectionStub({ primaryImageId: null, selectedImageIds: [] }),
      images: [], paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    const runObserver = { onJobQueued: vi.fn(), onPlaced: vi.fn(), onError: vi.fn() };
    await act(async () => result.current.handleGenerate(undefined, { runObserver }));

    expect(runObserver.onJobQueued).toHaveBeenCalledExactlyOnceWith(jobs[0].id);
    expect(runObserver.onPlaced).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mediaIds: [state.state.images[0].id], mediaType: 'image' }));
    expect(runObserver.onError).not.toHaveBeenCalled();
  });

  it('reports a failed run to the observer and still shows the error', async () => {
    const state = createStateHarness();
    const setError = vi.fn();
    vi.mocked(generateFalImage).mockRejectedValue(new Error('Provider is down'));
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Create a poster', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: SEEDREAM_55_MODEL_ID }),
      selection: createSelectionStub({ primaryImageId: null, selectedImageIds: [] }),
      images: [], paths: [], videoNegativePrompt: '', setError, setIsLoading: vi.fn(),
      setFalJobs: vi.fn(), setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    const runObserver = { onPlaced: vi.fn(), onError: vi.fn() };
    await act(async () => result.current.handleGenerate(undefined, { runObserver }));

    expect(runObserver.onPlaced).not.toHaveBeenCalled();
    expect(runObserver.onError).toHaveBeenCalledOnce();
    expect(setError.mock.calls.map(call => call[0])).toContain(runObserver.onError.mock.calls[0][0]);
  });

  it.each(['text_to_image', 'image_edit', 'layerize'] as const)('runs %s through the Volcengine image backend and saves its model', async operation => {
    const element = document.createElement('img');
    Object.defineProperties(element, { naturalWidth: { value: 768 }, naturalHeight: { value: 512 } });
    const primary = { ...buildCanvasImage('ve-source'), element };
    const reference = { ...buildCanvasImage('ve-reference'), element };
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['image'], { type: 'image/png' })));
    const output = { b64_json: 'aW1hZ2U=', output_format: 'png' };
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({
      requestId: 've-image', data: operation === 'layerize'
        ? [{ ...output, z_index: 2, bounding_box: { absolute: [6, 9, 26, 30] } }, { ...output, z_index: 0 }] : [output],
    }));
    vi.stubGlobal('fetch', fetch);
    const state = createStateHarness();
    state.setState(prev => ({ ...prev, images: [primary, reference] }));
    const onGenerationPlaced = vi.fn();
    let jobs: FalQueueJob[] = [];
    const selected = operation !== 'text_to_image';
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Create a poster', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: SEEDREAM_55_VOLCENGINE_MODEL_ID, falImageSizeSelection: 'auto_1.5K' }),
      selection: createSelectionStub({ primaryImageId: selected ? primary.id : null, selectedImageIds: selected ? [primary.id] : [],
        referenceImageIds: operation === 'image_edit' ? [reference.id] : [] }),
      images: [primary, reference], paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(), onGenerationPlaced,
    }));
    await act(async () => result.current.handleGenerate(operation === 'layerize' ? {
      kind: 'layerize', prompt: '', provider: 'volcengine', modelMode: 'image', modelId: SEEDREAM_55_VOLCENGINE_MODEL_ID, primaryImageId: primary.id,
    } : undefined));
    expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('/api/volcengine/images/generations'), expect.objectContaining({
      headers: expect.objectContaining({ 'X-Canva-Banana-Local-Action': 'volcengine-submit' }),
    }));
    const body = fetch.mock.calls[0]?.[1]?.body;
    if (!(body instanceof FormData)) throw new Error('Expected a multipart image request.');
    expect(body.get('operation')).toBe(operation);
    expect(body.get('prompt')).toBe(operation === 'layerize' ? '' : 'Create a poster');
    expect(body.get('size')).toBe(operation === 'layerize' ? null : '1.5K');
    expect(body.getAll('images')).toHaveLength(operation === 'image_edit' ? 2 : operation === 'layerize' ? 1 : 0);
    const saved = { kind: operation, provider: 'volcengine', modelId: SEEDREAM_55_VOLCENGINE_MODEL_ID, modelMode: 'image' };
    expect(jobs[0]).toMatchObject({ status: 'COMPLETED', requestId: 've-image', retryInputs: saved });
    const placed = state.state.images.slice(2);
    expect(placed).toHaveLength(operation === 'layerize' ? 2 : 1);
    expect(placed[0].metadata?.generation).toMatchObject(saved);
    if (operation === 'layerize') expect(placed[1]).toMatchObject({ x: placed[0].x + 6, y: placed[0].y + 9, width: 20, height: 21 });
    expect(onGenerationPlaced).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ modelId: SEEDREAM_55_VOLCENGINE_MODEL_ID }));
    expect(generateFalImage).not.toHaveBeenCalled();
    expect(generateFalImageEdit).not.toHaveBeenCalled();
    expect(layerizeSeedream55Image).not.toHaveBeenCalled();
  });

  it('places two Volcengine images started from the same canvas without overlap', async () => {
    let submitCount = 0;
    let finishRequests = () => {};
    const deferred = new Promise<void>(resolve => { finishRequests = resolve; });
    vi.stubGlobal('fetch', vi.fn(async () => {
      submitCount += 1;
      await deferred;
      return Response.json({ data: [{ b64_json: 'aW1hZ2U=', output_format: 'png' }] });
    }));
    const state = createStateHarness();
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Create a poster', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: SEEDREAM_55_VOLCENGINE_MODEL_ID, falImageSizeSelection: 'auto_2K' }),
      selection: createSelectionStub(), images: [], paths: [], videoNegativePrompt: '',
      setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(),
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    const first = result.current.handleGenerate();
    const second = result.current.handleGenerate();
    await vi.waitFor(() => expect(submitCount).toBe(2));
    finishRequests();
    await act(async () => { await Promise.all([first, second]); });
    const placements = state.state.images.map(({ x, y }) => [x, y]);
    expect(placements).toEqual([[100, 100], [184, 100]]);
  });

  it.each(['missing', 'video', 'reference'] as const)('rejects explicit Layerize with %s input before creating a job', async input => {
    const primary = { ...buildCanvasImage('seedream-source'), element: document.createElement('img') };
    const setError = vi.fn();
    const setFalJobs = vi.fn();
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: '', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub(), selection: createSelectionStub(),
      images: [{ ...primary, mediaType: input === 'video' ? 'video' : 'image' }], paths: [], videoNegativePrompt: '',
      setError, setIsLoading: vi.fn(), setFalJobs, setState: vi.fn(), setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => result.current.handleGenerate({
      kind: 'layerize', prompt: '', provider: 'fal', modelId: SEEDREAM_55_MODEL_ID, modelMode: 'image',
      primaryImageId: input === 'missing' ? undefined : primary.id,
      ...(input === 'reference' ? { referenceImageIds: ['extra-reference'] } : {}),
    }));
    expect(setError).toHaveBeenLastCalledWith(input === 'reference'
      ? 'Seedream 5.5 Layerize takes one image. Clear the other selections and references.'
      : 'Select a still image to layerize.');
    expect(setFalJobs).not.toHaveBeenCalled();
    expect(layerizeSeedream55Image).not.toHaveBeenCalled();
  });

  it.each((['svg', 'gif'] as const).flatMap(format => (['fal', 'google'] as const).map(apiProvider => ({ format, apiProvider }))))('cancels $apiProvider $format editing before queue, busy state, rasterization or providers', async ({ format, apiProvider }) => {
    const primary = { ...buildCanvasImage('vector'), file: new File(['source'], `vector.${format}`, { type: format === 'gif' ? 'image/gif' : 'image/svg+xml' }) };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const args = { appMode: 'CANVAS' as const, tool: Tool.SELECTION, prompt: 'Edit', promptPrefix: '', apiProvider,
      fal: createFalStub(), selection: createSelectionStub({ primaryImageId: primary.id, selectedImageIds: [primary.id] }), images: [primary],
      paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: vi.fn(), setToastMessage: vi.fn(), setTool: vi.fn() };
    const { result } = renderHook(() => useGeneration(args));
    await act(async () => result.current.handleGenerate());
    expect(confirm).toHaveBeenCalledOnce();
    expect(args.setFalJobs).not.toHaveBeenCalled();
    expect(args.setIsLoading).not.toHaveBeenCalled();
    expect(args.setState).not.toHaveBeenCalled();
    expect(generateFalImageEdit).not.toHaveBeenCalled();
    expect(generateGoogleImageEdit).not.toHaveBeenCalled();
    expect(uploadVideoToFal).not.toHaveBeenCalled();
  });

  it('asks once for primary and exact edit references, excluding sliced-out SVGs and unrelated selection', async () => {
    const primary = buildCanvasImage('primary');
    const svg = { ...buildCanvasImage('reference'), file: new File(['svg'], 'reference.svg', { type: 'image/svg+xml' }) };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const args = { appMode: 'CANVAS' as const, tool: Tool.SELECTION, prompt: 'Edit', promptPrefix: '', apiProvider: 'fal' as const,
      fal: createFalStub({ falImageModelId: GPT_IMAGE_26_MODEL_ID }),
      selection: createSelectionStub({ primaryImageId: primary.id, selectedImageIds: [primary.id], referenceImageIds: [svg.id] }), images: [primary, svg],
      paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: vi.fn(), setToastMessage: vi.fn(), setTool: vi.fn() };
    const { result } = renderHook(() => useGeneration(args));
    await act(async () => result.current.handleGenerate());
    expect(confirm).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('1 SVG image'));
    expect(args.setFalJobs).not.toHaveBeenCalled();
  });

  it.each(['svg', 'gif'] as const)('does not warn about unused %s references in Google edits or stale inputs in saved text-only runs', async format => {
    const primary = buildCanvasImage('primary');
    const svg = { ...buildCanvasImage('unused'), file: new File(['source'], `unused.${format}`, { type: format === 'gif' ? 'image/gif' : 'image/svg+xml' }) };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    vi.mocked(generateGoogleImageEdit).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    vi.mocked(generateGoogleImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    const args = { appMode: 'CANVAS' as const, tool: Tool.SELECTION, prompt: 'Edit', promptPrefix: '', apiProvider: 'google' as const,
      fal: createFalStub(), selection: createSelectionStub({ primaryImageId: primary.id, referenceImageIds: [svg.id], selectedImageIds: [svg.id] }), images: [primary, svg],
      paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: vi.fn(), setToastMessage: vi.fn(), setTool: vi.fn() };
    const { result } = renderHook(() => useGeneration(args));
    await act(async () => result.current.handleGenerate());
    await act(async () => result.current.handleGenerate({ kind: 'text_to_image', provider: 'google', prompt: 'Draw', primaryImageId: svg.id, referenceImageIds: [svg.id] }));
    expect(confirm).not.toHaveBeenCalled();
    expect(generateGoogleImageEdit).toHaveBeenCalledOnce();
    expect(generateGoogleImage).toHaveBeenCalledOnce();
  });

  it('does not warn about a GIF beyond the GPT26 consumed reference slice', async () => {
    const primary = buildCanvasImage('primary');
    const refs = Array.from({ length: 15 }, (_, index) => buildCanvasImage(`ref-${index}`));
    const gif = { ...buildCanvasImage('unused'), file: new File(['GIF89a'], 'unused.gif', { type: 'image/gif' }) };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    vi.mocked(generateFalImageEdit).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    const args = { appMode: 'CANVAS' as const, tool: Tool.SELECTION, prompt: 'Edit', promptPrefix: '', apiProvider: 'fal' as const,
      fal: createFalStub({ falImageModelId: GPT_IMAGE_26_MODEL_ID }), selection: createSelectionStub({ primaryImageId: primary.id, referenceImageIds: [...refs.map(image => image.id), gif.id], selectedImageIds: [gif.id] }), images: [primary, ...refs, gif],
      paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: vi.fn(), setToastMessage: vi.fn(), setTool: vi.fn() };
    const { result } = renderHook(() => useGeneration(args));
    await act(async () => result.current.handleGenerate());
    expect(confirm).not.toHaveBeenCalled();
    expect(vi.mocked(generateFalImageEdit).mock.calls[0]?.[0].referenceImages).toEqual(refs.map(image => image.element));
  });

  it.each(([
    { modelId: FAL_SEEDANCE_2_VIDEO_MODEL_ID, options: { seedance2Variant: 'smart' }, role: 'tail' },
    { modelId: FAL_SEEDANCE_2_VIDEO_MODEL_ID, options: { seedance2Variant: 'reference' }, role: 'reference' },
    { modelId: FAL_SEEDANCE_25_VIDEO_MODEL_ID, options: { seedance25Variant: 'reference' }, role: 'reference' },
    { modelId: MINIMAX_H3_VIDEO_MODEL_ID, options: { miniMaxH3Variant: 'reference' }, role: 'reference' },
    { modelId: KLING_V4_VIDEO_MODEL_ID, options: { klingV4Variant: 'generate' }, role: 'reference' },
    { modelId: FLUX_3_VIDEO_MODEL_ID, options: { flux3Variant: 'keyframes', flux3Duration: '5' }, role: 'reference' },
    { modelId: SEEDANCE_2_VIDEO_MODEL_ID, options: { seedance2Variant: 'smart' }, role: 'tail' },
    { modelId: JIMENG_SEEDANCE_2_VIDEO_MODEL_ID, options: { seedance2Variant: 'reference' }, role: 'reference' },
  ] as const).flatMap(input => (['svg', 'gif'] as const).map(format => ({ ...input, format }))))('cancels actual $format $role for $modelId before any upload or queue', async ({ modelId, options, role, format }) => {
    const primary = buildCanvasImage('primary');
    const svg = { ...buildCanvasImage('vector'), file: new File(['source'], `vector.${format}`, { type: format === 'gif' ? 'image/gif' : 'image/svg+xml' }) };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const args = { appMode: 'CANVAS' as const, tool: Tool.SELECTION, prompt: 'Animate', promptPrefix: '', apiProvider: 'fal' as const,
      resolveJimengCanvasVideoModel: (version: string | undefined) => getJimengCanvasVideoModel(version, [
        { model: 'seedance_2.0_fast', aliases: ['seedance2.0fast'], type: 'video', displayName: 'Fast', modes: [{ name: 'm2v', flags: [] }] },
      ]),
      fal: createFalStub({ falModelMode: 'video', falVideoModelId: modelId }), selection: createSelectionStub({ selectedImageIds: [primary.id] }), images: [primary, svg],
      paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: vi.fn(), setToastMessage: vi.fn(), setTool: vi.fn() };
    const { result } = renderHook(() => useGeneration(args));
    await act(async () => result.current.handleGenerate({ kind: 'video', provider: 'fal', modelId, modelMode: 'video', prompt: 'Animate', primaryImageId: primary.id,
      ...(role === 'tail' ? { videoLastFrameImageId: svg.id } : { referenceImageIds: modelId === FLUX_3_VIDEO_MODEL_ID ? [primary.id, svg.id] : [svg.id] }),
      falOptions: options }));
    expect(args.setError.mock.calls).toEqual([]);
    expect(confirm).toHaveBeenCalledOnce();
    expect(args.setFalJobs).not.toHaveBeenCalled();
    expect(args.setIsLoading).not.toHaveBeenCalled();
    expect(args.setState).not.toHaveBeenCalled();
    expect(generateFalImageToVideo).not.toHaveBeenCalled();
    expect(generateSeedanceVideo).not.toHaveBeenCalled();
    expect(uploadVideoToFal).not.toHaveBeenCalled();
  });

  it.each(['svg', 'gif'] as const)('converts an unrotated %s video File input to real PNG after consent', async format => {
    const primary = { ...buildCanvasImage('vector'), file: new File(['source'], `vector.${format}`, { type: format === 'gif' ? 'image/gif' : 'image/svg+xml' }) };
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['png-bytes'], { type: 'image/png' })));
    vi.mocked(generateSeedanceVideo).mockRejectedValue(new Error('stop after input capture'));
    const args = { appMode: 'CANVAS' as const, tool: Tool.SELECTION, prompt: 'Animate', promptPrefix: '', apiProvider: 'fal' as const,
      fal: createFalStub({ falModelMode: 'video' }), selection: createSelectionStub({ primaryImageId: primary.id }), images: [primary],
      paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: vi.fn(), setToastMessage: vi.fn(), setTool: vi.fn() };
    const { result } = renderHook(() => useGeneration(args));
    await act(async () => result.current.handleGenerate());
    const input = vi.mocked(generateSeedanceVideo).mock.calls[0]?.[1].primaryImageFile;
    expect(input?.type).toBe('image/png');
    expect(input?.name.endsWith('.png')).toBe(true);
    expect(primary.file.type).toBe(format === 'gif' ? 'image/gif' : 'image/svg+xml');
  });
  it.each([
    { flux3ImageAspectRatio: '3:4' as const },
    { flux3ImageResolution: '4k' as const },
  ])('uses changed live Flux dimensions after rerender: %o', async dimensions => {
    const fal = createFalStub({ falImageModelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID });
    const stateHarness = createStateHarness();
    const args = {
      appMode: 'CANVAS' as const, tool: Tool.SELECTION, prompt: 'A poster', promptPrefix: '', apiProvider: 'fal' as const,
      selection: createSelectionStub(), images: [], paths: [], videoNegativePrompt: '', setError: vi.fn(),
      setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    };
    vi.mocked(generateFalImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    const { result, rerender } = renderHook(
      ({ settings }) => useGeneration({ ...args, fal: settings }),
      { initialProps: { settings: fal } },
    );

    rerender({ settings: { ...fal, ...dimensions } });
    await act(async () => { await result.current.handleGenerate(); });

    expect(vi.mocked(generateFalImage).mock.calls[0]?.[1]?.flux3ImageRunSettings).toMatchObject({
      ...('flux3ImageAspectRatio' in dimensions ? { aspectRatio: dimensions.flux3ImageAspectRatio } : {}),
      ...('flux3ImageResolution' in dimensions ? { resolution: dimensions.flux3ImageResolution } : {}),
    });
    expect(stateHarness.state.images[0]?.metadata?.generation?.falOptions).toMatchObject(dimensions);
  });

  it('uses current layout regions after rerender and restores saved regions for retries', async () => {
    const savedBox = { label: 'fox', description: 'A red fox', box: { xMin: 0, yMin: 0, xMax: 0.5, yMax: 1 } };
    const liveBox = { ...savedBox, label: 'tree', description: 'A green tree' };
    const fal = createFalStub({ falImageModelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID });
    const stateHarness = createStateHarness();
    const args = { appMode: 'CANVAS' as const, tool: Tool.BOUNDING_BOXES, prompt: '@tree beside @Image1', apiProvider: 'fal' as const,
      fal, selection: createSelectionStub(), images: [], paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(),
      setFalJobs: vi.fn(), setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn() };
    vi.mocked(generateFalImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    const { result, rerender } = renderHook(({ boxes }) => useGeneration({ ...args, fluxImageBoundingBoxes: boxes }), { initialProps: { boxes: [savedBox] } });
    rerender({ boxes: [liveBox] });
    await act(async () => result.current.handleGenerate());
    expect(vi.mocked(generateFalImage).mock.calls[0]?.[1]?.flux3ImageRunSettings?.boundingBoxes).toEqual([liveBox]);
    expect(stateHarness.state.images[0]?.metadata?.generation?.falOptions?.fluxImageBoundingBoxes).toEqual([liveBox]);
    await act(async () => result.current.handleGenerate({ kind: 'text_to_image', provider: 'fal', prompt: '@fox', modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID,
      falOptions: { fluxImageBoundingBoxes: [savedBox] } }));
    expect(vi.mocked(generateFalImage).mock.calls[1]?.[0]).toBe('@fox');
    expect(vi.mocked(generateFalImage).mock.calls[1]?.[1]?.flux3ImageRunSettings?.boundingBoxes).toEqual([savedBox]);
  });

  it.each((['text_to_image', 'image_edit'] as const).flatMap(kind =>
    (['repeated', 'concurrent'] as const).map(timing => ({ kind, timing })),
  ))('places $timing FLUX $kind layout results beside the same guide without overlap', async ({ kind, timing }) => {
    const primary = buildCanvasImage('flux-source');
    const elsewhere = { ...buildCanvasImage('elsewhere'), x: 3000, y: 700 };
    const state = createStateHarness();
    state.setState(prev => ({ ...prev, images: [primary, elsewhere] }));
    const box = { label: 'fox', description: 'A red fox', box: { xMin: 0, yMin: 0, xMax: 0.5, yMax: 1 } };
    const output = { imageBase64: 'Zm9v', imagesBase64: ['Zm9v', 'YmFy'], text: '' };
    vi.mocked(generateFalImage).mockResolvedValue(output);
    vi.mocked(generateFalImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.BOUNDING_BOXES, prompt: '@fox in a forest', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID }), fluxImageBoundingBoxes: [box],
      selection: createSelectionStub(kind === 'image_edit' ? {
        primaryImageId: primary.id, selectedImageIds: [primary.id],
      } : {}), images: [primary, elsewhere], paths: [], videoNegativePrompt: '', setError: vi.fn(),
      setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    const options = { fluxImageLayoutFrame: { x: 32, y: 45, width: 128, height: 96 } };
    await act(async () => {
      if (timing === 'concurrent') {
        await Promise.all([result.current.handleGenerate(undefined, options), result.current.handleGenerate(undefined, options)]);
      } else {
        await result.current.handleGenerate(undefined, options);
        await result.current.handleGenerate(undefined, options);
      }
    });
    expect(state.state.images.slice(2).map(({ x, y }) => [x, y])).toEqual([[180, 45], [264, 45], [348, 45], [432, 45]]);
    const request = kind === 'text_to_image' ? vi.mocked(generateFalImage).mock.calls[0]?.[1] : vi.mocked(generateFalImageEdit).mock.calls[0]?.[1];
    expect(request?.flux3ImageRunSettings).toMatchObject({ kind, boundingBoxes: [box] });
    expect(kind === 'text_to_image' ? generateFalImageEdit : generateFalImage).not.toHaveBeenCalled();
  });

  it.each(['same document', 'replaced before retry', 'replaced during retry'])('scopes FLUX retry placement to its original document (%s)', async scenario => {
    const state = createStateHarness();
    const existing = { ...buildCanvasImage('elsewhere'), x: 3000, y: 700 };
    state.setState(previous => ({ ...previous, images: [existing] }));
    let jobs: FalQueueJob[] = [];
    let documentVersion = 1;
    const setFalJobs: Dispatch<SetStateAction<FalQueueJob[]>> = update => {
      jobs = typeof update === 'function' ? update(jobs) : update;
    };
    const box = { label: 'fox', description: 'A red fox', box: { xMin: 0, yMin: 0, xMax: 0.5, yMax: 1 } };
    vi.mocked(generateFalImage)
      .mockRejectedValueOnce(new Error('Provider request failed'))
      .mockImplementationOnce(async () => {
        if (scenario === 'replaced during retry') documentVersion += 1;
        return { imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' };
      });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.BOUNDING_BOXES, prompt: '@fox in a forest', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID }), fluxImageBoundingBoxes: [box],
      selection: createSelectionStub(), images: [existing], paths: [], videoNegativePrompt: '',
      setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs, setState: state.setState,
      getCanvasDocument: () => ({ version: documentVersion }), setToastMessage: vi.fn(), setTool: vi.fn(),
    }));

    await act(async () => result.current.handleGenerate(undefined, { fluxImageLayoutFrame: { x: 32, y: 45, width: 128, height: 96 } }));
    const job = jobs[0];
    expect(job?.status).toBe('FAILED');
    if (scenario === 'replaced before retry') documentVersion += 1;
    await act(async () => result.current.handleGenerate(job.retryInputs, { retryJobId: job.id }));

    expect(state.state.images[1]).toMatchObject(scenario === 'same document' ? { x: 180, y: 45 } : { x: 3084, y: 700 });
    expect(vi.mocked(generateFalImage).mock.lastCall?.[1]?.flux3ImageRunSettings?.boundingBoxes).toEqual([box]);
  });

  it.each(['missing guide', 'empty layout', 'other model'] as const)('keeps canvas-tail placement with %s', async scenario => {
    const elsewhere = { ...buildCanvasImage('elsewhere'), x: 3000, y: 700 };
    const state = createStateHarness();
    state.setState(prev => ({ ...prev, images: [elsewhere] }));
    const box = { label: 'fox', description: 'A red fox', box: { xMin: 0, yMin: 0, xMax: 0.5, yMax: 1 } };
    vi.mocked(generateFalImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '' });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.BOUNDING_BOXES, prompt: 'A forest', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: scenario === 'other model' ? KREA_3_MODEL_ID : FLUX_3_TEXT_TO_IMAGE_MODEL_ID }),
      fluxImageBoundingBoxes: scenario === 'empty layout' ? [] : [box], selection: createSelectionStub(),
      images: [elsewhere], paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(),
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => result.current.handleGenerate(undefined, scenario === 'missing guide' ? {} : {
      fluxImageLayoutFrame: { x: 32, y: 45, width: 128, height: 96 },
    }));
    expect(state.state.images[1]).toMatchObject({ x: 3084, y: 700 });
    expect(generateFalImage).toHaveBeenCalledOnce();
    expect(generateFalImageEdit).not.toHaveBeenCalled();
  });

  it.each(['text_to_image', 'image_edit'] as const)('places successful TokenHub Nano Banana %s JPEGs and retries only missing images', async kind => {
    const nano = await vi.importActual<typeof import('../../services/tokenHubNanoBananaService')>('../../services/tokenHubNanoBananaService');
    const isEdit = kind === 'image_edit';
    const primary = buildCanvasImage('nano-edit-source');
    const sourceUrl = 'data:image/png;base64,c291cmNl';
    if (isEdit) {
      vi.mocked(generateTokenHubNanoBananaEdit).mockImplementationOnce(nano.generateTokenHubNanoBananaEdit)
        .mockImplementationOnce(nano.generateTokenHubNanoBananaEdit);
      vi.spyOn(falMedia, 'imageToCanvas').mockReturnValue(Object.assign(document.createElement('canvas'), {
        toDataURL: () => sourceUrl,
      }));
    } else {
      vi.mocked(generateTokenHubNanoBanana).mockImplementationOnce(nano.generateTokenHubNanoBanana)
        .mockImplementationOnce(nano.generateTokenHubNanoBanana);
    }
    const jpegResult = () => Response.json({ data: [{ b64_json: '/9j/2Q==' }] });
    const fetchImages = vi.fn<typeof fetch>().mockResolvedValueOnce(jpegResult());
    if (!isEdit) fetchImages.mockResolvedValueOnce(Response.json({ detail: 'TokenHub is busy' }, { status: 429 }));
    fetchImages.mockResolvedValueOnce(jpegResult());
    vi.stubGlobal('fetch', fetchImages);
    const stateHarness = createStateHarness();
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    const setFalJobs = (value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    };
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A poster', apiProvider: 'fal',
      fal: createFalStub({
        falImageModelId: TOKENHUB_NANO_BANANA_21_MODEL_ID, falAspectRatioSelection: '8:1', falResolutionSelection: '4K',
        tokenHubNanoBananaThinkingLevel: 'high', falNumImages: 2,
      }), selection: createSelectionStub(isEdit ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id],
      } : {}),
      images: isEdit ? [primary] : [], paths: [], videoNegativePrompt: '', setError, setIsLoading: vi.fn(),
      setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));

    await act(async () => result.current.handleGenerate());

    const firstRequestCount = isEdit ? 1 : 2;
    expect(fetchImages).toHaveBeenCalledTimes(firstRequestCount);
    expect(jobs[0]).toMatchObject({ status: 'FAILED', retryInputs: { kind, falOptions: { numImages: 1 } } });
    expect(setError).toHaveBeenLastCalledWith(expect.stringContaining('Generated 1 of 2 images'));
    expect(stateHarness.state.images).toHaveLength(1);
    expect(stateHarness.state.images[0]?.metadata?.generation?.falOptions?.numImages).toBe(2);
    const job = jobs[0];
    if (!job?.retryInputs) throw new Error('Missing Nano Banana retry inputs');
    await act(async () => result.current.handleGenerate(job.retryInputs, { retryJobId: job.id }));

    expect(fetchImages).toHaveBeenCalledTimes(firstRequestCount + 1);
    for (const [index, [url, request]] of fetchImages.mock.calls.entries()) {
      if (typeof request?.body !== 'string') throw new Error('Missing Nano Banana generation JSON');
      expect(url).toMatch(isEdit ? /\/api\/tokenhub\/images\/edits$/ : /\/api\/tokenhub\/images\/generations$/);
      expect(JSON.parse(request.body)).toMatchObject({
        n: isEdit && index === 0 ? 2 : 1, aspect_ratio: '8:1', resolution: '4K', thinking_level: 'high',
        ...(isEdit ? { images: [sourceUrl] } : {}),
      });
    }
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: job.id, status: 'COMPLETED' });
    expect(setError).toHaveBeenLastCalledWith(null);
    expect(stateHarness.state.images).toHaveLength(2);
    expect(stateHarness.state.images[0]?.file).toMatchObject({ name: 'generated.jpeg', type: 'image/jpeg', size: 4 });
  });

  it.each((['text_to_image', 'image_edit'] as const).flatMap(kind =>
    (['live', 'legacy'] as const).map(source => ({ kind, source })),
  ))('keeps Grok $kind $source requests, retries, and saved outputs consistent without leaking live controls', async ({ kind, source }) => {
    const primary = buildCanvasImage('grok-source');
    const reference = buildCanvasImage('grok-ref');
    const stateHarness = createStateHarness();
    const fal = createFalStub({
      falImageModelId: GROK_IMAGINE_IMAGE_MODEL_ID, grokImageAspectRatio: '5:2', grokImageResolution: '1.5k',
      grokImageQuality: 'low', grokImageOutputFormat: 'webp', grokImagePassthrough: true,
      grokImageEnableSafetyChecker: false, falNumImages: 10,
    });
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    });
    const output = { imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], imageDataUrls: ['data:image/jpeg;base64,Zm9v'], text: '', requestId: 'grok-complete' };
    vi.mocked(generateFalImage).mockResolvedValue(output);
    vi.mocked(generateFalImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A poster', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(kind === 'image_edit' ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id], referenceImageIds: [reference.id],
      } : {}), images: [primary, reference], paths: [], videoNegativePrompt: '',
      setError, setIsLoading: vi.fn(), setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => { await result.current.handleGenerate(source === 'live' ? undefined : {
      kind, prompt: 'A saved poster', provider: 'fal', modelId: 'xai/grok-imagine-image', modelMode: 'image',
      primaryImageId: kind === 'image_edit' ? primary.id : undefined,
    }); });
    expect(setError).toHaveBeenLastCalledWith(null);
    const request = kind === 'text_to_image' ? vi.mocked(generateFalImage).mock.calls[0]?.[1] : vi.mocked(generateFalImageEdit).mock.calls[0]?.[1];
    expect(request?.grokImageRunSettings).toMatchObject(source === 'live'
      ? { kind, aspectRatio: '5:2', resolution: '1.5k', quality: 'low', outputFormat: 'webp', imagePassthrough: true, enableSafetyChecker: false, numImages: 10 }
      : { kind, aspectRatio: kind === 'image_edit' ? 'auto' : '1:1', resolution: '1k', quality: 'medium', outputFormat: 'png', imagePassthrough: false, enableSafetyChecker: true, numImages: 1 });
    const saved = stateHarness.state.images[0]?.metadata?.generation;
    expect(saved?.falOptions).toEqual(jobs[0]?.retryInputs?.falOptions);
    expect(saved?.falOptions).toMatchObject(source === 'live'
      ? { grokImageAspectRatio: '5:2', grokImageResolution: '1.5k', grokImageQuality: 'low', grokImageOutputFormat: 'webp', grokImagePassthrough: true, grokImageEnableSafetyChecker: false, numImages: 10 }
      : { grokImageAspectRatio: kind === 'image_edit' ? 'auto' : '1:1', grokImageResolution: '1k', grokImageQuality: 'medium', grokImageOutputFormat: 'png', grokImagePassthrough: false, grokImageEnableSafetyChecker: true, numImages: 1 });
    expect(stateHarness.state.images[0]?.file).toMatchObject({ name: 'generated.jpeg', type: 'image/jpeg', size: 3 });
    if (kind === 'image_edit' && source === 'live') {
      expect(vi.mocked(generateFalImageEdit).mock.calls[0]?.[0].referenceImages).toEqual([reference.element]);
      expect(saved?.referenceImageIds).toEqual([reference.id]);
    }
    expect(jobs[0]?.status).toBe('COMPLETED');
  });

  it('uses saved Recraft settings even when live size and colors differ', async () => {
    const stateHarness = createStateHarness();
    const fal = createFalStub({ falImageModelId: GROK_IMAGINE_IMAGE_MODEL_ID, recraftImageSize: 'square', recraftColors: [{ r: 1, g: 2, b: 3 }] });
    vi.mocked(generateFalImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '', requestId: 'recraft' });
    const setError = vi.fn();
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A poster', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(), images: [], paths: [], videoNegativePrompt: '', setError,
      setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => { await result.current.handleGenerate({
      kind: 'text_to_image', prompt: 'A saved poster', provider: 'fal', modelId: RECRAFT_V4_PRO_TEXT_TO_IMAGE_MODEL_ID,
      falOptions: { recraftImageSize: 'landscape_16_9', recraftBackgroundColor: { r: 9, g: 70, b: 199 } },
    }); });
    expect(setError).toHaveBeenLastCalledWith(null);
    expect(vi.mocked(generateFalImage).mock.calls[0]?.[1]?.recraftRunSettings).toMatchObject({ imageSize: 'landscape_16_9', backgroundColor: { r: 9, g: 70, b: 199 }, colors: [] });
    expect(stateHarness.state.images[0]?.metadata?.generation?.falOptions).toMatchObject({ recraftImageSize: 'landscape_16_9', recraftBackgroundColor: { r: 9, g: 70, b: 199 }, recraftColors: [] });
  });

  it.each(['text_to_image', 'image_edit'] as const)('uses one resolved Ideogram object for $kind requests, retries, and completed metadata', async kind => {
    const primary = buildCanvasImage('ideogram-source');
    const stateHarness = createStateHarness();
    const fal = createFalStub({
      falImageModelId: IDEOGRAM_46_MODEL_ID, ideogram46Quality: 'very_low', ideogram46EditPrecision: 'high',
      ideogram46Background: 'transparent', ideogram46PromptExpansion: false,
      falImageSizeSelection: '2560x1440', falNumImages: 3,
    });
    const resolver = vi.spyOn(ideogramPolicy, 'resolveIdeogram46RunSettings');
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    });
    const output = { imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '', requestId: 'ideogram-complete' };
    vi.mocked(generateFalImage).mockResolvedValue(output);
    vi.mocked(generateFalImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A sign', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(kind === 'image_edit' ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id],
      } : {}), images: [primary], paths: [], videoNegativePrompt: '',
      setError, setIsLoading: vi.fn(), setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => { await result.current.handleGenerate(); });
    expect(setError).toHaveBeenLastCalledWith(null);
    expect(resolver).toHaveBeenCalledTimes(1);
    const resolved = kind === 'text_to_image'
      ? vi.mocked(generateFalImage).mock.calls[0]?.[1]?.ideogram46RunSettings
      : vi.mocked(generateFalImageEdit).mock.calls[0]?.[1]?.ideogram46RunSettings;
    expect(resolved).toBe(resolver.mock.results[0]?.value);
    expect(resolved).toMatchObject({ kind, quality: 'very_low', numImages: 3 });
    const expected = ideogramPolicy.serializeIdeogram46GenerationOptions(resolved!);
    const retryOptions = jobs[0]?.retryInputs?.falOptions;
    const metadata = stateHarness.state.images[0]?.metadata?.generation?.falOptions;
    expect(metadata).toEqual(retryOptions);
    expect(metadata).toMatchObject(expected);
    const wire = resolved!.kind === 'text_to_image' ? serializeIdeogram46TextInput(resolved!) : serializeIdeogram46EditInput(resolved!);
    expect(wire).toMatchObject({
      quality: expected.ideogram46Quality, num_images: expected.numImages,
      image_size: kind === 'image_edit' ? 'auto' : { width: 2560, height: 1440 },
    });
    expect(jobs[0]?.status).toBe('COMPLETED');
  });

  it.each((['text_to_image', 'image_edit'] as const).flatMap(kind =>
    (['live', 'saved'] as const).map(source => ({ kind, source })),
  ))('keeps Krea 3 $kind $source request, retry and completed settings consistent', async ({ kind, source }) => {
    const primary = buildCanvasImage('krea-source');
    const reference = buildCanvasImage('krea-reference');
    const stateHarness = createStateHarness();
    const fal = createFalStub({ falImageModelId: KREA_3_MODEL_ID, krea3Variant: 'jam', krea3ReasoningLevel: 'high', falImageSizeSelection: 'portrait_16_9', falNumImages: 1 });
    let jobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    });
    const output = { imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '', requestId: 'krea-complete' };
    vi.mocked(generateFalImage).mockResolvedValue(output);
    vi.mocked(generateFalImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A fox', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(kind === 'image_edit' && source === 'live' ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id], referenceImageIds: [reference.id],
      } : {}), images: [primary, reference], paths: [], videoNegativePrompt: '',
      setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => { await result.current.handleGenerate(source === 'live' ? undefined : {
      kind, prompt: 'Saved fox', provider: 'fal', modelMode: 'image', modelId: `krea/v3/${kind === 'image_edit' ? 'edit' : 'text-to-image'}`,
      primaryImageId: kind === 'image_edit' ? primary.id : undefined,
      referenceImageIds: kind === 'image_edit' ? [reference.id] : [],
    }); });
    const request = kind === 'text_to_image' ? vi.mocked(generateFalImage).mock.calls[0]?.[1] : vi.mocked(generateFalImageEdit).mock.calls[0]?.[1];
    expect(request?.krea3RunSettings).toEqual({
      kind, endpoint: `krea/v3/${kind === 'image_edit' ? 'edit' : 'text-to-image'}`,
      variant: source === 'live' ? 'jam' : 'berry', reasoningLevel: source === 'live' && kind === 'image_edit' ? 'high' : 'medium',
      imageSizeSelection: source === 'live' ? 'portrait_16_9' : 'auto', numImages: 1,
    });
    const expected = { krea3Variant: source === 'live' ? 'jam' : 'berry', krea3ReasoningLevel: source === 'live' && kind === 'image_edit' ? 'high' : 'medium', imageSizeSelection: source === 'live' ? 'portrait_16_9' : 'auto', numImages: 1 };
    expect(jobs[0]?.retryInputs?.falOptions).toMatchObject(expected);
    expect(stateHarness.state.images[0]?.metadata?.generation?.falOptions).toMatchObject(expected);
    expect(jobs[0]?.status).toBe('COMPLETED');
    if (kind === 'image_edit') expect(vi.mocked(generateFalImageEdit).mock.calls[0]?.[0]?.referenceImages).toEqual([reference.element]);
  });

  it.each((['text_to_image', 'image_edit'] as const).flatMap(kind => [
    ...(['live', 'saved'] as const).map(source => ({ kind, source, format: 'svg' as const })),
    ...(['live', 'saved', 'saved-default'] as const).map(source => ({ kind, source, format: 'gif' as const })),
  ]))('runs GPT Image 2.6 $kind $source $format with effective format and identical request/history/retry settings', async ({ kind, source, format }) => {
    const primary = buildCanvasImage('gpt26-source');
    const reference = buildCanvasImage('gpt26-reference');
    const stateHarness = createStateHarness();
    const fal = createFalStub({ falImageModelId: GPT_IMAGE_26_MODEL_ID, gptImage26Quality: 'max', gptImage26Background: 'transparent', gptImage26ReasoningEffort: 'low', gptImage26OutputFormat: format, gptImage26FrameCount: 8, gptImage26FrameDurationMs: 205, falImageSizeSelection: 'auto', falNumImages: 4 });
    const resolver = vi.spyOn(gptImage26Policy, 'resolveGptImage26RunSettings');
    let jobs: FalQueueJob[] = [];
    const svgBase64 = btoa(format === 'gif' ? 'GIF89a-original' : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48"/>');
    const output = { imageBase64: svgBase64, imagesBase64: [svgBase64], imageDataUrls: [`data:${format === 'gif' ? 'image/gif' : 'image/svg+xml'};base64,${svgBase64}`], text: '', requestId: 'gpt26-complete' };
    vi.mocked(generateFalImage).mockResolvedValue(output);
    vi.mocked(generateFalImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A vector poster', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(kind === 'image_edit' ? { primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary, primarySelectionMediaType: 'image', selectedImageIds: [primary.id], referenceImageIds: [reference.id] } : {}),
      images: [primary, reference], paths: [], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(),
      setFalJobs: value => { jobs = typeof value === 'function' ? value(jobs) : value; }, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => { await result.current.handleGenerate(source !== 'live' ? {
      kind, prompt: 'A saved vector', provider: 'fal', modelId: `${GPT_IMAGE_26_MODEL_ID}/${kind === 'image_edit' ? 'edit' : 'text-to-image'}`, modelMode: 'image',
      primaryImageId: kind === 'image_edit' ? primary.id : undefined, referenceImageIds: kind === 'image_edit' ? [reference.id] : undefined,
      falOptions: { gptImage26Quality: 'high', gptImage26Background: 'opaque', gptImage26ReasoningEffort: 'medium', gptImage26OutputFormat: format === 'gif' ? 'gif' : 'webp', ...(source === 'saved' ? { gptImage26FrameCount: 12, gptImage26FrameDurationMs: 325 } : {}), numImages: 2 },
    } : undefined); });
    const request = kind === 'text_to_image' ? vi.mocked(generateFalImage).mock.calls[0]?.[1] : vi.mocked(generateFalImageEdit).mock.calls[0]?.[1];
    expect(resolver).toHaveBeenCalledTimes(1);
    const settings = request?.gptImage26RunSettings;
    expect(settings).toBe(resolver.mock.results[0]?.value);
    expect(settings).toMatchObject(source !== 'live'
      ? { kind, outputFormat: format === 'gif' ? 'gif' : 'webp', ...(format === 'gif' ? { frameCount: source === 'saved' ? 12 : 9, frameDurationMs: source === 'saved' ? 330 : 200 } : {}), numImages: 2, quality: 'high', background: 'opaque', reasoningEffort: 'medium' }
      : { kind, outputFormat: format === 'gif' ? 'gif' : kind === 'image_edit' ? 'png' : 'svg', numImages: format === 'gif' || kind === 'image_edit' ? 4 : 1, ...(format === 'gif' ? { frameCount: 8, frameDurationMs: 210 } : {}), quality: 'max', background: 'transparent', reasoningEffort: 'low' });
    expect(stateHarness.state.images[0]?.metadata?.generation?.falOptions).toEqual(jobs[0]?.retryInputs?.falOptions);
    expect(stateHarness.state.images[0]?.metadata?.generation?.falOptions).toMatchObject(gptImage26Policy.serializeGptImage26GenerationOptions(settings!));
    expect(stateHarness.state.images[0]?.file.name).toBe(`generated.${format}`);
    if (kind === 'image_edit') expect(vi.mocked(generateFalImageEdit).mock.calls[0]?.[0].referenceImages).toEqual([reference.element]);
    expect(jobs[0]?.status).toBe('COMPLETED');
  });

  it.each((['text_to_image', 'image_edit'] as const).flatMap(kind =>
    (['live', 'saved'] as const).map(source => ({ kind, source })),
  ))('resolves GPT Image 2.5 $kind $source settings once for requests, retry, and completed metadata', async ({ kind, source }) => {
    const primary = buildCanvasImage('gpt-source');
    const stateHarness = createStateHarness();
    const fal = createFalStub({
      falImageModelId: GPT_IMAGE_25_MODEL_ID,
      gptImage25Variant: 'sunburst', gptImage25Quality: 'max', gptImage25Background: 'transparent',
      falImageSizeSelection: '2560x1440', falNumImages: 3,
    });
    const resolver = vi.spyOn(gptImage25Policy, 'resolveGptImage25RunSettings');
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    });
    const output = { imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '', requestId: 'gpt-complete' };
    vi.mocked(generateFalImage).mockResolvedValue(output);
    vi.mocked(generateFalImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A poster', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(kind === 'image_edit' && source === 'live' ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id],
      } : {}), images: [primary], paths: [], videoNegativePrompt: '',
      setError, setIsLoading: vi.fn(), setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => {
      await result.current.handleGenerate(source === 'live' ? undefined : {
        kind, prompt: 'A saved poster', provider: 'fal', modelMode: 'image',
        modelId: `openai/gpt-image-2.5/flare/${kind === 'image_edit' ? 'edit' : 'text-to-image'}`,
        primaryImageId: kind === 'image_edit' ? primary.id : undefined,
      });
    });
    expect(setError).toHaveBeenLastCalledWith(null);
    const request = kind === 'text_to_image' ? vi.mocked(generateFalImage).mock.calls[0]?.[1] : vi.mocked(generateFalImageEdit).mock.calls[0]?.[1];
    expect(resolver).toHaveBeenCalledTimes(1);
    const resolved = request?.gptImage25RunSettings;
    expect(resolved).toBe(resolver.mock.results[0]?.value);
    expect(resolved).toMatchObject({ kind, numImages: source === 'live' ? 3 : 1 });
    const metadata = stateHarness.state.images[0]?.metadata?.generation?.falOptions;
    expect(metadata).toEqual(jobs[0]?.retryInputs?.falOptions);
    const settings = request!.gptImage25RunSettings!;
    expect(metadata).toMatchObject(gptImage25Policy.serializeGptImage25GenerationOptions(settings));
    expect(serializeGptImage25Input(settings)).toMatchObject({
      quality: metadata!.gptImage25Quality, background: metadata!.gptImage25Background, num_images: metadata!.numImages,
    });
    expect(settings.variant).toBe(source === 'saved' ? 'flare' : 'sunburst');
    expect(jobs[0]?.status).toBe('COMPLETED');
  });

  it.each((['text_to_image', 'image_edit'] as const).flatMap(kind =>
    (['live', 'saved'] as const).map(source => ({ kind, source })),
  ))('routes TokenHub GPT Image 2.5 $kind $source runs through OpenAI settings and preserves retry metadata', async ({ kind, source }) => {
    const primary = buildCanvasImage('tokenhub-source');
    const reference = buildCanvasImage('tokenhub-reference');
    const stateHarness = createStateHarness();
    const fal = createFalStub({
      falImageModelId: TOKENHUB_GPT_IMAGE_25_MODEL_ID,
      tokenHubGptImage25Variant: 'sunburst', tokenHubGptImage25Quality: 'max', tokenHubGptImage25Background: 'transparent',
      falImageSizeSelection: '2560x1440', falNumImages: 3,
    });
    const resolver = vi.spyOn(tokenHubGptImage25Policy, 'resolveTokenHubGptImage25RunSettingsFromOptions');
    let jobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    });
    const output = { imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '', requestId: 'tokenhub-complete' };
    vi.mocked(generateTokenHubImage).mockResolvedValue(output);
    vi.mocked(generateTokenHubImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A poster', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(kind === 'image_edit' && source === 'live' ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id, reference.id], referenceImageIds: [reference.id],
      } : {}), images: [primary, reference], paths: [], videoNegativePrompt: '',
      setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => {
      await result.current.handleGenerate(source === 'live' ? undefined : {
        kind, prompt: 'A saved poster', provider: 'tokenhub', modelMode: 'image', modelId: TOKENHUB_GPT_IMAGE_25_MODEL_ID,
        primaryImageId: kind === 'image_edit' ? primary.id : undefined,
        referenceImageIds: kind === 'image_edit' ? [reference.id] : undefined,
        falOptions: {
          tokenHubGptImage25Variant: 'flare', tokenHubGptImage25Quality: 'low', tokenHubGptImage25Background: 'opaque',
          imageSizeSelection: '1024x1024', numImages: 2,
        },
      });
    });
    expect(resolver).toHaveBeenCalledTimes(1);
    expect(generateFalImage).not.toHaveBeenCalled();
    expect(generateFalImageEdit).not.toHaveBeenCalled();
    expect(generateGoogleImage).not.toHaveBeenCalled();
    expect(generateGoogleImageEdit).not.toHaveBeenCalled();
    const request = kind === 'text_to_image'
      ? vi.mocked(generateTokenHubImage).mock.calls[0]?.[1]
      : vi.mocked(generateTokenHubImageEdit).mock.calls[0]?.[1];
    expect(request?.settings).toBe(resolver.mock.results[0]?.value);
    expect(request?.settings).toMatchObject({
      kind,
      variant: source === 'live' ? 'sunburst' : 'flare',
      quality: source === 'live' ? 'max' : 'low',
      background: source === 'live' ? 'transparent' : 'opaque',
      imageSizeSelection: source === 'live' ? '2560x1440' : '1024x1024',
      numImages: source === 'live' ? 3 : 2,
    });
    if (kind === 'image_edit') {
      expect(vi.mocked(generateTokenHubImageEdit).mock.calls[0]?.[0].referenceImages).toEqual([reference.element]);
    }
    const metadata = stateHarness.state.images[0]?.metadata?.generation;
    expect(metadata?.provider).toBe('tokenhub');
    expect(metadata?.falOptions).toEqual(jobs[0]?.retryInputs?.falOptions);
    expect(metadata?.falOptions).toMatchObject(tokenHubGptImage25Policy.serializeTokenHubGptImage25GenerationOptions(request!.settings));
    expect(jobs[0]).toMatchObject({ provider: 'tokenhub', status: 'COMPLETED', requestId: 'tokenhub-complete' });
  });

  it.each((['text_to_image', 'image_edit'] as const).flatMap(kind =>
    (['live', 'saved'] as const).map(source => ({ kind, source })),
  ))('dispatches TokenHub Nano $kind using $source settings and retains them when retried', async ({ kind, source }) => {
    const modelId = TOKENHUB_NANO_BANANA_21_MODEL_ID;
    const primary = buildCanvasImage('nano-source');
    const reference = buildCanvasImage('nano-reference');
    const stateHarness = createStateHarness();
    const live = source === 'live';
    const editing = kind === 'image_edit';
    const fal = createFalStub({
      falModelMode: live ? 'image' : 'video',
      falImageModelId: live ? modelId : NANO_BANANA_21_EDIT_MODEL_ID,
      falAspectRatioSelection: '8:1', falResolutionSelection: '4K', falNumImages: 4,
      tokenHubNanoBananaWebSearch: true, tokenHubNanoBananaThinkingLevel: 'high',
      nanoBananaWebSearch: true, nanoBananaThinkingLevel: 'medium',
    });
    const savedOptions = {
      aspectRatioSelection: '1:4', resolutionSelection: '2K', numImages: 2,
      tokenHubNanoBananaWebSearch: false, tokenHubNanoBananaThinkingLevel: 'minimal',
    } as const;
    let jobs: FalQueueJob[] = [];
    const setFalJobs = (value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    };
    const generate = vi.mocked(generateTokenHubNanoBanana);
    const edit = vi.mocked(generateTokenHubNanoBananaEdit);
    const request = editing ? edit : generate;
    const imagesBase64 = live ? ['Zm9v', 'YmFy', 'YmF6', 'cXV4'] : ['Zm9v', 'YmFy'];
    request.mockRejectedValueOnce(new Error('TokenHub busy'))
      .mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64, text: '', requestId: 'nano-complete' });
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A live poster', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(editing && live ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id, reference.id], referenceImageIds: [reference.id],
      } : {}), images: [primary, reference], paths: [], videoNegativePrompt: '',
      setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => {
      await result.current.handleGenerate(live ? undefined : {
        kind, prompt: 'A saved poster', provider: 'tokenhub', modelId, falOptions: savedOptions,
        primaryImageId: editing ? primary.id : undefined,
        referenceImageIds: editing ? [reference.id] : undefined,
      });
    });
    expect(jobs[0]).toMatchObject({ provider: 'tokenhub', status: 'FAILED', error: 'TokenHub busy' });
    const failed = jobs[0];
    if (!failed?.retryInputs) throw new Error('Missing Nano retry inputs');
    const retryOptions = live ? {
      aspectRatioSelection: '8:1', resolutionSelection: '4K', numImages: 4,
      tokenHubNanoBananaWebSearch: true, tokenHubNanoBananaThinkingLevel: 'high',
    } : savedOptions;
    expect(failed.retryInputs).toMatchObject({ modelId, kind, falOptions: retryOptions });
    expect(failed.retryInputs.falOptions).not.toHaveProperty('nanoBananaThinkingLevel');

    await act(async () => { await result.current.handleGenerate(failed.retryInputs, { retryJobId: failed.id }); });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: failed.id, provider: 'tokenhub', status: 'COMPLETED', requestId: 'nano-complete' });
    expect(request).toHaveBeenCalledTimes(2);
    const settings = request.mock.calls[0]?.[1].settings;
    expect(settings).toMatchObject({
      kind, model: TOKENHUB_NANO_BANANA_21_PROVIDER_MODEL,
      aspectRatioSelection: retryOptions.aspectRatioSelection, resolution: retryOptions.resolutionSelection,
      numImages: retryOptions.numImages, webSearch: retryOptions.tokenHubNanoBananaWebSearch,
      thinkingLevel: retryOptions.tokenHubNanoBananaThinkingLevel,
    });
    expect(request.mock.calls[1]?.[1].settings).toEqual(settings);
    if (editing) expect(edit.mock.calls[1]?.[0].referenceImages).toEqual([reference.element]);
    expect(generateFalImage).not.toHaveBeenCalled();
    expect(generateFalImageEdit).not.toHaveBeenCalled();
    expect(generateTokenHubImage).not.toHaveBeenCalled();
    expect(generateTokenHubImageEdit).not.toHaveBeenCalled();
    expect(stateHarness.state.images).toHaveLength(imagesBase64.length);
    expect(stateHarness.state.images[0]?.metadata?.generation).toMatchObject({ modelId, falOptions: retryOptions });
  });

  it.each([
    {
      modelId: TOKENHUB_GPT_IMAGE_25_MODEL_ID,
      rendering: 'transparent',
      images: ['primary', 'reference-2', 'rasterized-1'],
      markup: 'data:image/png;base64,annotation',
    },
    {
      modelId: TOKENHUB_NANO_BANANA_21_MODEL_ID,
      rendering: 'composite',
      images: ['rasterized-1', 'reference-2', 'annotation', 'primary'],
      markup: undefined,
    },
  ])('retries an annotated $modelId edit in place with the same ordered request', async ({ modelId, rendering, images, markup }) => {
    const { generateTokenHubImageEdit: gptEdit } = await vi.importActual<typeof import('../../services/tokenHubImageService')>('../../services/tokenHubImageService');
    const { generateTokenHubNanoBananaEdit: nanoEdit } = await vi.importActual<typeof import('../../services/tokenHubNanoBananaService')>('../../services/tokenHubNanoBananaService');
    if (modelId === TOKENHUB_GPT_IMAGE_25_MODEL_ID) {
      vi.mocked(generateTokenHubImageEdit).mockImplementationOnce(gptEdit).mockImplementationOnce(gptEdit);
    } else {
      vi.mocked(generateTokenHubNanoBananaEdit).mockImplementationOnce(nanoEdit).mockImplementationOnce(nanoEdit);
    }

    const primary = buildCanvasImage('primary');
    const firstRef = { ...buildCanvasImage('reference-1'), rotation: 90 };
    const secondRef = buildCanvasImage('reference-2');
    const rasterized = { ...buildCanvasImage('rasterized-1'), mediaType: 'image', isPlaying: false, hasAudio: false } as const;
    for (const image of [primary, firstRef, secondRef, rasterized]) image.element.id = image.id;
    const rasterize = vi.spyOn(mediaService, 'rasterizeImages').mockResolvedValue(rasterized);
    const png = (name: string) => 'data:image/png;base64,' + name;
    const canvas = (name: string) => Object.assign(document.createElement('canvas'), { toDataURL: () => png(name) });
    vi.spyOn(falMedia, 'imageToCanvas').mockImplementation(image => canvas(image.id));
    const annotate = vi.spyOn(falMedia, 'buildAnnotationCanvas').mockReturnValue(canvas('annotation'));
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ detail: 'TokenHub is busy', error: { requestID: 'gateway-failed' } }, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: 'Zm9v', revised_prompt: 'Edited poster' }], request_id: 'gateway-complete' }));
    vi.stubGlobal('fetch', fetch);

    const paths: Path[] = [{ points: [{ x: 9, y: 10 }, { x: 22, y: 30 }], color: '#0000ff', size: 10, tool: Tool.ANNOTATE }];
    const references = [secondRef.id, firstRef.id];
    const state = createStateHarness();
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Live prompt', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub(), selection: createSelectionStub(), images: [primary, firstRef, secondRef], paths: [],
      videoNegativePrompt: '', setError, setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));

    await act(async () => result.current.handleGenerate({
      kind: 'image_edit', prompt: 'Edit the saved poster', provider: 'tokenhub', modelId, primaryImageId: primary.id,
      referenceImageIds: references, editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPaths: paths,
    }));
    const failed = jobs[0];
    expect(failed).toMatchObject({ provider: 'tokenhub', status: 'FAILED', error: 'HTTP 429: TokenHub is busy', requestId: 'gateway-failed' });
    expect(setError).toHaveBeenLastCalledWith('HTTP 429: TokenHub is busy');
    expect(state.state.images).toHaveLength(0);
    if (!failed?.retryInputs) throw new Error('Missing TokenHub retry inputs');

    await act(async () => result.current.handleGenerate(failed.retryInputs, { retryJobId: failed.id }));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      id: failed.id, status: 'COMPLETED', phase: 'completed', requestId: 'gateway-complete', description: 'Edited poster',
    });
    expect(rasterize.mock.calls).toEqual([[[firstRef]], [[firstRef]]]);
    expect(annotate.mock.calls).toEqual(Array.from({ length: 2 }, () => [
      primary.element, paths, { width: 64, height: 48 }, rendering,
    ]));
    expect(fetch).toHaveBeenCalledTimes(2);
    const [url, request] = fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/tokenhub\/images\/edits$/);
    if (typeof request?.body !== 'string') throw new Error('Missing TokenHub edit JSON');
    const payload: unknown = JSON.parse(request.body);
    expect(payload).toMatchObject({ prompt: 'Edit the saved poster', images: images.map(png) });
    if (markup) expect(payload).toHaveProperty('markup', markup);
    else expect(payload).not.toHaveProperty('markup');
    expect(fetch.mock.calls[1][1]?.body).toBe(request.body);
    expect(state.state.images[0]?.metadata?.generation).toMatchObject({
      referenceImageIds: references, editAppMode: 'ANNOTATE', editTool: Tool.ANNOTATE, editPaths: paths,
      falOptions: failed.retryInputs.falOptions,
    });
  });

  it.each([TOKENHUB_GPT_IMAGE_25_MODEL_ID, TOKENHUB_NANO_BANANA_21_MODEL_ID])('aborts an in-flight %s request when the workspace closes', async modelId => {
    const { generateTokenHubImage: gptText } = await vi.importActual<typeof import('../../services/tokenHubImageService')>('../../services/tokenHubImageService');
    const { generateTokenHubNanoBanana: nanoText } = await vi.importActual<typeof import('../../services/tokenHubNanoBananaService')>('../../services/tokenHubNanoBananaService');
    if (modelId === TOKENHUB_GPT_IMAGE_25_MODEL_ID) vi.mocked(generateTokenHubImage).mockImplementationOnce(gptText);
    else vi.mocked(generateTokenHubNanoBanana).mockImplementationOnce(nanoText);
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetch);

    const close = beginWorkspaceSession();
    try {
      const setError = vi.fn();
      const setState = vi.fn();
      const onGenerationComplete = vi.fn();
      let jobs: FalQueueJob[] = [];
      const { result } = renderHook(() => useGeneration({
        appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Make a poster', promptPrefix: '', apiProvider: 'fal',
        fal: createFalStub({ falImageModelId: modelId }), selection: createSelectionStub(), images: [], paths: [],
        videoNegativePrompt: '', setError, setIsLoading: vi.fn(), setState, onGenerationComplete,
        setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
        setToastMessage: vi.fn(), setTool: vi.fn(),
      }));
      const run = result.current.handleGenerate();
      expect(fetch).toHaveBeenCalledOnce();
      const signal = fetch.mock.calls[0][1]?.signal;
      expect(signal?.aborted).toBe(false);
      close();
      expect(signal?.aborted).toBe(true);
      await act(async () => run);
      expect(jobs[0]).toMatchObject({ status: 'IN_QUEUE', phase: 'submitting' });
      expect(setError.mock.calls).toEqual([[null]]);
      expect(setState).not.toHaveBeenCalled();
      expect(onGenerationComplete).not.toHaveBeenCalled();
    } finally {
      close();
    }
  });

  it.each((['2.1', 'Pro'] as const).flatMap(model =>
    (['text_to_image', 'image_edit'] as const).flatMap(kind =>
      (['live', 'saved'] as const).map(source => ({ model, kind, source })),
    ),
  ))('resolves Nano Banana $model $kind $source settings once for requests, retry, and completed metadata', async ({ model, kind, source }) => {
    const primary = buildCanvasImage('gpt-source');
    const stateHarness = createStateHarness();
    const fal = createFalStub({
      falImageModelId: model === '2.1' ? NANO_BANANA_21_EDIT_MODEL_ID : NANO_BANANA_PRO_EDIT_MODEL_ID,
      nanoBananaWebSearch: true, nanoBananaThinkingLevel: 'high', falAspectRatioSelection: '16:9', falResolutionSelection: '4K',
      falImageSizeSelection: '2560x1440', falNumImages: 3,
    });
    const resolver = vi.spyOn(nanoBananaPolicy, 'resolveNanoBananaRunSettings');
    const setError = vi.fn();
    let jobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      jobs = typeof value === 'function' ? value(jobs) : value;
    });
    const output = { imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: '', requestId: 'gpt-complete' };
    vi.mocked(generateFalImage).mockResolvedValue(output);
    vi.mocked(generateFalImageEdit).mockResolvedValue(output);
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'A poster', promptPrefix: '', apiProvider: 'fal', fal,
      selection: createSelectionStub(kind === 'image_edit' && source === 'live' ? {
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id],
      } : {}), images: [primary], paths: [], videoNegativePrompt: '',
      setError, setIsLoading: vi.fn(), setFalJobs, setState: stateHarness.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => {
      await result.current.handleGenerate(source === 'live' ? undefined : {
        kind, prompt: 'A saved poster', provider: 'fal', modelMode: 'image',
        modelId: model === '2.1' ? `fal-ai/nano-banana-2${kind === 'image_edit' ? '/edit' : ''}` : NANO_BANANA_PRO_EDIT_MODEL_ID,
        primaryImageId: kind === 'image_edit' ? primary.id : undefined,
      });
    });
    expect(setError).toHaveBeenLastCalledWith(null);
    const request = kind === 'text_to_image' ? vi.mocked(generateFalImage).mock.calls[0]?.[1] : vi.mocked(generateFalImageEdit).mock.calls[0]?.[1];
    expect(resolver).toHaveBeenCalledTimes(1);
    const resolved = request?.nanoBananaRunSettings;
    expect(resolved).toBe(resolver.mock.results[0]?.value);
    expect(resolved).toMatchObject({ kind, numImages: source === 'live' ? 3 : 1, webSearch: source === 'live', thinkingLevel: source === 'live' ? 'high' : 'medium', resolution: source === 'live' ? '4K' : '1K', aspectRatioSelection: source === 'live' ? '16:9' : 'default' });
    const metadata = stateHarness.state.images[0]?.metadata?.generation?.falOptions;
    expect(metadata).toEqual(jobs[0]?.retryInputs?.falOptions);
    expect(metadata).toMatchObject(nanoBananaPolicy.serializeNanoBananaGenerationOptions(resolved!));
    expect(serializeNanoBananaInput(resolved!)).toMatchObject({ resolution: metadata!.resolutionSelection, num_images: metadata!.numImages });
    expect(jobs[0]?.status).toBe('COMPLETED');
  });

  it.each((['live', 'saved'] as const).flatMap(source =>
    (['4:1', '1:4', '8:1', '1:8', '16:9'] as const).map(aspectRatio => ({
      source, aspectRatio, expectedAspectRatio: aspectRatio === '16:9' ? '16:9' as const : undefined,
    })),
  ))('filters $source $aspectRatio before sending a Google image request', async ({ source, aspectRatio, expectedAspectRatio }) => {
    vi.mocked(generateGoogleImage).mockResolvedValue({ imageBase64: 'Zm9v', imagesBase64: ['Zm9v'], text: 'done' });
    const setError = vi.fn();
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.FREE_SELECTION, prompt: 'A vase', promptPrefix: '', apiProvider: 'google',
      fal: createFalStub({ falImageModelId: NANO_BANANA_21_EDIT_MODEL_ID, falAspectRatioSelection: source === 'live' ? aspectRatio : '1:1' }),
      selection: createSelectionStub(), images: [], paths: [], videoNegativePrompt: '',
      setError, setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: createStateHarness().setState,
      setToastMessage: vi.fn(), setTool: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate(source === 'saved' ? {
        kind: 'text_to_image', prompt: 'A saved vase', provider: 'google', modelId: NANO_BANANA_21_EDIT_MODEL_ID,
        falOptions: { aspectRatioSelection: aspectRatio },
      } : undefined);
    });

    expect(generateGoogleImage).toHaveBeenCalledTimes(1);
    expect(generateGoogleImage).toHaveBeenCalledWith(source === 'saved' ? 'A saved vase' : 'A vase', expect.objectContaining({
      aspectRatio: expectedAspectRatio,
    }));
    expect(generateFalImage).not.toHaveBeenCalled();
    expect(setError).toHaveBeenLastCalledWith(null);
  });

  it('notifies the app when generated image batches are placed', async () => {
    const selection = createSelectionStub();
    const stateHarness = createStateHarness();
    const onGenerationComplete = vi.fn();
    const onGenerationPlaced = vi.fn();
    const setTool = vi.fn();
    vi.spyOn(crypto, 'randomUUID')
      .mockReturnValueOnce(uuid('000000000001'))
      .mockReturnValueOnce(uuid('000000000002'));
    vi.mocked(generateGoogleImage).mockResolvedValue({
      imageBase64: 'Zm9v',
      imagesBase64: ['Zm9v', 'YmFy'],
      text: 'done',
    });

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: 'make two images',
      promptPrefix: '',
      apiProvider: 'google',
      fal: createFalStub(),
      selection,
      images: [],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs: vi.fn(),
      setState: stateHarness.setState,
      setToastMessage: vi.fn(),
      setTool,
      onGenerationComplete,
      onGenerationPlaced,
    }));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(stateHarness.state.images.map(image => image.id)).toEqual([
      uuid('000000000001'),
      uuid('000000000002'),
    ]);
    expect(onGenerationPlaced).toHaveBeenCalledWith({
      mediaIds: [uuid('000000000001'), uuid('000000000002')],
      mediaType: 'image',
      modelLabel: 'Google Gemini',
    });
    expectPlacementCleanupLeftToApp(selection, setTool);
    expect(onGenerationComplete).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Volcengine', SEEDANCE_2_VIDEO_MODEL_ID],
    ['fal', MINIMAX_H3_VIDEO_MODEL_ID],
  ])('places two %s videos started from the same canvas without overlap', async (provider, falVideoModelId) => {
    const buildVideoElement = () => {
      const element = document.createElement('video');
      Object.defineProperty(element, 'videoWidth', { configurable: true, value: 320 });
      Object.defineProperty(element, 'videoHeight', { configurable: true, value: 180 });
      element.play = vi.fn().mockResolvedValue(undefined);
      element.pause = vi.fn();
      return element;
    };
    let finishRequests = () => {};
    const deferred = new Promise<void>(resolve => { finishRequests = resolve; });
    const submit = provider === 'fal' ? vi.mocked(generateFalImageToVideo) : vi.mocked(generateSeedanceVideo);
    submit.mockImplementation(async () => {
      await deferred;
      return { videoUrl: 'https://example.com/video.mp4', requestId: 'req-video' };
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['video'], { type: 'video/mp4' }) })));
    vi.mocked(loadMediaFromBlob).mockImplementation(async () => buildVideoElement());
    const state = createStateHarness();
    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'make a video', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub({
        falModelMode: 'video', falVideoModelId, miniMaxH3Variant: 'standard',
        isVolcengineSeedance2VideoModel: provider === 'Volcengine', isMiniMaxH3VideoModel: provider === 'fal',
      }),
      selection: createSelectionStub(), images: [], paths: [], videoNegativePrompt: '',
      setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(),
      setState: state.setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    const first = result.current.handleGenerate();
    const second = result.current.handleGenerate();
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    finishRequests();
    await act(async () => { await Promise.all([first, second]); });
    expect(state.state.images.map(({ x, y }) => [x, y])).toEqual([[100, 100], [440, 100]]);
  });

  it('notifies the app when Seedance videos are placed', async () => {
    const selection = createSelectionStub();
    const stateHarness = createStateHarness();
    const onGenerationComplete = vi.fn();
    const onGenerationPlaced = vi.fn();
    const setTool = vi.fn();
    let queuedJobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    const videoElement = document.createElement('video');
    Object.defineProperty(videoElement, 'videoWidth', { configurable: true, value: 320 });
    Object.defineProperty(videoElement, 'videoHeight', { configurable: true, value: 180 });
    videoElement.play = vi.fn().mockResolvedValue(undefined);
    videoElement.pause = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      blob: vi.fn().mockResolvedValue(new Blob(['video'], { type: 'video/mp4' })),
    }));
    vi.mocked(generateSeedanceVideo).mockResolvedValue({
      videoUrl: 'https://example.com/video.mp4',
      requestId: 'req-video',
    });
    vi.mocked(loadMediaFromBlob).mockResolvedValue(videoElement);

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: 'make a video',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub({
        falModelMode: 'video',
        falVideoModelId: SEEDANCE_2_VIDEO_MODEL_ID,
        isVolcengineSeedance2VideoModel: true,
      }),
      selection,
      images: [],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: stateHarness.setState,
      setToastMessage: vi.fn(),
      setTool,
      onGenerationComplete,
      onGenerationPlaced,
    }));

    await act(async () => {
      await result.current.handleGenerate();
    });

    const placedVideoId = stateHarness.state.images[0]?.id;

    expect(stateHarness.state.images).toHaveLength(1);
    expect(typeof placedVideoId).toBe('string');
    expect(onGenerationPlaced).toHaveBeenCalledWith({
      mediaIds: [placedVideoId],
      mediaType: 'video',
      modelLabel: 'Seedance 2.0 (VE) Smart',
    });
    expectPlacementCleanupLeftToApp(selection, setTool);
    expect(onGenerationComplete).toHaveBeenCalledTimes(1);
    expect(queuedJobs[0]?.retryInputs).toMatchObject({
      kind: 'video',
      provider: 'volcengine',
      modelId: SEEDANCE_2_VIDEO_MODEL_ID,
      volcengineOptions: {
        seedance2Variant: 'smart',
        seedance2AspectRatio: '16:9',
        seedance2Resolution: '720p',
        seedance2Duration: '5',
      },
    });
  });

  it('replaces a failed queue row when retrying a Fal image generation', async () => {
    const selection = createSelectionStub();
    const stateHarness = createStateHarness();
    const setTool = vi.fn();
    let queuedJobs: FalQueueJob[] = [{
      id: 'failed-job',
      prompt: 'old prompt',
      modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
      modelLabel: 'Old Model',
      provider: 'fal',
      status: 'FAILED',
      logs: ['old log'],
      requestId: 'old-request',
      description: 'old description',
      error: 'old error',
      outputUrl: 'https://example.com/old.png',
      createdAt: 1,
      updatedAt: 1,
    }];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    vi.mocked(generateFalImage).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: 'current prompt',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub(),
      selection,
      images: [],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: stateHarness.setState,
      setToastMessage: vi.fn(),
      setTool,
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate({
        kind: 'text_to_image',
        prompt: 'retry prompt',
        provider: 'fal',
        modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
        modelLabel: 'Nano Banana Pro',
        modelMode: 'image',
      }, { retryJobId: 'failed-job' });
    });

    expect(queuedJobs).toHaveLength(1);
    expect(queuedJobs[0]).toMatchObject({
      id: 'failed-job',
      prompt: 'retry prompt',
      provider: 'fal',
      status: 'FAILED',
      logs: [],
      retryInputs: {
        kind: 'text_to_image',
        prompt: 'retry prompt',
        provider: 'fal',
        modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
        modelMode: 'image',
      },
    });
    expect(queuedJobs[0].requestId).toBeUndefined();
    expect(queuedJobs[0].description).toBeUndefined();
    expect(queuedJobs[0].outputUrl).toBeUndefined();
  });

  it.each([
    { modelId: FLUX_3_TEXT_TO_IMAGE_MODEL_ID, falOptions: { flux3ImageAspectRatio: '3:4', flux3ImageResolution: '2k' }, expectedResolution: '2k' },
    { modelId: 'fal-ai/flux-2-max', falOptions: { flux2MaxImageSize: 'portrait_4_3' }, expectedResolution: '1k' },
  ] as const)('retries $modelId with saved dimensions instead of current picker values', async ({ modelId, falOptions, expectedResolution }) => {
    let queuedJobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    vi.mocked(generateFalImage).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: 'current prompt',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub({ flux3ImageAspectRatio: '16:9', flux3ImageResolution: '4k' }),
      selection: createSelectionStub(),
      images: [],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: createStateHarness().setState,
      setToastMessage: vi.fn(),
      setTool: vi.fn(),
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate({
        kind: 'text_to_image',
        prompt: 'retry Flux image',
        provider: 'fal',
        modelId,
        modelMode: 'image',
        falOptions,
      }, { retryJobId: 'failed-flux-job' });
    });

    expect(generateFalImage).toHaveBeenCalledWith('retry Flux image', expect.objectContaining({
      modelId: 'blackforestlabs/flux-3.1/text-to-image',
      flux3ImageRunSettings: expect.objectContaining({ aspectRatio: '3:4', resolution: expectedResolution }),
    }));
    expect(queuedJobs[0]?.retryInputs?.falOptions).toMatchObject({
      flux3ImageAspectRatio: '3:4',
      flux3ImageResolution: expectedResolution,
    });
  });

  it('retries a saved Fal video without inheriting the current tail-frame selection', async () => {
    const tailFrame = buildCanvasImage('tail-frame');
    const stateHarness = createStateHarness();
    const setError = vi.fn();
    const setTool = vi.fn();
    let queuedJobs: FalQueueJob[] = [{
      id: 'failed-video',
      prompt: 'old video prompt',
      modelId: FAL_SEEDANCE_2_VIDEO_MODEL_ID,
      modelLabel: 'Old Fal Seedance',
      provider: 'fal',
      retryInputs: {
        kind: 'video',
        prompt: 'retry text-only video',
        provider: 'fal',
        modelId: FAL_SEEDANCE_2_VIDEO_MODEL_ID,
        modelMode: 'video',
      },
      status: 'FAILED',
      logs: ['old log'],
      createdAt: 1,
      updatedAt: 1,
    }];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    vi.mocked(generateFalImageToVideo).mockImplementation(() => new Promise(() => {})); // Keep pending so retry payload can be inspected.

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: 'current prompt',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub({
        falModelMode: 'video',
        falVideoModelId: FAL_SEEDANCE_2_VIDEO_MODEL_ID,
        isFalSeedance2VideoModel: true,
        isVolcengineSeedance2VideoModel: false,
        seedance2Variant: 'smart',
      }),
      selection: createSelectionStub({
        videoLastFrameImageId: tailFrame.id,
      }),
      images: [tailFrame],
      paths: [],
      videoNegativePrompt: '',
      setError,
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: stateHarness.setState,
      setToastMessage: vi.fn(),
      setTool,
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      void result.current.handleGenerate(queuedJobs[0].retryInputs, { retryJobId: 'failed-video' });
      await Promise.resolve();
    });

    const submittedOptions = vi.mocked(generateFalImageToVideo).mock.calls[0]?.[2];
    expect(generateFalImageToVideo).toHaveBeenCalledWith(
      'retry text-only video',
      null,
      expect.objectContaining({
        modelId: FAL_SEEDANCE_2_VIDEO_MODEL_ID,
      }),
    );
    expect(submittedOptions).not.toHaveProperty('tailImage');
    expect(setError).not.toHaveBeenCalledWith({ key: 'generation.seedanceFirstFrame' });
    expect(queuedJobs[0].retryInputs).toMatchObject({
      kind: 'video',
      prompt: 'retry text-only video',
      videoLastFrameImageId: null,
    });
  });

  it('continues Wan enhancement when optional duration metadata is unavailable', async () => {
    const sourceVideo = buildCanvasMedia('wan-enhancer-video', 'video');
    const videoElement = sourceVideo.element as HTMLVideoElement;
    vi.spyOn(videoElement, 'load').mockImplementation(() => videoElement.dispatchEvent(new Event('error'))); // Legacy metadata failure must not block upload.
    vi.mocked(uploadVideoToFal).mockResolvedValue('https://example.com/source-video');
    vi.mocked(generateFalImageToVideo).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: '',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub({
        falModelMode: 'video',
        falVideoModelId: WAN_VISION_ENHANCER_MODEL_ID,
      }),
      selection: createSelectionStub({ sourceVideoId: sourceVideo.id }),
      images: [sourceVideo],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs: vi.fn(),
      setState: createStateHarness().setState,
      setToastMessage: vi.fn(),
      setTool: vi.fn(),
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(uploadVideoToFal).toHaveBeenCalledTimes(1);
    expect(generateFalImageToVideo).toHaveBeenCalledTimes(1);
  });

  it('continues HeyGen intent extraction without unavailable duration metadata', async () => {
    const sourceVideo = buildCanvasMedia('heygen-legacy-video', 'video');
    const sourceAudio = buildCanvasMedia('heygen-legacy-audio', 'audio');
    const videoElement = sourceVideo.element as HTMLVideoElement;
    vi.spyOn(videoElement, 'load').mockImplementation(() => videoElement.dispatchEvent(new Event('error'))); // Optional timing context may remain unknown.
    vi.mocked(uploadVideoToFal).mockResolvedValue('https://example.com/source-media');
    vi.mocked(extractHeygenClipIntent).mockResolvedValue({ startTime: 1, endTime: 4 });
    vi.mocked(generateFalImageToVideo).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: 'use the middle section',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub({
        falModelMode: 'video',
        falVideoModelId: HEYGEN_V3_LIPSYNC_MODEL_ID,
      }),
      selection: createSelectionStub({
        sourceVideoId: sourceVideo.id,
        sourceAudioId: sourceAudio.id,
      }),
      images: [sourceVideo, sourceAudio],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs: vi.fn(),
      setState: createStateHarness().setState,
      setToastMessage: vi.fn(),
      setTool: vi.fn(),
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(extractHeygenClipIntent).toHaveBeenCalledWith('use the middle section', {
      videoDurationSeconds: undefined,
    });
    expect(generateFalImageToVideo).toHaveBeenCalledTimes(1);
  });

  it('replays finalized HeyGen timing after uploads queue the job early', async () => {
    const sourceVideo = buildCanvasMedia('heygen-video', 'video');
    const sourceAudio = buildCanvasMedia('heygen-audio', 'audio');
    Object.defineProperty(sourceVideo.element, 'duration', { configurable: true, value: 12 });
    let queuedJobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    vi.mocked(uploadVideoToFal).mockImplementation(async (_file, options) => {
      options?.onPhaseUpdate?.({ phase: 'uploading', message: `Uploading ${options.label}` });
      return `https://example.com/${options?.label?.replace(' ', '-') ?? 'source'}`;
    });
    vi.mocked(extractHeygenClipIntent).mockResolvedValue({ startTime: 1.25, endTime: 4.5 });
    vi.mocked(generateFalImageToVideo).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.FREE_SELECTION,
      prompt: 'use the clip from 1.25 to 4.5 seconds',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub({
        falModelMode: 'video',
        falVideoModelId: HEYGEN_V3_LIPSYNC_MODEL_ID,
      }),
      selection: createSelectionStub({
        sourceVideoId: sourceVideo.id,
        sourceAudioId: sourceAudio.id,
      }),
      images: [sourceVideo, sourceAudio],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: createStateHarness().setState,
      setToastMessage: vi.fn(),
      setTool: vi.fn(),
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(queuedJobs[0]).toMatchObject({
      status: 'FAILED',
      retryInputs: {
        sourceVideoId: sourceVideo.id,
        sourceAudioId: sourceAudio.id,
        falOptions: {
          heygenTimingResolved: true,
          heygenStartTime: 1.25,
          heygenEndTime: 4.5,
        },
      },
    });
    expect(generateFalImageToVideo).toHaveBeenLastCalledWith(
      'use the clip from 1.25 to 4.5 seconds',
      null,
      expect.objectContaining({ heygenStartTime: 1.25, heygenEndTime: 4.5 }),
    );

    await act(async () => {
      await result.current.handleGenerate(queuedJobs[0].retryInputs, { retryJobId: queuedJobs[0].id });
    });

    expect(extractHeygenClipIntent).toHaveBeenCalledTimes(1);
    expect(generateFalImageToVideo).toHaveBeenLastCalledWith(
      'use the clip from 1.25 to 4.5 seconds',
      null,
      expect.objectContaining({ heygenStartTime: 1.25, heygenEndTime: 4.5 }),
    );
  });

  it('retries a failed Fal image edit with saved tool and paths', async () => {
    const primary = buildCanvasImage('primary-image');
    const savedPaths: Path[] = [{
      points: [{ x: 4, y: 6 }, { x: 20, y: 24 }],
      color: '#ff0000',
      size: 12,
      tool: Tool.BRUSH,
    }];
    const stateHarness = createStateHarness();
    let queuedJobs: FalQueueJob[] = [{
      id: 'failed-edit',
      prompt: 'old edit',
      modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
      modelLabel: 'Old Model',
      provider: 'fal',
      retryInputs: {
        kind: 'image_edit',
        prompt: 'saved edit prompt',
        provider: 'fal',
        modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
        modelMode: 'image',
        primaryImageId: primary.id,
        editAppMode: 'CANVAS',
        editTool: Tool.FREE_SELECTION,
        editPaths: savedPaths,
      },
      status: 'FAILED',
      logs: ['old log'],
      createdAt: 1,
      updatedAt: 1,
    }];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    vi.mocked(generateFalImageEdit).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.SELECTION,
      prompt: 'current prompt',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub(),
      selection: createSelectionStub(),
      images: [primary],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: stateHarness.setState,
      setToastMessage: vi.fn(),
      setTool: vi.fn(),
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate(queuedJobs[0].retryInputs, { retryJobId: 'failed-edit' });
    });

    expect(generateFalImageEdit).toHaveBeenCalledWith(expect.objectContaining({
      prompt: 'saved edit prompt',
      image: primary.element,
      tool: Tool.FREE_SELECTION,
      paths: savedPaths,
    }), expect.objectContaining({
      modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
    }));
    expect(queuedJobs).toHaveLength(1);
    expect(queuedJobs[0]).toMatchObject({
      id: 'failed-edit',
      status: 'FAILED',
      retryInputs: {
        kind: 'image_edit',
        prompt: 'saved edit prompt',
        primaryImageId: primary.id,
        editAppMode: 'CANVAS',
        editTool: Tool.FREE_SELECTION,
        editPaths: savedPaths,
      },
    });
    expect(queuedJobs[0].logs).toEqual([]);
  });

  it('defaults missing annotate retry tools back to annotation masks', async () => {
    const primary = buildCanvasImage('primary-image');
    const savedPaths: Path[] = [{
      points: [{ x: 9, y: 10 }, { x: 22, y: 30 }],
      color: '#0000ff',
      size: 10,
      tool: Tool.ANNOTATE,
    }];
    const stateHarness = createStateHarness();
    let queuedJobs: FalQueueJob[] = [{
      id: 'failed-annotate-edit',
      prompt: 'old annotate edit',
      modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
      modelLabel: 'Old Model',
      provider: 'fal',
      retryInputs: {
        kind: 'image_edit',
        prompt: 'saved annotate prompt',
        provider: 'fal',
        modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
        modelMode: 'image',
        primaryImageId: primary.id,
        editAppMode: 'ANNOTATE',
        editPaths: savedPaths,
      },
      status: 'FAILED',
      logs: ['old log'],
      createdAt: 1,
      updatedAt: 1,
    }];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    vi.mocked(generateFalImageEdit).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'CANVAS',
      tool: Tool.SELECTION,
      prompt: 'current prompt',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub(),
      selection: createSelectionStub(),
      images: [primary],
      paths: [],
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: stateHarness.setState,
      setToastMessage: vi.fn(),
      setTool: vi.fn(),
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate(queuedJobs[0].retryInputs, { retryJobId: 'failed-annotate-edit' });
    });

    expect(generateFalImageEdit).toHaveBeenCalledWith(expect.objectContaining({
      prompt: 'saved annotate prompt',
      image: primary.element,
      tool: Tool.ANNOTATE,
      paths: savedPaths,
    }), expect.objectContaining({
      modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
    }));
    expect(queuedJobs[0].retryInputs).toMatchObject({
      editAppMode: 'ANNOTATE',
      editTool: Tool.ANNOTATE,
      editPaths: savedPaths,
    });
  });

  it('stores annotate brush masks as replayable Fal edit retry inputs', async () => {
    const primary = buildCanvasImage('primary-image');
    const annotatePaths: Path[] = [{
      points: [{ x: 12, y: 18 }, { x: 36, y: 42 }],
      color: '#00ff00',
      size: 8,
      tool: Tool.ANNOTATE,
    }];
    const stateHarness = createStateHarness();
    let queuedJobs: FalQueueJob[] = [];
    const setFalJobs = vi.fn((value: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => {
      queuedJobs = typeof value === 'function' ? value(queuedJobs) : value;
      return queuedJobs;
    });
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(uuid('000000000123'));
    vi.mocked(generateFalImageEdit).mockRejectedValue(new Error('provider policy failure'));

    const { result } = renderHook(() => useGeneration({
      appMode: 'ANNOTATE',
      tool: Tool.BRUSH,
      prompt: 'paint this change',
      promptPrefix: '',
      apiProvider: 'fal',
      fal: createFalStub(),
      selection: createSelectionStub({
        primaryImageId: primary.id,
        primaryImage: primary,
        activePrimaryImage: primary,
        selectedImageIds: [primary.id],
        primarySelectionMediaType: 'image',
      }),
      images: [primary],
      paths: annotatePaths,
      videoNegativePrompt: '',
      setError: vi.fn(),
      setIsLoading: vi.fn(),
      setFalJobs,
      setState: stateHarness.setState,
      setToastMessage: vi.fn(),
      setTool: vi.fn(),
      onGenerationComplete: vi.fn(),
      onGenerationPlaced: vi.fn(),
    }));

    await act(async () => {
      await result.current.handleGenerate();
    });

    expect(generateFalImageEdit).toHaveBeenCalledWith(expect.objectContaining({
      prompt: 'paint this change',
      image: primary.element,
      tool: Tool.ANNOTATE,
      paths: annotatePaths,
    }), expect.objectContaining({
      modelId: NANO_BANANA_PRO_EDIT_MODEL_ID,
    }));
    expect(queuedJobs).toHaveLength(1);
    expect(queuedJobs[0].retryInputs).toMatchObject({
      kind: 'image_edit',
      prompt: 'paint this change',
      primaryImageId: primary.id,
      editAppMode: 'ANNOTATE',
      editTool: Tool.ANNOTATE,
      editPaths: annotatePaths,
    });
    expect(queuedJobs[0].retryInputs?.editPaths).not.toBe(annotatePaths);
    expect(queuedJobs[0].retryInputs?.editPaths?.[0].points).not.toBe(annotatePaths[0].points);
  });
  it('sends strokes to Gemini in picture pixels too', async () => {
    const image = { ...buildCanvasImage('primary-image'), x: 100, y: 200, width: 32, height: 24 };
    vi.mocked(generateGoogleImageEdit).mockReset();
    vi.mocked(generateGoogleImageEdit).mockRejectedValue(new Error('stopped'));
    const { result } = renderHook(() => useGeneration({
      appMode: 'ANNOTATE', tool: Tool.BRUSH, prompt: 'Change the marked part', promptPrefix: '', apiProvider: 'google', fal: createFalStub(),
      selection: createSelectionStub({ primaryImageId: image.id, primaryImage: image, activePrimaryImage: image, selectedImageIds: [image.id], primarySelectionMediaType: 'image' }),
      images: [image], paths: [{ points: [{ x: 100, y: 200 }, { x: 116, y: 212 }], color: '#ff0000', size: 2, tool: Tool.ANNOTATE }],
      videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(),
      setState: createStateHarness().setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    await act(async () => { await result.current.handleGenerate(); });
    expect(generateGoogleImageEdit).toHaveBeenCalledWith(expect.objectContaining({
      tool: Tool.ANNOTATE, imageDimensions: { width: 64, height: 48 },
      paths: [{ points: [{ x: 0, y: 0 }, { x: 32, y: 24 }], color: '#ff0000', size: 4, tool: Tool.ANNOTATE }],
    }));
  });

  it('sends strokes in picture pixels wherever the picture sits, and again on retry after it moved', async () => {
    const primary = { ...buildCanvasImage('primary-image'), x: 100, y: 200, width: 32, height: 24 };
    const canvasStroke: Path = { points: [{ x: 100, y: 200 }, { x: 116, y: 212 }], color: '#ff0000', size: 2, tool: Tool.ANNOTATE };
    const pictureStroke: Path = { points: [{ x: 0, y: 0 }, { x: 32, y: 24 }], color: '#ff0000', size: 4, tool: Tool.ANNOTATE };
    let jobs: FalQueueJob[] = [];
    vi.mocked(generateFalImageEdit).mockReset();
    vi.mocked(generateFalImageEdit).mockRejectedValue(new Error('provider policy failure'));
    const { result, rerender } = renderHook(({ image }) => useGeneration({
      appMode: 'ANNOTATE', tool: Tool.BRUSH, prompt: 'Change the marked part', promptPrefix: '', apiProvider: 'fal', fal: createFalStub(),
      selection: createSelectionStub({ primaryImageId: image.id, primaryImage: image, activePrimaryImage: image, selectedImageIds: [image.id], primarySelectionMediaType: 'image' }),
      images: [image], paths: [canvasStroke], videoNegativePrompt: '', setError: vi.fn(), setIsLoading: vi.fn(),
      setFalJobs: update => { jobs = typeof update === 'function' ? update(jobs) : update; },
      setState: createStateHarness().setState, setToastMessage: vi.fn(), setTool: vi.fn(),
    }), { initialProps: { image: primary } });

    await act(async () => { await result.current.handleGenerate(); });
    const saved = jobs[0].retryInputs;
    expect(saved).toMatchObject({ editPaths: [pictureStroke], editPathSpace: 'picture' });
    rerender({ image: { ...primary, x: 900 } });
    await act(async () => { await result.current.handleGenerate(saved, { retryJobId: jobs[0].id }); });
    rerender({ image: primary });
    await act(async () => { await result.current.handleGenerate({ ...saved!, editPaths: [canvasStroke], editPathSpace: undefined }, { retryJobId: jobs[0].id }); });

    expect(vi.mocked(generateFalImageEdit).mock.calls.map(([params]) => params.paths)).toEqual([[pictureStroke], [pictureStroke], [pictureStroke]]);
  });

  it.each([
    NANO_BANANA_PRO_EDIT_MODEL_ID,
    TOKENHUB_GPT_IMAGE_25_MODEL_ID,
    TOKENHUB_NANO_BANANA_21_MODEL_ID,
  ])('does not submit a prepared %s edit after its workspace closes and another opens', async modelId => {
    const closeFirst = beginWorkspaceSession();
    let closeSecond: (() => void) | undefined;
    const primary = buildCanvasImage('first-project-primary');
    const reference = { ...buildCanvasImage('first-project-reference'), rotation: 90 };
    let finishPreparation!: (value: Awaited<ReturnType<typeof mediaService.rasterizeImages>>) => void;
    const preparation = new Promise<Awaited<ReturnType<typeof mediaService.rasterizeImages>>>(resolve => { finishPreparation = resolve; });
    const rasterize = vi.spyOn(mediaService, 'rasterizeImages').mockReturnValue(preparation);
    const state = createStateHarness();
    const { result, unmount } = renderHook(() => useGeneration({
      appMode: 'CANVAS', tool: Tool.SELECTION, prompt: 'Old project edit', promptPrefix: '', apiProvider: 'fal',
      fal: createFalStub({ falImageModelId: modelId }), selection: createSelectionStub({
        primaryImageId: primary.id, primaryImage: primary, activePrimaryImage: primary,
        primarySelectionMediaType: 'image', selectedImageIds: [primary.id], referenceImageIds: [reference.id],
      }), images: [primary, reference], paths: [], videoNegativePrompt: '',
      setError: vi.fn(), setIsLoading: vi.fn(), setFalJobs: vi.fn(), setState: state.setState,
      setToastMessage: vi.fn(), setTool: vi.fn(),
    }));
    try {
      const run = result.current.handleGenerate();
      await vi.waitFor(() => expect(rasterize).toHaveBeenCalledOnce());
      unmount();
      closeFirst();
      closeSecond = beginWorkspaceSession();
      await act(async () => { finishPreparation({ ...reference, mediaType: 'image', isPlaying: false, hasAudio: false }); await run; });
      expect(generateFalImageEdit).not.toHaveBeenCalled();
      expect(generateTokenHubImageEdit).not.toHaveBeenCalled();
      expect(generateTokenHubNanoBananaEdit).not.toHaveBeenCalled();
      expect(state.setState).not.toHaveBeenCalled();
    } finally {
      unmount(); closeFirst(); closeSecond?.();
    }
  });

});
