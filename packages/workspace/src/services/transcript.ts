import type { CanvasTranscript, CanvasTranscriptSegment } from '../types';

export const MAX_TRANSCRIPT_SEGMENTS = 2000;
export const MAX_TRANSCRIPT_TEXT_CHARS = 100_000;
const MAX_SEGMENT_TEXT_CHARS = 2000;
const MAX_LANGUAGE_CHARS = 8;

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

const normalizeSegment = (raw: unknown): CanvasTranscriptSegment | null => {
  if (!isRecord(raw) || !isTime(raw.start) || !isTime(raw.end) || typeof raw.text !== 'string') return null;
  const text = raw.text.trim().slice(0, MAX_SEGMENT_TEXT_CHARS);
  if (!text || raw.end < raw.start) return null;
  return { start: raw.start, end: raw.end, text };
};

export const normalizeTranscript = (raw: unknown): CanvasTranscript | undefined => {
  if (!isRecord(raw) || typeof raw.text !== 'string' || typeof raw.modelId !== 'string' || !Array.isArray(raw.segments)) return undefined;
  const segments = raw.segments.slice(0, MAX_TRANSCRIPT_SEGMENTS).map(normalizeSegment).filter((segment): segment is CanvasTranscriptSegment => segment !== null);
  const language = typeof raw.language === 'string' && raw.language.length <= MAX_LANGUAGE_CHARS ? raw.language : undefined;
  return {
    text: raw.text.trim().slice(0, MAX_TRANSCRIPT_TEXT_CHARS),
    ...(language ? { language } : {}),
    segments,
    modelId: raw.modelId,
    createdAt: isTime(raw.createdAt) ? raw.createdAt : 0,
  };
};

export const findActiveSegment = (transcript: CanvasTranscript | undefined, seconds: number): CanvasTranscriptSegment | null => {
  if (!transcript || !Number.isFinite(seconds)) return null;
  return transcript.segments.find(segment => seconds >= segment.start && seconds < segment.end) ?? null;
};

export type TranscriptLanguage = 'zh' | 'ja' | 'ko';

export const inferTranscriptLanguage = (text: string | undefined): TranscriptLanguage | null => {
  if (!text) return null;
  if (/[가-힯ᄀ-ᇿ]/u.test(text)) return 'ko';
  if (/[぀-ヿ]/u.test(text)) return 'ja';
  if (/[一-鿿]/u.test(text)) return 'zh';
  return null;
};

export const TRANSCRIPT_LANGUAGE_PATTERN = /^[a-z]{2,3}$/;

export const resolveTranscriptLanguage = (explicit: string | null | undefined, prompt: string | undefined): string | null => {
  const chosen = explicit?.trim().toLowerCase();
  if (chosen && TRANSCRIPT_LANGUAGE_PATTERN.test(chosen)) return chosen;
  return inferTranscriptLanguage(prompt);
};
