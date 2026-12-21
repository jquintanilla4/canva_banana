import { fal } from '@fal-ai/client';
import type { CanvasMediaType } from '../../types';
import { getWorkspaceSignal } from '../workspaceSession';
import { ensureRealSnapshotFile } from '../snapshotService';
import {
  buildStemFileName,
  disambiguateStemLabels,
  formatStemLabel,
  getStemSeparationModelLabel,
  SAM_AUDIO_SEPARATE_MODEL_ID,
  SEED_AUDIO_15_MAX_BYTES,
  SEED_AUDIO_15_MAX_DURATION_SECONDS,
  SEED_AUDIO_15_MIN_DURATION_SECONDS,
  SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID,
  type StemOutputFormat,
  type StemSeparationModelId,
  type StemSeparationSettings,
} from '../stemSeparationConfig';
import { exportMediaClip } from '../videoTrimExport';
import { ensureFalClientConfigured } from './client';
import { FalPhaseError } from './errors';
import { logFalEvent, logFalResult } from './logging';
import { uploadBlobToFal } from './media';
import { emitFalPhase } from './phase';
import { normalizeQueueLogs, resolveQueueRequestId } from './queue';
import { fetchFalBlob, runFalDownloadStep } from './responses';
import type { FalPhaseOptions, FalQueueUpdate } from './types';

export type SeparatedStemFile = {
  file: File;
  label: string;
  type?: string;
  description?: string;
  url: string;
};

export type SeparateStemsFalResult = {
  modelId: StemSeparationModelId;
  modelLabel: string;
  requestId?: string;
  stems: SeparatedStemFile[];
};

export type SeparateStemsFalOptions = FalPhaseOptions & {
  mediaType: Extract<CanvasMediaType, 'audio' | 'video'>;
  settings: StemSeparationSettings;
  prompt?: string;
  durationSeconds?: number;
  onQueueUpdate?: (update: FalQueueUpdate) => void;
};

type FalAudioFile = {
  url?: unknown;
  content_type?: unknown;
  file_name?: unknown;
};

type SeedAudioStemEntry = {
  audio?: FalAudioFile;
  type?: unknown;
  description?: unknown;
};

type SeedAudioResponse = {
  stems?: unknown;
};

type SamAudioResponse = {
  target?: FalAudioFile;
  residual?: FalAudioFile;
};

type RawStem = {
  url: string;
  contentType?: string;
  label: string;
  type?: string;
  description?: string;
};

const SEED_AUDIO_ACCEPTED_MIME = new Set(['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3']);
const SAM_AUDIO_ACCEPTED_MIME = new Set([...SEED_AUDIO_ACCEPTED_MIME, 'audio/flac', 'audio/x-flac']);
const GENERIC_BINARY_MIME = new Set(['application/octet-stream', 'binary/octet-stream']);
const SEED_AUDIO_EXT = /\.(wav|mp3)$/i;
const SAM_AUDIO_EXT = /\.(wav|mp3|flac)$/i;

const FORMAT_MIME: Record<StemOutputFormat, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
};

const isNativeFormatSupported = (file: File, modelId: StemSeparationModelId): boolean => {
  const mime = file.type.split(';')[0].trim().toLowerCase();
  const acceptedMime = modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID ? SEED_AUDIO_ACCEPTED_MIME : SAM_AUDIO_ACCEPTED_MIME;
  if (mime && !GENERIC_BINARY_MIME.has(mime)) return acceptedMime.has(mime);
  return (modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID ? SEED_AUDIO_EXT : SAM_AUDIO_EXT).test(file.name);
};

const prepareAudioFile = async (
  file: File,
  mediaType: Extract<CanvasMediaType, 'audio' | 'video'>,
  modelId: StemSeparationModelId,
  signal: AbortSignal,
  onProgress?: (progress: number) => void,
): Promise<File> => {
  const realFile = await ensureRealSnapshotFile(file);
  signal.throwIfAborted();
  if (mediaType === 'audio' && isNativeFormatSupported(realFile, modelId)) return realFile;
  return exportMediaClip({ source: realFile, output: 'audio', signal, onProgress });
};

const buildRequestInput = (
  audioUrl: string,
  settings: StemSeparationSettings,
  prompt: string,
): Record<string, unknown> => {
  if (settings.modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID) {
    return {
      audio_url: audioUrl,
      ...(prompt ? { prompt } : {}),
      output_format: settings.outputFormat,
      ...(settings.sampleRate !== 'auto' ? { sample_rate: Number(settings.sampleRate) } : {}),
    };
  }
  return {
    audio_url: audioUrl,
    prompt,
    output_format: settings.outputFormat,
    acceleration: settings.acceleration,
    reranking_candidates: settings.rerankingCandidates,
    predict_spans: settings.predictSpans,
  };
};

const readUrl = (file: FalAudioFile | undefined): string | undefined => (
  typeof file?.url === 'string' && file.url.trim().length > 0 ? file.url.trim() : undefined
);

const readContentType = (file: FalAudioFile | undefined): string | undefined => {
  if (typeof file?.content_type !== 'string') return undefined;
  const trimmed = file.content_type.trim();
  if (!trimmed) return undefined;
  const base = trimmed.split(';')[0].trim().toLowerCase();
  return GENERIC_BINARY_MIME.has(base) ? undefined : trimmed;
};

const parseSeedAudioStems = (data: SeedAudioResponse): RawStem[] => {
  if (!Array.isArray(data.stems)) return [];
  const raw = data.stems.flatMap((entry, index): RawStem[] => {
    const stem = entry as SeedAudioStemEntry;
    const url = readUrl(stem?.audio);
    if (!url) return [];
    const type = typeof stem.type === 'string' && stem.type.trim() ? stem.type.trim() : undefined;
    const description = typeof stem.description === 'string' && stem.description.trim() ? stem.description.trim() : undefined;
    return [{
      url,
      contentType: readContentType(stem.audio),
      label: formatStemLabel(type, description, index),
      type,
      description,
    }];
  });
  return disambiguateStemLabels(raw);
};

const parseSamAudioStems = (data: SamAudioResponse, prompt: string): RawStem[] => {
  const stems: RawStem[] = [];
  const targetUrl = readUrl(data.target);
  const residualUrl = readUrl(data.residual);
  const targetLabel = prompt.length > 0 && prompt.length <= 28 ? formatStemLabel(prompt, undefined, 0) : 'Target';
  if (targetUrl) {
    stems.push({
      url: targetUrl,
      contentType: readContentType(data.target),
      label: targetLabel,
      type: 'target',
      description: prompt,
    });
  }
  if (residualUrl) {
    stems.push({
      url: residualUrl,
      contentType: readContentType(data.residual),
      label: 'Residual',
      type: 'residual',
    });
  }
  return disambiguateStemLabels(stems);
};

export const separateAudioStemsWithFal = async (
  file: File,
  options: SeparateStemsFalOptions,
): Promise<SeparateStemsFalResult> => {
  const signals = [options.abortSignal, getWorkspaceSignal()].filter((signal): signal is AbortSignal => signal !== undefined);
  const abortSignal = signals.length > 0 ? AbortSignal.any(signals) : new AbortController().signal;
  abortSignal.throwIfAborted();

  const { settings, mediaType, durationSeconds } = options;
  const prompt = (options.prompt ?? settings.prompt).trim();
  const modelId = settings.modelId;
  const modelLabel = getStemSeparationModelLabel(modelId);

  if (modelId === SAM_AUDIO_SEPARATE_MODEL_ID && !prompt) {
    throw new Error('Describe the sound to isolate before running SAM Audio.');
  }
  if (
    modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
    && durationSeconds !== undefined
    && (durationSeconds < SEED_AUDIO_15_MIN_DURATION_SECONDS || durationSeconds > SEED_AUDIO_15_MAX_DURATION_SECONDS)
  ) {
    throw new Error(`Seed Audio 1.5 supports audio between ${SEED_AUDIO_15_MIN_DURATION_SECONDS} and ${SEED_AUDIO_15_MAX_DURATION_SECONDS} seconds.`);
  }

  ensureFalClientConfigured();
  const phaseOptions: FalPhaseOptions = {
    abortSignal,
    jobId: options.jobId,
    modelLabel,
    onPhaseUpdate: options.onPhaseUpdate,
  };
  const prepareMessage = mediaType === 'video' ? 'Extracting audio from video...' : 'Preparing audio...';
  emitFalPhase(phaseOptions, modelId, { phase: 'uploading', message: prepareMessage, progress: 5 });
  let lastExtractProgress = 5;
  const preparedFile = await prepareAudioFile(file, mediaType, modelId, abortSignal, ratio => {
    const nextProgress = Math.min(20, Math.max(5, Math.round(5 + ratio * 15)));
    if (nextProgress !== lastExtractProgress) {
      lastExtractProgress = nextProgress;
      emitFalPhase(phaseOptions, modelId, { phase: 'uploading', message: prepareMessage, progress: nextProgress });
    }
  });
  abortSignal.throwIfAborted();

  const audioUrl = await uploadBlobToFal(preparedFile, {
    abortSignal,
    jobId: options.jobId,
    label: 'stem separation audio',
    onPhaseUpdate: update => emitFalPhase(phaseOptions, modelId, { ...update, progress: 25 }),
    ...(modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID ? {
      maxBytes: SEED_AUDIO_15_MAX_BYTES,
      maxBytesError: 'Seed Audio 1.5 supports audio files up to 90 MB.',
    } : {}),
  });

  const input = buildRequestInput(audioUrl, settings, prompt);
  let latestRequestId: string | undefined;
  emitFalPhase(phaseOptions, modelId, { phase: 'submitting', message: 'Submitting to Fal...', progress: 38 });
  logFalEvent('outbound', modelId, 'Outbound request (fal.subscribe)', { input });

  let result: Awaited<ReturnType<typeof fal.subscribe>>;
  try {
    abortSignal.throwIfAborted();
    result = await fal.subscribe(modelId, {
      abortSignal,
      input: input as never,
      logs: true,
      onQueueUpdate: update => {
        if (abortSignal.aborted) return;
        const queueUpdate = update as unknown as FalQueueUpdate;
        const normalizedLogs = normalizeQueueLogs(queueUpdate.logs);
        const resolvedRequestId = resolveQueueRequestId(queueUpdate, latestRequestId);
        if (resolvedRequestId) latestRequestId = resolvedRequestId;
        const isInProgress = queueUpdate.status === 'IN_PROGRESS' || queueUpdate.status === 'COMPLETED';
        emitFalPhase(phaseOptions, modelId, {
          phase: isInProgress ? 'processing' : 'queued',
          message: isInProgress ? 'Separating audio stems...' : 'Waiting in Fal queue...',
          progress: isInProgress ? 60 : 45,
          requestId: resolvedRequestId,
        });
        logFalEvent('inbound', modelId, 'Queue update', {
          status: queueUpdate.status,
          position: queueUpdate.position,
          eta: queueUpdate.eta,
          requestId: resolvedRequestId,
          logs: normalizedLogs.map(log => log?.message ?? ''),
        });
        options.onQueueUpdate?.({
          ...queueUpdate,
          status: queueUpdate.status === 'COMPLETED' ? 'IN_PROGRESS' : queueUpdate.status,
          requestId: resolvedRequestId || '',
          logs: normalizedLogs,
        });
      },
    });
  } catch (error) {
    abortSignal.throwIfAborted();
    logFalEvent('error', modelId, 'Request failed', { error: error instanceof Error ? error.message : String(error) });
    throw new FalPhaseError(latestRequestId ? 'processing' : 'submitting', error, latestRequestId);
  }

  abortSignal.throwIfAborted();
  const resolvedRequestId = result?.requestId || latestRequestId;
  const data = (result?.data ?? {}) as SeedAudioResponse & SamAudioResponse;
  const parsedStems = modelId === SEED_AUDIO_15_STEM_SEPARATION_MODEL_ID
    ? parseSeedAudioStems(data)
    : parseSamAudioStems(data, prompt);

  logFalResult({
    endpointId: modelId,
    modelLabel,
    requestId: resolvedRequestId,
    data: result?.data,
    files: parsedStems.map(stem => ({ kind: 'audio', url: stem.url })),
  });

  if (parsedStems.length === 0) {
    throw new Error(`${modelLabel} did not return any audio stems.`);
  }

  const fallbackMime = FORMAT_MIME[settings.outputFormat];
  emitFalPhase(phaseOptions, modelId, {
    phase: 'downloading',
    message: parsedStems.length === 1 ? 'Downloading audio stem...' : 'Downloading audio stems...',
    progress: 75,
    requestId: resolvedRequestId,
  });
  let stems: SeparatedStemFile[];
  try {
    stems = await runFalDownloadStep(resolvedRequestId, async () => {
      const downloaded: SeparatedStemFile[] = [];
      for (const [index, stem] of parsedStems.entries()) {
        abortSignal.throwIfAborted();
        emitFalPhase(phaseOptions, modelId, {
          phase: 'downloading',
          message: parsedStems.length === 1
            ? 'Downloading audio stem...'
            : `Downloading stem ${index + 1} of ${parsedStems.length}...`,
          progress: Math.round(75 + (index / parsedStems.length) * 20),
          requestId: resolvedRequestId,
        });
        const blob = await fetchFalBlob(stem.url, abortSignal, {
          fallbackContentType: stem.contentType ?? fallbackMime,
          label: 'audio stem',
        });
        const mimeType = blob.type || stem.contentType || fallbackMime;
        const extension: StemOutputFormat = mimeType.includes('wav') ? 'wav' : mimeType.includes('mpeg') || mimeType.includes('mp3') ? 'mp3' : settings.outputFormat;
        const fileName = buildStemFileName(file.name, stem.label, extension);
        downloaded.push({
          file: new File([blob], fileName, { type: mimeType }),
          label: stem.label,
          type: stem.type,
          description: stem.description,
          url: stem.url,
        });
      }
      return downloaded;
    });
  } catch (error) {
    abortSignal.throwIfAborted();
    throw error;
  }

  return { modelId, modelLabel, requestId: resolvedRequestId, stems };
};
