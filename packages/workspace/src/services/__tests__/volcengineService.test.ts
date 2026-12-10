import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../debugLog', () => ({
  addDebugLog: vi.fn(),
}));

import { addDebugLog } from '../debugLog';
import { generateSeedanceVideo, renderVolcengineDraft, TokenHubSeedanceJobUnavailable, VolcengineDraftSubmissionRejected, type VolcengineQueueUpdate } from '../volcengineService';

type GenerateSeedanceVideoOptions = Parameters<typeof generateSeedanceVideo>[1]; // Reuse the runtime signature so tests stay aligned.

type JsonResponseOptions = {
  ok?: boolean;
  status?: number;
  statusText?: string;
}; // Minimal response fields cover the service logic we exercise here.

type SocketCloseOptions = {
  code?: number;
  reason?: string;
  wasClean?: boolean;
};

const DEFAULT_BASE_URL = 'http://localhost:8000'; // Match the runtime fallback so assertions stay stable.

const createJsonResponse = (
  body: unknown,
  options: JsonResponseOptions = {},
): Response => ({
  ok: options.ok ?? true,
  status: options.status ?? ((options.ok ?? true) ? 200 : 500),
  statusText: options.statusText ?? (((options.ok ?? true) ? 'OK' : 'Internal Server Error')),
  json: vi.fn().mockResolvedValue(body),
}) as unknown as Response; // The service only reads `ok`, `status`, `statusText`, and `json()`.

const createJobPayload = (overrides: Partial<Record<string, unknown>> = {}) => ({
  id: 'job-1',
  modelId: 'doubao-seedance-2-0-260128',
  modelLabel: 'Seedance 2',
  variant: 'smart',
  prompt: 'test prompt',
  status: 'IN_QUEUE',
  createdAt: 1,
  updatedAt: 2,
  logs: [],
  provider: 'volcengine',
  ...overrides,
}); // Socket and REST payloads share the same shape.

const createHealthResponse = (overrides: Partial<Record<string, unknown>> = {}): Response => createJsonResponse({
  status: 'ok',
  ffprobeAvailable: true,
  ...overrides,
}); // Health defaults to a ready backend unless a test overrides it.

const createOptions = (overrides: Partial<GenerateSeedanceVideoOptions> = {}): GenerateSeedanceVideoOptions => ({
  modelId: 'doubao-seedance-2-0-260128',
  variant: 'smart',
  aspectRatio: '16:9',
  duration: '5',
  resolution: '720p',
  generateAudio: false,
  cameraFixed: false,
  ...overrides,
}); // Shared options keep the transport tests focused on the backend contract.

const getBackendUnreachableMessage = (baseUrl = DEFAULT_BASE_URL): string =>
  `Seedance 2 could not reach the local Volcengine backend at ${baseUrl}. Run \`npm -w @canva-banana/python-backend run sync\` once, then \`npm run backend:dev\`.`; // Mirror the service message exactly so regressions fail loudly.

const flushPromises = async (cycles = 8): Promise<void> => {
  for (let index = 0; index < cycles; index += 1) {
    await Promise.resolve();
  }
}; // Let the submit -> json -> stream promise chain settle fully.

class MockWebSocket {
  static instances: MockWebSocket[] = [];

  readonly url: string;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  readyState = 0;

  constructor(url: string | URL) {
    this.url = String(url);
    MockWebSocket.instances.push(this);
  }

  close(): void {
    this.readyState = 3; // Mirror the closed readyState without triggering a duplicate close callback.
  }

  emitOpen(): void {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }

  emitMessage(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  emitError(): void {
    this.onerror?.(new Event('error'));
  }

  emitClose(options: SocketCloseOptions = {}): void {
    this.readyState = 3;
    this.onclose?.({
      code: options.code ?? 1006,
      reason: options.reason ?? '',
      wasClean: options.wasClean ?? false,
    } as CloseEvent);
  }

  static reset(): void {
    MockWebSocket.instances = [];
  }
}

describe('volcengineService', () => {
  const originalFetch = global.fetch;
  const originalBaseUrl = process.env.VOLCENGINE_API_BASE_URL;
  const originalWebSocket = global.WebSocket;
  const originalWindowWebSocket = window.WebSocket;

  beforeEach(() => {
    process.env.VOLCENGINE_API_BASE_URL = DEFAULT_BASE_URL; // Keep endpoint assertions stable across environments.
    global.WebSocket = MockWebSocket as unknown as typeof WebSocket;
    window.WebSocket = MockWebSocket as unknown as typeof WebSocket;
    MockWebSocket.reset();
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    global.WebSocket = originalWebSocket;
    window.WebSocket = originalWindowWebSocket;
    vi.useRealTimers(); // Reconnect tests switch timers to fake mode.
    delete window.canvaBananaDesktop;
    if (originalBaseUrl === undefined) {
      delete process.env.VOLCENGINE_API_BASE_URL;
      return;
    }
    process.env.VOLCENGINE_API_BASE_URL = originalBaseUrl;
  });

  it('throws an actionable error when the health preflight fetch fails', async () => {
    global.fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(generateSeedanceVideo('test prompt', createOptions())).rejects.toThrow(getBackendUnreachableMessage());
    expect(vi.mocked(addDebugLog)).toHaveBeenCalledWith(expect.objectContaining({
      direction: 'error',
      source: 'volcengine',
      title: 'Volcengine backend',
      message: 'Seedance 2 backend unreachable',
      data: expect.objectContaining({
        baseUrl: DEFAULT_BASE_URL,
        stage: 'health',
        error: 'Failed to fetch',
      }),
    }));
  });

  it('throws the same actionable error when the health preflight returns non-ok', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(createJsonResponse({ status: 'down' }, {
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
    }));

    await expect(generateSeedanceVideo('test prompt', createOptions())).rejects.toThrow(getBackendUnreachableMessage());
    expect(vi.mocked(addDebugLog)).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        baseUrl: DEFAULT_BASE_URL,
        stage: 'health',
        error: 'HTTP 503 Service Unavailable',
      }),
    }));
  });

  it('throws the same actionable error when submit fetch fails after health passes', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(generateSeedanceVideo('test prompt', createOptions())).rejects.toThrow(getBackendUnreachableMessage());
    expect(vi.mocked(addDebugLog)).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        baseUrl: DEFAULT_BASE_URL,
        stage: 'submit',
        error: 'Failed to fetch',
      }),
    }));
  });

  it('does not send the desktop token to an env-overridden Volcengine backend origin', async () => {
    const remoteBaseUrl = 'https://remote-volcengine.example.test/backend';
    window.canvaBananaDesktop = {
      getRuntimeConfig: () => ({
        isDesktop: true,
        pythonBackendAuthToken: 'desktop-secret',
        pythonBackendAuthOrigin: DEFAULT_BASE_URL,
        volcengineApiBaseUrl: remoteBaseUrl,
      }),
    };
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        status: 'COMPLETED',
        outputUrl: 'https://example.com/output.mp4',
      })));

    await expect(generateSeedanceVideo('test prompt', createOptions())).resolves.toEqual({
      videoUrl: 'https://example.com/output.mp4',
      providerVideoUrl: undefined,
      requestId: undefined,
      lastFrameUrl: undefined,
      providerLastFrameUrl: undefined,
    });
    expect(global.fetch).toHaveBeenNthCalledWith(2, `${remoteBaseUrl}/api/volcengine/jobs`, expect.objectContaining({
      headers: { 'X-Canva-Banana-Local-Action': 'volcengine-submit' },
    }));
  });

  it('converts @-mentions to the Ark-mandated Chinese tokens for multimodal variants', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        status: 'COMPLETED',
        outputUrl: 'https://example.com/output.mp4',
      })));

    await generateSeedanceVideo('Swap the product in @Video1 for @Image2, keep @Audio1.', createOptions({ variant: 'edit' }));

    const submitBody = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect(submitBody.get('prompt')).toBe('Swap the product in 视频1 for 图片2, keep 音频1.');
  });

  it('preserves documented reference mentions when sending to TokenHub', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        status: 'COMPLETED', outputUrl: 'https://example.com/output.mp4',
      })));
    const prompt = 'Swap @Video1 for @Image2 and keep @Audio1.';
    await generateSeedanceVideo(prompt, createOptions({ variant: 'edit', modelId: 'doubao-seedance-2-5-os-standard' }));
    const body = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body;
    expect(body instanceof FormData && body.get('prompt')).toBe(prompt);
  });

  it('resumes the accepted TokenHub job without another generation submission', async () => {
    const onQueueUpdate = vi.fn();
    global.fetch = vi.fn().mockResolvedValueOnce(createJsonResponse(createJobPayload({
      id: 'existing-job', modelId: 'doubao-seedance-2-5-os-standard',
      status: 'COMPLETED', outputUrl: 'https://example.com/output.mp4',
    })));
    await expect(generateSeedanceVideo('Resume', createOptions({
      modelId: 'doubao-seedance-2-5-os-standard', resumeJobId: 'existing-job', onQueueUpdate,
    }))).resolves.toMatchObject({ videoUrl: 'https://example.com/output.mp4' });
    expect(global.fetch).toHaveBeenCalledExactlyOnceWith(`${DEFAULT_BASE_URL}/api/volcengine/jobs/existing-job/resume`, expect.objectContaining({ method: 'POST' }));
    expect(onQueueUpdate).toHaveBeenCalledWith(expect.objectContaining({ providerJobId: 'existing-job' }));
  });

  it('surfaces an expired resume record without another generation submission', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(createJsonResponse({ detail: 'Job is no longer available' }, { ok: false, status: 404 }));
    await expect(generateSeedanceVideo('Resume', createOptions({
      modelId: 'doubao-seedance-2-5-os-standard', resumeJobId: 'expired-job',
    }))).rejects.toBeInstanceOf(TokenHubSeedanceJobUnavailable);
    expect(global.fetch).toHaveBeenCalledExactlyOnceWith(`${DEFAULT_BASE_URL}/api/volcengine/jobs/expired-job/resume`, expect.objectContaining({ method: 'POST' }));
  });

  it('leaves mention-like email addresses and longer handles unchanged', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        status: 'COMPLETED',
        outputUrl: 'https://example.com/output.mp4',
      })));

    await generateSeedanceVideo(
      'Email foo@video1.com, keep @Image1st unchanged, and use @Video1.',
      createOptions({ variant: 'edit' }),
    );

    const submitBody = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect(submitBody.get('prompt')).toBe('Email foo@video1.com, keep @Image1st unchanged, and use 视频1.');
  });

  it('leaves smart-mode prompts untouched', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        status: 'COMPLETED',
        outputUrl: 'https://example.com/output.mp4',
      })));

    await generateSeedanceVideo('Mention @Video1 freely in smart mode.', createOptions());

    const submitBody = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect(submitBody.get('prompt')).toBe('Mention @Video1 freely in smart mode.'); // Smart prompts carry no reference tokens, so no conversion runs.
  });

  it('streams queue updates over WebSocket and resolves on a terminal completed payload', async () => {
    const queueUpdates: VolcengineQueueUpdate[] = [];
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload()));

    const request = generateSeedanceVideo('test prompt', createOptions({
      onQueueUpdate: update => queueUpdates.push(update),
    }));
    await flushPromises();

    expect(global.fetch).toHaveBeenNthCalledWith(2, `${DEFAULT_BASE_URL}/api/volcengine/jobs`, expect.objectContaining({
      headers: { 'X-Canva-Banana-Local-Action': 'volcengine-submit' },
    }));
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0]?.url).toBe('ws://localhost:8000/api/volcengine/jobs/job-1/ws');

    MockWebSocket.instances[0]?.emitOpen();
    MockWebSocket.instances[0]?.emitMessage(JSON.stringify(createJobPayload({
      status: 'IN_PROGRESS',
      logs: ['Preparing Volcengine request'],
    })));
    MockWebSocket.instances[0]?.emitMessage(JSON.stringify(createJobPayload({
      status: 'COMPLETED',
      logs: ['Preparing Volcengine request', 'Video ready'],
      outputUrl: 'https://example.com/output.mp4',
      providerOutputUrl: 'https://provider.example.com/output.mp4',
      lastFrameUrl: 'https://example.com/last-frame.png',
      providerLastFrameUrl: 'https://provider.example.com/last-frame.png',
    })));

    await expect(request).resolves.toEqual({
      videoUrl: 'https://example.com/output.mp4',
      providerVideoUrl: 'https://provider.example.com/output.mp4',
      requestId: undefined,
      lastFrameUrl: 'https://example.com/last-frame.png',
      providerLastFrameUrl: 'https://provider.example.com/last-frame.png',
    });
    expect(queueUpdates).toEqual([
      expect.objectContaining({ status: 'IN_QUEUE', logs: [] }),
      expect.objectContaining({ status: 'IN_PROGRESS', logs: ['Preparing Volcengine request'] }),
      expect.objectContaining({ status: 'COMPLETED', outputUrl: 'https://example.com/output.mp4' }),
    ]);
  });

  it('rejects when the WebSocket returns a terminal failed payload', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload()));

    const request = generateSeedanceVideo('test prompt', createOptions());
    await flushPromises();

    MockWebSocket.instances[0]?.emitMessage(JSON.stringify(createJobPayload({
      status: 'FAILED',
      logs: ['Volcengine task failed'],
      error: 'Volcengine task failed',
    })));

    await expect(request).rejects.toThrow('Volcengine task failed');
  });

  it('reconnects after a socket disconnect, resyncs once, and continues streaming', async () => {
    vi.useFakeTimers();
    const queueUpdates: VolcengineQueueUpdate[] = [];
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload()))
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        status: 'IN_PROGRESS',
        logs: ['Recovered after reconnect'],
      })));

    const request = generateSeedanceVideo('test prompt', createOptions({
      onQueueUpdate: update => queueUpdates.push(update),
    }));
    await flushPromises();

    MockWebSocket.instances[0]?.emitOpen();
    MockWebSocket.instances[0]?.emitMessage(JSON.stringify(createJobPayload({
      status: 'IN_PROGRESS',
      logs: ['Task submitted to Volcengine'],
    })));
    MockWebSocket.instances[0]?.emitClose({ code: 1006, wasClean: false });

    await vi.advanceTimersByTimeAsync(1000);
    await flushPromises();

    expect(global.fetch).toHaveBeenNthCalledWith(3, `${DEFAULT_BASE_URL}/api/volcengine/jobs/job-1`, undefined);
    expect(MockWebSocket.instances).toHaveLength(2);

    MockWebSocket.instances[1]?.emitOpen();
    MockWebSocket.instances[1]?.emitMessage(JSON.stringify(createJobPayload({
      status: 'COMPLETED',
      logs: ['Recovered after reconnect', 'Video ready'],
      outputUrl: '/api/volcengine/jobs/job-1/output',
      providerOutputUrl: 'https://provider.example.com/output.mp4',
      lastFrameUrl: '/api/volcengine/jobs/job-1/last-frame',
      providerLastFrameUrl: 'https://provider.example.com/last-frame.png',
    })));

    await expect(request).resolves.toEqual({
      videoUrl: `${DEFAULT_BASE_URL}/api/volcengine/jobs/job-1/output`,
      providerVideoUrl: 'https://provider.example.com/output.mp4',
      requestId: undefined,
      lastFrameUrl: `${DEFAULT_BASE_URL}/api/volcengine/jobs/job-1/last-frame`,
      providerLastFrameUrl: 'https://provider.example.com/last-frame.png',
    });
    expect(queueUpdates).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 'IN_PROGRESS', logs: ['Recovered after reconnect'] }),
      expect.objectContaining({ status: 'COMPLETED', outputUrl: `${DEFAULT_BASE_URL}/api/volcengine/jobs/job-1/output` }),
    ]));
  });

  it('surfaces the actionable backend error when reconnect resync fails', async () => {
    vi.useFakeTimers();
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload()))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const request = generateSeedanceVideo('test prompt', createOptions());
    await flushPromises();

    MockWebSocket.instances[0]?.emitError();
    MockWebSocket.instances[0]?.emitClose({ code: 1006, wasClean: false });

    const assertion = expect(request).rejects.toThrow(getBackendUnreachableMessage());
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;

    expect(vi.mocked(addDebugLog)).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        baseUrl: DEFAULT_BASE_URL,
        stage: 'resync',
        error: 'Failed to fetch',
      }),
    }));
  });

  it('normalizes relative proxy asset URLs from WebSocket payloads into absolute URLs', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload()));

    const request = generateSeedanceVideo('test prompt', createOptions());
    await flushPromises();

    MockWebSocket.instances[0]?.emitMessage(JSON.stringify(createJobPayload({
      status: 'COMPLETED',
      outputUrl: '/api/volcengine/jobs/job-1/output',
      providerOutputUrl: 'https://example.com/output.mp4',
      lastFrameUrl: '/api/volcengine/jobs/job-1/last-frame',
      providerLastFrameUrl: 'https://example.com/last-frame.png',
    })));

    await expect(request).resolves.toEqual({
      videoUrl: `${DEFAULT_BASE_URL}/api/volcengine/jobs/job-1/output`,
      providerVideoUrl: 'https://example.com/output.mp4',
      requestId: undefined,
      lastFrameUrl: `${DEFAULT_BASE_URL}/api/volcengine/jobs/job-1/last-frame`,
      providerLastFrameUrl: 'https://example.com/last-frame.png',
    });
  });

  it('sends the Seedance 2.5 contract: -1 for Auto duration, output_format, and no camera_fixed', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        modelId: 'doubao-seedance-2-5-260628',
        status: 'COMPLETED',
        outputUrl: 'https://example.com/output.mov',
      })));

    await generateSeedanceVideo('test prompt', createOptions({
      modelId: 'doubao-seedance-2-5-260628',
      duration: 'auto',
      outputFormat: 'mov',
      cameraFixed: true, // 2.5 must drop the flag even when callers still pass it.
    }));

    const submitBody = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect(submitBody.get('model_id')).toBe('doubao-seedance-2-5-260628');
    expect(submitBody.get('duration')).toBe('-1'); // Auto maps to the backend's -1 sentinel.
    expect(submitBody.get('output_format')).toBe('mov');
    expect(submitBody.get('camera_fixed')).toBeNull(); // Seedance 2.5 does not support camera_fixed.
  });

  it('maps Seedance 2.0 Auto duration to the backend sentinel', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({ status: 'COMPLETED', outputUrl: 'https://example.com/output.mp4' })));

    await generateSeedanceVideo('test prompt', createOptions({ duration: 'auto' }));

    const submitBody = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect(submitBody.get('model_id')).toBe('doubao-seedance-2-0-260128');
    expect(submitBody.get('duration')).toBe('-1'); // Every direct Volcengine sub-model uses the same Auto sentinel.
  });

  it('sends an explicit Seedance 2.5 duration without mapping', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        modelId: 'doubao-seedance-2-5-260628',
        status: 'COMPLETED',
        outputUrl: 'https://example.com/output.mp4',
      })));

    await generateSeedanceVideo('test prompt', createOptions({
      modelId: 'doubao-seedance-2-5-260628',
      duration: '30',
      outputFormat: 'mp4',
    }));

    const submitBody = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect(submitBody.get('duration')).toBe('30');
    expect(submitBody.get('output_format')).toBe('mp4');
    expect(submitBody.get('camera_fixed')).toBeNull();
  });

  it('omits legacy fixed camera and output format from Seedance 2.0 requests', async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse(createJobPayload({
        status: 'COMPLETED',
        outputUrl: 'https://example.com/output.mp4',
      })));

    await generateSeedanceVideo('test prompt', createOptions({ cameraFixed: true }));

    const submitBody = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect(submitBody.get('model_id')).toBe('doubao-seedance-2-0-260128');
    expect(submitBody.get('duration')).toBe('5');
    expect(submitBody.get('camera_fixed')).toBeNull();
    expect(submitBody.get('output_format')).toBeNull(); // 2.0 models never send a container choice.
  });

  it('submits advanced settings and numbers uploaded and Ark asset references together', async () => {
    const expiresAt = Date.now() + 86400000;
    global.fetch = vi.fn().mockResolvedValueOnce(createHealthResponse()).mockResolvedValueOnce(createJsonResponse(createJobPayload({
      status: 'COMPLETED', outputUrl: 'https://example.com/draft.mp4', requestId: 'draft-id', draftExpiresAt: expiresAt,
    })));

    const result = await generateSeedanceVideo('Use @Image2 and @Video1', createOptions({
      modelId: 'doubao-seedance-2-5-260628', resolution: '480p', variant: 'reference',
      referenceImageFiles: [new File(['image'], 'first.png', { type: 'image/png' })],
      settings: { draft: true, priority: 0, webSearch: true, watermark: true, returnLastFrame: true,
        assets: [{ mediaType: 'video', assetId: 'video-id' }, { mediaType: 'image', assetId: 'image-id' }] },
    }));

    const body = vi.mocked(global.fetch).mock.calls[1]?.[1]?.body as FormData;
    expect([...body.entries()]).toEqual(expect.arrayContaining([
      ['draft', 'true'], ['priority', '0'], ['web_search', 'true'], ['watermark', 'true'], ['return_last_frame', 'true'],
    ]));
    expect(JSON.parse(String(body.get('reference_sources')))).toEqual([
      { kind: 'upload', mediaType: 'image', index: 0 },
      { kind: 'asset', mediaType: 'image', assetId: 'image-id' },
      { kind: 'asset', mediaType: 'video', assetId: 'video-id' },
    ]);
    expect(body.getAll('reference_videos')).toHaveLength(0);
    expect(result.draft).toEqual({ provider: 'volcengine', requestId: 'draft-id', expiresAt });
  });

  it('keeps a draft retryable when the local backend cannot be reached', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Connection refused'));
    const onBeforeSubmit = vi.fn();
    await expect(renderVolcengineDraft({ kind: 'finalize', draftTaskId: 'draft-id', resolution: '4k' }, { onBeforeSubmit }))
      .rejects.toThrow('could not reach the local Volcengine backend');
    expect(global.fetch).toHaveBeenCalledOnce();
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(/\/health$/), expect.anything());
    expect(onBeforeSubmit).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: 'finalize', draftTaskId: 'draft-id', resolution: '4k', priority: 0 }, '/draft-finalizations', { draftTaskId: 'draft-id', resolution: '4k', priority: 0 }],
    [{ kind: 'resume', requestId: 'final-id' }, '/resume', { requestId: 'final-id' }],
    [{ kind: 'last_frame', requestId: 'final-id' }, '/last-frames', { requestId: 'final-id' }],
  ] satisfies [Parameters<typeof renderVolcengineDraft>[0], string, object][])('sends only the Draft operation fields for %o', async (command, endpoint, expectedBody) => {
    const fetchMock = vi.fn().mockResolvedValue(createJsonResponse(createJobPayload({
      status: 'COMPLETED', outputUrl: 'https://example.com/final.mp4', requestId: 'final-id',
    })));
    if (command.kind === 'finalize') fetchMock.mockResolvedValueOnce(createHealthResponse());
    global.fetch = fetchMock;
    const onQueueUpdate = vi.fn();
    const onBeforeSubmit = vi.fn();
    await renderVolcengineDraft(command, { onQueueUpdate, onBeforeSubmit });
    expect(global.fetch).toHaveBeenCalledTimes(command.kind === 'finalize' ? 2 : 1);
    expect(onBeforeSubmit).toHaveBeenCalledTimes(command.kind === 'finalize' ? 1 : 0);
    expect(global.fetch).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(endpoint + '$')), expect.objectContaining({
      method: 'POST', body: JSON.stringify(expectedBody),
    }));
    expect(onQueueUpdate).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'final-id', status: 'COMPLETED' }));
  });
  it.each([[429, true], [408, false], [500, false]])('only treats HTTP %s as rejected when safe to retry', async (status, rejected) => {
    global.fetch = vi.fn().mockResolvedValueOnce(createHealthResponse())
      .mockResolvedValueOnce(createJsonResponse({ detail: 'Request failed' }, { ok: false, status }));
    const result = renderVolcengineDraft({ kind: 'finalize', draftTaskId: 'draft-id', resolution: '4k' }, {});
    if (rejected) await expect(result).rejects.toBeInstanceOf(VolcengineDraftSubmissionRejected);
    else await expect(result).rejects.not.toBeInstanceOf(VolcengineDraftSubmissionRejected);
  });

  it('allows retry when Ark was unreachable during draft validation', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(createHealthResponse()).mockResolvedValueOnce(createJsonResponse({
      detail: { code: 'draft-not-submitted', message: 'Could not check the Ark draft.' },
    }, { ok: false, status: 503 }));

    await expect(renderVolcengineDraft({ kind: 'finalize', draftTaskId: 'draft-id', resolution: '4k' }, {}))
      .rejects.toBeInstanceOf(VolcengineDraftSubmissionRejected);
  });

  it('does not submit when the originating session is cancelled during health parsing', async () => {
    const controller = new AbortController();
    let finishHealth!: (value: unknown) => void;
    const health = createHealthResponse();
    health.json = vi.fn().mockReturnValue(new Promise(resolve => { finishHealth = resolve; }));
    global.fetch = vi.fn().mockResolvedValue(health);
    const run = generateSeedanceVideo('old project request', createOptions({ abortSignal: controller.signal }));
    const rejection = expect(run).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(health.json).toHaveBeenCalledOnce());
    controller.abort();
    finishHealth({ status: 'ok', ffprobeAvailable: true });
    await rejection;
    expect(global.fetch).toHaveBeenCalledOnce();
  });

});
