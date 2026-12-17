import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasImage, CanvasMediaType } from '../../types';
import { createToolSettings } from '../nodeGraph/mediaTools';
import type { MediaToolSettings } from '../nodeGraph/types';

const mocks = vi.hoisted(() => ({ exportMediaClip: vi.fn(), captureVideoFrame: vi.fn(), loadMediaFromBlob: vi.fn(), loadAudioFromBlob: vi.fn(), generateWaveformImage: vi.fn() }));
vi.mock('../videoTrimExport', async () => ({ ...await vi.importActual<typeof import('../videoTrimExport')>('../videoTrimExport'), exportMediaClip: mocks.exportMediaClip }));
vi.mock('../videoFrame', async () => ({ ...await vi.importActual<typeof import('../videoFrame')>('../videoFrame'), captureVideoFrame: mocks.captureVideoFrame }));
vi.mock('../mediaService', async () => ({ ...await vi.importActual<typeof import('../mediaService')>('../mediaService'), loadMediaFromBlob: mocks.loadMediaFromBlob }));
vi.mock('../audioService', async () => ({
  ...await vi.importActual<typeof import('../audioService')>('../audioService'), loadAudioFromBlob: mocks.loadAudioFromBlob, generateWaveformImage: mocks.generateWaveformImage,
}));
import { discardToolResult, runMediaTool, ToolRunError } from '../mediaToolOperations';
import { MediaClipError } from '../videoTrimExport';

let canvasSize = { width: 0, height: 0 };
const SAVED = { generation: { prompt: 'A fox' }, prompt: 'A fox', modelLabel: 'Secret', transcript: { text: 'Hi', segments: [], modelId: 'm', createdAt: 1 }, revision: 'old' };

const clipElement = (kind: 'video' | 'audio', duration: number, url = `blob:${kind}`) => {
  const element = Object.assign(document.createElement(kind), kind === 'video' ? { __videoObjectUrl: url } : { __audioObjectUrl: url });
  Object.defineProperties(element, { duration: { value: duration }, videoWidth: { value: 640 }, videoHeight: { value: 320 } });
  vi.spyOn(element, 'pause').mockImplementation(() => {});
  return element;
};

const source = (mediaType: CanvasMediaType, duration = 10): CanvasImage => {
  const image = Object.assign(document.createElement('img'), { width: 200, height: 100 });
  const natural = mediaType === 'video' ? { naturalWidth: 640, naturalHeight: 320 } : { naturalWidth: 200, naturalHeight: 100 };
  return {
    id: 'source', mediaType, file: new File(['bytes'], 'fox.png', { type: mediaType === 'image' ? 'image/png' : `${mediaType}/mp4` }),
    element: mediaType === 'video' ? clipElement('video', duration) as HTMLVideoElement : image, ...(mediaType === 'audio' ? { audioElement: clipElement('audio', duration) } : {}),
    x: 30, y: 40, width: 400, height: 50, ...natural, rotation: 1, isFavorite: true, isCopy: true, addedAt: 7, isPlaying: true, hasAudio: true,
    metadata: { source: 'generated', videoFrame: { sourceVideoId: 'elsewhere', time: 3 }, ...SAVED } as CanvasImage['metadata'],
  };
};
const run = (settings: MediaToolSettings, from: CanvasImage, signal = new AbortController().signal) => runMediaTool(settings, from, signal);
const made = (name: string, type: string) => new File(['made'], name, { type });

beforeEach(() => {
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:x'); static revokeObjectURL = vi.fn(); });
  vi.stubGlobal('Image', class { onload?: () => void; set src(_value: string) { queueMicrotask(() => this.onload?.()); } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ drawImage: vi.fn(), setTransform: vi.fn() }) as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(this: HTMLCanvasElement, done, type = 'image/png') {
    canvasSize = { width: this.width, height: this.height };
    done(new Blob(['made'], { type }));
  });
  mocks.loadMediaFromBlob.mockImplementation(async (_blob: Blob, type: CanvasMediaType) => (
    type === 'video' ? clipElement('video', 2, 'blob:made') : Object.assign(document.createElement('img'), canvasSize)
  ));
  mocks.loadAudioFromBlob.mockImplementation(async () => clipElement('audio', 2, 'blob:made'));
  mocks.generateWaveformImage.mockResolvedValue({ dataUrl: 'data:image/png;base64,', duration: 2 });
});
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe('a result of a free tool', () => {
  it.each<[string, MediaToolSettings, { naturalWidth: number; naturalHeight: number; width: number; height: number }]>([
    ['crop', { ...createToolSettings('crop'), rect: { x: 0.5, y: 0, width: 0.5, height: 0.5 } }, { naturalWidth: 100, naturalHeight: 50, width: 200, height: 25 }],
    ['resize', createToolSettings('resize'), { naturalWidth: 100, naturalHeight: 50, width: 200, height: 25 }],
    ['rotate', createToolSettings('rotate'), { naturalWidth: 100, naturalHeight: 200, width: 200, height: 100 }],
  ])('%s reads the file and not the canvas layout, and is drawn at the scale of its input', async (_name, settings, size) => {
    const photo = source('image');
    const before = { ...photo };
    const result = await run(settings, photo);
    expect(result).toMatchObject({ mediaType: 'image', rotation: 0, isPlaying: false, ...size });
    expect(result.id).not.toBe('source');
    expect(result.metadata).toEqual({ source: 'derived', revision: expect.any(String) });
    expect(result.metadata?.revision).not.toBe('old');
    expect(result).not.toHaveProperty('isFavorite');
    expect(result).not.toHaveProperty('addedAt');
    expect(result).not.toHaveProperty('isCopy');
    expect(photo).toEqual(before);
  });

  it.each([['first', 'first'], ['last', 'last'], ['time', 2.5]] as const)('a frame at "%s" keeps its place in the video and nothing about how the video was made', async (at, position) => {
    const video = source('video');
    const frame = { ...source('image'), naturalWidth: 640, naturalHeight: 320, metadata: { source: 'derived' as const, ...SAVED, videoFrame: { sourceVideoId: 'source', time: 2.5 } } };
    mocks.captureVideoFrame.mockResolvedValue({ frame, atSeconds: 2.5 });
    const result = await run({ tool: 'captureFrame', at, seconds: 2.5 }, video);
    expect(mocks.captureVideoFrame).toHaveBeenCalledWith(video, position);
    expect(result).toMatchObject({ width: 400, height: 50 });
    expect(result.metadata).toEqual({ source: 'derived', revision: expect.any(String), videoFrame: { sourceVideoId: 'source', time: 2.5 } });
  });

  it('trims a video to a video and audio to audio, cut to the length of the input', async () => {
    mocks.exportMediaClip.mockImplementation(async ({ output }) => (output === 'video' ? made('fox-trimmed.mp4', 'video/mp4') : made('fox-trimmed.wav', 'audio/wav')));
    const video = await run({ tool: 'trim', start: 1, end: 99 }, source('video'));
    expect(mocks.exportMediaClip).toHaveBeenLastCalledWith(expect.objectContaining({ start: 1, end: 10, output: 'video' }));
    expect(video).toMatchObject({ mediaType: 'video', width: 400, height: 50, naturalWidth: 640, hasAudio: true, file: { name: 'fox-trimmed.mp4' } });
    const audio = await run({ tool: 'trim', start: 0, end: null }, source('audio'));
    expect(mocks.exportMediaClip).toHaveBeenLastCalledWith(expect.objectContaining({ start: 0, end: undefined, output: 'audio' }));
    expect(audio).toMatchObject({ mediaType: 'audio', width: 400, height: 50, audioDuration: 2 });
    expect([video, audio].map(({ metadata }) => metadata)).toEqual([{ source: 'derived', revision: expect.any(String) }, { source: 'derived', revision: expect.any(String) }]);
  });

  it('takes the whole sound of a video, drawn like any other audio', async () => {
    mocks.exportMediaClip.mockResolvedValue(made('fox-audio.wav', 'audio/wav'));
    const audio = await run({ tool: 'extractAudio' }, source('video'));
    expect(mocks.exportMediaClip.mock.calls[0][0]).toEqual({ source: expect.any(File), output: 'audio', signal: expect.any(AbortSignal) });
    expect(audio).toMatchObject({ mediaType: 'audio', width: 400, height: 80, naturalWidth: 400 });
  });
});

describe('a free tool that cannot finish', () => {
  const messageOf = (work: Promise<unknown>) => work.then(() => undefined, (error: unknown) => (error instanceof ToolRunError ? error.uiMessage : error));

  it('says why', async () => {
    expect(await messageOf(run({ tool: 'trim', start: 10, end: null }, source('video')))).toEqual({ key: 'nodes.blocked.tool_range' });
    expect(await messageOf(run({ ...createToolSettings('resize'), mode: 'exact', width: 8192, height: 9000, keepRatio: false }, source('image')))).toEqual({ key: 'nodes.blocked.tool_size', values: { limit: 8192 } });
    expect(mocks.exportMediaClip).not.toHaveBeenCalled();
    for (const [code, key] of [['no_audio', 'nodes.tool.noAudio'], ['empty_range', 'nodes.blocked.tool_range'], ['encoder_failed', 'nodes.tool.encoderFailed']] as const) {
      mocks.exportMediaClip.mockRejectedValueOnce(new MediaClipError(code, 'x'));
      expect(await messageOf(run({ tool: 'extractAudio' }, source('video')))).toEqual({ key });
    }
    mocks.exportMediaClip.mockRejectedValueOnce(new Error('Disk full'));
    expect(await messageOf(run({ tool: 'extractAudio' }, source('video')))).toEqual({ key: 'nodes.tool.failed' });
  });

  it('releases the new clip when it is stopped while the clip loads', async () => {
    const controller = new AbortController();
    mocks.exportMediaClip.mockResolvedValue(made('fox-audio.wav', 'audio/wav'));
    mocks.generateWaveformImage.mockImplementation(async () => { controller.abort(new Error('Stopped')); return { dataUrl: 'data:,', duration: 1 }; });
    expect(await messageOf(run({ tool: 'extractAudio' }, source('video'), controller.signal))).toMatchObject({ message: 'Stopped' });
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([['blob:made']]);
  });

  it('releases the new clip once when its waveform cannot be drawn', async () => {
    mocks.exportMediaClip.mockResolvedValue(made('fox-audio.wav', 'audio/wav'));
    mocks.generateWaveformImage.mockRejectedValue(new Error('Cannot decode'));
    expect(await messageOf(run({ tool: 'extractAudio' }, source('video')))).toEqual({ key: 'nodes.tool.failed' });
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([['blob:made']]);
  });

  it('releases a finished clip that never reaches the canvas, and leaves its input alone', async () => {
    mocks.exportMediaClip.mockResolvedValue(made('fox-trimmed.mp4', 'video/mp4'));
    const result = await run(createToolSettings('trim'), source('video'));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    discardToolResult(result);
    discardToolResult(source('image'));
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([['blob:made']]);
  });
});
