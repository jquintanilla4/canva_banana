import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../localization/LocaleProvider';
import { PromptBarSettingsPopover } from '../../components/PromptBarSettingsPopover';
import type { PromptBarSettingsPopoverControl } from '../../components/promptBarControls';
import { NANO_BANANA_3_DEFAULTS, NANO_BANANA_3_ENDPOINTS, NANO_BANANA_3_MODEL_ID, type NanoBanana3Settings } from '../../services/nanoBanana3Config';
import { buildNanoBanana3Controls } from '../../services/promptBar/nanoBanana3Controls';
import { resolveNanoBanana3Operation } from '../../services/nanoBanana3Operation';
import { runNanoBanana3 } from '../../services/falService';
import * as mediaService from '../../services/mediaService';
import { Tool, type CanvasImage, type FalQueueJob } from '../../types';
import type { AppState } from '../useCanvasHistory';
import { useFalSettings } from '../useFalSettings';
import { useGeneration } from '../useGeneration';
import { useSelectionState } from '../useSelectionState';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';

vi.mock('../../services/falService', async () => {
  const actual = await vi.importActual<typeof import('../../services/falService')>('../../services/falService');
  return {
    ...actual,
    runNanoBanana3: vi.fn(),
  };
});

const makeImageItem = (id: string, x = 0, y = 0, width = 200, height = 100): CanvasImage => {
  const element = document.createElement('img');
  Object.defineProperty(element, 'naturalWidth', { value: width, configurable: true });
  Object.defineProperty(element, 'naturalHeight', { value: height, configurable: true });
  return {
    id,
    mediaType: 'image',
    element,
    file: new File(['png'], `${id}.png`, { type: 'image/png' }),
    x,
    y,
    width,
    height,
    rotation: 0,
    naturalWidth: width,
    naturalHeight: height,
    isPlaying: false,
    hasAudio: false,
  };
};

const makeVideoItem = (id: string): CanvasImage => {
  const element = document.createElement('video');
  return {
    id,
    mediaType: 'video',
    element,
    file: new File([new Uint8Array(64)], `${id}.mp4`, { type: 'video/mp4' }),
    x: 0,
    y: 0,
    width: 320,
    height: 180,
    rotation: 0,
    naturalWidth: 1280,
    naturalHeight: 720,
    isPlaying: false,
    hasAudio: false,
  };
};

describe('NanoBanana 3 generation orchestration and Advanced popover UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(mediaService, 'prepareGeneratedImage').mockImplementation(async (dataUrl: string) => {
      const element = document.createElement('img');
      Object.defineProperty(element, 'naturalWidth', { value: 200, configurable: true });
      Object.defineProperty(element, 'naturalHeight', { value: 100, configurable: true });
      return { image: element, file: new File([dataUrl], 'out.png', { type: 'image/png' }) };
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each(['upsample', 'segment', 'layerDecomposition', 'densePerception', 'svgLayering'] as const)(
    'retries %s from an endpoint alone without inheriting live settings',
    route => {
      const source = makeImageItem('source');
      const operation = resolveNanoBanana3Operation({
        request: {
          kind: route === 'layerDecomposition' ? 'layerize' : route === 'upsample' ? 'upscale' : 'image_edit',
          provider: 'fal', modelId: NANO_BANANA_3_ENDPOINTS[route], prompt: 'Poster', primaryImageId: source.id,
        },
        settings: NANO_BANANA_3_DEFAULTS, numImages: 4, editAppMode: 'CANVAS', editTool: Tool.PAN,
        prompt: 'Poster', userPrompt: 'Poster', images: [source], selectedImageIds: [], referenceImageIds: [],
        primaryImageId: null, sourceVideoId: null, paths: [], renderMessage: String,
      });
      expect(operation.runSettings.route).toBe(route);
      expect(operation.generation.primaryImageId).toBe(source.id);
    },
  );

  it('keeps ordered SVG references and uses the original SVG for placement and replay', async () => {
    const first = makeImageItem('first');
    const second = makeImageItem('second');
    const args = {
      settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'svg' }, numImages: 1, editAppMode: 'CANVAS', editTool: Tool.SELECTION,
      prompt: 'Poster', userPrompt: 'Poster', images: [first, second], selectedImageIds: [second.id, first.id],
      referenceImageIds: [first.id], primaryImageId: second.id, sourceVideoId: null, paths: [], renderMessage: String,
    } as const;
    const op = resolveNanoBanana3Operation(args);
    const svg = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg"/>');
    vi.mocked(runNanoBanana3).mockResolvedValueOnce({ imageBase64: svg.split(',')[1], imagesBase64: [svg.split(',')[1]], imageDataUrls: [svg], text: '' });
    const result = await op.execute({});
    expect(vi.mocked(runNanoBanana3).mock.calls[0][0].referenceImages).toEqual([second.element, first.element]);
    expect(mediaService.prepareGeneratedImage).toHaveBeenCalledWith(svg, 'preserve-original');
    const request = result.images[0].metadata?.generation;
    expect(request).toMatchObject({ primaryImageId: second.id, referenceImageIds: [first.id], falOptions: { nanoBanana3: { mode: 'svg' } } });
    expect(resolveNanoBanana3Operation({ ...args, request, selectedImageIds: [] }).runSettings.route).toBe('svgLayering');
    expect(resolveNanoBanana3Operation({
      ...args, primaryImageId: null, selectedImageIds: [], referenceImageIds: [],
    }).generation.kind).toBe('text_to_image');
    expect(() => resolveNanoBanana3Operation({
      ...args, settings: { ...NANO_BANANA_3_DEFAULTS, mode: 'upsample', resolution: '8K' },
      renderMessage: message => typeof message === 'string' ? message : message.key,
    })).toThrow('model.status.nb3Upsample8kSource');
  });

  it('stacks layer-decomposition outputs pixel-registered at one origin next to the source image', async () => {
    const source = makeImageItem('source-1', 10, 20, 200, 100);
    let state: AppState = {
      images: [source],
      notes: [],
      paths: [],
      nodeGraph: EMPTY_NODE_GRAPH,
    };
    const setState = vi.fn((updater: AppState | ((prev: AppState) => AppState)) => {
      state = typeof updater === 'function' ? updater(state) : updater;
    });
    const setFalJobs = vi.fn((updater: FalQueueJob[] | ((prev: FalQueueJob[]) => FalQueueJob[])) => (
      typeof updater === 'function' ? updater([]) : updater
    ));

    vi.mocked(runNanoBanana3).mockResolvedValueOnce({
      imageBase64: 'Ymc=',
      imagesBase64: ['Ymc=', 'Zmcx', 'Zmcy'],
      imageDataUrls: ['data:image/png;base64,Ymc=', 'data:image/png;base64,Zmcx', 'data:image/png;base64,Zmcy'],
      text: '3 layers',
      requestId: 'req-layers',
    });

    const { result } = renderHook(() => {
      const fal = useFalSettings({ apiProvider: 'fal' });
      const selection = useSelectionState({
        images: state.images,
        apiProvider: 'fal',
        fal,
        onError: vi.fn(),
        onReferenceLimit: vi.fn(),
      });
      const generation = useGeneration({
        apiProvider: 'fal',
        appMode: 'CANVAS',
        tool: Tool.SELECTION,
        setTool: vi.fn(),
        prompt: '',
        fal,
        selection,
        images: state.images,
        paths: [],
        setState,
        setIsLoading: vi.fn(),
        setError: vi.fn(),
        setFalJobs,
        setToastMessage: vi.fn(),
        videoNegativePrompt: '',
      });
      return { fal, selection, generation };
    });

    act(() => {
      result.current.fal.handleFalModelChange(NANO_BANANA_3_MODEL_ID);
      result.current.fal.handleNanoBanana3Change({ ...NANO_BANANA_3_DEFAULTS, mode: 'layers', numLayers: 3 });
      result.current.selection.replaceCanvasSelection([source.id]);
    });

    await act(async () => {
      await result.current.generation.handleGenerate();
    });

    expect(runNanoBanana3).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({
          route: 'layerDecomposition',
          endpoint: NANO_BANANA_3_ENDPOINTS.layerDecomposition,
          numLayers: 3,
        }),
        primaryImage: source.element,
      }),
      expect.any(Object),
    );
    const placedLayers = state.images.slice(1);
    expect(placedLayers).toHaveLength(3);
    expect(placedLayers[0].x).toBeGreaterThanOrEqual(source.x + source.width + 20);
    expect(placedLayers[1].x).toBe(placedLayers[0].x);
    expect(placedLayers[1].y).toBe(placedLayers[0].y);
    expect(placedLayers[2].x).toBe(placedLayers[0].x);
    expect(placedLayers[2].y).toBe(placedLayers[0].y);
  });

  it('routes selected canvas video + still reference images to video-to-image and batch images to upsample', async () => {
    const video = makeVideoItem('vid-1');
    const refImg = makeImageItem('img-1', 400, 0, 200, 100);
    const secondImg = makeImageItem('img-2', 700, 0, 200, 100);
    let state: AppState = {
      images: [video, refImg, secondImg],
      notes: [],
      paths: [],
      nodeGraph: EMPTY_NODE_GRAPH,
    };
    const setState = vi.fn((updater: AppState | ((prev: AppState) => AppState)) => {
      state = typeof updater === 'function' ? updater(state) : updater;
    });

    vi.mocked(runNanoBanana3).mockResolvedValue({
      imageBase64: 'b3V0',
      imagesBase64: ['b3V0'],
      imageDataUrls: ['data:image/jpeg;base64,b3V0'],
      text: '',
      requestId: 'req-ok',
    });

    const { result } = renderHook(() => {
      const fal = useFalSettings({ apiProvider: 'fal' });
      const selection = useSelectionState({
        images: state.images,
        apiProvider: 'fal',
        fal,
        onError: vi.fn(),
        onReferenceLimit: vi.fn(),
      });
      const generation = useGeneration({
        apiProvider: 'fal',
        appMode: 'CANVAS',
        tool: Tool.SELECTION,
        setTool: vi.fn(),
        prompt: 'Movie key art',
        fal,
        selection,
        images: state.images,
        paths: [],
        setState,
        setIsLoading: vi.fn(),
        setError: vi.fn(),
        setFalJobs: vi.fn(),
        setToastMessage: vi.fn(),
        videoNegativePrompt: '',
      });
      return { fal, selection, generation };
    });

    act(() => {
      result.current.fal.handleFalModelChange(NANO_BANANA_3_MODEL_ID);
      result.current.selection.handleImageSelection(video.id);
    });
    act(() => {
      result.current.selection.handleImageSelection(refImg.id, { reference: true });
    });

    expect(result.current.selection.sourceVideoId).toBe(video.id);
    await act(async () => {
      await result.current.generation.handleGenerate();
    });

    expect(runNanoBanana3).toHaveBeenLastCalledWith(
      expect.objectContaining({
        prompt: 'Movie key art',
        settings: expect.objectContaining({ route: 'videoToImage', endpoint: NANO_BANANA_3_ENDPOINTS.videoToImage }),
        sourceVideoFile: video.file,
        referenceImages: [refImg.element],
      }),
      expect.any(Object),
    );

    act(() => {
      result.current.fal.handleNanoBanana3Change({ ...NANO_BANANA_3_DEFAULTS, mode: 'upsample', resolution: '4K' });
      result.current.selection.replaceCanvasSelection([refImg.id, secondImg.id]);
    });

    await act(async () => {
      await result.current.generation.handleGenerate();
    });

    expect(runNanoBanana3).toHaveBeenLastCalledWith(
      expect.objectContaining({
        prompt: '',
        settings: expect.objectContaining({ route: 'upsample', endpoint: NANO_BANANA_3_ENDPOINTS.upsample, resolution: '4K' }),
        upsampleImages: [refImg.element, secondImg.element],
      }),
      expect.any(Object),
    );
    expect(state.images[state.images.length - 1].metadata?.prompt).toBe('');
  });

  it('retries saved NanoBanana 3 layer-decomposition without triggering Seedream 5.5 and rejects deleted-source retries', async () => {
    const source = makeImageItem('source-1', 10, 20, 200, 100);
    const video = makeVideoItem('vid-1');
    let state: AppState = {
      images: [source, video],
      notes: [],
      paths: [],
      nodeGraph: EMPTY_NODE_GRAPH,
    };
    const setState = vi.fn((updater: AppState | ((prev: AppState) => AppState)) => {
      state = typeof updater === 'function' ? updater(state) : updater;
    });
    const setError = vi.fn();

    vi.mocked(runNanoBanana3).mockResolvedValue({
      imageBase64: 'Ymc=',
      imagesBase64: ['Ymc=', 'Zmcx', 'Zmcy'],
      imageDataUrls: ['data:image/png;base64,Ymc=', 'data:image/png;base64,Zmcx', 'data:image/png;base64,Zmcy'],
      text: '',
      requestId: 'req-retry-layers',
    });

    const { result, rerender } = renderHook(({ images, tool }: { images: CanvasImage[]; tool: Tool }) => {
      const fal = useFalSettings({ apiProvider: 'fal' });
      const selection = useSelectionState({
        images,
        apiProvider: 'fal',
        fal,
        onError: vi.fn(),
        onReferenceLimit: vi.fn(),
      });
      const generation = useGeneration({
        apiProvider: 'fal',
        appMode: 'CANVAS',
        tool,
        setTool: vi.fn(),
        prompt: '',
        fal,
        selection,
        images,
        paths: [],
        setState,
        setIsLoading: vi.fn(),
        setError,
        setFalJobs: vi.fn(),
        setToastMessage: vi.fn(),
        videoNegativePrompt: '',
      });
      return { fal, selection, generation };
    }, { initialProps: { images: state.images, tool: Tool.PAN } });

    await act(async () => {
      await result.current.generation.handleGenerate({
        kind: 'layerize',
        prompt: '',
        provider: 'fal',
        modelId: NANO_BANANA_3_MODEL_ID,
        modelLabel: 'NanoBanana 3',
        modelMode: 'image',
        primaryImageId: source.id,
        falOptions: { nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'layers', numLayers: 3 } },
      });
    });

    expect(runNanoBanana3).toHaveBeenCalledTimes(1);
    expect(runNanoBanana3).toHaveBeenLastCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ route: 'layerDecomposition', numLayers: 3 }),
        primaryImage: source.element,
      }),
      expect.any(Object),
    );
    expect(setError).not.toHaveBeenCalledWith(expect.stringMatching(/Seedream 5\.5/i));

    rerender({ images: [], tool: Tool.SELECTION });
    vi.mocked(runNanoBanana3).mockClear();
    setError.mockClear();

    await act(async () => {
      await result.current.generation.handleGenerate({
        kind: 'image_edit',
        prompt: 'Add sunset light',
        provider: 'fal',
        modelId: NANO_BANANA_3_MODEL_ID,
        modelLabel: 'NanoBanana 3',
        modelMode: 'image',
        primaryImageId: source.id,
        falOptions: { nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'create' } },
      });
    });
    expect(runNanoBanana3).not.toHaveBeenCalled();
    expect(setError).toHaveBeenCalledWith(expect.stringMatching(/select an image to edit/i));

    setError.mockClear();
    await act(async () => {
      await result.current.generation.handleGenerate({
        kind: 'image_edit',
        prompt: 'Movie key art',
        provider: 'fal',
        modelId: NANO_BANANA_3_MODEL_ID,
        modelLabel: 'NanoBanana 3',
        modelMode: 'image',
        sourceVideoId: video.id,
        falOptions: { nanoBanana3: { ...NANO_BANANA_3_DEFAULTS, mode: 'create' } },
      });
    });
    expect(runNanoBanana3).not.toHaveBeenCalled();
    expect(setError).toHaveBeenCalledWith(expect.stringMatching(/source video/i));
  });

  it('keeps the selected primary still image when using a Video URL and blocks >14 images before queueing', async () => {
    const manyImages = Array.from({ length: 15 }, (_, index) => makeImageItem(`img-${index + 1}`, index * 20, 0));
    const setError = vi.fn();
    vi.mocked(runNanoBanana3).mockResolvedValue({
      imageBase64: 'b3V0',
      imagesBase64: ['b3V0'],
      imageDataUrls: ['data:image/png;base64,b3V0'],
      text: '',
      requestId: 'req-vurl',
    });

    const { result } = renderHook(() => {
      const fal = useFalSettings({ apiProvider: 'fal' });
      const selection = useSelectionState({
        images: manyImages,
        apiProvider: 'fal',
        fal,
        onError: vi.fn(),
        onReferenceLimit: vi.fn(),
      });
      const generation = useGeneration({
        apiProvider: 'fal',
        appMode: 'CANVAS',
        tool: Tool.SELECTION,
        setTool: vi.fn(),
        prompt: 'Poster from clip',
        fal,
        selection,
        images: manyImages,
        paths: [],
        setState: vi.fn(),
        setIsLoading: vi.fn(),
        setError,
        setFalJobs: vi.fn(),
        setToastMessage: vi.fn(),
        videoNegativePrompt: '',
      });
      return { fal, selection, generation };
    });

    act(() => {
      result.current.fal.handleFalModelChange(NANO_BANANA_3_MODEL_ID);
      result.current.fal.handleNanoBanana3Change({
        ...NANO_BANANA_3_DEFAULTS,
        videoUrl: 'https://youtube.com/watch?v=abc123',
      });
      result.current.selection.replaceCanvasSelection([manyImages[0].id]);
    });

    await act(async () => {
      await result.current.generation.handleGenerate();
    });

    expect(runNanoBanana3).toHaveBeenLastCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ route: 'videoToImage', videoUrl: 'https://youtube.com/watch?v=abc123' }),
        referenceImages: [manyImages[0].element],
      }),
      expect.any(Object),
    );

    vi.mocked(runNanoBanana3).mockClear();
    setError.mockClear();

    act(() => {
      result.current.fal.handleNanoBanana3Change({ ...NANO_BANANA_3_DEFAULTS });
      result.current.selection.replaceCanvasSelection(manyImages.map(img => img.id));
    });

    await act(async () => {
      await result.current.generation.handleGenerate();
    });

    expect(runNanoBanana3).not.toHaveBeenCalled();
    expect(setError).toHaveBeenCalledWith(expect.stringMatching(/14/));
  });

  const renderAdvancedSettings = () => {
    let current: NanoBanana3Settings = { ...NANO_BANANA_3_DEFAULTS, outputFormat: 'jpeg' };
    const onSettingsChange = vi.fn((next: NanoBanana3Settings) => {
      current = next;
    });
    const getPopoverControl = (): PromptBarSettingsPopoverControl => {
      const control = buildNanoBanana3Controls({
        settings: current,
        isEditing: false,
        hasCanvasVideo: false,
        isLoading: false,
        onSettingsChange,
      }).find((item): item is PromptBarSettingsPopoverControl => item.kind === 'settings-popover');
      if (!control) throw new Error('Missing NanoBanana 3 popover control');
      return control;
    };

    const popover = () => (
      <LocaleProvider standalone hasDesktopBridge={false}>
        <PromptBarSettingsPopover {...getPopoverControl()} />
      </LocaleProvider>
    );
    const { rerender } = render(popover());
    const trigger = screen.getByRole('button', { name: 'Advanced options' });
    return { trigger, settings: () => current, refresh: () => rerender(popover()) };
  };

  it('wraps both advanced fields while keeping newlines only in the system prompt', () => {
    const { trigger, settings, refresh } = renderAdvancedSettings();
    fireEvent.click(trigger);
    const prompt = screen.getByRole('textbox', { name: 'System prompt' });
    const url = screen.getByRole('textbox', { name: 'Video URL' });
    expect(prompt).toBeInstanceOf(HTMLTextAreaElement);
    expect(url).toBeInstanceOf(HTMLTextAreaElement);
    expect(url.getAttribute('inputmode')).toBe('url');
    fireEvent.change(prompt, { target: { value: 'Soft light\nKeep the lettering' } });
    refresh();
    expect(fireEvent.keyDown(url, { key: 'Enter' })).toBe(false);
    fireEvent.change(url, { target: { value: 'https://example.com/\nclip.mp4' } });
    expect(settings()).toMatchObject({
      systemPrompt: 'Soft light\nKeep the lettering',
      videoUrl: 'https://example.com/clip.mp4',
    });
  });

  it('counts and resets only advanced settings, preserving the inline image format', () => {
    const { trigger, settings, refresh } = renderAdvancedSettings();
    expect(trigger.classList.contains('bg-blue-600')).toBe(true);
    fireEvent.click(trigger);
    expect(trigger.classList.contains('bg-blue-700')).toBe(true);
    expect(screen.queryByText('Format')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();

    fireEvent.click(screen.getByLabelText(/Image search/i));
    expect(settings().imageSearch).toBe(true);
    refresh();

    expect(trigger.textContent).toBe('Advanced');
    expect(screen.getByRole('heading').textContent).toContain('1');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(settings()).toMatchObject({ outputFormat: 'jpeg', imageSearch: false });
    fireEvent.click(screen.getByRole('button', { name: 'Close advanced options' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
