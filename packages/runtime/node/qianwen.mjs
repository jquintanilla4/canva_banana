import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { RequestBodyTooLargeError, readJsonBody } from './http-request-body.mjs';

export const QIANWEN_HAPPYWAN_PATH = '/api/qianwen/happywan';
const QIANWEN_API_BASE = 'https://maas.qianwenaiapi.com/api/v1';
const MEDIA_TYPES = new Set(['first_frame', 'last_frame', 'reference_image', 'reference_video', 'reference_audio']);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'bmp', 'webp', 'heic', 'heif', 'tif', 'tiff', 'gif']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'mov']);
const AUDIO_EXTENSIONS = new Set(['wav', 'mp3']);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/bmp', 'image/x-ms-bmp', 'image/webp', 'image/heic', 'image/heif', 'image/tiff', 'image/gif']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime']);
const AUDIO_MIMES = new Set(['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave', 'audio/mpeg', 'audio/mp3']);

class QianwenRequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
export const isQianwenPath = pathname => pathname === QIANWEN_HAPPYWAN_PATH || pathname.startsWith(`${QIANWEN_HAPPYWAN_PATH}/`);

const validateTask = payload => {
  if (!isObject(payload) || payload.model !== 'happywan') {
    throw new QianwenRequestError('model must be happywan.');
  }
  if (!isObject(payload.input)) {
    throw new QianwenRequestError('input must be an object.');
  }
  const { prompt, media } = payload.input;
  if (prompt !== undefined && typeof prompt !== 'string') {
    throw new QianwenRequestError('input.prompt must be a string.');
  }
  if (media !== undefined && (!Array.isArray(media) || media.some(item => !isObject(item) || !MEDIA_TYPES.has(item.type) || typeof item.url !== 'string' || !item.url.trim()))) {
    throw new QianwenRequestError('input.media must contain supported media types and non-empty URLs.');
  }
  if (!prompt?.trim() && !media?.length) {
    throw new QianwenRequestError('input.prompt or input.media is required.');
  }
  if (payload.parameters !== undefined && !isObject(payload.parameters)) {
    throw new QianwenRequestError('parameters must be an object.');
  }
  return payload;
};

const parseTaskId = value => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,255}$/.test(value)) {
    throw new QianwenRequestError('Task ID is invalid.');
  }
  return value;
};

const trustedOssUrl = (value, kind) => {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid OSS URL.');
  }
  const bucketPattern = kind === 'upload'
    ? /^dashscope-file(?:-[a-z0-9-]+)?\.oss-[a-z0-9-]+\.aliyuncs\.com$/
    : /^dashscope-result(?:-[a-z0-9-]+)?\.oss-[a-z0-9-]+\.aliyuncs\.com$/;
  const trustedHost = bucketPattern.test(url.hostname) || (kind === 'result' && url.hostname === 'dashscope-a717.oss-accelerate.aliyuncs.com');
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !trustedHost || (kind === 'upload' && (url.pathname !== '/' || url.search || url.hash))) {
    throw new Error('OSS URL is not trusted.');
  }
  return url.toString();
};

const readProviderJson = async response => {
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Qianwen returned an invalid JSON response.');
  }
  if (!isObject(payload)) {
    throw new Error('Qianwen returned an invalid response.');
  }
  return payload;
};

const uploadInfo = (request, requestUrl) => {
  const extension = (requestUrl.searchParams.get('extension') ?? '').toLowerCase();
  const category = IMAGE_EXTENSIONS.has(extension) ? 'image' : VIDEO_EXTENSIONS.has(extension) ? 'video' : AUDIO_EXTENSIONS.has(extension) ? 'audio' : null;
  if (!category) {
    throw new QianwenRequestError('Media extension is not supported by HappyWan.');
  }
  const contentType = String(request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  const allowedMimes = category === 'image' ? IMAGE_MIMES : category === 'video' ? VIDEO_MIMES : AUDIO_MIMES;
  if (contentType !== 'application/octet-stream' && !allowedMimes.has(contentType)) {
    throw new QianwenRequestError('Media content type is not supported by HappyWan.');
  }
  const rawLength = request.headers['content-length'];
  if (typeof rawLength !== 'string' || !/^\d+$/.test(rawLength)) {
    throw new QianwenRequestError('Media Content-Length is required.', 411);
  }
  const length = Number(rawLength);
  if (!Number.isSafeInteger(length) || length < 1) {
    throw new QianwenRequestError('Media must be a non-empty file.');
  }
  const maxBytes = (category === 'image' ? 30 : category === 'video' ? 200 : 15) * 1024 * 1024;
  if (length > maxBytes) {
    throw new QianwenRequestError('Media exceeds the HappyWan file size limit.', 413);
  }
  return { extension, contentType, length };
};

const buildUpload = (request, info, data) => {
  if (!isObject(data) || ['upload_dir', 'upload_host', 'oss_access_key_id', 'signature', 'policy', 'x_oss_object_acl', 'x_oss_forbid_overwrite'].some(key => typeof data[key] !== 'string' || !data[key])) {
    throw new Error('Qianwen returned invalid upload credentials.');
  }
  if (!/^dashscope-instant\/[A-Za-z0-9_/-]+$/.test(data.upload_dir) || data.upload_dir.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Qianwen returned an invalid upload directory.');
  }
  const host = trustedOssUrl(data.upload_host, 'upload');
  const filename = `${randomUUID()}.${info.extension}`;
  const key = `${data.upload_dir}/${filename}`;
  const boundary = `canva-banana-${randomUUID()}`;
  const fields = {
    OSSAccessKeyId: data.oss_access_key_id,
    Signature: data.signature,
    policy: data.policy,
    'x-oss-object-acl': data.x_oss_object_acl,
    'x-oss-forbid-overwrite': data.x_oss_forbid_overwrite,
    key,
    success_action_status: '200',
  };
  const prefix = Buffer.from(Object.entries(fields).map(([name, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`).join('') + `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${info.contentType}\r\n\r\n`);
  const suffix = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Readable.from((async function* () {
    yield prefix;
    let bytes = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > info.length) {
        throw new QianwenRequestError('Media length does not match Content-Length.');
      }
      yield chunk;
    }
    if (bytes !== info.length) {
      throw new QianwenRequestError('Media length does not match Content-Length.');
    }
    yield suffix;
  })());
  return {
    host,
    key,
    options: {
      method: 'POST',
      redirect: 'error',
      duplex: 'half',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(prefix.length + info.length + suffix.length),
      },
      body,
    },
  };
};

export const createQianwenHandlers = ({ fetchImpl, sendJson, pipeFetchResponse }) => {
  const handle = async (request, response, requestUrl, env, corsHeaders) => {
    const tasksPath = `${QIANWEN_HAPPYWAN_PATH}/tasks`;
    const taskMatch = requestUrl.pathname.match(/^\/api\/qianwen\/happywan\/tasks\/([^/]+)(\/video)?$/);
    const isSubmit = request.method === 'POST' && requestUrl.pathname === tasksPath;
    const isUpload = request.method === 'POST' && requestUrl.pathname === `${QIANWEN_HAPPYWAN_PATH}/media`;
    const isQuery = request.method === 'GET' && Boolean(taskMatch);
    if (!isSubmit && !isUpload && !isQuery) {
      return false;
    }
    const apiKey = env.QIANWEN_API_KEY?.trim();
    if (!apiKey) {
      sendJson(response, 503, { code: 'QianwenKeyMissing', detail: 'QIANWEN_API_KEY must be set to use HappyWan.' }, corsHeaders);
      return true;
    }
    const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
    try {
      if (isUpload) {
        const info = uploadInfo(request, requestUrl);
        const policyResponse = await fetchImpl(`${QIANWEN_API_BASE}/uploads?action=getPolicy&model=happywan`, { method: 'GET', headers, redirect: 'error' });
        const policy = await readProviderJson(policyResponse);
        if (!policyResponse.ok) {
          sendJson(response, policyResponse.status, policy, corsHeaders);
          return true;
        }
        const upload = buildUpload(request, info, policy.data);
        let uploaded;
        try {
          uploaded = await fetchImpl(upload.host, upload.options);
        } finally {
          upload.options.body.destroy();
        }
        if (!uploaded.ok) {
          await uploaded.body?.cancel();
          sendJson(response, uploaded.status >= 400 ? uploaded.status : 502, { code: 'QianwenUploadFailed', detail: 'HappyWan media upload failed.' }, corsHeaders);
          return true;
        }
        await uploaded.body?.cancel();
        sendJson(response, 200, { url: `oss://${upload.key}` }, corsHeaders);
        return true;
      }
      const taskId = isQuery ? parseTaskId(taskMatch[1]) : null;
      const body = isSubmit ? JSON.stringify(validateTask(await readJsonBody(request))) : undefined;
      const upstream = await fetchImpl(isSubmit ? `${QIANWEN_API_BASE}/services/aigc/video-generation/video-synthesis` : `${QIANWEN_API_BASE}/tasks/${taskId}`, {
        method: isSubmit ? 'POST' : 'GET',
        headers: isSubmit ? { ...headers, 'X-DashScope-Async': 'enable', 'X-DashScope-OssResourceResolve': 'enable' } : headers,
        ...(body === undefined ? {} : { body }),
        redirect: 'error',
      });
      const payload = await readProviderJson(upstream);
      if (!isQuery || !taskMatch[2] || !upstream.ok) {
        sendJson(response, upstream.status, payload, corsHeaders);
        return true;
      }
      if (payload.output?.task_status !== 'SUCCEEDED' || typeof payload.output?.video_url !== 'string') {
        sendJson(response, 409, payload, corsHeaders);
        return true;
      }
      const videoUrl = trustedOssUrl(payload.output.video_url, 'result');
      const video = await fetchImpl(videoUrl, { method: 'GET', redirect: 'error' });
      if (video.status >= 300 && video.status < 400) {
        await video.body?.cancel();
        throw new Error('Video redirects are not allowed.');
      }
      await pipeFetchResponse(response, video, corsHeaders);
    } catch (error) {
      const status = error instanceof QianwenRequestError ? error.status : error instanceof RequestBodyTooLargeError ? 413 : error instanceof SyntaxError ? 400 : 502;
      const detail = status < 500 ? error.message : 'Qianwen request failed.';
      const code = isUpload
        ? status >= 500 ? 'QianwenUploadFailed' : status === 413 ? 'QianwenMediaTooLarge' : 'QianwenInvalidMedia'
        : status >= 500 ? 'QianwenUpstreamError' : 'QianwenInvalidRequest';
      sendJson(response, status, { code, detail }, corsHeaders);
    }
    return true;
  };
  return { handle };
};
