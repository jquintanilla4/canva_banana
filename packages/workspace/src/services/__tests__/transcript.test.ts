import { describe, expect, it } from 'vitest';
import { findActiveSegment, inferTranscriptLanguage, MAX_TRANSCRIPT_SEGMENTS, normalizeTranscript } from '../transcript';
import { normalizeSnapshotImageMetadata } from '../snapshotService';

const transcript = {
  text: ' Hello there. Nice to meet you. ',
  language: 'en',
  segments: [{ start: 0, end: 1.5, text: 'Hello there.' }, { start: 1.5, end: 3, text: ' Nice to meet you. ' }],
  modelId: 'fal-ai/wizper',
  createdAt: 1700000000000,
};

describe('transcripts', () => {
  it('keeps a valid transcript and trims its text', () => {
    expect(normalizeTranscript(transcript)).toEqual({ ...transcript, text: 'Hello there. Nice to meet you.', segments: [transcript.segments[0], { start: 1.5, end: 3, text: 'Nice to meet you.' }] });
  });

  it('rejects malformed transcripts and drops broken segments', () => {
    expect(normalizeTranscript(null)).toBeUndefined();
    expect(normalizeTranscript({ ...transcript, segments: 'nope' })).toBeUndefined();
    expect(normalizeTranscript({ ...transcript, modelId: 3 })).toBeUndefined();
    const cleaned = normalizeTranscript({ ...transcript, language: 'not-a-language-code', segments: [{ start: 2, end: 1, text: 'x' }, { start: -1, end: 1, text: 'x' }, { start: 0, end: 1, text: '  ' }, { start: 0, end: 1, text: 'ok' }] });
    expect(cleaned?.segments).toEqual([{ start: 0, end: 1, text: 'ok' }]);
    expect(cleaned?.language).toBeUndefined();
    const many = Array.from({ length: MAX_TRANSCRIPT_SEGMENTS + 5 }, (_, index) => ({ start: index, end: index + 1, text: 'a' }));
    expect(normalizeTranscript({ ...transcript, segments: many })?.segments).toHaveLength(MAX_TRANSCRIPT_SEGMENTS);
  });

  it('survives a snapshot round trip through metadata normalization', () => {
    expect(normalizeSnapshotImageMetadata({ source: 'generated', transcript })?.transcript?.segments).toHaveLength(2);
    expect(normalizeSnapshotImageMetadata({ source: 'generated', transcript: { text: 'x' } as never })?.transcript).toBeUndefined();
  });

  it('finds the caption line playing at a given time', () => {
    const normalized = normalizeTranscript(transcript);
    expect(findActiveSegment(normalized, 0.4)?.text).toBe('Hello there.');
    expect(findActiveSegment(normalized, 1.5)?.text).toBe('Nice to meet you.');
    expect(findActiveSegment(normalized, 9)).toBeNull();
    expect(findActiveSegment(undefined, 1)).toBeNull();
  });

  it('guesses Chinese, Japanese, or Korean from the prompt script and nothing otherwise', () => {
    expect(inferTranscriptLanguage('她说：你好，世界')).toBe('zh');
    expect(inferTranscriptLanguage('彼女は「こんにちは」と言う')).toBe('ja');
    expect(inferTranscriptLanguage('그녀가 "안녕하세요"라고 말한다')).toBe('ko');
    expect(inferTranscriptLanguage('A woman waves hello')).toBeNull();
    expect(inferTranscriptLanguage(undefined)).toBeNull();
  });
});
