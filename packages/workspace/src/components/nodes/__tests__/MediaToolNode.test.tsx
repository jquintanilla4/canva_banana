import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMessage } from '../../../../../localization/index.mjs';
import { graphOf, item, toolNode, wire } from '../../../services/nodeGraph/__tests__/fixtures';
import { CROP_HANDLES } from '../../../services/nodeGraph/cropBox';
import { MEDIA_TOOLS } from '../../../services/nodeGraph/mediaTools';
import { measureToolSettings } from '../../../services/nodeGraph/nodeMetrics';
import type { CropRect, MediaToolKind, MediaToolSettings, MediaToolSettingsOf, NodeInputPortId } from '../../../services/nodeGraph/types';
import { openNodeWorkspace } from '../../../test/nodeWorkspaceHarness';
import { installReactFlowDom } from '../../../test/reactFlowDom';
import type { CanvasImage } from '../../../types';

const sized = (id: string, naturalWidth: number, naturalHeight: number, extra: Partial<CanvasImage> = {}): CanvasImage => Object.assign({}, item(id, { addedAt: 1 }), { naturalWidth, naturalHeight }, extra);
const PHOTO = sized('photo', 1600, 900);
const CLIP: CanvasImage = Object.assign({}, item('clip', { mediaType: 'video', addedAt: 1 }), { naturalWidth: 1600, naturalHeight: 900, videoDuration: 8 });

const PORTS: Record<MediaToolKind, NodeInputPortId> = { crop: 'source', resize: 'source', rotate: 'source', captureFrame: 'sourceVideo', trim: 'media', extractAudio: 'sourceVideo' };
const nodeOf = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!element) throw new Error(`No node ${id}`);
  return element;
};

const open = <Tool extends MediaToolKind>(tool: Tool, settings: Partial<MediaToolSettingsOf<Tool>> = {}, input?: CanvasImage) => {
  const workspace = openNodeWorkspace({
    images: input ? [input] : [],
    nodeGraph: graphOf({
      nodes: [toolNode('tool', tool, settings)], edges: input ? [wire('w', { nodeId: `media:${input.id}` }, 'tool', PORTS[tool])] : [], positions: { tool: { x: 600, y: 0 } },
    }),
  });
  act(() => workspace.current().changeMode('nodes'));
  const readSettings = (): MediaToolSettings => {
    const node = workspace.graph().nodes.find(({ id }) => id === 'tool');
    if (node?.kind !== 'mediaTool') throw new Error('The node is gone');
    return node.settings;
  };
  const readRect = (): CropRect => {
    const current = readSettings();
    if (current.tool !== 'crop') throw new Error('Not a crop');
    return current.rect;
  };
  return { ...workspace, readSettings, readRect, fields: within(nodeOf('tool')) };
};

const type = (field: HTMLElement, text: string) => {
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};

describe('the free tool nodes', () => {
  beforeEach(() => {
    installReactFlowDom({ width: 4000, height: 3000 });
    vi.stubGlobal('innerWidth', 1440);
    window.localStorage.clear();
    Element.prototype.scrollIntoView ??= () => undefined;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('each show their name and their input', () => {
    const nodes = [...MEDIA_TOOLS.map(tool => toolNode(tool, tool)), { id: 'transcribe', kind: 'transcribe' as const }];
    const workspace = openNodeWorkspace({ nodeGraph: graphOf({ nodes }) });
    act(() => workspace.current().changeMode('nodes'));
    nodes.forEach(({ id }) => {
      const name = formatMessage('en', id === 'transcribe' ? 'nodes.kind.transcribe' : `nodes.kind.${MEDIA_TOOLS.find(tool => tool === id) ?? 'crop'}`);
      expect(within(nodeOf(id)).getAllByText(name).length).toBeGreaterThan(0);
      expect(within(nodeOf(id)).getAllByText(/^(Source image|Source video|Video or audio)$/).length).toBeGreaterThan(0);
    });
  });

  const SHAPES: [string, MediaToolSettings, CanvasImage | undefined][] = [
    ['a crop without an input', toolNode('a', 'crop').settings, undefined],
    ['a crop of a wide image', toolNode('a', 'crop').settings, PHOTO],
    ['a crop of a tall turned GIF', toolNode('a', 'crop').settings, sized('photo', 600, 2400, { rotation: 1, file: new File([], 'a.gif') })],
    ['a resize', toolNode('a', 'resize').settings, PHOTO],
    ['a resize without an input', toolNode('a', 'resize').settings, undefined],
    ['a resize to an exact size', toolNode('a', 'resize', { mode: 'exact' }).settings, PHOTO],
    ['a rotate', toolNode('a', 'rotate').settings, PHOTO],
    ['a first frame', toolNode('a', 'captureFrame').settings, CLIP],
    ['a frame past the end', toolNode('a', 'captureFrame', { at: 'time', seconds: 20 }).settings, CLIP],
    ['a trim past the end', toolNode('a', 'trim', { end: 20 }).settings, CLIP],
    ['audio from a video', toolNode('a', 'extractAudio').settings, CLIP],
  ];

  it.each(SHAPES)('is as high as it was measured: %s', (_name, settings, input) => {
    open(settings.tool, settings, input);
    const body = nodeOf('tool').querySelector<HTMLElement>('[data-node-body]');
    const read = (value: string) => Number.parseFloat(value) || 0;
    const height = [...body?.children ?? []].reduce((sum, child) => {
      const { style } = child as HTMLElement;
      return sum + read(style.height) + read(style.marginTop) + read(style.marginBottom);
    }, 0);
    expect(height).toBe(measureToolSettings(settings, input));
  });

  it.each<[MediaToolKind, string, string, Partial<MediaToolSettings>, CanvasImage]>([
    ['resize', 'Percent', '25', { percent: 25 }, PHOTO],
    ['rotate', 'Angle', '45', { degrees: 45 }, PHOTO],
    ['trim', 'End', '6,5', { end: 6.5 }, CLIP],
  ])('takes a typed setting of %s as one undo step', (tool, label, text, expected, input) => {
    const { fields, readSettings, history } = open(tool, {}, input);
    const before = readSettings();
    const [field] = fields.getAllByRole('spinbutton', { name: label });
    fireEvent.change(field, { target: { value: text } });
    expect(readSettings()).toBe(before);
    fireEvent.blur(field);
    expect(readSettings()).toMatchObject(expected);
    act(() => history().undo());
    expect(readSettings()).toEqual(before);
    expect(history().canUndo).toBe(false);
  });

  it('keeps a typed setting in range, and drops one that is no number or that Escape gives up', () => {
    const { fields, readSettings, history } = open('resize', {}, PHOTO);
    const field = fields.getByRole('spinbutton', { name: 'Percent' });
    type(field, 'lots');
    fireEvent.change(field, { target: { value: '70' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    fireEvent.blur(field);
    expect([readSettings(), history().canUndo]).toEqual([toolNode('a', 'resize').settings, false]);
    type(field, '9000');
    expect(readSettings()).toMatchObject({ percent: 400 });
  });

  it('keeps what was typed when the node runs before the field is left', async () => {
    const { current, fields, readSettings } = open('resize');
    fireEvent.change(fields.getByRole('spinbutton', { name: 'Percent' }), { target: { value: '75' } });
    await act(async () => { await current().nodeViewProps.runNode('tool'); });
    expect(readSettings()).toMatchObject({ percent: 75 });
  });

  it('turns and flips with buttons and switches', () => {
    const { fields, readSettings, history } = open('rotate', {}, PHOTO);
    fireEvent.click(fields.getByRole('button', { name: 'Turn left 90°' }));
    expect(readSettings()).toMatchObject({ degrees: 0 });
    fireEvent.click(fields.getByRole('switch', { name: 'Flip horizontal' }));
    expect(readSettings()).toMatchObject({ degrees: 0, flipHorizontal: true, flipVertical: false });
    act(() => history().undo());
    act(() => history().undo());
    expect([readSettings(), history().canUndo]).toEqual([toolNode('a', 'rotate').settings, false]);
  });

  it('shows the size a resize will have', () => {
    const { fields } = open('resize', { mode: 'longestSide', longestSide: 800 }, PHOTO);
    expect(fields.getByText('Result: 800 × 450')).toBeTruthy();
    type(fields.getByRole('spinbutton', { name: 'Longest side' }), '400');
    expect(fields.getByText('Result: 400 × 225')).toBeTruthy();
  });

  it('picks a frame by time, shows it on the input and saves one undo step', () => {
    const { canvasApi, fields, readSettings, history } = open('captureFrame', { at: 'time' }, CLIP);
    const slider = fields.getAllByRole('slider', { name: 'Time' })[0];
    fireEvent.change(slider, { target: { value: '2' } });
    fireEvent.change(slider, { target: { value: '3.5' } });
    expect(canvasApi.seekMedia.mock.calls).toEqual([['clip', 2], ['clip', 3.5]]);
    expect(fields.getByRole<HTMLInputElement>('spinbutton', { name: 'Time' }).value).toBe('3.5');
    expect(readSettings()).toMatchObject({ seconds: 0 });
    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(readSettings()).toMatchObject({ seconds: 3.5 });
    act(() => history().undo());
    expect([readSettings(), history().canUndo]).toEqual([expect.objectContaining({ seconds: 0 }), false]);
  });

  it('trims with the bar: the thumbs stay apart, seek the input and save one undo step', () => {
    const { canvasApi, fields, readSettings, history } = open('trim', {}, CLIP);
    const [start, end] = [fields.getByRole('slider', { name: 'Start' }), fields.getByRole('slider', { name: 'End' })];
    expect(end.getAttribute('aria-valuetext')).toBe('To the end');
    fireEvent.change(end, { target: { value: '5' } });
    fireEvent.pointerUp(end, { pointerId: 1 });
    fireEvent.change(start, { target: { value: '7' } });
    fireEvent.pointerUp(start, { pointerId: 1 });
    expect(readSettings()).toEqual({ tool: 'trim', start: 4.9, end: 5 });
    expect(canvasApi.seekMedia.mock.calls).toEqual([['clip', 5], ['clip', 4.9]]);
    fireEvent.change(start, { target: { value: '1' } });
    fireEvent.keyDown(start, { key: 'Escape' });
    fireEvent.pointerUp(start, { pointerId: 1 });
    expect(readSettings()).toMatchObject({ start: 4.9 });
    act(() => history().undo());
    act(() => history().undo());
    expect([readSettings(), history().canUndo]).toEqual([{ tool: 'trim', start: 0, end: null }, false]);
  });

  it.each<[MediaToolKind, Partial<MediaToolSettings>]>([['trim', {}], ['captureFrame', { at: 'time' }]])('asks a sleeping video for its length, and lets the bar of %s be used once it is known', (tool, settings) => {
    const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    const sleeping: CanvasImage = { ...CLIP, element: document.createElement('video'), videoDuration: undefined };
    const { fields } = open(tool, settings, sleeping);
    const sliders = () => fields.getAllByRole<HTMLInputElement>('slider');
    expect(sliders().every(({ disabled }) => disabled)).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    Object.defineProperty(sleeping.element, 'duration', { value: 8 });
    act(() => { sleeping.element.dispatchEvent(new Event('loadedmetadata')); });
    expect(sliders().map(({ disabled, max }) => [disabled, max])).toEqual(sliders().map(() => [false, '8']));
    load.mockRestore();
  });

  it('notes a turned input', () => {
    open('crop', {}, sized('photo', 1600, 900, { rotation: 0.5 }));
    expect(screen.getAllByTestId('node-tool-note').map(({ textContent }) => textContent)).toEqual(['The turn made on the canvas is not used here.']);
  });

  describe('the crop box', () => {
    const START: CropRect = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
    const STAGE = { width: 316, height: 316 * 900 / 1600 };
    const box = () => screen.getByTestId('node-crop-box');
    const grip = (handle: string): HTMLElement => {
      const element = box().querySelector<HTMLElement>(`[data-crop-handle="${handle}"]`);
      if (!element) throw new Error(`No handle ${handle}`);
      return element;
    };
    const zoomTo = (workspace: ReturnType<typeof open>, zoom: number) => {
      act(() => { workspace.current().nodeViewProps.viewApiRef.current?.setScale(zoom); });
    };
    const readZoom = () => Number(document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform.match(/scale\(([\d.]+)\)/)?.[1]);
    const drag = (target: HTMLElement, by: { x: number; y: number }) => {
      fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: 500, clientY: 400 });
      fireEvent.pointerMove(target, { pointerId: 1, clientX: 500 + by.x / 2, clientY: 400 + by.y / 2 });
      fireEvent.pointerMove(target, { pointerId: 1, clientX: 500 + by.x, clientY: 400 + by.y });
    };
    const drop = (target: HTMLElement) => fireEvent.pointerUp(target, { pointerId: 1 });

    it.each([1, 1.5, 0.75])('moves as far as the pointer at a zoom of %s', async zoom => {
      const workspace = open('crop', { rect: START }, PHOTO);
      zoomTo(workspace, zoom);
      await vi.waitFor(() => expect(readZoom()).toBeCloseTo(zoom, 3));
      const before = workspace.graph().positions;
      drag(box(), { x: 31.6 * zoom, y: STAGE.height * 0.1 * zoom });
      expect(workspace.readRect()).toEqual(START);
      drop(box());
      const { x, y, width, height } = workspace.readRect();
      expect([x, y, width, height].map(value => Number(value.toFixed(4)))).toEqual([0.35, 0.35, 0.5, 0.5]);
      expect(workspace.graph().positions).toEqual(before);
      act(() => workspace.history().undo());
      expect([workspace.readRect(), workspace.history().canUndo]).toEqual([START, false]);
    });

    it('shows the size in pixels while a handle is pulled, in the box and in the fields', () => {
      const { fields } = open('crop', { rect: START }, PHOTO);
      expect(screen.queryByTestId('node-crop-size')).toBeNull();
      drag(grip('se'), { x: 31.6, y: 0 });
      expect(screen.getByTestId('node-crop-size').textContent).toBe('960 × 450');
      expect(fields.getByRole<HTMLInputElement>('spinbutton', { name: 'Width' }).value).toBe('960');
      drop(grip('se'));
      expect(screen.queryByTestId('node-crop-size')).toBeNull();
    });

    it.each(CROP_HANDLES)('keeps a locked ratio from the %s handle', handle => {
      const { readRect } = open('crop', { aspect: '16:9', rect: START }, PHOTO);
      drag(grip(handle), { x: handle.includes('w') ? -20 : 20, y: handle.includes('n') ? -20 : 20 });
      drop(grip(handle));
      const { width, height } = readRect();
      expect(width).toBeGreaterThan(0.5);
      expect((width * 1600) / (height * 900)).toBeCloseTo(16 / 9, 6);
    });

    it('goes back when Escape is pressed during a drag, and stays there', () => {
      const { readRect, history } = open('crop', { rect: START }, PHOTO);
      drag(box(), { x: 60, y: 30 });
      expect(box().style.left).not.toBe('25%');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(box().style.left).toBe('25%');
      fireEvent.pointerMove(box(), { pointerId: 1, clientX: 700, clientY: 500 });
      expect(box().style.left).toBe('25%');
      drop(box());
      expect([readRect(), history().canUndo]).toEqual([START, false]);
    });

    it('moves and resizes with the keys, one undo step for each press', () => {
      const { readRect, history } = open('crop', { rect: START }, PHOTO);
      const press = (options: Parameters<typeof fireEvent.keyDown>[1]) => {
        fireEvent.keyDown(box(), options);
        fireEvent.keyUp(box(), options);
      };
      expect(box().getAttribute('aria-valuetext')).toBe('800 × 450 px, 400 px from the left, 225 px from the top');
      press({ key: 'ArrowRight' });
      press({ key: 'ArrowUp', shiftKey: true });
      press({ key: 'ArrowLeft', altKey: true });
      expect(Object.values(readRect()).map(value => Number(value.toFixed(4)))).toEqual([0.26, 0.15, 0.49, 0.5]);
      [1, 2, 3].forEach(() => act(() => history().undo()));
      expect([readRect(), history().canUndo]).toEqual([START, false]);
    });

    it('crops to typed pixels of the input and follows a new input', () => {
      const { fields, readRect, setImages } = open('crop', { rect: START }, PHOTO);
      type(fields.getByRole('spinbutton', { name: 'X' }), '160');
      type(fields.getByRole('spinbutton', { name: 'Width' }), '400');
      expect(readRect()).toEqual({ ...START, x: 0.1, width: 0.25 });
      setImages([sized('photo', 800, 900)]);
      expect(['X', 'Width'].map(name => fields.getByRole<HTMLInputElement>('spinbutton', { name }).value)).toEqual(['80', '200']);
    });

    it('works in percent on an empty frame', () => {
      const { fields, readRect } = open('crop');
      expect(box().getAttribute('aria-valuetext')).toBe('100% wide, 100% high, 0% from the left, 0% from the top');
      type(fields.getByRole('spinbutton', { name: 'Height' }), '40');
      expect(readRect()).toEqual({ x: 0, y: 0, width: 1, height: 0.4 });
    });
  });
});
