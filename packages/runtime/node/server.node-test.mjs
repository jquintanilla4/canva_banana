import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { createSecureBackendServer, getSecureBackendListenOptions } from './server.mjs';

const TRUSTED_ORIGIN = 'http://localhost:3000';
const UNTRUSTED_ORIGIN = 'https://evil.example';
const DESKTOP_AUTH_TOKEN = 'desktop-test-token';
const OPENROUTER_MODEL = 'google/gemini-3.5-flash';
const DEV_SERVICE_HEALTH_PROBE_HEADER = 'x-canva-banana-dev-service-probe'; // Matches the dev launcher probe.
const DEV_SERVICE_HEALTH_PROBE_VALUE = 'canva-banana-dev-service-health'; // Lets tests request dev identity.
const DEV_SERVICE_HEALTH_TOKEN_HEADER = 'x-canva-banana-dev-service-token'; // Authenticates detailed dev health.
const DEV_SERVICE_HEALTH_TOKEN = 'dev-health-token';
const DEV_HEALTH_ALLOWED_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000', 'file://', 'null'];

const buildDevHealthConfigState = () => {
  const envFiles = [
    { fileName: '.env.local', exists: false },
    { fileName: '.env', exists: false },
  ];
  const readiness = {
    falProxy: true,
    falAssetFetch: true,
    moonshotIntent: false,
    openrouterChat: true,
    tokenhubImages: true,
    qianwenHappywan: false,
  };
  const reuseContract = {
    version: 1,
    workspaceRoot: 'test-workspace',
    capabilities: {
      falProxy: true,
      falAssetFetch: true,
      moonshotIntent: true,
      openrouterChat: true,
      tokenhubImages: true,
      qianwenHappywan: true,
    },
    readiness,
    config: {
      FAL_API_KEY: { present: true },
      MOONSHOT_API_KEY: { present: false },
      OPENROUTER_API_KEY: { present: true },
      TOKENHUB_API_KEY: { present: true },
      QIANWEN_API_KEY: { present: false },
      TOKENHUB_BASE_URL: 'https://tokenhub.ctclouds.com/v1',
      SECURE_BACKEND_ALLOWED_ORIGINS: DEV_HEALTH_ALLOWED_ORIGINS,
      CANVA_BANANA_DESKTOP_AUTH_TOKEN: { present: false },
    },
    envFiles,
  };
  return {
    verifiable: true,
    shellProvidedKeys: [],
    shellProvidedUnverifiableKeys: [],
    envFiles,
    readiness,
    allowedOrigins: DEV_HEALTH_ALLOWED_ORIGINS,
    auth: { desktopTokenRequired: false },
    reuseContract,
  };
};

const listenOnRandomPort = async (server) => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
};

test('Moonshot intent endpoint sends prompts to Kimi K3.1 Pro and preserves timing', async (t) => {
  const cases = [
    {
      prompt: 'Sync from 3.5s to 9.25s',
      content: '{"start_time": 3.5, "end_time": 9.25}',
      expected: { start_time: 3.5, end_time: 9.25 },
    },
    {
      prompt: 'Sync from the beginning',
      content: '{"start_time": 0, "end_time": null}',
      expected: { start_time: 0, end_time: null },
    },
    {
      prompt: 'Match the lip movements to the voice',
      content: '{"start_time": null, "end_time": null}',
      expected: { start_time: null, end_time: null },
    },
  ];
  for (const { prompt, content, expected } of cases) {
    await t.test(prompt, async (caseTest) => {
      const calls = [];
      const server = createSecureBackendServer({
        env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret' },
        fetchImpl: async (url, options) => {
          calls.push({ url, options });
          return Response.json({ choices: [{ message: { content } }] });
        },
      });
      caseTest.after(() => server.close());
      const baseUrl = await listenOnRandomPort(server);
      const response = await fetch(`${baseUrl}/api/moonshot/intent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: TRUSTED_ORIGIN },
        body: JSON.stringify({ prompt, video_duration_seconds: 12 }),
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
      assert.deepEqual(await response.json(), expected);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, 'https://api.moonshot.ai/v1/chat/completions');
      assert.equal(calls[0].options.headers.Authorization, 'Bearer moonshot-secret');
      const upstreamPayload = JSON.parse(calls[0].options.body);
      assert.equal(upstreamPayload.model, 'kimi-k3.1-pro');
      assert.equal(upstreamPayload.reasoning_effort, 'low');
      assert.equal('temperature' in upstreamPayload, false);
      assert.deepEqual(upstreamPayload.response_format, { type: 'json_object' });
      assert.deepEqual(upstreamPayload.messages.at(-1), {
        role: 'user',
        content: `Video duration: 12 seconds\nPrompt: ${prompt}`,
      });
    });
  }
});

test('OpenRouter chat endpoint sends allowed chat requests with the server key', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { OPENROUTER_API_KEY: 'openrouter-secret' },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({
        model: OPENROUTER_MODEL,
        choices: [{ message: { content: 'Try this improved prompt.' } }],
        usage: { total_tokens: 42 },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/api/openrouter/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: TRUSTED_ORIGIN },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        messages: [{ role: 'user', content: 'Improve this prompt.' }],
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
    assert.deepEqual(await response.json(), {
      message: { role: 'assistant', content: 'Try this improved prompt.' },
      model: OPENROUTER_MODEL,
      usage: { total_tokens: 42 },
    });
    assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer openrouter-secret');
    const upstreamPayload = JSON.parse(calls[0].options.body);
    assert.equal(upstreamPayload.model, OPENROUTER_MODEL);
    assert.equal(upstreamPayload.messages[0].role, 'system');
    assert.deepEqual(upstreamPayload.messages[1], { role: 'user', content: 'Improve this prompt.' });
  } finally {
    server.close();
  }
});

test('OpenRouter chat endpoint rejects missing keys and unsupported models', async () => {
  const server = createSecureBackendServer({
    env: {},
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const missingKeyResponse = await fetch(`${baseUrl}/api/openrouter/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: TRUSTED_ORIGIN },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        messages: [{ role: 'user', content: 'Improve this prompt.' }],
      }),
    });
    assert.equal(missingKeyResponse.status, 503);
  } finally {
    server.close();
  }

  const keyedServer = createSecureBackendServer({
    env: { OPENROUTER_API_KEY: 'openrouter-secret' },
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    },
  });
  const keyedBaseUrl = await listenOnRandomPort(keyedServer);
  try {
    const unsupportedModelResponse = await fetch(`${keyedBaseUrl}/api/openrouter/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: TRUSTED_ORIGIN },
      body: JSON.stringify({
        model: 'openrouter/unsupported',
        messages: [{ role: 'user', content: 'Improve this prompt.' }],
      }),
    });
    assert.equal(unsupportedModelResponse.status, 400);
    assert.match((await unsupportedModelResponse.json()).detail, /not supported/i);
  } finally {
    keyedServer.close();
  }
});

test('OpenRouter chat endpoint rejects non-object JSON bodies', async () => {
  const server = createSecureBackendServer({
    env: { OPENROUTER_API_KEY: 'openrouter-secret' },
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    for (const body of ['null', '[]']) {
      const response = await fetch(`${baseUrl}/api/openrouter/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: TRUSTED_ORIGIN },
        body,
      });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).detail, 'Request body must be a JSON object.');
    }
  } finally {
    server.close();
  }
});

test('OpenRouter chat endpoint maps upstream failures to backend errors', async () => {
  const server = createSecureBackendServer({
    env: { OPENROUTER_API_KEY: 'openrouter-secret' },
    fetchImpl: async () => new Response(JSON.stringify({
      error: { message: 'model unavailable' },
    }), { status: 429, headers: { 'Content-Type': 'application/json' } }),
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/api/openrouter/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: TRUSTED_ORIGIN },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        messages: [{ role: 'user', content: 'Improve this prompt.' }],
      }),
    });
    assert.equal(response.status, 502);
    assert.equal((await response.json()).detail, 'model unavailable');
  } finally {
    server.close();
  }
});

test('Fal proxy forwards allowed Fal targets with the server key', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret' },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ request_id: 'abc123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'x-fal-request-id': 'abc123' },
      });
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: TRUSTED_ORIGIN,
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
      },
      body: JSON.stringify({ input: { prompt: 'test' } }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
    assert.deepEqual(await response.json(), { request_id: 'abc123' });
    assert.equal(calls[0].url, 'https://queue.fal.run/fal-ai/example');
    assert.equal(calls[0].options.headers.get('Authorization'), 'Key fal-secret');
    assert.equal(calls[0].options.headers.get('x-fal-target-url'), null);
  } finally {
    server.close();
  }
});

test('Fal proxy routes both GPT Image 2.6 endpoints with only the server key', async () => {
  const calls = [];
  const server = createSecureBackendServer({ env: { FAL_API_KEY: 'server-key' }, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
  } });
  const baseUrl = await listenOnRandomPort(server);
  try {
    for (const mode of ['text-to-image', 'edit']) {
      const target = `https://queue.fal.run/openai/gpt-image-2.6/sunburst/${mode}`;
      const response = await fetch(`${baseUrl}/api/fal/proxy`, { method: 'POST', headers: { Origin: TRUSTED_ORIGIN, 'x-fal-target-url': target }, body: '{}' });
      assert.equal(response.status, 200);
      assert.equal(calls.at(-1).url, target);
      assert.equal(calls.at(-1).options.headers.get('Authorization'), 'Key server-key');
      assert.equal((await response.text()).includes('server-key'), false);
    }
  } finally { server.close(); }
});

test('Fal proxy forwards FLUX 3.1 layout payloads to both image endpoints', async () => {
  const calls = [];
  const server = createSecureBackendServer({ env: { FAL_API_KEY: 'server-key' }, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
  } });
  const baseUrl = await listenOnRandomPort(server);
  try {
    for (const mode of ['text-to-image', 'edit-image']) {
      const target = `https://queue.fal.run/blackforestlabs/flux-3.1/${mode}`;
      const body = {
        prompt: 'Place <fox> on the left',
        bounding_boxes: [{
          label: 'fox',
          description: 'Red fox',
          box: { x_min: 0, y_min: 0.1, x_max: 0.4, y_max: 0.7 },
        }],
        ...(mode === 'edit-image' ? { image_urls: ['https://example.com/input.png'] } : {}),
      };
      const response = await fetch(`${baseUrl}/api/fal/proxy`, {
        method: 'POST',
        headers: { Origin: TRUSTED_ORIGIN, 'Content-Type': 'application/json', 'x-fal-target-url': target },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 200);
      assert.equal(calls.at(-1).url, target);
      assert.equal(calls.at(-1).options.headers.get('Authorization'), 'Key server-key');
      assert.deepEqual(JSON.parse(calls.at(-1).options.body), body);
    }
  } finally { server.close(); }
});

test('Fal proxy rejects retired video selectors and endpoints without contacting Fal', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { FAL_API_KEY: 'fal-secret' },
    fetchImpl: async (...args) => {
      calls.push(args);
      return new Response('{}');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  const retiredPaths = [
    'fal-ai/kling-video/v2.5-turbo/image-to-video',
    'fal-ai/kling-video/v2.5-turbo/standard/image-to-video',
    'fal-ai/kling-video/v2.5-turbo/pro/image-to-video',
    'fal-ai/kling-video/v3/pro',
    'fal-ai/kling-video/v3/pro/text-to-video',
    'fal-ai/kling-video/v3/pro/image-to-video',
    'fal-ai/kling-video/v3/pro/motion-control',
    'fal-ai/kling-video/o3/pro/reference-to-video',
    'fal-ai/kling-video/o3/pro/video-to-video/edit',
    'fal-ai/scail',
    'fal-ai/wan/v2.7',
    'fal-ai/wan/v2.7/',
    'fal-ai/wan/v2.7/text-to-video',
    'fal-ai/wan/v2.7/image-to-video',
    'fal-ai/wan/v2.7/reference-to-video',
    'fal-ai/wan/v2.7/edit-video',
    'fal-ai/wan/v2.2-14b/animate/replace',
    'fal-ai/wan/v2.2-14b/animate/move',
    'fal-ai/bytedance/seedance/v1.5/pro/image-to-video',
    'fal-ai/veo3.1/image-to-video',
    'fal-ai/veo3.1/first-last-frame-to-video',
    'fal-ai/veo3.1/extend-video',
    'fal-ai/kling-video/o1/video-to-video/edit',
    'fal-ai/kling-video/v2.6/pro/motion-control',
    'wan/v2.6/image-to-video',
    'fal-ai/sora-2/image-to-video/pro',
    'fal-ai/%73cail',
    'fal-ai%2Fwan%2Fv2.7%2Fedit-video',
  ];
  try {
    for (const path of retiredPaths) {
      const response = await fetch(`${baseUrl}/api/fal/proxy`, {
        method: 'POST',
        headers: { Origin: TRUSTED_ORIGIN, 'x-fal-target-url': `https://queue.fal.run/${path}` },
        body: '{}',
      });
      assert.equal(response.status, 410, path);
      assert.match((await response.json()).detail, /video model is no longer supported/);
    }
    assert.equal(calls.length, 0);
  } finally {
    server.close();
  }
});

test('Fal proxy rejects retired image endpoints and legacy aliases without contacting Fal', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { FAL_API_KEY: 'fal-secret' },
    fetchImpl: async (...args) => {
      calls.push(args);
      return new Response('{}');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  const retiredPaths = [
    'fal-ai/bytedance/seedream/v4/edit',
    'fal-ai/bytedance/seedream/v4/text-to-image',
    'fal-ai/bytedance/seedream/v4.5/edit',
    'fal-ai/bytedance/seedream/v4.5/text-to-image',
    'fal-ai/wan/v2.7/pro/text-to-image',
    'fal-ai/wan/v2.7/pro/edit',
    'wan/v2.6/text-to-image',
    'wan/v2.6/image-to-image',
    'fal-ai/bytedance/seedream/v4/edit/requests/saved-request/status',
    'fal-ai/wan/v2.7/pro/edit/requests/saved-request',
    'fal-ai/bytedance/seedream/%764.5/edit',
    'fal-ai%2Fwan%2Fv2.7%2Fpro%2Ftext-to-image',
  ];
  try {
    for (const path of retiredPaths) {
      for (const method of ['POST', 'GET']) {
        const response = await fetch(`${baseUrl}/api/fal/proxy`, {
          method,
          headers: { Origin: TRUSTED_ORIGIN, 'x-fal-target-url': `https://queue.fal.run/${path}` },
          ...(method === 'POST' ? { body: '{}' } : {}),
        });
        assert.equal(response.status, 410, `${method} ${path}`);
        assert.match((await response.json()).detail, /image model is no longer supported/);
        assert.equal(response.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
      }
    }
    assert.equal(calls.length, 0);
  } finally {
    server.close();
  }
});

test('Fal proxy still forwards supported video models, Flux 3 images, Seedream 5, and saved media', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { FAL_API_KEY: 'fal-secret' },
    fetchImpl: async (url) => {
      calls.push(url);
      return new Response('{}');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  const targets = [
    'https://queue.fal.run/kling/v4/text-to-video',
    'https://queue.fal.run/minimax/h3/text-to-video',
    'https://queue.fal.run/blackforestlabs/flux-3/text-to-video',
    'https://queue.fal.run/blackforestlabs/flux-3/text-to-image',
    'https://queue.fal.run/blackforestlabs/flux-3/edit-image',
    'https://queue.fal.run/bytedance/seedance-2.5/reference-to-video',
    'https://queue.fal.run/bytedance/seedance-2.5/us/reference-to-video',
    'https://queue.fal.run/bytedance/seedance-2.5/us/draft/complete',
    'https://queue.fal.run/fal-ai/bytedance/seedream/v5/lite/text-to-image',
    'https://queue.fal.run/fal-ai/bytedance/seedream/v5/lite/edit',
    'https://queue.fal.run/bytedance/seedream/v5/pro/text-to-image',
    'https://queue.fal.run/bytedance/seedream/v5/pro/edit',
    'https://queue.fal.run/fal-ai/wan-vision-enhancer',
    'https://v3.fal.media/files/scail-output.mp4',
    'https://v3.fal.media/files/seedream-v4.5-output.png',
    'https://v3.fal.media/files/wan-v2.7-pro-output.png',
    'https://v3.fal.media/fal-ai/bytedance/seedream/v4/edit/output.png',
  ];
  try {
    for (const target of targets) {
      const response = await fetch(`${baseUrl}/api/fal/proxy`, {
        method: 'POST',
        headers: { Origin: TRUSTED_ORIGIN, 'x-fal-target-url': target },
        body: '{}',
      });
      assert.equal(response.status, 200, target);
      await response.text();
    }
    assert.deepEqual(calls, targets);
  } finally {
    server.close();
  }
});

test('Fal proxy strips upstream CORS headers before responding to the browser', async () => {
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret' },
    fetchImpl: async () => new Response(JSON.stringify({ request_id: 'abc123' }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': 'https://fal.ai',
        'Access-Control-Allow-Credentials': 'true',
        Connection: 'keep-alive',
      },
    }),
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: TRUSTED_ORIGIN,
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
      },
      body: '{}',
    });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
  } finally {
    server.close();
  }
});

test('Fal proxy rejects non-Fal targets', async () => {
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret' },
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-fal-target-url': 'https://example.com/not-fal',
      },
      body: '{}',
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).detail, /not allowed/i);
  } finally {
    server.close();
  }
});

test('key-bearing routes reject untrusted browser origins before proxying', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret' },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      throw new Error('fetch should not be called');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const falResponse = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: UNTRUSTED_ORIGIN,
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
      },
      body: '{}',
    });
    const moonshotResponse = await fetch(`${baseUrl}/api/moonshot/intent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: UNTRUSTED_ORIGIN },
      body: JSON.stringify({ prompt: 'sync from 1s to 2s' }),
    });

    assert.equal(falResponse.status, 403);
    assert.equal(moonshotResponse.status, 403);
    assert.equal(falResponse.headers.get('access-control-allow-origin'), null);
    assert.equal(moonshotResponse.headers.get('access-control-allow-origin'), null);
    assert.equal(calls.length, 0);
  } finally {
    server.close();
  }
});

test('desktop-origin key-bearing routes require the launch token', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret', CANVA_BANANA_DESKTOP_AUTH_TOKEN: DESKTOP_AUTH_TOKEN },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ request_id: 'abc123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const rejectedResponse = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'null',
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
      },
      body: '{}',
    });
    const queryTokenResponse = await fetch(`${baseUrl}/api/fal/proxy?desktopAuthToken=${DESKTOP_AUTH_TOKEN}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'null',
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
      },
      body: '{}',
    });
    const acceptedResponse = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'null',
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
        'x-canva-banana-desktop-token': DESKTOP_AUTH_TOKEN,
      },
      body: '{}',
    });

    assert.equal(rejectedResponse.status, 403);
    assert.equal(queryTokenResponse.status, 403);
    assert.equal(acceptedResponse.status, 200);
    assert.equal(acceptedResponse.headers.get('access-control-allow-origin'), 'null');
    assert.equal(calls.length, 1);
  } finally {
    server.close();
  }
});

test('desktop-origin OpenRouter chat requires the launch token', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { OPENROUTER_API_KEY: 'openrouter-secret', CANVA_BANANA_DESKTOP_AUTH_TOKEN: DESKTOP_AUTH_TOKEN },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'Improved prompt.' } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  const body = JSON.stringify({
    model: OPENROUTER_MODEL,
    messages: [{ role: 'user', content: 'Improve this prompt.' }],
  });
  try {
    const rejectedResponse = await fetch(`${baseUrl}/api/openrouter/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'null' },
      body,
    });
    const acceptedResponse = await fetch(`${baseUrl}/api/openrouter/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'null',
        'x-canva-banana-desktop-token': DESKTOP_AUTH_TOKEN,
      },
      body,
    });

    assert.equal(rejectedResponse.status, 403);
    assert.equal(acceptedResponse.status, 200);
    assert.equal(calls.length, 1);
  } finally {
    server.close();
  }
});

test('tokened desktop backend requires the launch token for local and no-origin key-bearing routes', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret', CANVA_BANANA_DESKTOP_AUTH_TOKEN: DESKTOP_AUTH_TOKEN },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ request_id: 'abc123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const localOriginResponse = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: TRUSTED_ORIGIN,
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
      },
      body: '{}',
    });
    const noOriginResponse = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
      },
      body: '{}',
    });
    const acceptedResponse = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: TRUSTED_ORIGIN,
        'x-fal-target-url': 'https://queue.fal.run/fal-ai/example',
        'x-canva-banana-desktop-token': DESKTOP_AUTH_TOKEN,
      },
      body: '{}',
    });

    assert.equal(localOriginResponse.status, 403);
    assert.equal(noOriginResponse.status, 403);
    assert.equal(acceptedResponse.status, 200);
    assert.equal(acceptedResponse.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
    assert.equal(calls.length, 1);
  } finally {
    server.close();
  }
});

test('trusted local origins get preflight access', async () => {
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret' },
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/api/fal/proxy`, {
      method: 'OPTIONS',
      headers: {
        Origin: TRUSTED_ORIGIN,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type, x-fal-target-url',
      },
    });

    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
  } finally {
    server.close();
  }
});

test('Fal asset fetch proxies Fal media downloads with the server key', async () => {
  const calls = [];
  const server = createSecureBackendServer({
    env: { MOONSHOT_API_KEY: 'moonshot-secret', FAL_API_KEY: 'fal-secret' },
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response('asset-bytes', {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const assetUrl = encodeURIComponent('https://v3.fal.media/files/example.png');
    const response = await fetch(`${baseUrl}/api/fal/fetch-asset?url=${assetUrl}`, {
      headers: { Origin: TRUSTED_ORIGIN },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), TRUSTED_ORIGIN);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(await response.text(), 'asset-bytes');
    assert.equal(calls[0].url, 'https://v3.fal.media/files/example.png');
    assert.equal(calls[0].options.headers.Authorization, 'Key fal-secret');
  } finally {
    server.close();
  }
});

test('public health endpoint does not expose local identity or key status', async () => {
  const server = createSecureBackendServer({
    env: { FAL_API_KEY: 'fal-secret', OPENROUTER_API_KEY: 'openrouter-secret' },
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/health`, {
      headers: { Origin: TRUSTED_ORIGIN },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally {
    server.close();
  }
});

test('dev health probe advertises secure backend identity and capabilities', async () => {
  const server = createSecureBackendServer({
    env: { FAL_API_KEY: 'fal-secret', OPENROUTER_API_KEY: 'openrouter-secret', CANVA_BANANA_DEV_SERVICE_HEALTH_TOKEN: DEV_SERVICE_HEALTH_TOKEN },
    devConfigState: buildDevHealthConfigState(),
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/health`, {
      headers: {
        [DEV_SERVICE_HEALTH_PROBE_HEADER]: DEV_SERVICE_HEALTH_PROBE_VALUE,
        [DEV_SERVICE_HEALTH_TOKEN_HEADER]: DEV_SERVICE_HEALTH_TOKEN,
      },
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.protocolVersion, 3);
    assert.equal(payload.status, 'ok');
    assert.equal(payload.service, 'canva-banana-secure-backend');
    assert.equal(typeof payload.workspaceRoot, 'string');
    assert.deepEqual(payload.capabilities, {
      falProxy: true,
      falAssetFetch: true,
      moonshotIntent: true,
      openrouterChat: true,
      tokenhubImages: true,
      qianwenHappywan: true,
    });
    assert.deepEqual(payload.readiness, {
      falProxy: true,
      falAssetFetch: true,
      moonshotIntent: false,
      openrouterChat: true,
      tokenhubImages: true,
      qianwenHappywan: false,
    });
    assert.deepEqual(payload.auth, { desktopTokenRequired: false });
    assert.deepEqual(payload.configState, {
      verifiable: true,
      shellProvidedKeys: [],
      shellProvidedUnverifiableKeys: [],
      envFiles: [
        { fileName: '.env.local', exists: false },
        { fileName: '.env', exists: false },
      ],
      readiness: {
        falProxy: true,
        falAssetFetch: true,
        moonshotIntent: false,
        openrouterChat: true,
        tokenhubImages: true,
        qianwenHappywan: false,
      },
      allowedOrigins: DEV_HEALTH_ALLOWED_ORIGINS,
      auth: { desktopTokenRequired: false },
      reuseContract: {
        version: 1,
        workspaceRoot: 'test-workspace',
        capabilities: {
          falProxy: true,
          falAssetFetch: true,
          moonshotIntent: true,
          openrouterChat: true,
          tokenhubImages: true,
          qianwenHappywan: true,
        },
        readiness: {
          falProxy: true,
          falAssetFetch: true,
          moonshotIntent: false,
          openrouterChat: true,
          tokenhubImages: true,
          qianwenHappywan: false,
        },
        config: {
          FAL_API_KEY: { present: true },
          MOONSHOT_API_KEY: { present: false },
          OPENROUTER_API_KEY: { present: true },
          TOKENHUB_API_KEY: { present: true },
          QIANWEN_API_KEY: { present: false },
          TOKENHUB_BASE_URL: 'https://tokenhub.ctclouds.com/v1',
          SECURE_BACKEND_ALLOWED_ORIGINS: DEV_HEALTH_ALLOWED_ORIGINS,
          CANVA_BANANA_DESKTOP_AUTH_TOKEN: { present: false },
        },
        envFiles: [
          { fileName: '.env.local', exists: false },
          { fileName: '.env', exists: false },
        ],
      },
    });
    assert.deepEqual(payload.reuseContract, payload.configState.reuseContract);
    assert.equal(payload.falConfigured, undefined);
    assert.equal(payload.openrouterConfigured, undefined);
  } finally {
    server.close();
  }
});

test('dev health probe does not expose config metadata without the dev token', async () => {
  const server = createSecureBackendServer({
    env: { FAL_API_KEY: 'fal-secret', OPENROUTER_API_KEY: 'openrouter-secret', CANVA_BANANA_DEV_SERVICE_HEALTH_TOKEN: DEV_SERVICE_HEALTH_TOKEN },
    devConfigState: buildDevHealthConfigState(),
  });
  const baseUrl = await listenOnRandomPort(server);
  try {
    const response = await fetch(`${baseUrl}/health`, {
      headers: { [DEV_SERVICE_HEALTH_PROBE_HEADER]: DEV_SERVICE_HEALTH_PROBE_VALUE },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally {
    server.close();
  }
});

test('secure backend listens on localhost by default', () => {
  assert.deepEqual(getSecureBackendListenOptions({}), { port: 8787, host: '127.0.0.1' });
  assert.deepEqual(
    getSecureBackendListenOptions({ NODE_BACKEND_PORT: '9001', NODE_BACKEND_HOST: '0.0.0.0' }),
    { port: 9001, host: '0.0.0.0' },
  );
});
