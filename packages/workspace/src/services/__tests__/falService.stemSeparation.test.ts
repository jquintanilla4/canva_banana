import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fal } from '@fal-ai/client';
import { formatMessage } from '../../../../localization/index.mjs';
import { blindModelNames } from '../canvasAgent/modelNames';
import { separateAudioStemsWithFal } from '../fal/stemSeparation';
import {
  applyStemControl,
  createDefaultStemSettings,
  describeStemSeparationCost,
  describeStemSettingDetails,
  describeStemSettings,
  disambiguateStemLabels,
  listStemControls,
  normalizeStemSeparationSettings,
  SAM_AUDIO_SEPARATE_MODEL_ID,
  SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
} from '../stemSeparationConfig';
import { fetchFalBlob } from '../fal/responses';
import { exportMediaClip } from '../videoTrimExport';
import { beginWorkspaceSession } from '../workspaceSession';

vi.mock('@fal-ai/client', () => ({ fal: { config: vi.fn(), storage: { upload: vi.fn() }, subscribe: vi.fn() } }));
vi.mock('../videoTrimExport', () => ({ exportMediaClip: vi.fn() }));
vi.mock('../fal/responses', async () => ({
  ...await vi.importActual<typeof import('../fal/responses')>('../fal/responses'),
  fetchFalBlob: vi.fn(async () => new Blob(['audio-bytes'], { type: 'audio/mpeg' })),
}));

const translate = (key: Parameters<typeof formatMessage>[1], values?: Parameters<typeof formatMessage>[2]) => formatMessage('en', key, values);
const mp3File = new File(['mp3'], 'song.mp3', { type: 'audio/mpeg' });
const videoFile = new File(['mp4'], 'scene.mp4', { type: 'video/mp4' });
const extractedWav = new File(['wav'], 'scene-audio.wav', { type: 'audio/wav' });

describe('stemSeparationConfig', () => {
  it('normalizes valid and malformed settings', () => {
    expect(normalizeStemSeparationSettings(null)).toEqual(createDefaultStemSettings());
    expect(normalizeStemSeparationSettings({
      modelId: SAM_AUDIO_SEPARATE_MODEL_ID,
      prompt: 'vocals',
      outputFormat: 'wav',
      acceleration: 'quality',
      rerankingCandidates: 99,
      predictSpans: true,
    })).toEqual({
      modelId: SAM_AUDIO_SEPARATE_MODEL_ID,
      prompt: 'vocals',
      outputFormat: 'wav',
      sampleRate: 'auto',
      acceleration: 'quality',
      rerankingCandidates: 7,
      predictSpans: true,
    });
  });

  it('lists and applies model-specific controls', () => {
    const seed = createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID);
    expect(listStemControls(seed).map(control => control.id)).toEqual(['outputFormat', 'sampleRate']);
    const rateChanged = applyStemControl(seed, 'sampleRate', '48000');
    expect(rateChanged).toMatchObject({ ok: true, settings: { sampleRate: '48000' } });
    expect(applyStemControl(seed, 'acceleration', 'fast')).toEqual({ ok: false, reason: 'unknown_control' });

    const sam = createDefaultStemSettings(SAM_AUDIO_SEPARATE_MODEL_ID);
    expect(listStemControls(sam).map(control => control.id)).toEqual(['outputFormat', 'acceleration', 'rerankingCandidates', 'predictSpans']);
    const spansChanged = applyStemControl(sam, 'predictSpans', 'on');
    expect(spansChanged).toMatchObject({ ok: true, settings: { predictSpans: true } });
    expect(applyStemControl(sam, 'rerankingCandidates', '9')).toMatchObject({ ok: false, reason: 'invalid_value' });
    expect(describeStemSettings({ ...sam, rerankingCandidates: 3, predictSpans: true }, translate)).toEqual(['WAV', 'Balanced', '3 candidates', 'Predict spans']);
    const samDetails = describeStemSettingDetails({ ...sam, rerankingCandidates: 3, predictSpans: true }, translate);
    expect(new Set(samDetails.map(detail => detail.key)).size).toBe(samDetails.length);
    expect(samDetails).toEqual([
      { key: 'Format', value: 'WAV' },
      { key: 'Speed', value: 'Balanced' },
      { key: 'Candidates', value: '3' },
      { key: 'Predict spans', value: 'On' },
    ]);
  });

  it('describes cost hints and disambiguates duplicate stem labels', () => {
    const seed = createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID);
    expect(describeStemSeparationCost(seed, 90, translate)).toContain('$0.05/min per stem');
    const sam = { ...createDefaultStemSettings(SAM_AUDIO_SEPARATE_MODEL_ID), rerankingCandidates: 3 };
    expect(describeStemSeparationCost(sam, 60, translate)).toContain('$0.10/30s');
    expect(disambiguateStemLabels([{ label: 'Speaker' }, { label: 'Speaker' }, { label: 'BGM' }])).toEqual([
      { label: 'Speaker 1' },
      { label: 'Speaker 2' },
      { label: 'BGM' },
    ]);
  });

  it('scrubs stem separation model names during a blind test', () => {
    const names = blindModelNames(new Map([[SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, 'Swift Falcon']]));
    expect(names.scrub('Seed Audio 1.5 and SAM Audio on bytedance/seed-audio-1.5/stem-separation')).not.toMatch(/Seed Audio|SAM Audio|bytedance/i);
  });
});

describe('separateAudioStemsWithFal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FAL_API_KEY = 'test';
    vi.mocked(fal.storage.upload).mockResolvedValue('https://example.com/audio.mp3');
    vi.mocked(exportMediaClip).mockResolvedValue(extractedWav);
  });

  it('sends the verified Seed Audio 1.5 payload and parses multiple labeled stems', async () => {
    vi.mocked(fal.subscribe).mockResolvedValue({
      requestId: 'req-seed',
      data: {
        stems: [
          { audio: { url: 'https://v3b.fal.media/s1.mp3', content_type: 'audio/mpeg' }, type: 'speaker', description: 'Lead singer' },
          { audio: { url: 'https://v3b.fal.media/s2.mp3', content_type: 'audio/mpeg' }, type: 'speaker', description: 'Backup vocals' },
          { audio: { url: 'https://v3b.fal.media/s3.mp3', content_type: 'audio/mpeg' }, type: 'bgm', description: 'Acoustic guitar' },
        ],
      },
    });
    const settings = { ...createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID), sampleRate: '48000' as const, prompt: 'Split singers and guitar' };
    const result = await separateAudioStemsWithFal(mp3File, { mediaType: 'audio', settings, durationSeconds: 45 });

    expect(exportMediaClip).not.toHaveBeenCalled();
    expect(fal.subscribe).toHaveBeenCalledWith(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID, expect.objectContaining({
      input: {
        audio_url: 'https://example.com/audio.mp3',
        prompt: 'Split singers and guitar',
        output_format: 'mp3',
        sample_rate: 48000,
      },
    }));
    expect(result.requestId).toBe('req-seed');
    expect(result.stems.map(stem => ({ label: stem.label, type: stem.type, name: stem.file.name }))).toEqual([
      { label: 'Speaker 1', type: 'speaker', name: 'song-speaker-1.mp3' },
      { label: 'Speaker 2', type: 'speaker', name: 'song-speaker-2.mp3' },
      { label: 'BGM', type: 'bgm', name: 'song-bgm.mp3' },
    ]);
  });

  it('extracts audio automatically for video inputs and sends SAM Audio options', async () => {
    vi.mocked(fal.subscribe).mockResolvedValue({
      requestId: 'req-sam',
      data: {
        target: { url: 'https://v3b.fal.media/target.wav', content_type: 'audio/wav' },
        residual: { url: 'https://v3b.fal.media/residual.wav', content_type: 'audio/wav' },
        duration: 12.5,
        sample_rate: 48000,
      },
    });
    const settings = {
      ...createDefaultStemSettings(SAM_AUDIO_SEPARATE_MODEL_ID),
      prompt: 'drums',
      acceleration: 'quality' as const,
      rerankingCandidates: 3,
      predictSpans: true,
    };
    const result = await separateAudioStemsWithFal(videoFile, { mediaType: 'video', settings });

    expect(exportMediaClip).toHaveBeenCalledWith(expect.objectContaining({ source: videoFile, output: 'audio' }));
    expect(fal.storage.upload).toHaveBeenCalledWith(extractedWav);
    expect(fal.subscribe).toHaveBeenCalledWith(SAM_AUDIO_SEPARATE_MODEL_ID, expect.objectContaining({
      input: {
        audio_url: 'https://example.com/audio.mp3',
        prompt: 'drums',
        output_format: 'wav',
        acceleration: 'quality',
        reranking_candidates: 3,
        predict_spans: true,
      },
    }));
    expect(result.stems.map(stem => ({ label: stem.label, type: stem.type }))).toEqual([
      { label: 'Drums', type: 'target' },
      { label: 'Residual', type: 'residual' },
    ]);
  });

  it('rejects missing SAM Audio prompt and out-of-range Seed Audio duration before uploading', async () => {
    await expect(separateAudioStemsWithFal(mp3File, {
      mediaType: 'audio',
      settings: createDefaultStemSettings(SAM_AUDIO_SEPARATE_MODEL_ID),
    })).rejects.toThrow(/isolate/i);

    await expect(separateAudioStemsWithFal(mp3File, {
      mediaType: 'audio',
      settings: createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID),
      durationSeconds: 1,
    })).rejects.toThrow(/2 and 360 seconds/i);
    expect(fal.storage.upload).not.toHaveBeenCalled();
  });

  it('aborts cleanly when the caller or workspace stops', async () => {
    const endSession = beginWorkspaceSession();
    const controller = new AbortController();
    vi.mocked(fal.subscribe).mockImplementation((_model, options) => new Promise((_resolve, reject) => {
      options.abortSignal?.addEventListener('abort', () => reject(options.abortSignal?.reason ?? new Error('aborted')), { once: true });
      controller.abort();
    }));
    try {
      await expect(separateAudioStemsWithFal(mp3File, {
        mediaType: 'audio',
        settings: createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID),
        abortSignal: controller.signal,
      })).rejects.toMatchObject({ name: 'AbortError' });
    } finally {
      endSession();
    }
  });

  it('preserves AbortError when cancelled during stem download', async () => {
    const endSession = beginWorkspaceSession();
    const controller = new AbortController();
    vi.mocked(fal.subscribe).mockResolvedValue({
      requestId: 'req-download-abort',
      data: {
        stems: [{ audio: { url: 'https://v3b.fal.media/s1.mp3', content_type: 'audio/mpeg' }, type: 'vocals' }],
      },
    });
    vi.mocked(fetchFalBlob).mockImplementationOnce((_url, signal) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      controller.abort();
    }));
    try {
      await expect(separateAudioStemsWithFal(mp3File, {
        mediaType: 'audio',
        settings: createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID),
        abortSignal: controller.signal,
      })).rejects.toMatchObject({ name: 'AbortError' });
    } finally {
      endSession();
    }
  });

  it('treats application/octet-stream as unknown for native format detection and download fallback MIME', async () => {
    const octetMp3 = new File(['mp3'], 'restored.mp3', { type: 'application/octet-stream' });
    vi.mocked(fal.subscribe).mockResolvedValue({
      requestId: 'req-octet',
      data: {
        stems: [{ audio: { url: 'https://v3b.fal.media/s1.mp3', content_type: 'application/octet-stream' }, type: 'vocals' }],
      },
    });
    vi.mocked(fetchFalBlob).mockResolvedValueOnce(new Blob(['audio-bytes'], { type: 'audio/mpeg' }));

    const result = await separateAudioStemsWithFal(octetMp3, {
      mediaType: 'audio',
      settings: createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID),
    });

    expect(exportMediaClip).not.toHaveBeenCalled();
    expect(fetchFalBlob).toHaveBeenCalledWith(
      'https://v3b.fal.media/s1.mp3',
      expect.any(AbortSignal),
      expect.objectContaining({ fallbackContentType: 'audio/mpeg' }),
    );
    expect(result.stems[0].file.type).toBe('audio/mpeg');
  });

  it('emits phase and queue progress updates from video extraction through stem downloads', async () => {
    vi.mocked(exportMediaClip).mockImplementationOnce(async ({ onProgress }) => {
      onProgress?.(0.5);
      onProgress?.(1);
      return extractedWav;
    });
    vi.mocked(fal.subscribe).mockImplementationOnce(async (_modelId, config) => {
      config?.onQueueUpdate?.({
        status: 'IN_QUEUE',
        request_id: 'req-progress',
        logs: [{ message: 'Queued job' }],
      } as never);
      config?.onQueueUpdate?.({
        status: 'IN_PROGRESS',
        request_id: 'req-progress',
        logs: [{ message: 'Running model' }],
      } as never);
      config?.onQueueUpdate?.({
        status: 'COMPLETED',
        request_id: 'req-progress',
        logs: [{ message: 'Finished separation' }],
      } as never);
      return {
        requestId: 'req-progress',
        data: {
          stems: [
            { audio: { url: 'https://v3b.fal.media/s1.mp3', content_type: 'audio/mpeg' }, type: 'vocals' },
            { audio: { url: 'https://v3b.fal.media/s2.mp3', content_type: 'audio/mpeg' }, type: 'bgm' },
          ],
        },
      };
    });

    const phases: Array<{ phase: string; message?: string; progress?: number }> = [];
    const queueUpdates: Array<{ status: string; requestId?: string }> = [];

    await separateAudioStemsWithFal(videoFile, {
      mediaType: 'video',
      settings: createDefaultStemSettings(SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID),
      onPhaseUpdate: update => phases.push({ phase: update.phase, message: update.message, progress: update.progress }),
      onQueueUpdate: update => queueUpdates.push({ status: update.status, requestId: update.requestId }),
    });

    expect(phases.map(entry => entry.message)).toEqual(expect.arrayContaining([
      'Extracting audio from video...',
      'Uploading stem separation audio...',
      'Submitting to Fal...',
      'Waiting in Fal queue...',
      'Separating audio stems...',
      'Downloading stem 1 of 2...',
      'Downloading stem 2 of 2...',
    ]));
    const numericProgress = phases.map(entry => entry.progress).filter((value): value is number => typeof value === 'number');
    expect(numericProgress[0]).toBe(5);
    expect(numericProgress.at(-1)).toBeGreaterThanOrEqual(80);
    for (let index = 1; index < numericProgress.length; index += 1) {
      expect(numericProgress[index]).toBeGreaterThanOrEqual(numericProgress[index - 1]);
    }
    expect(queueUpdates).toEqual([
      { status: 'IN_QUEUE', requestId: 'req-progress' },
      { status: 'IN_PROGRESS', requestId: 'req-progress' },
      { status: 'IN_PROGRESS', requestId: 'req-progress' },
    ]);
  });
});
