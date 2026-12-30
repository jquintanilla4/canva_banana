import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode, type ComponentProps } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Canvas, type CanvasEditApi, type CanvasViewState } from '../Canvas';
import { createValueStore } from '../../utils/valueStore';
import { Tool, type CanvasImage, type CanvasNote } from '../../types';
import { createLazyVideoFromUrl, isVideoPlaybackUnavailable, markVideoPlaybackUnavailable } from '../../services/mediaService';
import { getGenerationTransferBlockReason } from '../../utils/generationPromptBarTransfer';
import * as canvasRenderer from '../canvas/render/drawCanvas';
import * as imageLodCache from '../canvas/render/imageLodCache';
import * as videoFrameService from '../../services/videoFrame';
import { useCanvasItemActions } from '../../hooks/useCanvasItemActions';
import { createItemActions } from '../../test/canvasItemActions';

type CanvasProps = ComponentProps<typeof Canvas>;

const buildCanvasProps = (overrides: Partial<CanvasProps> = {}): CanvasProps => ({
  images: [],
  onImagesChange: vi.fn(),
  notes: [],
  onNotesChange: vi.fn(),
  tool: Tool.SELECTION,
  appMode: 'CANVAS',
  paths: [],
  onPathsChange: vi.fn(),
  brushSize: 10,
  eraserSize: 10,
  brushColor: '#000000',
  selectedImageIds: [],
  referenceImageIds: [],
  referenceVideoIds: [],
  referenceAudioIds: [],
  referenceImageOrderLabels: null,
  disabledMediaIds: [],
  elementImageIds: [],
  elementImageOrderLabels: null,
  videoLastFrameImageId: null,
  sourceVideoId: null,
  tailSelectionEnabled: false,
  isKlingO3VideoInputMode: false,
  isKlingO3ReferenceMode: false,
  isSeedance15FflfMode: false,
  isKlingV3ControlVideoInputMode: false,
  isVeo31ExtendMode: false,
  isWanAnimateVideoInputMode: false,
  isWan27VideoMode: false,
  onError: vi.fn(),
  onMediaPlaybackRejected: vi.fn(),
  onImageSelect: vi.fn(),
  onSelectionReplace: vi.fn(),
  zoomToFitTrigger: 0,
  zoomToSelectionTrigger: 0,
  zoomInTrigger: 0,
  zoomOutTrigger: 0,
  trackpadMode: false,
  panToAnchorRequest: null,
  onFilesDrop: vi.fn(),
  onLinkDrop: vi.fn(),
  onAnchorNoteCreate: vi.fn(),
  onAnchorClick: vi.fn(),
  itemActions: createItemActions(),
  isImageOverlapping: false,
  canMoveUp: false,
  canMoveDown: false,
  cropMode: null,
  onCropRectChange: vi.fn(),
  onConfirmCrop: vi.fn(),
  onCancelCrop: vi.fn(),
  showMetadataOverlay: false,
  transformMode: null,
  onExitTransform: vi.fn(),
  onCommit: vi.fn(),
  ...overrides,
});

const dragCanvas = (
  root: HTMLElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
  button = 0,
  modifiers: Pick<MouseEventInit, 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'> = {},
) => {
  fireEvent.mouseDown(root, { clientX: from.x, clientY: from.y, button, ...modifiers }); // Start the gesture from the canvas root.
  fireEvent.mouseMove(root, { clientX: to.x, clientY: to.y, button, ...modifiers }); // Move the pointer to update pan state.
  fireEvent.mouseUp(root, { clientX: to.x, clientY: to.y, button, ...modifiers }); // Finish the gesture and flush commit logic.
};

const buildImage = (id = 'image-1'): CanvasImage => ({
  id,
  element: document.createElement('img'),
  mediaType: 'image',
  x: 10,
  y: 10,
  width: 100,
  height: 80,
  rotation: 0,
  naturalWidth: 100,
  naturalHeight: 80,
  file: new File(['image'], `${id}.png`, { type: 'image/png' }),
});

const buildVideo = (id = 'video-1'): CanvasImage => {
  const video = document.createElement('video');
  video.play = vi.fn().mockResolvedValue(undefined); // Let the test verify restored playback without real browser media.
  video.pause = vi.fn(); // Let the test verify cleanup without real browser playback.
  video.muted = false;
  video.volume = 1;

  return {
    id,
    element: video,
    mediaType: 'video',
    x: 10,
    y: 10,
    width: 100,
    height: 80,
    rotation: 0,
    naturalWidth: 100,
    naturalHeight: 80,
    file: new File(['video'], `${id}.mp4`, { type: 'video/mp4' }),
    isPlaying: true,
    hasAudio: true,
  };
};

const buildAudio = (id = 'audio-1'): CanvasImage => {
  const waveform = document.createElement('img');
  const audio = document.createElement('audio');
  audio.play = vi.fn().mockResolvedValue(undefined); // Let tests control browser playback policy.
  audio.pause = vi.fn(); // Let tests verify cleanup without real browser playback.

  return {
    id,
    element: waveform,
    mediaType: 'audio',
    x: 10,
    y: 10,
    width: 100,
    height: 40,
    rotation: 0,
    naturalWidth: 100,
    naturalHeight: 40,
    file: new File(['audio'], `${id}.wav`, { type: 'audio/wav' }),
    isPlaying: true,
    hasAudio: true,
    audioElement: audio,
    audioDuration: 1,
    currentPlaybackTime: 0,
  };
};

const buildNote = (id = 'note-1'): CanvasNote => ({
  id,
  text: 'Selected note',
  label: 1,
  anchor: { x: 240, y: 140 },
});

describe('Canvas selection temporary pan', () => {
  afterEach(cleanup); // Unmount every Canvas so gesture timers and animation frames are canceled.

  beforeAll(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: vi.fn(() => null),
      configurable: true,
    }); // jsdom has no real canvas context.
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      value: vi.fn(),
      configurable: true,
    }); // Canvas unmount pauses media, which jsdom does not implement.
    // Pan/zoom state flushes inside a rAF callback, so interaction tests need it to run
    // synchronously; the depth guard still breaks self-rescheduling playback loops.
    let rafDepth = 0;
    Object.defineProperty(globalThis, 'requestAnimationFrame', {
      value: vi.fn((callback: FrameRequestCallback): number => {
        if (rafDepth > 2) return 0;
        rafDepth += 1;
        try {
          callback(performance.now());
        } finally {
          rafDepth -= 1;
        }
        return 0;
      }),
      configurable: true,
    });
    Object.defineProperty(globalThis, 'cancelAnimationFrame', {
      value: vi.fn(),
      configurable: true,
    }); // Match the no-op RAF stub.
  });

  it('prewarms the replacement image cache during a StrictMode remount', () => {
    const prewarmSpy = vi.spyOn(imageLodCache, 'prewarmImageLodCache');
    const image = buildImage();

    render(
      <StrictMode>
        <Canvas {...buildCanvasProps({ images: [image] })} />
      </StrictMode>,
    );

    const prewarmCalls = prewarmSpy.mock.calls.length;
    prewarmSpy.mockRestore();
    expect(prewarmCalls).toBe(2); // Initial cache plus the StrictMode replacement.
  });

  const buildDraftVideo = (y: number): CanvasImage => ({
    ...buildImage('draft-video'),
    y,
    mediaType: 'video',
    element: document.createElement('video'),
    metadata: {
      source: 'generated',
      generation: {
        kind: 'video',
        prompt: 'draft',
        provider: 'fal',
        seedanceDraft: { provider: 'fal', requestId: 'draft-1', expiresAt: Date.now() + 60_000 },
      },
    },
  });
  const renderDraftGroupAbove = (draftVideo: CanvasImage) => {
    render(<Canvas {...buildCanvasProps({
      images: [draftVideo],
      selectedImageIds: [draftVideo.id],
      itemActions: createItemActions({ onRenderSeedanceDraft: vi.fn() }),
    })} />);
    return screen.getByRole('group', { name: 'Render Seedance Draft' }).parentElement?.parentElement as HTMLElement;
  };

  it('attaches the draft render buttons above the selected draft video', () => {
    const draftVideo = buildDraftVideo(400);
    const above = renderDraftGroupAbove(draftVideo);
    const below = screen.getByRole('button', { name: 'Metadata to Prompt Bar' }).closest('[style*="absolute"]') as HTMLElement;

    expect(above.style.transform).toBe('translate(-50%, -100%)');
    expect(above.style.left).toBe(below.style.left);
    expect(parseFloat(below.style.top) - parseFloat(above.style.top)).toBeCloseTo(draftVideo.height + 28);
  });

  it('keeps the draft render buttons on screen when the video top is scrolled out of view', () => {
    const above = renderDraftGroupAbove(buildDraftVideo(-500));

    expect(above.style.top).toBe('120px');
  });

  it('offers the icon-only layer editor beside crop only for a single selected SVG', () => {
    const svg = { ...buildImage('vector'), file: new File(['<svg/>'], 'art.svg', { type: 'image/svg+xml' }) };
    const raster = buildImage('photo');
    const onEditSvg = vi.fn();
    const props = buildCanvasProps({ images: [raster, svg], selectedImageIds: [svg.id], itemActions: createItemActions({ onEditSvg }) });
    const { rerender } = render(<Canvas {...props} />);
    const actions = within(screen.getByRole('group', { name: 'Selected SVG vector image' }));
    const edit = actions.getByRole('button', { name: 'Edit SVG layers' });
    expect(edit.textContent).toBe('');
    expect(edit.querySelector('svg')).not.toBeNull();
    expect(edit.className).toBe(actions.getByRole('button', { name: 'Crop Image' }).className);
    fireEvent.click(edit);
    expect(onEditSvg).toHaveBeenCalledWith(svg);

    for (const ids of [[raster.id], [svg.id, raster.id], []]) {
      rerender(<Canvas {...props} selectedImageIds={ids} />);
      expect(screen.queryByRole('button', { name: 'Edit SVG layers' })).toBeNull();
    }
  });

  it('enables prompt copy from saved generation metadata', () => {
    const onImagePromptCopy = vi.fn();
    const generatedImage = {
      ...buildImage('generated-1'),
      metadata: {
        source: 'generated' as const,
        generation: {
          kind: 'text_to_image' as const,
          prompt: 'A saved generation prompt',
          provider: 'fal' as const,
        },
      },
    };

    render(<Canvas {...buildCanvasProps({
      images: [generatedImage],
      selectedImageIds: ['generated-1'],
      itemActions: createItemActions({ onImagePromptCopy }),
    })} />);

    const copyButton = screen.getByRole('button', { name: 'Copy Generation Prompt' }) as HTMLButtonElement;
    fireEvent.click(copyButton);

    expect(copyButton.disabled).toBe(false);
    expect(onImagePromptCopy).toHaveBeenCalledWith('generated-1');
  });

  it('sends saved generation metadata to the prompt bar action', () => {
    const onMetadataToPromptBar = vi.fn();
    const generatedImage = {
      ...buildImage('generated-1'),
      metadata: {
        source: 'generated' as const,
        generation: {
          kind: 'text_to_image' as const,
          prompt: 'Restore this prompt',
          provider: 'fal' as const,
          modelId: 'fal-ai/flux/dev',
          modelMode: 'image' as const,
        },
      },
    };

    const { container } = render(<Canvas {...buildCanvasProps({
      images: [generatedImage],
      selectedImageIds: ['generated-1'],
      itemActions: createItemActions({ onMetadataToPromptBar }),
    })} />);

    const metadataButton = within(container).getByRole('button', { name: 'Metadata to Prompt Bar' }) as HTMLButtonElement;
    fireEvent.click(metadataButton);

    expect(metadataButton.disabled).toBe(false);
    expect(onMetadataToPromptBar).toHaveBeenCalledWith('generated-1');
  });

  it('disables metadata transfer when selected media has no generation data', () => {
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [buildImage('imported-1')],
      selectedImageIds: ['imported-1'],
    })} />);

    expect((within(container).getByRole('button', { name: 'Metadata to Prompt Bar' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    'fal-ai/kling-video/o1/image-to-video',
    'fal-ai/kling-video/v3/pro',
  ])('disables metadata transfer and names the reason for retired %s', modelId => {
    const generated = buildImage('generated-1');
    generated.metadata = {
      source: 'generated',
      generation: {
        kind: 'video',
        prompt: 'Prompt from a retired model',
        provider: 'fal',
        modelId,
        modelMode: 'video',
      },
    };
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [generated],
      selectedImageIds: ['generated-1'],
      itemActions: createItemActions({ getMetadataTransferBlockReason: () => getGenerationTransferBlockReason(generated.metadata?.generation, { google: true, fal: true }) }),
    })} />);

    const button = within(container).getByRole('button', { name: 'Metadata to Prompt Bar' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true); // Blocking the click keeps the prompt bar from being cleared by a transfer that cannot finish.

    fireEvent.mouseEnter(button.parentElement as HTMLElement);

    expect(screen.getByRole('tooltip').textContent).toContain('Saved model is no longer available'); // The tooltip says why without renaming the control.
  });

  it('toggles favorites through the committed image mutation channel', () => {
    const image = buildImage();
    const onImagesChange = vi.fn();
    const onCommit = vi.fn();
    const FavoriteCanvas = ({ images }: { images: CanvasImage[] }) => {
      const itemActions = useCanvasItemActions({ ...createItemActions(), images, setLiveImages: onImagesChange, commit: onCommit });
      return <Canvas {...buildCanvasProps({ images, selectedImageIds: [image.id], onImagesChange, onCommit, itemActions })} />;
    };
    const { container, rerender } = render(<FavoriteCanvas images={[image]} />);
    const view = within(container);

    fireEvent.click(view.getByRole('button', { name: 'Add to Favorites' }));

    const favoriteImages = onImagesChange.mock.calls[0]?.[0] as CanvasImage[];
    expect(favoriteImages[0]?.isFavorite).toBe(true);
    expect(onCommit).toHaveBeenCalledWith({ images: favoriteImages });

    rerender(<FavoriteCanvas images={favoriteImages} />);
    fireEvent.click(view.getByRole('button', { name: 'Remove from Favorites' }));

    expect(onImagesChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: image.id, isFavorite: false }),
    ]);
  });

  it('hides selected media controls in presentation mode', () => {
    const generatedImage = {
      ...buildImage('generated-1'),
      metadata: {
        source: 'generated' as const,
        generation: {
          kind: 'text_to_image' as const,
          prompt: 'A saved generation prompt',
          provider: 'fal' as const,
        },
      },
    };

    const { container } = render(<Canvas {...buildCanvasProps({
      images: [generatedImage],
      selectedImageIds: ['generated-1'],
      isPresentationMode: true,
    })} />);
    const view = within(container);

    expect(view.queryByRole('button', { name: 'Copy Generation Prompt' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Metadata to Prompt Bar' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Crop Image' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Duplicate Media' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Add to Favorites' })).toBeNull();
  });

  it('pans without changing selection modifiers in presentation mode', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [buildImage()],
      notes: [buildNote()],
      onImageSelect,
      tailSelectionEnabled: true,
      isPresentationMode: true,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 20, y: 20 }, { x: 70, y: 85 }, 0, { shiftKey: true });
    fireEvent.mouseDown(root, { clientX: 20, clientY: 20, button: 0, altKey: true });
    fireEvent.mouseUp(root, { clientX: 20, clientY: 20, button: 0, altKey: true });
    dragCanvas(root, { x: 0, y: 0 }, { x: 420, y: 320 }, 0, { metaKey: true });

    expect(root.dataset.canvasPan).toBe('470 385');
    expect(onImageSelect).not.toHaveBeenCalled();
  });

  it('pauses an unselected playing video from its hover controls without selecting it', () => {
    const video = buildVideo();
    if (!(video.element instanceof HTMLVideoElement)) throw new Error('Expected a video fixture');
    Object.defineProperty(video.element, 'paused', { value: false });
    video.element.muted = true;
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({ images: [video], onImageSelect })} />);
    const root = container.querySelector('[data-canvas-root="true"]');
    if (!root) throw new Error('Expected the canvas root');

    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    fireEvent.mouseMove(root, { clientX: 25, clientY: 30 });
    expect(video.element.muted).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(video.element.pause).toHaveBeenCalledOnce();
    expect(onImageSelect).not.toHaveBeenCalled();

    fireEvent.mouseMove(root, { clientX: 250, clientY: 150 });
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    expect(video.element.muted).toBe(true);
  });

  it('gives its sound to a clip pointed at in the node view, and is quiet while a preview plays there', () => {
    const video = buildVideo();
    const element = video.element as HTMLVideoElement;
    element.muted = true;
    const viewApiRef: { current: CanvasEditApi | null } = { current: null };
    const { container } = render(<Canvas {...buildCanvasProps({ images: [video], viewApiRef })} />);
    act(() => viewApiRef.current?.setSoundFocus({ clipId: video.id }));
    expect(element.muted).toBe(false);
    act(() => viewApiRef.current?.setSoundFocus(null));
    expect(element.muted).toBe(true);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;
    fireEvent.mouseMove(root, { clientX: 25, clientY: 30 });
    expect(element.muted).toBe(false);
    act(() => viewApiRef.current?.setSoundFocus('preview'));
    expect(element.muted).toBe(true);
  });

  it('refreshes video hover audio when a pan gesture ends', () => {
    const videoImage = buildVideo();
    const videoElement = videoImage.element as HTMLVideoElement;
    const { container } = render(<Canvas {...buildCanvasProps({ images: [videoImage], tool: Tool.PAN })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 20, y: 20 }, { x: 70, y: 70 });

    expect(videoElement.muted).toBe(false);
    expect(videoElement.volume).toBe(1);
  });

  it('does not clear selection with Escape in presentation mode', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [buildImage()],
      notes: [buildNote()],
      selectedImageIds: ['image-1'],
      onImageSelect,
      isPresentationMode: true,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.keyDown(root, { key: 'Escape' });

    expect(onImageSelect).not.toHaveBeenCalled();
  });

  it('temporarily pans while space is held and returns to selection on keyup', () => {
    const { container } = render(<Canvas {...buildCanvasProps()} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    root.focus();
    expect(document.activeElement).toBe(root);
    expect(root.dataset.canvasPan).toBe('0 0');

    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    dragCanvas(root, { x: 100, y: 120 }, { x: 150, y: 185 });

    expect(root.dataset.canvasPan).toBe('50 65');

    fireEvent.keyUp(window, { key: ' ', code: 'Space' });
    dragCanvas(root, { x: 200, y: 220 }, { x: 260, y: 300 });

    expect(root.dataset.canvasPan).toBe('50 65');
  });

  it('does not activate temporary pan when a prompt textarea owns focus', () => {
    const { container } = render(<><Canvas {...buildCanvasProps()} /><textarea aria-label="Prompt input" /></>);

    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;
    const promptInput = container.querySelector('textarea[aria-label="Prompt input"]') as HTMLTextAreaElement;

    promptInput.focus();
    expect(document.activeElement).toBe(promptInput);

    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    dragCanvas(root, { x: 160, y: 180 }, { x: 220, y: 260 });

    expect(root.dataset.canvasPan).toBe('0 0');
  });

  it('clears the temporary pan override when the window blurs', () => {
    const { container } = render(<Canvas {...buildCanvasProps()} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    root.focus();
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    fireEvent.blur(window);
    dragCanvas(root, { x: 100, y: 120 }, { x: 150, y: 185 });

    expect(root.dataset.canvasPan).toBe('0 0');
  });

  it('keeps middle mouse temporary free-selection panning intact', () => {
    const { container } = render(<Canvas {...buildCanvasProps()} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 120, y: 150 }, { x: 180, y: 230 }, 1);

    expect(root.dataset.canvasPan).toBe('60 80');
  });

  it.each([
    { label: 'Command in Selection', tool: Tool.SELECTION, modifiers: { metaKey: true } },
    { label: 'Control in Free Selection', tool: Tool.FREE_SELECTION, modifiers: { ctrlKey: true } },
  ])('selects multiple canvas items with $label marquee from empty canvas', ({ tool, modifiers }) => {
    const onImageSelect = vi.fn();
    const onSelectionReplace = vi.fn();
    const secondImage = { ...buildImage('image-2'), x: 240, y: 150 };
    const { container } = render(<Canvas {...buildCanvasProps({
      tool,
      images: [buildImage(), secondImage],
      onImageSelect,
      onSelectionReplace,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 0, y: 0 }, { x: 420, y: 320 }, 0, modifiers);
    expect(onSelectionReplace).toHaveBeenCalledWith(['image-1', 'image-2']);
    expect(onImageSelect).not.toHaveBeenCalled();
  });

  it('starts command-drag marquee selection when the gesture begins on an image', () => {
    const onImageSelect = vi.fn();
    const onSelectionReplace = vi.fn();
    const selectedImage = buildImage('image-1');
    const secondImage = { ...buildImage('image-2'), x: 180, y: 20 };
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [selectedImage, secondImage],
      selectedImageIds: ['image-1'],
      onImageSelect,
      onSelectionReplace,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 20, y: 20 }, { x: 300, y: 140 }, 0, { metaKey: true });

    expect(onSelectionReplace).toHaveBeenCalledWith(['image-1', 'image-2']);
    expect(onImageSelect).not.toHaveBeenCalled();
  });

  it('replaces prior image selections with command-drag marquee matches', () => {
    const onImageSelect = vi.fn();
    const onSelectionReplace = vi.fn();
    const insideImage = buildImage('image-1');
    const outsideImage = { ...buildImage('image-3'), x: 520, y: 420 };
    const outsideNote = { ...buildNote('note-3'), anchor: { x: 520, y: 420 } };
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [insideImage, outsideImage],
      notes: [outsideNote],
      selectedImageIds: ['image-3'],
      onImageSelect,
      onSelectionReplace,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 0, y: 0 }, { x: 140, y: 120 }, 0, { metaKey: true });

    expect(onSelectionReplace).toHaveBeenCalledWith(['image-1']);
    expect(onImageSelect).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'command', modifiers: { metaKey: true } },
    { label: 'control', modifiers: { ctrlKey: true } },
  ])('keeps $label-click image toggles when the pointer does not drag', ({ modifiers }) => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [buildImage()],
      onImageSelect,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 20, clientY: 20, button: 0, ...modifiers });
    fireEvent.mouseUp(root, { clientX: 20, clientY: 20, button: 0, ...modifiers });

    expect(onImageSelect).toHaveBeenCalledWith('image-1', { multi: true });
  });

  it('opens the note when its pin is command-clicked without dragging', () => {
    const onAnchorClick = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      notes: [buildNote()],
      onAnchorClick,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 240, clientY: 120, button: 0, metaKey: true });
    fireEvent.mouseUp(root, { clientX: 240, clientY: 120, button: 0, metaKey: true });

    expect(onAnchorClick).toHaveBeenCalledWith('note-1');
  });

  it('keeps free-selection selections while left-dragging empty canvas', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      tool: Tool.FREE_SELECTION,
      images: [buildImage()],
      notes: [buildNote()],
      selectedImageIds: ['image-1'],
      onImageSelect,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 700, y: 600 }, { x: 750, y: 660 });

    expect(root.dataset.canvasPan).toBe('50 60');
    expect(onImageSelect).not.toHaveBeenCalled();
  });

  it('keeps free-selection selections on left-click empty canvas', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      tool: Tool.FREE_SELECTION,
      selectedImageIds: ['image-1'],
      onImageSelect,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 260, clientY: 240, button: 0 });
    fireEvent.mouseUp(root, { clientX: 260, clientY: 240, button: 0 });

    expect(root.dataset.canvasPan).toBe('0 0');
    expect(onImageSelect).not.toHaveBeenCalled();
  });

  it('clears free-selection selections with right-click anywhere on the canvas surface', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      tool: Tool.FREE_SELECTION,
      images: [buildImage()],
      notes: [buildNote()],
      selectedImageIds: ['image-1'],
      onImageSelect,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 20, clientY: 20, button: 2 });
    fireEvent.mouseUp(root, { clientX: 20, clientY: 20, button: 2 });
    expect(onImageSelect).toHaveBeenCalledWith(null);
  });

  it('clears free-selection selections with right-drag without panning', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      tool: Tool.FREE_SELECTION,
      selectedImageIds: ['image-1'],
      onImageSelect,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    dragCanvas(root, { x: 260, y: 240 }, { x: 330, y: 310 }, 2);

    expect(root.dataset.canvasPan).toBe('0 0');
    expect(onImageSelect).toHaveBeenCalledTimes(1);
  });

  it('prevents the browser context menu during free-selection right-click deselect', () => {
    const { container } = render(<Canvas {...buildCanvasProps({ tool: Tool.FREE_SELECTION })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 260, clientY: 240 });

    root.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('still clears selections on selection-tool left-click empty canvas', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      selectedImageIds: ['image-1'],
      onImageSelect,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 260, clientY: 240, button: 0 });
    expect(onImageSelect).toHaveBeenCalledWith(null);
  });

  it('stops video playback without changing audio settings when a video is removed from the canvas', async () => {
    const videoImage = buildVideo();
    const videoElement = videoImage.element as HTMLVideoElement;
    const { rerender } = render(<Canvas {...buildCanvasProps({ images: [videoImage] })} />);
    videoElement.muted = false; // Simulate a hovered video that was playing with sound.
    videoElement.volume = 0.75; // Preserve the audible volume for undo restore.

    rerender(<Canvas {...buildCanvasProps({ images: [] })} />);

    await waitFor(() => {
      expect(videoElement.pause).toHaveBeenCalled();
    });
    expect(videoElement.muted).toBe(false);
    expect(videoElement.volume).toBe(0.75);
  });

  it('resumes a restored playing video muted after removal cleanup paused the DOM element', async () => {
    const videoImage = buildVideo();
    const videoElement = videoImage.element as HTMLVideoElement;
    const { rerender } = render(<Canvas {...buildCanvasProps({ images: [videoImage] })} />);

    await waitFor(() => {
      expect(videoElement.play).toHaveBeenCalled();
    });
    vi.mocked(videoElement.play).mockClear();
    vi.mocked(videoElement.play).mockImplementation(() => {
      expect(videoElement.muted).toBe(true); // Verify autoplay starts muted before browser policy checks.
      return Promise.resolve();
    });

    rerender(<Canvas {...buildCanvasProps({ images: [] })} />);

    await waitFor(() => {
      expect(videoElement.pause).toHaveBeenCalled();
    });
    videoElement.muted = false; // Simulate undoing a video that had been audible on hover.

    rerender(<Canvas {...buildCanvasProps({ images: [videoImage] })} />);

    await waitFor(() => {
      expect(videoElement.play).toHaveBeenCalled();
    });
    expect(videoElement.muted).toBe(true);
  });

  it('keeps Play fallback in the toolbar without a toolbar scrubber when the clip is too small for its transport', () => {
    const video = { ...buildVideo(), width: 24, height: 20, isPlaying: false, videoDuration: 10 };
    render(<Canvas {...buildCanvasProps({ images: [video], selectedImageIds: [video.id] })} />);
    expect(screen.queryByRole('slider', { name: 'Video playhead' })).toBeNull();
    expect(screen.queryByRole('slider', { name: 'Position in clip' })).toBeNull();
    expect(within(screen.getByRole('group')).getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  describe('the toolbar play fallback of a selected clip that has its own transport', () => {
    const clip = { width: 320, height: 240, isPlaying: false, videoDuration: 10 };
    const start = { x: 100, y: 100 };
    const end = { x: 200, y: 180 };
    const getToolbarPlayButton = () => within(screen.getByRole('group')).queryByRole('button', { name: 'Play' });
    const getToolbarSlider = () => within(screen.getByRole('group')).queryByRole('slider');
    const showClips = (clips: CanvasImage[]) => {
      const view = render(<Canvas {...buildCanvasProps({ images: clips, selectedImageIds: [clips[0].id], tool: Tool.SELECTION })} />);
      return view.container.querySelector('[data-canvas-root]') as HTMLElement;
    };

    it.each([
      ['the clip is dragged', start, { button: 0 }],
      ['the canvas is panned', start, { button: 1 }],
      ['a selection box is drawn', { x: 600, y: 500 }, { button: 0, metaKey: true }],
    ])('stays away while %s', (_name, from, init) => {
      const root = showClips([{ ...buildVideo(), ...clip }]);
      expect(getToolbarPlayButton()).toBeNull();
      expect(getToolbarSlider()).toBeNull();
      fireEvent.mouseDown(root, { clientX: from.x, clientY: from.y, ...init });
      fireEvent.mouseMove(root, { clientX: end.x, clientY: end.y, ...init });
      expect(screen.queryByRole('slider', { name: 'Video playhead' })).toBeNull();
      expect(getToolbarPlayButton()).toBeNull();
      expect(getToolbarSlider()).toBeNull();
      fireEvent.mouseUp(root, { clientX: end.x, clientY: end.y, ...init });
      expect(getToolbarPlayButton()).toBeNull();
    });

    it('stays away while Space is held to pan', () => {
      const root = showClips([{ ...buildVideo(), ...clip }]);
      fireEvent.mouseMove(root, { clientX: 100, clientY: 100 });
      expect(screen.getByRole('slider', { name: 'Video playhead' })).toBeTruthy();
      root.focus();
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(screen.queryByRole('slider', { name: 'Video playhead' })).toBeNull();
      expect(getToolbarPlayButton()).toBeNull();
      fireEvent.keyUp(window, { code: 'Space', key: ' ' });
      expect(getToolbarPlayButton()).toBeNull();
    });

    it('leaves the selected clip its own controls for the keyboard while the pointer is on another clip', () => {
      const root = showClips([{ ...buildVideo(), ...clip }, { ...buildVideo('video-2'), ...clip, x: 400 }]);
      const playhead = screen.getByRole('slider', { name: 'Video playhead' });
      playhead.focus();
      fireEvent.mouseMove(root, { clientX: 450, clientY: 100 });
      expect(screen.getAllByRole('slider', { name: 'Video playhead' })).toHaveLength(2);
      expect(screen.getAllByRole('button', { name: 'Play' })).toHaveLength(2);
      expect(playhead.parentElement?.className).toContain('opacity-0');
      expect(getToolbarPlayButton()).toBeNull();
      expect(document.activeElement).toBe(playhead);
      fireEvent.mouseMove(root, { clientX: 100, clientY: 100 });
      expect(screen.getAllByRole('slider', { name: 'Video playhead' })).toEqual([playhead]);
      expect(document.activeElement).toBe(playhead);
    });

    it('comes back when the clip is dropped under another item', () => {
      const selected = { ...buildVideo(), ...clip };
      const foreground = { ...buildImage(), x: 600 };
      const getProps = (x: number) => buildCanvasProps({ images: [{ ...selected, x }, foreground], selectedImageIds: [selected.id], tool: Tool.SELECTION });
      const { container, rerender } = render(<Canvas {...getProps(selected.x)} />);
      const root = container.querySelector('[data-canvas-root]') as HTMLElement;
      fireEvent.mouseDown(root, { clientX: start.x, clientY: start.y, button: 0 });
      fireEvent.mouseMove(root, { clientX: 550, clientY: 100, button: 0 });
      rerender(<Canvas {...getProps(460)} />);
      expect(getToolbarPlayButton()).toBeNull();
      fireEvent.mouseUp(root, { clientX: 550, clientY: 100, button: 0 });
      expect(getToolbarPlayButton()).toBeTruthy();
      expect(getToolbarSlider()).toBeNull();
    });

    it('stays in place while a clip too small for a transport is dragged', () => {
      const root = showClips([{ ...buildVideo(), ...clip, width: 60, height: 40 }]);
      expect(getToolbarPlayButton()).toBeTruthy();
      expect(getToolbarSlider()).toBeNull();
      fireEvent.mouseDown(root, { clientX: 30, clientY: 30, button: 0 });
      fireEvent.mouseMove(root, { clientX: 90, clientY: 90, button: 0 });
      expect(getToolbarPlayButton()).toBeTruthy();
      fireEvent.mouseUp(root, { clientX: 90, clientY: 90, button: 0 });
    });
  });

  it('uses the translucent in-clip transport over audio waveforms and omits the action-bar scrubber', async () => {
    const audio = { ...buildAudio('audio-clip'), width: 400, height: 80, isPlaying: false, audioDuration: 5 };
    const media = audio.audioElement as HTMLAudioElement;
    Object.defineProperties(media, { duration: { value: 5, configurable: true }, readyState: { value: 4, configurable: true } });
    const onMediaSeek = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [audio],
      selectedImageIds: [audio.id],
      onMediaSeek,
    })} />);
    const root = container.querySelector('[data-canvas-root]') as HTMLElement;
    const actionBar = screen.getByRole('group');

    expect(within(actionBar).queryByRole('slider')).toBeNull();
    expect(within(actionBar).queryByRole('button', { name: 'Play' })).toBeNull();

    const slider = screen.getByRole('slider', { name: 'Position in clip' });
    expect(slider.parentElement?.className).toContain('opacity-0');
    expect(slider.parentElement?.className).toContain('bg-black/55');

    fireEvent.mouseMove(root, { clientX: 100, clientY: 40 });
    expect(slider.parentElement?.className).toContain('opacity-100');

    await act(async () => { fireEvent.change(slider, { target: { value: '2.5' } }); });
    expect(media.currentTime).toBe(2.5);
    await act(async () => { fireEvent.seeked(media); });
    expect(onMediaSeek).toHaveBeenCalledWith(audio.id, 2.5);

    fireEvent.mouseMove(root, { clientX: 500, clientY: 500 });
    expect(slider.parentElement?.className).toContain('opacity-0');
  });

  it('falls back to a Play button only in the action bar when an audio clip is too small or covered', () => {
    const tinyAudio = { ...buildAudio('tiny-audio'), width: 60, height: 24, isPlaying: false, audioDuration: 5 };
    render(<Canvas {...buildCanvasProps({ images: [tinyAudio], selectedImageIds: [tinyAudio.id] })} />);
    const actionBar = screen.getByRole('group');
    expect(screen.queryByRole('slider')).toBeNull();
    expect(within(actionBar).getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('keeps an audible playing video unmuted when hovering an audio clip', async () => {
    const viewApiRef: { current: CanvasEditApi | null } = { current: null };
    const video = { ...buildVideo('playing-video'), x: 10, y: 10, width: 200, height: 120, isPlaying: false };
    const audio = { ...buildAudio('hover-audio'), x: 300, y: 10, width: 400, height: 80, isPlaying: false };
    const videoEl = video.element as HTMLVideoElement;
    videoEl.muted = true;
    videoEl.volume = 0;
    const onImagesChange = vi.fn();
    const props = buildCanvasProps({ images: [video, audio], onImagesChange, viewApiRef });
    const { container, rerender } = render(<Canvas {...props} />);
    await act(async () => { await viewApiRef.current?.setMediaPlaying(video.id, true); });
    rerender(<Canvas {...props} images={[{ ...video, isPlaying: true }, audio]} />);
    expect(videoEl.muted).toBe(false);

    const root = container.querySelector('[data-canvas-root]') as HTMLElement;
    fireEvent.mouseMove(root, { clientX: 350, clientY: 40 });
    expect(screen.getByRole('slider', { name: 'Position in clip' }).parentElement?.className).toContain('opacity-100');
    expect(videoEl.muted).toBe(false);
  });

  it.each([Tool.BRUSH, Tool.ERASE, Tool.NOTE])('does not overlay video transport while using %s', tool => {
    const video = { ...buildVideo(), width: 320, height: 240, isPlaying: false };
    const { container } = render(<Canvas {...buildCanvasProps({ images: [video], tool })} />);
    const root = container.querySelector('[data-canvas-root]') as HTMLElement;
    fireEvent.mouseMove(root, { clientX: 20, clientY: 20 });
    expect(screen.queryByRole('slider', { name: 'Video playhead' })).toBeNull();
  });

  it('keeps foreground media selectable when it overlaps a video', () => {
    const video = { ...buildVideo(), width: 320, height: 240, isPlaying: false };
    const foreground = { ...buildImage(), x: 100, y: 180 };
    const props = buildCanvasProps({ images: [video, foreground] });
    const { container } = render(<Canvas {...props} />);
    const root = container.querySelector('[data-canvas-root]') as HTMLElement;
    fireEvent.mouseMove(root, { clientX: 20, clientY: 20 });
    expect(screen.queryByRole('slider', { name: 'Video playhead' })).toBeNull();
    fireEvent.mouseDown(root, { clientX: 110, clientY: 200, button: 0 });
    fireEvent.mouseUp(root, { clientX: 110, clientY: 200, button: 0 });
    expect(props.onImageSelect).toHaveBeenCalledWith(foreground.id);
  });

  it('keeps a note pin over the video controls clickable and draggable', () => {
    const video = { ...buildVideo(), width: 320, height: 240, isPlaying: false, videoDuration: 10 };
    const note = { ...buildNote(), anchor: { x: 100, y: 250 } };
    const props = buildCanvasProps({ images: [video], notes: [note], selectedImageIds: [video.id] });
    const { container } = render(<Canvas {...props} />);
    const root = container.querySelector('[data-canvas-root]') as HTMLElement;
    fireEvent.mouseMove(root, { clientX: 20, clientY: 20 });
    expect(screen.queryByRole('slider', { name: 'Video playhead' })).toBeNull();
    expect(within(screen.getByRole('group')).queryByRole('slider')).toBeNull();
    expect(within(screen.getByRole('group')).getByRole('button', { name: 'Play' })).toBeTruthy();
    fireEvent.mouseDown(root, { clientX: 100, clientY: 240, button: 0 });
    fireEvent.mouseUp(root, { clientX: 100, clientY: 240, button: 0 });
    expect(props.onAnchorClick).toHaveBeenCalledWith(note.id);
    dragCanvas(root, { x: 100, y: 240 }, { x: 140, y: 220 });
    expect(props.onNotesChange).toHaveBeenCalledWith([expect.objectContaining({ anchor: { x: 140, y: 230 } })]);
  });

  it('opens and reopens the frame and trim editor through the scissors button', () => {
    const video = { ...buildVideo(), isPlaying: false };
    render(<Canvas {...buildCanvasProps({ images: [video], selectedImageIds: [video.id] })} />);

    expect(screen.getByRole('button', { name: 'Quick capture current frame as image' })).toBeTruthy();
    const editVideo = screen.getByRole('button', { name: 'Capture frame or trim video' });
    expect(screen.queryByRole('dialog', { name: 'Video timeline' })).toBeNull();
    fireEvent.click(editVideo);
    expect(screen.getByRole('combobox', { name: 'Use frame as' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export trimmed copy' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close video timeline' }));
    expect(screen.queryByRole('dialog', { name: 'Video timeline' })).toBeNull();
    fireEvent.click(editVideo);
    expect(screen.getByRole('dialog', { name: 'Video timeline' })).toBeTruthy();
  });

  it('does not capture an intermediate frame while the latest scrub is still pending', async () => {
    const video = { ...buildVideo(), isPlaying: false };
    const media = video.element as HTMLVideoElement;
    Object.defineProperties(media, { duration: { value: 10 }, readyState: { value: 2 } });
    const capture = vi.spyOn(videoFrameService, 'captureVideoFrame').mockRejectedValue(new Error('capture attempted'));
    try {
      const props = buildCanvasProps({ images: [video], selectedImageIds: [video.id] });
      render(<Canvas {...props} />);
      const slider = screen.getByRole('slider', { name: 'Video playhead' });
      await act(async () => { fireEvent.change(slider, { target: { value: '2' } }); });
      fireEvent.change(slider, { target: { value: '7' } });
      fireEvent.click(screen.getByRole('button', { name: 'Quick capture current frame as image' }));
      expect(capture).not.toHaveBeenCalled();
      expect(props.onError).toHaveBeenCalledWith({ key: 'canvas.videoTimeline.waitForSeek' });
      await act(async () => { fireEvent.seeked(media); });
      await act(async () => { fireEvent.seeked(media); });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Quick capture current frame as image' })); });
      expect(capture).toHaveBeenCalledOnce();
    } finally {
      capture.mockRestore();
    }
  });

  it('freezes the canvas while the timeline scrubs and plays, then redraws when dismissed', async () => {
    const video = { ...buildVideo(), isPlaying: false };
    const otherVideo = buildVideo('other-video');
    const media = video.element as HTMLVideoElement;
    Object.defineProperties(media, {
      duration: { value: 10 },
      readyState: { value: 2 },
      videoWidth: { value: 100 },
      videoHeight: { value: 80 },
      paused: { value: true, writable: true },
    });
    media.play = vi.fn(async () => {
      Object.defineProperty(media, 'paused', { value: false });
      media.dispatchEvent(new Event('play'));
    });
    media.pause = vi.fn(() => {
      Object.defineProperty(media, 'paused', { value: true });
      media.dispatchEvent(new Event('pause'));
    });
    const draw = vi.spyOn(canvasRenderer, 'drawCanvas').mockImplementation(() => {});
    const grid = vi.spyOn(canvasRenderer, 'drawDotGridLayer').mockImplementation(() => {});
    const context = vi.mocked(HTMLCanvasElement.prototype.getContext);
    context.mockReturnValue({ clearRect: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    try {
      const props = buildCanvasProps({ images: [video, otherVideo], selectedImageIds: [video.id] });
      const { container, rerender } = render(<Canvas {...props} />);
      const root = container.querySelector('[data-canvas-root]') as HTMLElement;
      expect(draw).toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Capture frame or trim video' }));
      expect(root.hasAttribute('inert')).toBe(true);
      expect((otherVideo.element as HTMLVideoElement).pause).toHaveBeenCalled();
      const pausedImages = vi.mocked(props.onImagesChange).mock.lastCall?.[0];
      expect(pausedImages?.every(image => !image.isPlaying)).toBe(true);
      rerender(<Canvas {...props} images={pausedImages!} />);
      draw.mockClear();
      const dialog = screen.getByRole('dialog', { name: 'Video timeline' });
      const playhead = within(dialog).getByRole('slider', { name: 'Video playhead' });
      await act(async () => { fireEvent.keyDown(playhead, { key: 'ArrowRight', shiftKey: true }); });
      await act(async () => { fireEvent.seeked(media); });
      expect(media.currentTime).toBe(1);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Play' }));
      act(() => { media.currentTime = 2; media.dispatchEvent(new Event('timeupdate')); });
      expect(media.paused).toBe(false);
      expect(draw).not.toHaveBeenCalled();
      expect(props.onImagesChange).toHaveBeenCalledOnce();
      fireEvent.pointerDown(dialog);
      fireEvent.click(dialog);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(root.hasAttribute('inert')).toBe(false);
      expect(document.activeElement).toBe(root);
      expect(media.paused).toBe(true);
      expect(draw).toHaveBeenCalled();
      expect(props.onImageSelect).not.toHaveBeenCalled();
    } finally {
      draw.mockRestore();
      grid.mockRestore();
      context.mockReturnValue(null);
    }
  });

  it('wakes an older lazy snapshot video when the user presses Play', () => {
    const videoElement = createLazyVideoFromUrl('canva-banana-snapshot://media/source-1/0/1/legacy.mp4', 1280, 720);
    const load = vi.spyOn(videoElement, 'load').mockImplementation(() => {});
    const play = vi.spyOn(videoElement, 'play').mockResolvedValue(undefined);
    const videoImage = {
      ...buildVideo('legacy-video'),
      element: videoElement,
      isPlaying: false,
    };
    const onImagesChange = vi.fn();

    render(<Canvas {...buildCanvasProps({
      images: [videoImage],
      selectedImageIds: [videoImage.id],
      onImagesChange,
    })} />);
    fireEvent.click(screen.getByLabelText('Play'));

    expect(videoElement.preload).toBe('auto');
    expect(load).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(onImagesChange).toHaveBeenCalledWith([expect.objectContaining({ id: videoImage.id, isPlaying: true })]);
  });

  it('plays a lazy snapshot video from its painted center Play control', () => {
    const videoElement = createLazyVideoFromUrl('canva-banana-snapshot://media/source-1/0/1/legacy.mp4', 100, 80);
    const load = vi.spyOn(videoElement, 'load').mockImplementation(() => {});
    const play = vi.spyOn(videoElement, 'play').mockResolvedValue(undefined);
    const videoImage = {
      ...buildVideo('legacy-video'),
      element: videoElement,
      isPlaying: false,
    };
    const onImageSelect = vi.fn();
    const onImagesChange = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [videoImage],
      onImageSelect,
      onImagesChange,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 60, clientY: 50, button: 0 });
    fireEvent.mouseUp(root, { clientX: 60, clientY: 50, button: 0 });

    expect(onImageSelect).toHaveBeenCalledWith(videoImage.id);
    expect(videoElement.preload).toBe('auto');
    expect(load).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(onImagesChange).toHaveBeenCalledWith([expect.objectContaining({ id: videoImage.id, isPlaying: true })]);
  });

  it.each([
    ['pan tool', { tool: Tool.PAN }],
    ['presentation mode', { isPresentationMode: true }],
  ] as const)('plays a lazy snapshot video from its painted center Play control in %s', (_label, overrides) => {
    const videoElement = createLazyVideoFromUrl('canva-banana-snapshot://media/source-1/0/1/legacy.mp4', 100, 80);
    const load = vi.spyOn(videoElement, 'load').mockImplementation(() => {});
    const play = vi.spyOn(videoElement, 'play').mockResolvedValue(undefined);
    const videoImage = {
      ...buildVideo('legacy-video'),
      element: videoElement,
      isPlaying: false,
    };
    const onImageSelect = vi.fn();
    const onImagesChange = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      ...overrides,
      images: [videoImage],
      onImageSelect,
      onImagesChange,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 60, clientY: 50, button: 0 });
    fireEvent.mouseUp(root, { clientX: 60, clientY: 50, button: 0 });

    expect(onImageSelect).not.toHaveBeenCalled(); // Playback should not mutate selection while the canvas is a navigation surface.
    expect(videoElement.preload).toBe('auto');
    expect(load).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
    expect(onImagesChange).toHaveBeenCalledWith([expect.objectContaining({ id: videoImage.id, isPlaying: true })]);
  });

  it('retries a previously unavailable video from the Play button', async () => {
    const element = createLazyVideoFromUrl('blob:restored-video', 100, 80);
    const load = vi.spyOn(element, 'load').mockImplementation(() => {});
    const play = vi.spyOn(element, 'play').mockResolvedValue(undefined);
    markVideoPlaybackUnavailable(element);
    const image = { ...buildVideo(), element, isPlaying: false };
    render(<Canvas {...buildCanvasProps({ images: [image], selectedImageIds: [image.id] })} />);
    expect(load).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Play$/ })); });
    expect(load).toHaveBeenCalledOnce();
    expect(play).toHaveBeenCalledOnce();
    expect(isVideoPlaybackUnavailable(element)).toBe(false);
  });

  it('offers last-frame retry only while the requested frame is missing', () => {
    const video = { ...buildVideo(), isPlaying: false, metadata: { source: 'generated', volcengineLastFrameTaskId: 'ark-final' } } satisfies CanvasImage;
    const frame = { ...buildImage('last-frame'), metadata: video.metadata };
    const onRetryVolcengineLastFrame = vi.fn();
    const props = buildCanvasProps({ images: [video], selectedImageIds: [video.id], itemActions: createItemActions({ onRetryVolcengineLastFrame }) });
    const { rerender } = render(<Canvas {...props} />);
    const retry = () => screen.getByRole('button', { name: 'Retry last frame' }) as HTMLButtonElement;
    fireEvent.click(retry());
    expect(onRetryVolcengineLastFrame).toHaveBeenCalledWith(video.id);
    rerender(<Canvas {...props} itemActions={{ ...props.itemActions, downloadingLastFrames: new Set(['ark-final']) }} />);
    expect(retry().disabled).toBe(true);
    rerender(<Canvas {...props} images={[video, frame]} />);
    expect(screen.queryByRole('button', { name: 'Retry last frame' })).toBeNull();
  });

  it('reports restored audio autoplay rejection so history can replace the playing state', async () => {
    const audioImage = buildAudio();
    const audioElement = audioImage.audioElement as HTMLAudioElement;
    const onMediaPlaybackRejected = vi.fn();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const requestAnimationFrameSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    const cancelAnimationFrameSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    vi.mocked(audioElement.play).mockRejectedValue(new DOMException('Autoplay blocked', 'NotAllowedError'));

    try {
      const props = buildCanvasProps({ images: [], onMediaPlaybackRejected });
      const { rerender } = render(<Canvas {...props} />);

      rerender(<Canvas {...props} images={[audioImage]} />);

      await waitFor(() => {
        expect(onMediaPlaybackRejected).toHaveBeenCalledWith(audioImage.id);
      });
    } finally {
      consoleErrorSpy.mockRestore();
      requestAnimationFrameSpy.mockRestore();
      cancelAnimationFrameSpy.mockRestore();
    }
  });

  it('does not push image state on each audio playback frame', async () => {
    const audioImage = buildAudio();
    const audioElement = audioImage.audioElement as HTMLAudioElement;
    const onImagesChange = vi.fn();
    const callbacks: FrameRequestCallback[] = [];
    const requestAnimationFrameSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
      callbacks.push(callback);
      return callbacks.length;
    });
    const cancelAnimationFrameSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    audioElement.currentTime = 0.42;

    try {
      render(<Canvas {...buildCanvasProps({ images: [audioImage], onImagesChange })} />);

      await waitFor(() => {
        expect(callbacks.length).toBeGreaterThan(0);
      });

      act(() => {
        callbacks[callbacks.length - 1]?.(16);
      });

      expect(onImagesChange).not.toHaveBeenCalled();
    } finally {
      requestAnimationFrameSpy.mockRestore();
      cancelAnimationFrameSpy.mockRestore();
    }
  });

  it('persists the current audio time once when playback is paused', () => {
    const audioImage = buildAudio();
    const audioElement = audioImage.audioElement as HTMLAudioElement;
    const onImagesChange = vi.fn();
    audioElement.currentTime = 0.7;

    render(<Canvas {...buildCanvasProps({
      images: [audioImage],
      selectedImageIds: [audioImage.id],
      onImagesChange,
    })} />);

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));

    expect(audioElement.pause).toHaveBeenCalled();
    expect(onImagesChange).toHaveBeenCalledWith([
      expect.objectContaining({
        id: audioImage.id,
        isPlaying: false,
        currentPlaybackTime: 0.7,
      }),
    ]);
  });

  it('uses option-shift click as a reference toggle when shift marks an end frame', () => {
    const onImageSelect = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      images: [buildImage()],
      onImageSelect,
      tailSelectionEnabled: true,
      isKlingO3ReferenceMode: true,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.mouseDown(root, { clientX: 20, clientY: 20, altKey: true, shiftKey: true });

    expect(onImageSelect).toHaveBeenCalledWith('image-1', { reference: true });
  });

  it('applies gentle pixel-based wheel zoom while trackpad mode is enabled', () => {
    const onScaleChange = vi.fn();
    const { container } = render(<Canvas {...buildCanvasProps({
      trackpadMode: true,
      onScaleChange,
    })} />);
    const root = container.querySelector('[data-canvas-root="true"]') as HTMLElement;

    fireEvent.wheel(root, { deltaY: 1, deltaMode: 0, clientX: 400, clientY: 300 });

    expect(onScaleChange).toHaveBeenLastCalledWith(expect.closeTo(Math.exp(-0.001), 6));
  });

  it('offers Transcribe on sound items only with Sound Captions on, then shows the transcript', () => {
    const onTranscribeItem = vi.fn();
    const video = { ...buildVideo(), isPlaying: false, videoDuration: 12 };
    const props = buildCanvasProps({ images: [video], selectedImageIds: ['video-1'], itemActions: createItemActions({ onTranscribeItem }) });
    const { rerender } = render(<Canvas {...props} />);
    expect(screen.queryByRole('button', { name: 'Transcribe' })).toBeNull();

    rerender(<Canvas {...props} soundItemIds={new Set(['video-1'])} />);
    fireEvent.click(screen.getByRole('button', { name: 'Transcribe' }));
    expect(onTranscribeItem).toHaveBeenCalledWith('video-1');

    rerender(<Canvas {...props} soundItemIds={new Set(['video-1'])} itemActions={{ ...props.itemActions, transcribingIds: new Set(['video-1']) }} />);
    expect((screen.getByRole('button', { name: 'Transcribe' }) as HTMLButtonElement).disabled).toBe(true);

    const transcript = { text: 'Hi there', segments: [{ start: 0, end: 1, text: 'Hi there' }], modelId: 'fal-ai/wizper', createdAt: 1 };
    rerender(<Canvas {...props} images={[{ ...video, metadata: { source: 'generated', transcript } }]} soundItemIds={new Set(['video-1'])} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show transcript' }));
    expect(within(screen.getByRole('dialog', { name: 'Transcript' })).getByText('Hi there')).toBeTruthy();
  });

  it('publishes what is on screen and centers a place the map asks for', () => {
    const viewApiRef: { current: CanvasEditApi | null } = { current: null };
    const viewStore = createValueStore<CanvasViewState | null>(null);
    const sizeSpies = [
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800),
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600),
    ];
    const onCommit = vi.fn();
    render(<Canvas {...buildCanvasProps({ images: [buildImage('a')], viewStore, viewApiRef, onCommit })} />);
    expect(viewStore.get()).toEqual({ scale: 1, pan: { x: 0, y: 0 }, width: 800, height: 600 });
    const listener = vi.fn();
    viewStore.subscribe(listener);
    act(() => viewApiRef.current?.centerOn({ x: 1000, y: 500 }, true));
    expect(viewStore.get()?.pan).toEqual({ x: -600, y: -200 });
    act(() => viewApiRef.current?.centerOn({ x: 1000, y: 500 }, false));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
    sizeSpies.forEach(spy => spy.mockRestore());
  });

  it('exposes an imperative view API that zooms without touching the selection', () => {
    const viewApiRef: { current: CanvasEditApi | null } = { current: null };
    const onScaleChange = vi.fn();
    const onImageSelect = vi.fn();
    const widthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const heightSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    const { unmount } = render(<Canvas {...buildCanvasProps({ images: [buildImage('a'), { ...buildImage('b'), x: 400, y: 300 }], onScaleChange, onImageSelect, viewApiRef })} />);
    const api = viewApiRef.current;
    expect(api?.getView()).toEqual({ scale: 1, pan: { x: 0, y: 0 }, width: 800, height: 600 });

    act(() => { expect(api?.setScale(2)).toBe(2); });
    expect(onScaleChange).toHaveBeenLastCalledWith(2);

    act(() => { expect(api?.zoomToItems(['a'])).toBe(true); });
    expect(api?.getView()?.scale).toBeCloseTo(Math.min(800 / 100, 600 / 80) * 0.9, 5);
    expect(api?.zoomToItems(['ghost'])).toBe(false);

    const before = api?.getView()?.scale ?? 0;
    act(() => api?.zoomBy('out'));
    expect(api?.getView()?.scale).toBeLessThan(before);
    act(() => { expect(api?.zoomToFit()).toBe(true); });
    expect(onImageSelect).not.toHaveBeenCalled();

    unmount();
    expect(viewApiRef.current).toBeNull();
    widthSpy.mockRestore();
    heightSpy.mockRestore();
  });

  it('reports when the video timeline modal opens and closes', () => {
    const video = { ...buildVideo(), isPlaying: false, videoDuration: 12 };
    const onTimelineOpenChange = vi.fn();
    render(<Canvas {...buildCanvasProps({
      images: [video],
      selectedImageIds: [video.id],
      onTimelineOpenChange,
    })} />);
    expect(onTimelineOpenChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: 'Capture frame or trim video' }));
    expect(onTimelineOpenChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Close video timeline' }));
    expect(onTimelineOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('opens any picture, clip, sound or drawing in the node view from its action row', () => {
    const svg = { ...buildImage('drawing'), file: new File(['<svg/>'], 'drawing.svg', { type: 'image/svg+xml' }) };
    const sound = { ...buildImage('sound'), mediaType: 'audio' as const, audioElement: document.createElement('audio') };
    const items: CanvasImage[] = [buildImage('picture'), buildVideo(), sound, svg];
    const onOpenInNodes = vi.fn();
    const props = buildCanvasProps({ images: items, itemActions: createItemActions({ onOpenInNodes }) });
    const { rerender } = render(<Canvas {...props} />);
    items.forEach(({ id }) => {
      rerender(<Canvas {...props} selectedImageIds={[id]} />);
      fireEvent.click(screen.getByRole('button', { name: 'Open in node view' }));
    });
    expect(onOpenInNodes.mock.calls).toEqual(items.map(({ id }) => [id]));
    expect(props.onImageSelect).not.toHaveBeenCalled();
  });

  it('passes outlined items to the drawing without selecting them, and keeps the middle in place when its width changes', () => {
    const draw = vi.spyOn(canvasRenderer, 'drawCanvas').mockImplementation(() => {});
    const grid = vi.spyOn(canvasRenderer, 'drawDotGridLayer').mockImplementation(() => {});
    const context = vi.mocked(HTMLCanvasElement.prototype.getContext);
    context.mockReturnValue({ clearRect: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    let width = 800;
    const widthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    const heightSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    const viewApiRef: { current: CanvasEditApi | null } = { current: null };
    const outlinedItemIds = new Set(['a']);
    const props = buildCanvasProps({ images: [buildImage('a')], outlinedItemIds, viewApiRef });
    render(<Canvas {...props} />);
    const scenes = draw.mock.calls.map(call => call.find(argument => typeof argument === 'object' && argument !== null && 'outlinedItemIds' in argument));
    expect(scenes.at(-1)).toMatchObject({ outlinedItemIds, selectedImageIds: [] });
    expect(props.onImageSelect).not.toHaveBeenCalled();
    expect(props.onSelectionReplace).not.toHaveBeenCalled();

    width = 400;
    act(() => viewApiRef.current?.keepCentered());
    expect(viewApiRef.current?.getView()?.pan).toEqual({ x: -200, y: 0 });
    widthSpy.mockRestore();
    heightSpy.mockRestore();
    draw.mockRestore();
    grid.mockRestore();
    context.mockReset();
  });

  it.each(['volcengine', 'fal'] as const)('hides the provider of a %s draft in a blind test', async provider => {
    const seedanceDraft = { provider, requestId: 'cgt-1', expiresAt: Date.now() + 86_400_000, finalizations: { '4k': { kind: 'submitting' } } } as const;
    const draft: CanvasImage = { ...buildVideo('draft'), metadata: { source: 'generated', generation: { kind: 'video', prompt: '', provider, seedanceDraft } } };
    const readActions = () => {
      const group = screen.getByRole('group', { name: /render/i }).parentElement;
      return [group, ...(group?.querySelectorAll('*') ?? [])].map(element => [...(element?.attributes ?? [])].map(({ value }) => value).join(' ')).join(' ') + group?.textContent;
    };
    const props = { images: [draft], selectedImageIds: ['draft'], itemActions: createItemActions({ onRenderSeedanceDraft: vi.fn(), onClearUnconfirmedSeedanceRender: vi.fn() }) };
    const { rerender } = render(<Canvas {...buildCanvasProps(props)} />);
    const recover = within(await screen.findByRole('group', { name: /render/i })).getAllByRole('button')[1];
    fireEvent.click(recover);
    expect(readActions()).toMatch(/\b(fal|ark|volcengine|byteplus)\b/i);
    rerender(<Canvas {...buildCanvasProps({ ...props, blindTestMapping: new Map([['volcengine/seedance-2', 'Codename 1']]) })} />);
    expect(readActions()).not.toMatch(/\b(fal|ark|volcengine|byteplus)\b/i);
  });

  it('renders separate stems as an icon-only toolbar button with a hover tooltip for video and audio', () => {
    const video = buildVideo('video-stems');
    const audio: CanvasImage = {
      ...buildImage('audio-stems'),
      mediaType: 'audio',
      audioElement: document.createElement('audio'),
      file: new File(['audio'], 'audio-stems.mp3', { type: 'audio/mpeg' }),
    };
    const onSeparateStems = vi.fn();
    const { rerender } = render(<Canvas {...buildCanvasProps({
      images: [video, audio],
      selectedImageIds: [video.id],
      itemActions: createItemActions({ onSeparateStems }),
    })} />);

    for (const item of [video, audio]) {
      rerender(<Canvas {...buildCanvasProps({
        images: [video, audio],
        selectedImageIds: [item.id],
        itemActions: createItemActions({ onSeparateStems }),
      })} />);

      const stemsButton = screen.getByRole('button', { name: 'Separate stems' });
      const duplicateButton = screen.getByRole('button', { name: 'Duplicate Media' });
      expect(stemsButton.textContent).toBe('');
      expect(stemsButton.querySelector('svg')).not.toBeNull();
      expect(stemsButton.className).toBe(duplicateButton.className);

      const tooltipWrapper = stemsButton.parentElement as HTMLElement;
      fireEvent.mouseEnter(tooltipWrapper);
      expect(screen.getByRole('tooltip').textContent).toBe('Separate stems');
      fireEvent.mouseLeave(tooltipWrapper);
      expect(screen.queryByRole('tooltip')).toBeNull();
    }

    rerender(<Canvas {...buildCanvasProps({
      images: [video, audio],
      selectedImageIds: [audio.id],
      itemActions: createItemActions({
        onSeparateStems,
        separatingStemIds: new Set([audio.id]),
        stemProgressByItemId: new Map([[audio.id, { jobId: 'job-1', phase: 'processing', message: 'Separating audio stems...', progress: 60 }]]),
      }),
    })} />);

    const busyButton = screen.getByRole('button', { name: 'Separate stems' });
    expect((busyButton as HTMLButtonElement).disabled).toBe(false);
    expect(busyButton.textContent).toBe('');
    expect(busyButton.querySelector('.animate-spin')).not.toBeNull();
    fireEvent.mouseEnter(busyButton.parentElement as HTMLElement);
    expect(screen.getByRole('tooltip').textContent).toBe('Separating audio stems... (60%)');

    fireEvent.click(busyButton);
    expect(screen.getByRole('progressbar', { name: 'Separate stems' }).getAttribute('aria-valuenow')).toBe('60');
  });
});
