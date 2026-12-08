import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createQianwenHandlers } from './qianwen.mjs';
import { buildSecureBackendReadiness, buildSecureBackendReuseContract, createSecureBackendServer } from './server.mjs';

const ROOT = '/api/qianwen/happywan';
const API = 'https://maas.qianwenaiapi.com/api/v1';
const KEY = 'qianwen-test-secret';
const TOKEN = 'desktop-test-token';
const HEADERS = { Origin: 'null', 'x-canva-banana-desktop-token': TOKEN };
const TASK = { model: 'happywan', input: { prompt: 'A cat', media: [{ type: 'reference_image', url: 'oss://dashscope-instant/test/image.png' }] }, parameters: { resolution: '720P', duration: 5 } };
const POLICY = {
  data: {
    upload_host: 'https://dashscope-file-test.oss-cn-beijing.aliyuncs.com',
    upload_dir: 'dashscope-instant/user/date/task',
    oss_access_key_id: 'temporary-oss-access',
    signature: 'signature',
    policy: 'policy',
    x_oss_object_acl: 'private',
    x_oss_forbid_overwrite: 'true',
  },
};

const start = async (t, fetchImpl, env = {}) => {
  const server = createSecureBackendServer({ env: { QIANWEN_API_KEY: KEY, CANVA_BANANA_DESKTOP_AUTH_TOKEN: TOKEN, ...env }, fetchImpl });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}${ROOT}`;
};
const postTask = base => fetch(`${base}/tasks`, { method: 'POST', headers: { ...HEADERS, 'Content-Type': 'application/json' }, body: JSON.stringify(TASK) });

for (const status of [200, 202, 400, 401, 429, 503]) {
  test(`task submission preserves upstream JSON and status ${status}`, async t => {
    const envelope = status < 300 ? { request_id: 'request', output: { task_id: 'task-1', task_status: 'PENDING' } } : { request_id: 'error-request', code: 'ProviderError', message: 'Provider message' };
    const base = await start(t, async (url, options) => {
      assert.equal(url, `${API}/services/aigc/video-generation/video-synthesis`);
      assert.equal(options.headers.Authorization, `Bearer ${KEY}`);
      assert.equal(options.headers['X-DashScope-Async'], 'enable');
      assert.equal(options.headers['X-DashScope-OssResourceResolve'], 'enable');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(JSON.parse(options.body), TASK);
      return Response.json(envelope, { status });
    });
    const response = await postTask(base);
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), envelope);
    assert.equal(response.headers.get('access-control-allow-origin'), 'null');
  });
}

test('task query preserves failed task details', async t => {
  const payload = { output: { task_id: 'task-1', task_status: 'FAILED', code: 'TaskFailed', message: 'Failure' }, usage: { video_count: 0 } };
  const base = await start(t, async (url, options) => {
    assert.equal(url, `${API}/tasks/task-1`);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, `Bearer ${KEY}`);
    assert.equal(options.redirect, 'error');
    return Response.json(payload);
  });
  const response = await fetch(`${base}/tasks/task-1`, { headers: HEADERS });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), payload);
});

test('all Qianwen routes require desktop auth and trusted browser origins', async t => {
  let calls = 0;
  const base = await start(t, async () => { calls += 1; throw new Error('Unexpected fetch'); });
  for (const path of ['/tasks', '/tasks/task-1', '/tasks/task-1/video', '/media?extension=mp4']) {
    const method = path === '/tasks' || path.startsWith('/media') ? 'POST' : 'GET';
    for (const headers of [{ Origin: 'null' }, { Origin: 'https://evil.example', 'x-canva-banana-desktop-token': TOKEN }]) {
      const response = await fetch(`${base}${path}`, { method, headers });
      assert.equal(response.status, 403, path);
    }
  }
  assert.equal(calls, 0);
});

test('only QIANWEN_API_KEY enables HappyWan and its settings readiness', async t => {
  const base = await start(t, async () => { throw new Error('Unexpected fetch'); }, { QIANWEN_API_KEY: '', DASHSCOPE_API_KEY: 'different-region-secret' });
  const response = await postTask(base);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'QianwenKeyMissing');
  assert.equal(buildSecureBackendReadiness({ DASHSCOPE_API_KEY: 'regional' }).qianwenHappywan, false);
  assert.equal(buildSecureBackendReadiness({ QIANWEN_API_KEY: KEY }).qianwenHappywan, true);
  const contract = buildSecureBackendReuseContract('/tmp/qianwen-no-env', { QIANWEN_API_KEY: KEY });
  assert.deepEqual(contract.config.QIANWEN_API_KEY, { present: true });
  assert.equal(JSON.stringify(contract).includes(KEY), false);
  assert.equal(contract.capabilities.qianwenHappywan, true);
});

test('invalid task bodies and path injection fail without contacting the provider', async t => {
  let calls = 0;
  const base = await start(t, async () => { calls += 1; throw new Error('Unexpected fetch'); });
  for (const body of ['null', '{}', '{', JSON.stringify({ ...TASK, model: 'other-model' }), JSON.stringify({ ...TASK, input: { media: [{ type: 'unknown', url: 'https://example.com/a' }] } }), JSON.stringify({ ...TASK, input: { prompt: 3 } }), JSON.stringify({ ...TASK, parameters: [] })]) {
    const response = await fetch(`${base}/tasks`, { method: 'POST', headers: HEADERS, body });
    assert.equal(response.status, 400, body);
  }
  const injected = await fetch(`${base}/tasks/task%2Fother`, { headers: HEADERS });
  assert.equal(injected.status, 400);
  assert.equal(calls, 0);
});

test('upload streams a signed multipart body with the file last and no provider key', async t => {
  let calls = 0;
  const file = Buffer.from('video-content');
  let uploadedKey;
  const base = await start(t, async (url, options) => {
    calls += 1;
    if (calls === 1) {
      assert.equal(url, `${API}/uploads?action=getPolicy&model=happywan`);
      assert.equal(options.headers.Authorization, `Bearer ${KEY}`);
      return Response.json(POLICY);
    }
    assert.equal(url, `${POLICY.data.upload_host}/`);
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.redirect, 'error');
    assert.equal(options.duplex, 'half');
    assert.ok(options.body instanceof Readable);
    const chunks = [];
    for await (const chunk of options.body) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    assert.equal(body.length, Number(options.headers['Content-Length']));
    const text = body.toString();
    assert.equal(text.includes(KEY), false);
    const boundary = options.headers['Content-Type'].split('boundary=')[1];
    const entries = text.split(`--${boundary}`).slice(1, -1);
    assert.equal(entries.length, 8);
    assert.match(entries.at(-1), /name="file"; filename="[\w-]+\.mp4"/);
    assert.match(entries.at(-1), /video-content/);
    assert.match(text, /name="OSSAccessKeyId"\r\n\r\ntemporary-oss-access/);
    assert.match(text, /name="x-oss-object-acl"\r\n\r\nprivate/);
    assert.match(text, /name="success_action_status"\r\n\r\n200/);
    uploadedKey = text.match(/name="key"\r\n\r\n([^\r]+)/)[1];
    return new Response('');
  });
  const response = await fetch(`${base}/media?extension=mp4`, { method: 'POST', headers: { ...HEADERS, 'Content-Type': 'video/mp4' }, body: file });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { url: `oss://${uploadedKey}` });
  assert.equal(calls, 2);
});

test('uploads accept common File MIME aliases and generic metadata', async t => {
  const base = await start(t, async (url, options) => {
    if (url.startsWith(API)) return Response.json(POLICY);
    for await (const chunk of options.body) assert.ok(chunk.length);
    return new Response('');
  });
  for (const [extension, contentType] of [['jpg', 'image/jpg'], ['wav', 'audio/x-wav'], ['mov', 'application/octet-stream']]) {
    const response = await fetch(`${base}/media?extension=${extension}`, { method: 'POST', headers: { ...HEADERS, 'Content-Type': contentType }, body: new Uint8Array([1]) });
    assert.equal(response.status, 200, contentType);
  }
});

test('upload connection failures return the same code as upload rejections', async t => {
  const base = await start(t, async url => {
    if (url.startsWith(API)) return Response.json(POLICY);
    throw new Error('Upload connection closed');
  });
  const response = await fetch(`${base}/media?extension=mp4`, { method: 'POST', headers: { ...HEADERS, 'Content-Type': 'video/mp4' }, body: 'clip' });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, 'QianwenUploadFailed');
});

test('upload rejects unsupported MIME and extension', async t => {
  let calls = 0;
  const base = await start(t, async () => { calls += 1; throw new Error('Unexpected fetch'); });
  for (const [extension, type] of [['exe', 'application/octet-stream'], ['png', 'video/mp4'], ['mp4', 'text/plain']]) {
    const response = await fetch(`${base}/media?extension=${extension}`, { method: 'POST', headers: { ...HEADERS, 'Content-Type': type }, body: new Uint8Array([1]) });
    assert.equal(response.status, 400);
  }
  assert.equal(calls, 0);
});

test('upload rejects malicious upstream OSS destinations before sending credentials or media', async t => {
  let calls = 0;
  let host;
  const base = await start(t, async () => {
    calls += 1;
    return Response.json({ data: { ...POLICY.data, upload_host: host } });
  });
  for (host of ['https://evil.example', 'http://dashscope-file-test.oss-cn-beijing.aliyuncs.com', 'https://dashscope-file-test.oss-cn-beijing.aliyuncs.com.evil.example', 'https://dashscope-file-test.oss-cn-beijing.aliyuncs.com/path', 'https://user:pass@dashscope-file-test.oss-cn-beijing.aliyuncs.com', 'https://dashscope-file-test.oss-cn-beijing.aliyuncs.com:8443', 'https://dashscope-a717.oss-accelerate.aliyuncs.com']) {
    const response = await fetch(`${base}/media?extension=mp4`, { method: 'POST', headers: { ...HEADERS, 'Content-Type': 'video/mp4' }, body: 'file' });
    assert.equal(response.status, 502, host);
  }
  assert.equal(calls, 7);
});

for (const host of ['dashscope-result-bj.oss-cn-beijing.aliyuncs.com', 'dashscope-a717.oss-accelerate.aliyuncs.com']) {
  test(`video route streams signed output from ${host} without the provider key`, async t => {
    const signed = `https://${host}/a/video.mp4?Signature=signed`;
    let calls = 0;
    const base = await start(t, async (url, options) => {
      calls += 1;
      if (calls === 1) {
        assert.equal(url, `${API}/tasks/task-1`);
        assert.equal(options.headers.Authorization, `Bearer ${KEY}`);
        return Response.json({ output: { task_status: 'SUCCEEDED', video_url: signed } });
      }
      assert.equal(url, signed);
      assert.equal(options.headers, undefined);
      assert.equal(options.redirect, 'error');
      return new Response('video-bytes', { headers: { 'Content-Type': 'video/mp4', 'Access-Control-Allow-Origin': 'https://upstream.example' } });
    });
    const response = await fetch(`${base}/tasks/task-1/video?url=https://evil.example`, { headers: HEADERS });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'video/mp4');
    assert.equal(response.headers.get('access-control-allow-origin'), 'null');
    assert.equal(await response.text(), 'video-bytes');
    assert.equal(calls, 2);
  });
}

test('an interrupted Qianwen download leaves the backend available', async t => {
  const signed = 'https://dashscope-a717.oss-accelerate.aliyuncs.com/a/video.mp4';
  const { promise, resolve } = Promise.withResolvers();
  const base = await start(t, async url => url === signed ? new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      void promise.then(() => controller.error(new Error('Upstream download interrupted')));
    },
  })) : Response.json({ output: { task_status: 'SUCCEEDED', video_url: signed } }));
  const response = await fetch(`${base}/tasks/task-1/video`, { headers: HEADERS });
  const reader = response.body.getReader();
  assert.deepEqual((await reader.read()).value, new Uint8Array([1, 2, 3]));
  resolve();
  await assert.rejects(reader.read());
  assert.equal((await fetch(`${base}/tasks/task-1`, { headers: HEADERS })).status, 200);
});

test('video route rejects unsafe URLs, redirects, and unfinished tasks', async t => {
  let url;
  let redirect = false;
  let status = 'SUCCEEDED';
  let calls = 0;
  const base = await start(t, async (target, options) => {
    calls += 1;
    if (target.startsWith(API)) return Response.json({ output: { task_status: status, video_url: url } });
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers, undefined);
    assert.equal(redirect, true);
    return new Response(null, { status: 302, headers: { Location: 'https://evil.example' } });
  });
  for (url of ['https://evil.example/a.mp4', 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.mp4', 'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com.evil.example/a.mp4', 'https://127.0.0.1/a.mp4', 'https://user:pass@dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.mp4', 'http://dashscope-a717.oss-accelerate.aliyuncs.com/a.mp4', 'https://user:pass@dashscope-a717.oss-accelerate.aliyuncs.com/a.mp4', 'https://dashscope-a717.oss-accelerate.aliyuncs.com:8443/a.mp4', 'https://dashscope-a717.oss-accelerate.aliyuncs.com.evil.example/a.mp4', 'https://other-bucket.oss-accelerate.aliyuncs.com/a.mp4', 'https://other-bucket.oss-cn-beijing.aliyuncs.com/a.mp4']) {
    const response = await fetch(`${base}/tasks/task-1/video`, { headers: HEADERS });
    assert.equal(response.status, 502, url);
  }
  assert.equal(calls, 11);
  url = 'https://dashscope-a717.oss-accelerate.aliyuncs.com/a.mp4';
  redirect = true;
  assert.equal((await fetch(`${base}/tasks/task-1/video`, { headers: HEADERS })).status, 502);
  status = 'RUNNING';
  assert.equal((await fetch(`${base}/tasks/task-1/video`, { headers: HEADERS })).status, 409);
});

test('transport failures and malformed provider responses expose no secrets', async t => {
  let malformed = false;
  const base = await start(t, async () => {
    if (malformed) return new Response('not-json');
    throw new Error(`Bearer ${KEY}`);
  });
  for (const value of [false, true]) {
    malformed = value;
    const response = await postTask(base);
    assert.equal(response.status, 502);
    assert.equal((await response.text()).includes(KEY), false);
  }
});

test('upload checks the documented per-media size limits before requesting credentials', async () => {
  let calls = 0;
  let result;
  const handler = createQianwenHandlers({
    fetchImpl: async () => { calls += 1; return Response.json({ code: 'StopBeforeUpload' }, { status: 400 }); },
    sendJson: (_response, status, body) => { result = { status, body }; },
    pipeFetchResponse: async () => { throw new Error('Unexpected download'); },
  });
  const declaredUpload = async (extension, length) => {
    const request = Readable.from([]);
    request.method = 'POST';
    request.headers = { 'content-type': 'application/octet-stream', ...(length === null ? {} : { 'content-length': String(length) }) };
    await handler.handle(request, {}, new URL(`http://localhost${ROOT}/media?extension=${extension}`), { QIANWEN_API_KEY: KEY }, {});
    return result;
  };
  for (const [extension, maxMiB] of [['png', 30], ['mp4', 200], ['wav', 15]]) {
    const maxBytes = maxMiB * 1024 * 1024;
    const oversized = await declaredUpload(extension, maxBytes + 1);
    assert.equal(oversized.status, 413);
    assert.equal(oversized.body.code, 'QianwenMediaTooLarge');
    const allowed = await declaredUpload(extension, maxBytes);
    assert.equal(allowed.status, 400);
    assert.equal(allowed.body.code, 'StopBeforeUpload');
  }
  assert.equal(calls, 3);
  assert.equal((await declaredUpload('mp4', null)).status, 411);
  assert.equal((await declaredUpload('mp4', 0)).status, 400);
});
