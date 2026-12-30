import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeedanceDraft } from '../../../services/seedanceDraft/draft';
import { HOVER_PREVIEW_DELAY_MS } from '../../../hooks/useHoverPreview';
import { generateNode, graphOf, item } from '../../../services/nodeGraph/__tests__/fixtures';
import { findUnfinishedWork } from '../../../services/nodeGraph/unfinishedWork';
import { openNodeWorkspace, type HarnessOptions } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasImage, CanvasNote, CanvasTranscript } from '../../../types';

const open = (options: HarnessOptions) => {
  const workspace = openNodeWorkspace(options);
  act(() => workspace.current().changeMode('nodes'));
  return { ...workspace, preview: () => screen.getByTestId('node-preview') };
};

const clip = (overrides: Partial<CanvasImage> = {}): CanvasImage => ({ ...item('clip', { mediaType: 'video', addedAt: 1 }), videoDuration: 12, ...overrides });
const sound = (): CanvasImage => ({ ...item('song', { addedAt: 1 }), mediaType: 'audio', audioElement: document.createElement('audio'), audioDuration: 30 });
const transcript: CanvasTranscript = { text: 'Hello there', segments: [], modelId: 'fal-ai/wizper', createdAt: 1 };
const noteAt = (id: string, label: number): CanvasNote => ({ id, text: '', anchor: { x: 10 * label, y: 10 }, label });
const draft: SeedanceDraft = { provider: 'fal', requestId: 'draft-1', expiresAt: Date.now() + 86_400_000 };

const openMenu = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
  return within(await screen.findByRole('menu'));
};

describe('media in a node', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([['video', clip], ['audio', sound]] as const)('plays the %s the canvas plays and creates no second player', (_kind, create) => {
    const media = create();
    const created = vi.spyOn(document, 'createElement');
    const { container, preview, canvasApi } = open({ images: [media] });
    fireEvent.pointerEnter(preview());
    fireEvent.click(within(preview()).getByRole('button', { name: 'Play' }));
    expect(canvasApi.setMediaPlaying).toHaveBeenCalledWith(media.id, true);
    expect(container.querySelectorAll('video, audio')).toHaveLength(0);
    expect(created.mock.calls.filter(([tag]) => tag === 'video' || tag === 'audio')).toEqual([]);
  });

  it('follows the element of the canvas: frames while it plays, a pause button, then frames at rest', () => {
    const media = clip();
    const element = media.element as HTMLVideoElement;
    const { preview, canvasApi } = open({ images: [media] });
    expect(within(preview()).queryByTestId('node-clip-frame')).toBeNull();
    const paused = vi.spyOn(element, 'paused', 'get').mockReturnValue(false);
    act(() => { element.dispatchEvent(new Event('play')); });
    expect(within(preview()).getByTestId('node-clip-frame')).not.toBeNull();
    fireEvent.click(within(preview()).getByRole('button', { name: 'Pause' }));
    expect(canvasApi.setMediaPlaying).toHaveBeenCalledWith('clip', false);
    paused.mockReturnValue(true);
    vi.spyOn(element, 'currentTime', 'get').mockReturnValue(3);
    vi.spyOn(element, 'readyState', 'get').mockReturnValue(4);
    act(() => { element.dispatchEvent(new Event('pause')); });
    expect(within(preview()).getByTestId('node-clip-frame')).not.toBeNull();
  });

  describe('pointing at a video', () => {
    const wait = (milliseconds: number) => act(async () => { await vi.advanceTimersByTimeAsync(milliseconds); });
    const point = async (target: HTMLElement, init: PointerEventInit = {}) => {
      fireEvent(target, new PointerEvent('pointerenter', { pointerType: 'mouse', ...init }));
      fireEvent.pointerOver(target, { pointerType: 'mouse', ...init });
      await wait(HOVER_PREVIEW_DELAY_MS);
    };
    const leave = (target: HTMLElement) => {
      fireEvent(target, new PointerEvent('pointerleave', { pointerType: 'mouse' }));
      fireEvent.pointerOut(target, { pointerType: 'mouse' });
    };
    const hoverVideos = () => screen.queryAllByTestId<HTMLVideoElement>('node-hover-video');
    const startShowing = () => act(() => { hoverVideos()[0].dispatchEvent(new Event('playing')); });
    let play: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
      vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
      vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    });
    afterEach(() => { vi.useRealTimers(); });

    const openClip = async (media: CanvasImage = clip()) => {
      const view = open({ images: [media] });
      await wait(50);
      return { ...view, element: media.element as HTMLVideoElement };
    };

    it('plays it with sound in its own player, and removes that player on leaving', async () => {
      const { preview, element, canvasApi, history } = await openClip();
      const before = history().getCanvasDocument();
      await point(preview());
      const [video] = hoverVideos();
      expect(hoverVideos()).toHaveLength(1);
      expect(video.muted).toBe(false);
      expect(canvasApi.setSoundFocus).toHaveBeenLastCalledWith('preview');
      expect(play.mock.contexts).toEqual([video]);
      expect(video).not.toBe(element);
      leave(preview());
      expect(hoverVideos()).toHaveLength(0);
      expect(video.hasAttribute('src')).toBe(false);
      expect(canvasApi.setSoundFocus).toHaveBeenLastCalledWith(null);
      expect(canvasApi.setMediaPlaying).not.toHaveBeenCalled();
      expect(history().getCanvasDocument().state).toBe(before.state);
    });

    it('plays it silently when the browser does not allow sound yet', async () => {
      play.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
      const { preview } = await openClip();
      await point(preview());
      await wait(0);
      expect(hoverVideos()).toHaveLength(1);
      expect(hoverVideos()[0].muted).toBe(true);
      expect(play).toHaveBeenCalledTimes(2);
    });

    it('gives sound to a clip that already plays while the pointer is on it', async () => {
      const { preview, element, canvasApi } = await openClip();
      vi.spyOn(element, 'paused', 'get').mockReturnValue(false);
      act(() => { element.dispatchEvent(new Event('play')); });
      await point(preview());
      expect(hoverVideos()).toHaveLength(0);
      expect(canvasApi.setSoundFocus).toHaveBeenLastCalledWith({ clipId: 'clip' });
      leave(preview());
      expect(canvasApi.setSoundFocus).toHaveBeenLastCalledWith(null);
    });

    it('starts nothing when the pointer only passes over it, drags across it or is a finger', async () => {
      const { preview } = await openClip();
      fireEvent(preview(), new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      await wait(HOVER_PREVIEW_DELAY_MS - 50);
      leave(preview());
      await wait(HOVER_PREVIEW_DELAY_MS);
      await point(preview(), { buttons: 1 });
      await point(preview(), { pointerType: 'touch' });
      expect(play).not.toHaveBeenCalled();
    });

    it('stops when the node is dragged by it, and stays for a plain press', async () => {
      const { preview } = await openClip();
      const drag = (type: string, clientX: number) => { fireEvent(preview(), new PointerEvent(type, { pointerType: 'mouse', buttons: 1, clientX })); };
      await point(preview());
      drag('pointerdown', 10);
      drag('pointermove', 11);
      expect(hoverVideos()).toHaveLength(1);
      drag('pointermove', 30);
      expect(hoverVideos()).toHaveLength(0);
      leave(preview());
      fireEvent(preview(), new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      drag('pointerdown', 10);
      await wait(HOVER_PREVIEW_DELAY_MS);
      expect(hoverVideos()).toHaveLength(0);
    });

    it('starts nothing when the system asks for less motion', async () => {
      const { preview } = await openClip();
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') }));
      await point(preview());
      expect(hoverVideos()).toHaveLength(0);
    });

    it('keeps playing from the moment shown when its button is pressed', async () => {
      const { preview, canvasApi } = await openClip();
      await point(preview());
      startShowing();
      hoverVideos()[0].currentTime = 4;
      fireEvent.click(within(preview()).getByRole('button', { name: 'Keep playing' }));
      await wait(0);
      expect(canvasApi.seekMedia).toHaveBeenCalledWith('clip', 4);
      expect(canvasApi.setMediaPlaying).toHaveBeenCalledWith('clip', true);
    });

    it('gives way to the real player, and does not start again when that is paused', async () => {
      const { preview, element } = await openClip();
      await point(preview());
      const paused = vi.spyOn(element, 'paused', 'get').mockReturnValue(false);
      act(() => { element.dispatchEvent(new Event('play')); });
      expect(hoverVideos()).toHaveLength(0);
      paused.mockReturnValue(true);
      act(() => { element.dispatchEvent(new Event('pause')); });
      await wait(HOVER_PREVIEW_DELAY_MS);
      expect(hoverVideos()).toHaveLength(0);
    });

    it('ends when the slider is used, so the chosen frame stays in view', async () => {
      const { preview } = await openClip();
      await point(preview());
      startShowing();
      const slider = within(preview()).getByRole('slider');
      slider.setPointerCapture = vi.fn();
      fireEvent.pointerDown(slider, { isPrimary: true, button: 0 });
      expect(hoverVideos()).toHaveLength(0);
      fireEvent.lostPointerCapture(slider);
      await wait(HOVER_PREVIEW_DELAY_MS);
      expect(hoverVideos()).toHaveLength(0);
    });

    it('goes back to the image when the clip cannot play', async () => {
      play.mockRejectedValue(new DOMException('', 'NotSupportedError'));
      const { preview } = await openClip();
      await point(preview());
      await wait(0);
      expect(hoverVideos()).toHaveLength(0);
    });

    it('previews a result in the strip without picking it', async () => {
      const images = ['one', 'two'].map((id, index) => ({ ...clip(), ...item(id, { mediaType: 'video', addedAt: index + 1 }) }));
      const runs = images.map(({ id }, index) => ({ runId: id, itemIds: [id], signature: id, at: index + 1 }));
      const { graph } = open({ images, nodeGraph: graphOf({ nodes: [generateNode('film')], positions: { film: { x: 0, y: 0 } }, runs: { film: runs } }) });
      await wait(50);
      const before = graph();
      const results = screen.getAllByRole('button', { name: /Show result|result \d/i });
      const other = results.find(button => button.getAttribute('aria-pressed') === 'false');
      if (!other) throw new Error('There is no other result');
      await point(other);
      expect(within(other).getByTestId('node-hover-video')).not.toBeNull();
      expect(graph()).toBe(before);
    });
  });

  it('takes a frame through the canvas', async () => {
    const { canvasApi } = open({ images: [clip()] });
    fireEvent.click((await openMenu()).getAllByRole('menuitem', { name: 'Capture frame' })[0]);
    expect(canvasApi.captureFrame.mock.calls[0][0]).toBe('clip');
  });

  it('shows the price next to Transcribe and starts only when it is chosen', async () => {
    const onTranscribe = vi.fn();
    open({ images: [clip()], soundItemIds: new Set(['clip']), itemActions: { onTranscribeItem: onTranscribe } });
    const option = (await openMenu()).getAllByRole('menuitem', { name: /^Transcribe/ })[0];
    expect(option.textContent).toMatch(/\$[\d.]+ per compute second/);
    fireEvent.keyDown(option, { key: 'Escape' });
    expect(onTranscribe).not.toHaveBeenCalled();
    fireEvent.click((await openMenu()).getAllByRole('menuitem', { name: /^Transcribe/ })[0]);
    expect(onTranscribe).toHaveBeenCalledWith('clip');
  });

  it('shows a transcript that is already there instead of paying again', async () => {
    open({ images: [clip({ metadata: { source: 'generated', transcript } })], soundItemIds: new Set(['clip']) });
    const menu = await openMenu();
    expect(menu.getAllByRole('menuitem', { name: /^Transcribe/ }).map(option => option.getAttribute('aria-description'))).toEqual(['Add as node']);
    fireEvent.click(menu.getByRole('menuitem', { name: /transcript/i }));
    expect((await screen.findByRole('dialog')).textContent).toContain('Hello there');
  });

  it('marks pinned notes and opens them', () => {
    const { preview, handlers } = open({ images: [item('a', { addedAt: 1 })], notes: [1, 2, 3, 4, 5].map(label => noteAt(`note-${label}`, label)) });
    fireEvent.click(within(preview()).getByRole('button', { name: 'Open note 2' }));
    expect(handlers.openNote).toHaveBeenLastCalledWith('note-2');
    fireEvent.click(within(preview()).getByRole('button', { name: '2 more notes' }));
    expect(handlers.openNote).toHaveBeenLastCalledWith('note-4');
  });

  it('pins a new note to the item', async () => {
    const { handlers } = open({ images: [item('a', { addedAt: 1 })] });
    fireEvent.click((await openMenu()).getByRole('menuitem', { name: /note/i }));
    const [place] = handlers.createNote.mock.calls[0];
    expect(place).toEqual({ anchor: { x: expect.any(Number), y: expect.any(Number) } });
  });

  it('offers each edit only where it works', async () => {
    const names = async () => (await openMenu()).getAllByRole('menuitem').map(({ textContent }) => textContent);
    open({ images: [item('a', { addedAt: 1 })] });
    const imageNames = await names();
    expect(imageNames).toEqual(expect.arrayContaining(['Crop Image', 'Free select', 'Transform']));
    expect(imageNames).not.toContain('Timeline');
    cleanup();
    open({ images: [clip()] });
    const clipNames = await names();
    expect(clipNames).toEqual(expect.arrayContaining(['Timeline', 'Capture frame', 'Transform']));
    expect(clipNames).not.toContain('Crop Image');
    cleanup();
    open({ images: [sound()] });
    expect(await names()).not.toContain('Transform');
  });
});

describe('unfinished work of a video', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 2400, height: 1800 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders a draft and fetches a missing last frame with the handlers of the canvas', () => {
    const [onRenderSeedanceDraft, onRetryVolcengineLastFrame] = [vi.fn(), vi.fn()];
    const metadata = { source: 'generated', volcengineLastFrameTaskId: 'task-1', generation: { kind: 'video', prompt: '', provider: 'fal', seedanceDraft: draft } } as const;
    open({ images: [clip({ metadata })], itemActions: { onRenderSeedanceDraft, onRetryVolcengineLastFrame } });
    const work = within(screen.getByTestId('node-unfinished-work'));
    fireEvent.click(work.getByRole('button', { name: 'Render final video at 4K' }));
    expect(onRenderSeedanceDraft).toHaveBeenCalledWith('clip', '4k', undefined);
    fireEvent.click(work.getByRole('button', { name: /last frame|final frame|frame/i }));
    expect(onRetryVolcengineLastFrame).toHaveBeenCalledWith('clip');
  });

  it('finds a draft and a missing last frame', () => {
    const taskId = 'task-1';
    const video = clip({ metadata: { source: 'generated', volcengineLastFrameTaskId: taskId } });
    const frame = item('frame', { metadata: { source: 'generated', volcengineLastFrameTaskId: taskId } });
    expect(findUnfinishedWork(video, () => [video])).toEqual({ draft: undefined, lastFrameTaskId: taskId });
    expect(findUnfinishedWork(video, () => [video, frame])).toBeNull();
    expect(findUnfinishedWork(frame, () => [frame])).toBeNull();
    const draftVideo = clip({ metadata: { source: 'generated', generation: { kind: 'video', prompt: '', provider: 'fal', seedanceDraft: draft } } });
    expect(findUnfinishedWork(draftVideo, () => [draftVideo])).toMatchObject({ draft });
  });
});
