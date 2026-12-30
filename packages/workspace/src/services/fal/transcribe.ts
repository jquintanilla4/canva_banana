import { fal } from '@fal-ai/client';
import type { CanvasTranscript, CanvasTranscriptSegment } from '../../types';
import { getWorkspaceSignal } from '../workspaceSession';
import { ensureRealSnapshotFile } from '../snapshotService';
import { normalizeTranscript } from '../transcript';
import { ensureFalClientConfigured } from './client';
import { FalPhaseError } from './errors';
import { logFalEvent, logFalResult } from './logging';
import { uploadBlobToFal } from './media';

export const WIZPER_MODEL_ID = 'fal-ai/wizper';
export const WIZPER_PRICE_PER_COMPUTE_SECOND_USD = 0.00111;
const FALLBACK_LAST_SEGMENT_SECONDS = 5;

type WizperChunk = { timestamp?: unknown; text?: unknown };
type WizperOutput = { text?: unknown; chunks?: unknown; languages?: unknown };

const toSeconds = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

export const mapWizperChunks = (chunks: unknown, durationSeconds?: number): CanvasTranscriptSegment[] => {
  if (!Array.isArray(chunks)) return [];
  const timed = chunks.flatMap((chunk: WizperChunk) => {
    const [rawStart, rawEnd] = Array.isArray(chunk?.timestamp) ? chunk.timestamp : [];
    const start = toSeconds(rawStart);
    const text = typeof chunk?.text === 'string' ? chunk.text.trim() : '';
    return start === null || !text ? [] : [{ start, end: toSeconds(rawEnd), text }];
  });
  return timed.map((segment, index) => {
    const fallbackEnd = timed[index + 1]?.start
      ?? (durationSeconds !== undefined && durationSeconds > segment.start ? durationSeconds : segment.start + FALLBACK_LAST_SEGMENT_SECONDS);
    const end = segment.end !== null && segment.end > segment.start ? segment.end : fallbackEnd;
    return { start: segment.start, end, text: segment.text };
  });
};

export type TranscribeOptions = {
  language: string | null;
  durationSeconds?: number;
  abortSignal?: AbortSignal;
};

export const transcribeMediaWithFal = async (file: File, options: TranscribeOptions): Promise<CanvasTranscript> => {
  const signals = [options.abortSignal, getWorkspaceSignal()].filter(signal => signal !== undefined);
  const abortSignal = signals.length > 0 ? AbortSignal.any(signals) : undefined;
  abortSignal?.throwIfAborted();
  ensureFalClientConfigured();
  const realFile = await ensureRealSnapshotFile(file);
  const audioUrl = await uploadBlobToFal(realFile, { abortSignal, label: 'transcription media' });
  const input = { audio_url: audioUrl, task: 'transcribe', language: options.language, chunk_level: 'segment' };
  logFalEvent('outbound', WIZPER_MODEL_ID, 'Outbound request (fal.subscribe)', { input });

  let result: Awaited<ReturnType<typeof fal.subscribe>>;
  try {
    abortSignal?.throwIfAborted();
    result = await fal.subscribe(WIZPER_MODEL_ID, { ...(abortSignal ? { abortSignal } : {}), input: input as never, logs: true });
  } catch (error) {
    abortSignal?.throwIfAborted();
    logFalEvent('error', WIZPER_MODEL_ID, 'Request failed', { error: error instanceof Error ? error.message : String(error) });
    throw new FalPhaseError('submitting', error);
  }

  const data = (result?.data ?? {}) as WizperOutput;
  logFalResult({ endpointId: WIZPER_MODEL_ID, modelLabel: 'Wizper', requestId: result?.requestId, data: result?.data, files: [] });
  const detected = Array.isArray(data.languages) && typeof data.languages[0] === 'string' ? data.languages[0] : undefined;
  const transcript = normalizeTranscript({
    text: typeof data.text === 'string' ? data.text : '',
    language: detected ?? options.language ?? undefined,
    segments: mapWizperChunks(data.chunks, options.durationSeconds),
    modelId: WIZPER_MODEL_ID,
    createdAt: Date.now(),
  });
  if (!transcript) throw new Error('Wizper did not return a transcript.');
  return transcript;
};
