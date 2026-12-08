import type { UiMessage } from '../localization/uiMessage';
import { mapWithConcurrency } from '../utils/mapWithConcurrency';
import { convertReferencePromptMentionsToQianwenTokens } from '../utils/seedancePromptMentions';
import { getHappyWanRoute, HAPPY_WAN_OUTPUT_OPTIONS, type HappyWanSettings } from './happyWanConfig';
import { getSecureBackendApiBaseUrl, getSecureBackendAuthHeadersForUrl } from './secureBackendService';
import { workspaceDelay, workspaceFetch } from './workspaceSession';

const POLL_INTERVAL_MS = 15_000;
const POLL_TIMEOUT_MS = 30 * 60_000;
const UPLOAD_CONCURRENCY = 3;

const MEDIA_FORMATS = {
  image: {
    extensions: ['jpeg', 'jpg', 'png', 'bmp', 'webp', 'heic', 'heif', 'tiff', 'tif', 'gif'],
    extensionsByMime: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' },
  },
  video: {
    extensions: ['mp4', 'mov'],
    extensionsByMime: { 'video/mp4': 'mp4', 'video/quicktime': 'mov' },
  },
  audio: {
    extensions: ['wav', 'mp3'],
    extensionsByMime: { 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav' },
  },
} satisfies Record<string, { extensions: string[]; extensionsByMime: Record<string, string> }>;

type MediaKind = keyof typeof MEDIA_FORMATS;
type HappyWanMediaType = 'first_frame' | 'last_frame' | 'reference_image' | 'reference_video' | 'reference_audio';

const MEDIA_KIND: Record<HappyWanMediaType, MediaKind> = {
  first_frame: 'image',
  last_frame: 'image',
  reference_image: 'image',
  reference_video: 'video',
  reference_audio: 'audio',
};

export type QianwenHappyWanMedia = {
  type: HappyWanMediaType;
  getFile: () => Promise<File>;
};

type QianwenHappyWanRun = {
  signal?: AbortSignal;
  onPhase: (phase: 'uploading' | 'submitting') => void;
  onTask: (task: { taskId: string; requestId?: string; status: TaskStatus }) => void;
} & ({ resumeTaskId: string } | { prompt: string; settings: HappyWanSettings; media: QianwenHappyWanMedia[] });

type TaskStatus = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED' | 'UNKNOWN';
const TASK_STATUSES: readonly TaskStatus[] = ['PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELED', 'UNKNOWN'];

type QianwenHappyWanResult = { videoUrl: string; taskId: string; requestId?: string };

export class QianwenHappyWanError extends Error {
  constructor(
    readonly uiMessage: UiMessage,
    readonly requestId?: string,
    readonly retry: 'preserve' | 'resubmit' | 'unconfirmed' = 'preserve',
  ) {
    super(typeof uiMessage === 'string' ? uiMessage : uiMessage.key);
    this.name = 'QianwenHappyWanError';
  }
}

const secureFetch = (path: string, options: RequestInit): Promise<Response> => {
  const url = `${getSecureBackendApiBaseUrl()}/api/qianwen/happywan${path}`;
  const headers = new Headers(options.headers);
  Object.entries(getSecureBackendAuthHeadersForUrl(url)).forEach(([key, value]) => headers.set(key, value));
  return workspaceFetch(url, { ...options, headers, redirect: 'error' });
};

export const fetchQianwenHappyWanVideo = (taskId: string, signal?: AbortSignal): Promise<Response> =>
  secureFetch(`/tasks/${encodeURIComponent(taskId)}/video`, { signal });

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

const getText = (value: unknown): string | undefined => typeof value === 'string' && value ? value : undefined;

const readResponse = async (response: Response): Promise<Record<string, unknown>> => {
  const data = asRecord(await response.json().catch(() => null));
  const requestId = getText(data.request_id);
  if (data.code === 'QianwenKeyMissing') {
    throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenKeyMissing' }, requestId);
  }
  if (data.code === 'QianwenUploadFailed') {
    throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenUploadFailed' }, requestId);
  }
  if (data.code === 'QianwenMediaTooLarge' || data.code === 'QianwenInvalidMedia') {
    throw new QianwenHappyWanError({
      key: data.code === 'QianwenMediaTooLarge' ? 'model.happyWan.qianwenMediaTooLarge' : 'model.happyWan.qianwenInvalidMedia',
    }, requestId);
  }
  if (!response.ok || data.code) {
    const detail = getText(data.message) ?? getText(data.detail) ?? getText(data.code) ?? `HTTP ${response.status}`;
    throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenRequestFailed', values: { detail } }, requestId);
  }
  return data;
};

const fetchJson = async (path: string, options: RequestInit): Promise<Record<string, unknown>> =>
  readResponse(await secureFetch(path, options));

const readTask = (data: Record<string, unknown>) => {
  const output = asRecord(data.output);
  const taskId = getText(output.task_id);
  const requestId = getText(data.request_id);
  const status = TASK_STATUSES.find(value => output.task_status === value);
  if (!taskId || !status) throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenInvalidResponse' }, requestId);
  return { taskId, requestId, status, videoUrl: getText(output.video_url), detail: getText(output.message) ?? getText(output.code) };
};

const uploadMedia = async ({ type, getFile }: QianwenHappyWanMedia, signal: AbortSignal | undefined) => {
  signal?.throwIfAborted();
  const file = await getFile();
  const format = MEDIA_FORMATS[MEDIA_KIND[type]];
  const fileExtension = file.name.split('.').pop()?.toLowerCase();
  const mimeType = file.type.split(';', 1)[0].trim().toLowerCase();
  const extensionsByMime: Record<string, string> = format.extensionsByMime;
  const extension = format.extensions.find(value => value === fileExtension) ?? extensionsByMime[mimeType];
  if (!extension) {
    throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenMediaFormat', values: { file: file.name } });
  }
  const data = await fetchJson(`/media?extension=${encodeURIComponent(extension === 'tif' ? 'tiff' : extension)}`, {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': mimeType && mimeType !== 'binary/octet-stream' ? mimeType : 'application/octet-stream' },
    signal,
  });
  const url = getText(data.url);
  if (!url?.startsWith('oss://dashscope-instant/')) throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenInvalidResponse' });
  return { type, url };
};

export const generateQianwenHappyWan = async (run: QianwenHappyWanRun): Promise<QianwenHappyWanResult> => {
  const { signal: workspaceSignal, onPhase, onTask } = run;
  const controller = new AbortController();
  const signal = workspaceSignal ? AbortSignal.any([workspaceSignal, controller.signal]) : controller.signal;
  const query = async (taskId: string) => {
    const data = await fetchJson(`/tasks/${encodeURIComponent(taskId)}`, { signal });
    signal.throwIfAborted();
    return readTask(data);
  };
  const submit = async ({ prompt, settings, media }: Extract<QianwenHappyWanRun, { prompt: string }>) => {
    const route = getHappyWanRoute(settings.action, media.some(item => item.type.endsWith('_frame')),
      media.some(item => item.type.startsWith('reference_')));
    const referenceTaskType = route === 'references' ? 'reference' : route === 'frames' || route === 'text' ? 'auto' : route;
    if (media.length) onPhase('uploading');
    const uploads = await mapWithConcurrency(media, UPLOAD_CONCURRENCY, item => uploadMedia(item, signal));
    const output = HAPPY_WAN_OUTPUT_OPTIONS[settings.action];
    onPhase('submitting');
    const request: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'happywan',
        input: { prompt: convertReferencePromptMentionsToQianwenTokens(prompt), ...(uploads.length ? { media: uploads } : {}) },
        parameters: {
          reference_task_type: referenceTaskType,
          resolution: settings.resolution.toUpperCase(),
          ratio: output.aspectRatio === 'source' ? 'adaptive' : settings.aspectRatio,
          duration: output.duration === 'source' ? -1 : settings.duration ?? -1,
          audio: settings.audio,
        },
      }),
      signal,
    };
    let response: Response | undefined;
    try {
      signal.throwIfAborted();
      response = await secureFetch('/tasks', request);
      return readTask(await readResponse(response));
    } catch (error) {
      if (signal.aborted || (response && response.status >= 400 && response.status < 500 && response.status !== 408)
        || (error instanceof QianwenHappyWanError && typeof error.uiMessage !== 'string'
          && error.uiMessage.key === 'model.happyWan.qianwenKeyMissing')) throw error;
      throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenSubmissionUnconfirmed' },
        error instanceof QianwenHappyWanError ? error.requestId : undefined, 'unconfirmed');
    }
  };

  let timeout: ReturnType<typeof setTimeout> | undefined;
  let requestId: string | undefined;
  const startPollingTimeout = () => setTimeout(
    () => controller.abort(new QianwenHappyWanError({ key: 'model.happyWan.qianwenTimedOut' }, requestId)), POLL_TIMEOUT_MS,
  );
  try {
    let task: Awaited<ReturnType<typeof query>>;
    if ('resumeTaskId' in run) {
      timeout = startPollingTimeout();
      task = await query(run.resumeTaskId);
    } else {
      task = await submit(run);
      timeout = startPollingTimeout();
    }
    const { taskId } = task;
    requestId = task.requestId;
    while (true) {
      onTask({ taskId, requestId, status: task.status });
      if (task.status === 'SUCCEEDED') {
        if (!task.videoUrl) throw new QianwenHappyWanError({ key: 'model.happyWan.qianwenInvalidResponse' }, task.requestId);
        return { videoUrl: task.videoUrl, taskId, requestId };
      }
      if (task.status !== 'PENDING' && task.status !== 'RUNNING') {
        throw new QianwenHappyWanError({
          key: 'model.happyWan.qianwenTaskFailed',
          values: { detail: task.detail ?? task.status },
        }, task.requestId, task.status === 'FAILED' || task.status === 'CANCELED' ? 'resubmit' : 'preserve');
      }
      await workspaceDelay(POLL_INTERVAL_MS, signal);
      task = await query(taskId);
    }
  } catch (error) {
    signal.throwIfAborted();
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};
