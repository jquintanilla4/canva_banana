import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchQianwenHappyWanVideo, generateQianwenHappyWan, type QianwenHappyWanMedia } from '../qianwenHappyWan';
import { resolveHappyWanSettings, type HappyWanSettings } from '../happyWanConfig';

const videoUrl = 'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/happywan.mp4';
const videoFile = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
const imageFile = new File(['image'], 'frame.png', { type: 'image/png' });
const audioFile = new File(['audio'], 'sound.wav', { type: 'audio/wav' });
const media = (type: QianwenHappyWanMedia['type'], file: File): QianwenHappyWanMedia => ({
  type, getFile: async () => file,
});

const task = (status: string, extra: Record<string, unknown> = {}) => Response.json({
  request_id: 'request-123', output: { task_id: 'task-123', task_status: status, ...extra },
});

type SubmitOptions = Extract<Parameters<typeof generateQianwenHappyWan>[0], { prompt: string }>;

const run = (options: Partial<SubmitOptions> = {}) => generateQianwenHappyWan({
  prompt: 'A slow camera move.',
  media: [],
  settings: resolveHappyWanSettings({ resolution: '480p', duration: 2, aspectRatio: '9:16', audio: false }),
  onPhase: vi.fn(),
  onTask: vi.fn(),
  ...options,
});

describe('Qianwen HappyWan', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([
    { action: 'generate', mode: 'auto', inputs: [], prompt: 'A slow camera move.', providerPrompt: 'A slow camera move.' },
    {
      action: 'generate', mode: 'auto',
      inputs: [media('first_frame', imageFile), media('last_frame', imageFile)],
      prompt: 'Pan right.', providerPrompt: 'Pan right.',
    },
    {
      action: 'generate', mode: 'reference',
      inputs: [media('reference_image', imageFile), media('reference_video', videoFile), media('reference_audio', audioFile)],
      prompt: 'Put @Image1 in @Video1 and use @Audio1.', providerPrompt: 'Put 图1 in 视频1 and use 音频1.',
    },
    {
      action: 'edit', mode: 'edit', inputs: [media('reference_video', videoFile), media('reference_image', imageFile)],
      prompt: 'Put @Image1 in @Video1.', providerPrompt: 'Put 图1 in 视频1.',
    },
    {
      action: 'extend', mode: 'extend', inputs: [media('reference_video', videoFile), media('reference_video', videoFile)],
      prompt: 'Extend this video using @Video2.', providerPrompt: 'Extend this video using 视频2.',
    },
  ] satisfies {
    action: HappyWanSettings['action']; mode: string; inputs: QianwenHappyWanMedia[]; prompt: string; providerPrompt: string;
  }[])('submits $mode with $prompt', async ({ action, mode, inputs, prompt, providerPrompt }) => {
    const requests: Record<string, unknown>[] = [];
    const uploads: File[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
      if (new URL(url).pathname.endsWith('/media')) {
        const file = options.body as File;
        uploads.push(file);
        const extension = new URL(url).searchParams.get('extension');
        expect(file.name.endsWith(`.${extension}`)).toBe(true);
        return Response.json({ url: `oss://dashscope-instant/${file.name}` });
      }
      expect(new URL(url).pathname).toBe('/api/qianwen/happywan/tasks');
      expect(options.method).toBe('POST');
      requests.push(JSON.parse(String(options.body)));
      return task('SUCCEEDED', { video_url: videoUrl });
    }));

    await expect(run({
      media: inputs, prompt,
      settings: resolveHappyWanSettings({ action, resolution: '480p', duration: 2, aspectRatio: '9:16', audio: false }),
    })).resolves.toMatchObject({ taskId: 'task-123', requestId: 'request-123', videoUrl });
    const inputMedia = await Promise.all(inputs.map(async ({ type, getFile }) => ({ type, url: `oss://dashscope-instant/${(await getFile()).name}` })));
    expect(uploads).toHaveLength(inputs.length);
    expect(requests).toEqual([{
      model: 'happywan',
      input: { prompt: providerPrompt, ...(inputMedia.length ? { media: inputMedia } : {}) },
      parameters: {
        reference_task_type: mode, resolution: '480P', ratio: action === 'generate' ? '9:16' : 'adaptive',
        duration: action === 'edit' ? -1 : 2, audio: false,
      },
    }]);
  });

  it('resumes an existing task using GET and downloads through the secure backend', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(task('PENDING'))
      .mockResolvedValueOnce(task('RUNNING'))
      .mockResolvedValueOnce(task('SUCCEEDED', { video_url: videoUrl }))
      .mockResolvedValueOnce(new Response(videoFile));
    vi.stubGlobal('fetch', fetchMock);
    const onTask = vi.fn();
    const result = generateQianwenHappyWan({ resumeTaskId: 'task-123', onPhase: vi.fn(), onTask });
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(result).resolves.toMatchObject({ taskId: 'task-123', videoUrl });
    await fetchQianwenHappyWanVideo('task-123');
    expect(onTask.mock.calls.map(([update]) => update.status)).toEqual(['PENDING', 'RUNNING', 'SUCCEEDED']);
    expect(fetchMock.mock.calls.map(([url, init]) => [new URL(url).pathname, init.method ?? 'GET'])).toEqual([
      ['/api/qianwen/happywan/tasks/task-123', 'GET'],
      ['/api/qianwen/happywan/tasks/task-123', 'GET'],
      ['/api/qianwen/happywan/tasks/task-123', 'GET'],
      ['/api/qianwen/happywan/tasks/task-123/video', 'GET'],
    ]);
  });

  it('surfaces the local missing-key response without another submission', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ code: 'QianwenKeyMissing' }, { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(run()).rejects.toMatchObject({ uiMessage: { key: 'model.happyWan.qianwenKeyMissing' }, retry: 'preserve' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('times out a stalled status request while retaining the accepted task', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(task('PENDING')).mockImplementationOnce((_url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })));
    vi.stubGlobal('fetch', fetchMock);
    const onTask = vi.fn();
    const result = run({ onTask });
    const timedOut = expect(result).rejects.toMatchObject({
      uiMessage: { key: 'model.happyWan.qianwenTimedOut' }, retry: 'preserve', requestId: 'request-123',
    });
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onTask).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'task-123' }));
    await timedOut;
  });

  it('recognizes provider failures in successful HTTP responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(task('FAILED', { code: 'InvalidParameter' })));
    await expect(run()).rejects.toMatchObject({
      requestId: 'request-123',
      uiMessage: { key: 'model.happyWan.qianwenTaskFailed', values: { detail: 'InvalidParameter' } },
      retry: 'resubmit',
    });
  });
});
