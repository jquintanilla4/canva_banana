import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { generateImageToVideo } from '../falService';
import { getFalErrorPhase, getFalErrorRequestId } from '../fal/errors';
import type { GenerateVideoOptions } from '../fal/types';
import { HAPPY_WAN_ENDPOINTS, HAPPY_WAN_VIDEO_MODEL_ID, QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID, resolveHappyWanSettings, type HappyWanSettings } from '../happyWanConfig';

vi.mock('@fal-ai/client', () => ({ fal: { config: vi.fn(), storage: { upload: vi.fn() }, subscribe: vi.fn() } }));

const createImage = (): HTMLImageElement => Object.assign(document.createElement('img'), { width: 512, height: 512 });
const createVideo = (index = 1): File => new File(['video'], `reference-${index}.mp4`, { type: 'video/mp4' });
const createAudio = (index = 1): File => new File(['audio'], `reference-${index}.wav`, { type: 'audio/wav' });
const settings = (overrides: Partial<HappyWanSettings> = {}): HappyWanSettings => ({ ...resolveHappyWanSettings(undefined), ...overrides });
const generate = (prompt: string, options: GenerateVideoOptions = {}, image: HTMLImageElement | null = null) => generateImageToVideo(prompt, image, { modelId: HAPPY_WAN_VIDEO_MODEL_ID, ...options });
const lastInput = () => vi.mocked(fal.subscribe).mock.lastCall?.[1]?.input;
const sourceVideoUrl = 'https://example.com/source.mp4';

const queueUpdate = (requestId: string): Parameters<NonNullable<Parameters<typeof fal.subscribe>[1]['onQueueUpdate']>>[0] => ({
  status: 'IN_PROGRESS', request_id: requestId, response_url: '', status_url: '', cancel_url: '',
  logs: [{ message: 'Rendering', level: 'INFO', source: 'USER', timestamp: '2026-12-08T00:00:00Z' }],
});

const output = { data: { video: { url: 'https://example.com/output.mp4' } }, requestId: 'happywan-request' };

describe('HappyWan public Fal video requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FAL_API_KEY = 'test';
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['image'], { type: 'image/png' })));
    let imageIndex = 0;
    vi.mocked(fal.storage.upload).mockImplementation(async blob => blob instanceof File
      ? `https://example.com/${blob.name}` : `https://example.com/image-${++imageIndex}.png`);
    vi.mocked(fal.subscribe).mockResolvedValue(output);
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([HAPPY_WAN_VIDEO_MODEL_ID, HAPPY_WAN_ENDPOINTS.text, HAPPY_WAN_ENDPOINTS.frames, HAPPY_WAN_ENDPOINTS.references])('routes Generate alias %s through text, frames and references', async modelId => {
    await expect(generate('  A cinematic scene  ', { modelId })).resolves.toEqual({ videoUrl: output.data.video.url, requestId: output.requestId });
    expect(fal.subscribe).toHaveBeenLastCalledWith(HAPPY_WAN_ENDPOINTS.text, expect.objectContaining({
      input: { prompt: 'A cinematic scene', resolution: '1080p', aspect_ratio: 'adaptive', duration: 5, audio: true },
    }));
    expect(fal.storage.upload).not.toHaveBeenCalled();
    await generate('Animate', { modelId }, createImage());
    expect(fal.subscribe).toHaveBeenLastCalledWith(HAPPY_WAN_ENDPOINTS.frames, expect.objectContaining({
      input: { prompt: 'Animate', resolution: '1080p', aspect_ratio: 'adaptive', duration: 5, audio: true, start_image_url: 'https://example.com/image-1.png' },
    }));
    await generate('Use @ image 1', { modelId, referenceImages: [createImage()] });
    expect(fal.subscribe).toHaveBeenLastCalledWith(HAPPY_WAN_ENDPOINTS.references, expect.objectContaining({
      input: { prompt: 'Use Image 1', resolution: '1080p', aspect_ratio: 'adaptive', duration: 5, audio: true, reference_image_urls: ['https://example.com/image-2.png'] },
    }));
  });

  it('rejects the Qianwen selector before Fal uploads or submission', async () => {
    await expect(generate('A scene', { modelId: QIANWEN_HAPPY_WAN_VIDEO_MODEL_ID })).rejects.toThrow('Qianwen video service');
    expect(fal.storage.upload).not.toHaveBeenCalled();
    expect(fal.subscribe).not.toHaveBeenCalled();
  });

  it('serializes native settings without legacy video options', async () => {
    await generate('A scene', {
      happyWan: settings({ resolution: '480p', aspectRatio: '21:9', duration: 45, audio: false }),
      generateAudio: true, duration: '10', aspectRatio: '4:3', resolution: '720p', negativePrompt: 'blur', cfgScale: 0.5, seed: 42,
    });
    expect(lastInput()).toEqual({ prompt: 'A scene', resolution: '480p', aspect_ratio: '21:9', duration: 45, audio: false });
    await generate('Choose duration', { happyWan: settings({ duration: null }) });
    expect(lastInput()).toHaveProperty('duration', null);
  });

  it.each(['start', 'end', 'both'] as const)('supports %s frames without turning them into references', async role => {
    await generate('A scene', { tailImage: role !== 'start' ? createImage() : undefined }, role !== 'end' ? createImage() : null);
    expect(fal.subscribe).toHaveBeenLastCalledWith(HAPPY_WAN_ENDPOINTS.frames, expect.anything());
    expect(lastInput()).toEqual({
      prompt: 'A scene', resolution: '1080p', aspect_ratio: 'adaptive', duration: 5, audio: true,
      ...(role !== 'end' ? { start_image_url: 'https://example.com/image-1.png' } : {}),
      ...(role !== 'start' ? { end_image_url: `https://example.com/image-${role === 'both' ? 2 : 1}.png` } : {}),
    });
  });

  it('uploads all three reference kinds and converts only complete UI mentions', async () => {
    await generate('Use @ image 1 and @IMAGE2 with @video 2 and @ audio 1, user@video1 and @Video1_suffix', {
      referenceImages: [createImage(), createImage()], referenceVideos: [createVideo(1), createVideo(2)], referenceAudios: [createAudio()],
    });
    expect(lastInput()).toEqual({
      prompt: 'Use Image 1 and Image 2 with Video 2 and Audio 1, user@video1 and @Video1_suffix',
      resolution: '1080p', aspect_ratio: 'adaptive', duration: 5, audio: true,
      reference_image_urls: ['https://example.com/image-1.png', 'https://example.com/image-2.png'],
      reference_video_urls: ['https://example.com/reference-1.mp4', 'https://example.com/reference-2.mp4'],
      reference_audio_urls: ['https://example.com/reference-1.wav'],
    });
  });

  it.each(['video', 'audio'] as const)('routes %s-only references and allows natural unmarked prompts', async kind => {
    await generate('Continue the mood', kind === 'video' ? { referenceVideos: [createVideo()] } : { referenceAudios: [createAudio()] });
    expect(fal.subscribe).toHaveBeenLastCalledWith(HAPPY_WAN_ENDPOINTS.references, expect.anything());
    expect(lastInput()).toHaveProperty(kind === 'video' ? 'reference_video_urls' : 'reference_audio_urls');
  });

  it('accepts supported media with generic MIME metadata and codec parameters', async () => {
    await generate('Use references', {
      referenceVideos: [new File(['video'], 'clip.mov', { type: 'application/octet-stream' }), new File(['video'], 'clip.webm', { type: 'video/webm;codecs=vp9' })],
      referenceAudios: [new File(['audio'], 'sound.mp3', { type: 'application/octet-stream' }), new File(['audio'], 'sound.wav', { type: 'audio/wav;codecs=pcm' })],
    });
    expect(fal.storage.upload).toHaveBeenCalledTimes(4);
    expect(lastInput()).toHaveProperty('reference_audio_urls', ['https://example.com/sound.mp3', 'https://example.com/sound.wav']);
  });

  it.each(['edit', 'extend'] as const)('routes %s aliases with source as Video 1 and extra videos as Video 2', async action => {
    const references = action === 'edit' ? { referenceImages: [createImage()], referenceAudios: [createAudio()] } : {};
    await generate(`Change @Video1 using @Video2${action === 'edit' ? ', @Image1 and @Audio1' : ''}`, {
      modelId: HAPPY_WAN_ENDPOINTS[action], sourceVideoUrl, referenceVideos: [createVideo()], ...references,
    });
    expect(fal.subscribe).toHaveBeenLastCalledWith(HAPPY_WAN_ENDPOINTS[action], expect.objectContaining({ input: {
      prompt: `Change Video 1 using Video 2${action === 'edit' ? ', Image 1 and Audio 1' : ''}`,
      resolution: '1080p', audio: true, video_url: sourceVideoUrl,
      ...(action === 'extend' ? { duration: 5 } : { reference_image_urls: ['https://example.com/image-1.png'], reference_audio_urls: ['https://example.com/reference-1.wav'] }),
      reference_video_urls: ['https://example.com/reference-1.mp4'],
    } }));
  });

  it.each(['edit', 'extend'] as const)('replays the saved %s action through the canonical model ID', async action => {
    await generate('Continue Video 1', { sourceVideoUrl, happyWan: settings({ action, duration: null, aspectRatio: '9:16', audio: false }) });
    expect(fal.subscribe).toHaveBeenLastCalledWith(HAPPY_WAN_ENDPOINTS[action], expect.objectContaining({ input: {
      prompt: 'Continue Video 1', resolution: '1080p', audio: false, video_url: sourceVideoUrl,
      ...(action === 'extend' ? { duration: null } : {}),
    } }));
  });

  it.each([
    ['Make the sky darker', HAPPY_WAN_ENDPOINTS.edit],
    ['Extend this video with a slow camera move', HAPPY_WAN_ENDPOINTS.extend],
  ])('routes a source and prompt through the canonical model: %s', async (prompt, endpoint) => {
    await generate(prompt, { sourceVideoUrl });
    expect(fal.subscribe).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({
      input: expect.objectContaining({ prompt, video_url: sourceVideoUrl }),
    }));
  });

  it('supports the full reference budgets with bounded uploads and preserved order', async () => {
    let active = 0;
    let peak = 0;
    vi.mocked(fal.storage.upload).mockImplementation(async blob => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 0));
      active -= 1;
      return blob instanceof File ? `https://example.com/${blob.name}` : 'https://example.com/image.png';
    });
    await generate('All references', {
      referenceImages: Array.from({ length: 50 }, createImage),
      referenceVideos: Array.from({ length: 10 }, (_, i) => createVideo(i + 1)),
      referenceAudios: Array.from({ length: 10 }, (_, i) => createAudio(i + 1)),
    });
    expect(lastInput()).toHaveProperty('reference_image_urls', Array(50).fill('https://example.com/image.png'));
    expect(lastInput()).toHaveProperty('reference_video_urls', Array.from({ length: 10 }, (_, i) => `https://example.com/reference-${i + 1}.mp4`));
    expect(lastInput()).toHaveProperty('reference_audio_urls', Array.from({ length: 10 }, (_, i) => `https://example.com/reference-${i + 1}.wav`));
    expect(fal.storage.upload).toHaveBeenCalledTimes(70);
    expect(peak).toBe(3);
  });

  it.each([
    { label: 'blank prompt', prompt: ' ', options: {}, error: 'requires a prompt' },
    { label: 'oversize prompt', prompt: 'a'.repeat(25001), options: {}, error: '25,000' },
    { label: 'explicit generate with a source', options: { sourceVideoUrl, happyWan: settings({ action: 'generate' }) }, error: 'does not accept a source video' },
    { label: 'extension prompt without a source', prompt: 'Extend this video by a few seconds', options: {}, error: 'requires a source video' },
    { label: 'missing edit source', options: { happyWan: settings({ action: 'edit' }) }, error: 'requires a source video' },
    { label: 'blank extend source', options: { happyWan: settings({ action: 'extend' }), sourceVideoUrl: ' ' }, error: 'requires a source video' },
    { label: 'element inputs', options: { elementImages: [createImage()] }, error: 'element image' },
    { label: 'source audio', options: { sourceAudioUrl: 'https://example.com/source.wav' }, error: 'source audio' },
    { label: '51 image references', options: { referenceImages: Array.from({ length: 51 }, createImage) }, error: '50 reference images' },
    { label: '11 video references', options: { referenceVideos: Array.from({ length: 11 }, createVideo) }, error: '10 reference videos' },
    { label: '11 audio references', options: { referenceAudios: Array.from({ length: 11 }, createAudio) }, error: '10 reference audios' },
    { label: '10 extra edit videos', options: { happyWan: settings({ action: 'edit' }), sourceVideoUrl, referenceVideos: Array.from({ length: 10 }, createVideo) }, error: '9 reference videos' },
    { label: 'extend images', options: { happyWan: settings({ action: 'extend' }), sourceVideoUrl, referenceImages: [createImage()] }, error: '0 reference images' },
    { label: 'extend audios', options: { happyWan: settings({ action: 'extend' }), sourceVideoUrl, referenceAudios: [createAudio()] }, error: '0 reference audios' },
    { label: 'unsupported audio', options: { referenceAudios: [new File(['a'], 'a.ogg', { type: 'audio/ogg' })] }, error: 'WAV or MP3' },
    { label: 'unsupported video', options: { referenceVideos: [createAudio()] }, error: 'must be video files' },
    { label: 'missing image mention', prompt: 'Use @Image1', options: {}, error: '@Image1' },
    { label: 'zero ordinal', prompt: 'Use @Video0', options: { referenceVideos: [createVideo()] }, error: '@Video0' },
    { label: 'extra video ordinal', prompt: 'Use @Video3', options: { sourceVideoUrl, happyWan: settings({ action: 'edit' }), referenceVideos: [createVideo()] }, error: '@Video3' },
    { label: 'audio ordinal', prompt: 'Use @Audio2', options: { referenceAudios: [createAudio()] }, error: '@Audio2' },
  ] satisfies Array<{ label: string; prompt?: string; options: GenerateVideoOptions; error: string }>)('rejects $label before uploads or submission', async ({ prompt, options, error }) => {
    await expect(generate(prompt ?? 'A scene', options)).rejects.toThrow(error);
    expect(fal.storage.upload).not.toHaveBeenCalled();
    expect(fal.subscribe).not.toHaveBeenCalled();
  });

  it.each(['start with refs', 'end with refs', 'edit frames', 'extend frames'] as const)('rejects $0 role conflicts before uploads', async mode => {
    const options: GenerateVideoOptions = mode.endsWith('refs') ? { referenceImages: [createImage()] }
      : { sourceVideoUrl, happyWan: settings({ action: mode === 'edit frames' ? 'edit' : 'extend' }) };
    const image = mode === 'end with refs' ? null : createImage();
    if (mode === 'end with refs') options.tailImage = createImage();
    await expect(generate('A scene', options, image)).rejects.toThrow(mode.endsWith('refs') ? 'cannot combine' : 'do not support start or end frames');
    expect(fal.storage.upload).not.toHaveBeenCalled();
    expect(fal.subscribe).not.toHaveBeenCalled();
  });

  it('preserves per-kind reference order when file uploads finish out of order', async () => {
    let first: (url: string) => void = () => {};
    let second: (url: string) => void = () => {};
    vi.mocked(fal.storage.upload)
      .mockImplementationOnce(() => new Promise(resolve => { first = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { second = resolve; }));
    const pending = generate('Compare @Video1 and @Video2', { referenceVideos: [createVideo(1), createVideo(2)] });
    await vi.waitFor(() => expect(fal.storage.upload).toHaveBeenCalledTimes(2));
    second('https://example.com/second.mp4');
    first('https://example.com/first.mp4');
    await pending;
    expect(lastInput()).toHaveProperty('reference_video_urls', ['https://example.com/first.mp4', 'https://example.com/second.mp4']);
  });

  it.each(['video', 'audio'] as const)('materializes lazy snapshot %s references before Fal storage', async kind => {
    const bytes = new TextEncoder().encode(`snapshot-${kind}`);
    const slice = vi.fn((start: number, end: number) => ({ arrayBuffer: async () => bytes.slice(start, end).buffer }));
    const lazyFile = {
      name: kind === 'video' ? 'restored.mp4' : 'restored.wav',
      type: kind === 'video' ? 'video/mp4' : 'audio/wav', size: bytes.byteLength, lastModified: 1, slice,
    } as unknown as File;
    await generate(`Use @${kind === 'video' ? 'Video' : 'Audio'}1`, kind === 'video'
      ? { referenceVideos: [lazyFile] } : { referenceAudios: [lazyFile] });
    const uploaded = vi.mocked(fal.storage.upload).mock.calls[0][0];
    expect(uploaded).toBeInstanceOf(File);
    expect(uploaded).toHaveProperty('name', lazyFile.name);
    expect(uploaded.size).toBe(bytes.byteLength);
    expect(slice).toHaveBeenCalled();
    expect(lastInput()).toHaveProperty(kind === 'video' ? 'reference_video_urls' : 'reference_audio_urls', [`https://example.com/${lazyFile.name}`]);
  });

  it('reuses queue updates, request ID fallback, endpoint IDs and phase-aware failures', async () => {
    const onQueueUpdate = vi.fn();
    const onPhaseUpdate = vi.fn();
    vi.mocked(fal.subscribe).mockImplementationOnce(async (modelId, request) => {
      expect(modelId).toBe(HAPPY_WAN_ENDPOINTS.text);
      request.onQueueUpdate?.(queueUpdate('queued-id'));
      return { data: { video: output.data.video.url }, requestId: '' };
    });
    await expect(generate('A scene', { onQueueUpdate, onPhaseUpdate })).resolves.toEqual({ videoUrl: output.data.video.url, requestId: 'queued-id' });
    expect(onQueueUpdate).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'queued-id', status: 'IN_PROGRESS' }));
    expect(onPhaseUpdate).toHaveBeenCalledWith(expect.objectContaining({ phase: 'processing', requestId: 'queued-id' }));
    vi.mocked(fal.subscribe).mockImplementationOnce(async (_modelId, request) => {
      request.onQueueUpdate?.(queueUpdate('failed-id'));
      throw new Error('Provider failed');
    });
    const error = await generate('A scene').catch(error => error);
    expect(getFalErrorPhase(error)).toBe('processing');
    expect(getFalErrorRequestId(error)).toBe('failed-id');
  });

  it('rejects canceled work before upload, during upload, and after subscription', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(generate('A scene', { abortSignal: controller.signal }, createImage())).rejects.toMatchObject({ name: 'AbortError' });
    expect(fal.storage.upload).not.toHaveBeenCalled();
    const duringUpload = new AbortController();
    vi.mocked(fal.storage.upload).mockImplementationOnce(async () => {
      duringUpload.abort();
      return 'https://example.com/canceled.mp4';
    });
    await expect(generate('A scene', { abortSignal: duringUpload.signal, referenceVideos: [createVideo()] })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fal.subscribe).not.toHaveBeenCalled();
    const duringSubscription = new AbortController();
    const onQueueUpdate = vi.fn();
    vi.mocked(fal.subscribe).mockImplementationOnce(async (_modelId, request) => {
      expect(request.abortSignal).toBe(duringSubscription.signal);
      duringSubscription.abort();
      request.onQueueUpdate?.(queueUpdate('late-id'));
      return output;
    });
    await expect(generate('A scene', { abortSignal: duringSubscription.signal, onQueueUpdate })).rejects.toMatchObject({ name: 'AbortError' });
    expect(onQueueUpdate).not.toHaveBeenCalled();
  });
});
