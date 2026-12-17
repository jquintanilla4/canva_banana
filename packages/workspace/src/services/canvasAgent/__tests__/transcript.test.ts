import { describe, expect, it } from 'vitest';
import {
  TRANSCRIPT_LIMITS,
  capTranscriptEntries,
  entriesFromLegacyMessages,
  entriesToLegacyMessages,
  entriesToReplayTurns,
  normalizeTranscriptEntries,
} from '../transcript';
import { CANVAS_EDIT_ACTIONS } from '../transcriptTypes';
import type { ChatTranscriptEntry } from '../transcriptTypes';

const sequentialIds = () => {
  let next = 0;
  return () => `id-${(next += 1)}`;
};

const sample: ChatTranscriptEntry[] = [
  { kind: 'user', id: 'u1', text: 'Make a night version' },
  { kind: 'assistant', id: 'a1', text: 'Looking at the canvas.', turnId: 't1' },
  { kind: 'tool', id: 'call-1', turnId: 't1', name: 'inspect_canvas', args: '{}', status: 'done', result: '{"items":1}' },
  {
    kind: 'approval', id: 'ap1', toolCallId: 'call-2', requestId: 'r1', status: 'approved',
    summary: { tool: 'edit_image', toolClass: 'paid', modelLabel: 'FLUX', mode: 'image', prompt: 'night', inputIds: ['img-1'], outputCount: 1, details: [{ key: 'agent.setting.aspectRatio', value: '16:9' }] },
  },
  {
    kind: 'tool', id: 'call-2', turnId: 't1', name: 'edit_image', args: '{"sourceId":"img-1"}', status: 'done', result: '{"mediaIds":["img-2"]}',
    card: { kind: 'media', mediaIds: ['img-2'], mediaType: 'image', modelLabel: 'FLUX' },
  },
  { kind: 'assistant', id: 'a2', text: 'Done. The night version is beside the original.', turnId: 't2' },
  { kind: 'notice', id: 'n1', tone: 'info', text: 'Stopped.' },
];

describe('canvas agent transcript', () => {
  it('round trips valid entries unchanged', () => {
    expect(normalizeTranscriptEntries(JSON.parse(JSON.stringify(sample)))).toEqual(sample);
  });

  it('remembers how many results of a run were replaced', () => {
    const card = { kind: 'media', mediaIds: ['a', 'b'], mediaType: 'image', modelLabel: '', replacedCount: 1 };
    const entries = [{ kind: 'tool', id: 'c', turnId: 't', name: 'run_node', args: '{}', status: 'done', result: '{}', card }];
    expect(normalizeTranscriptEntries(entries)).toEqual(entries);
    expect(normalizeTranscriptEntries([{ ...entries[0], card: { ...card, replacedCount: 'all' } }])).toEqual([{ ...entries[0], card: { kind: 'media', mediaIds: ['a', 'b'], mediaType: 'image', modelLabel: '' } }]);
  });

  it('returns null for missing entries so legacy messages are used', () => {
    expect(normalizeTranscriptEntries(undefined)).toBeNull();
    expect(normalizeTranscriptEntries({})).toBeNull();
  });

  it('marks interrupted work after a reload', () => {
    const entries = normalizeTranscriptEntries([
      { kind: 'tool', id: 'c', turnId: 't', name: 'generate_image', args: '{}', status: 'running' },
      { kind: 'approval', id: 'a', toolCallId: 'c', requestId: 'r', status: 'pending', summary: { tool: 'generate_image', toolClass: 'paid', inputIds: [], details: [] } },
    ]);
    expect(entries?.map(entry => 'status' in entry ? entry.status : null)).toEqual(['interrupted', 'expired']);
  });

  it('keeps what a replace question said about copies and running nodes', () => {
    const entries = [{ source: 'backup', safetyCopy: true, nodesRunning: true }, { source: 'backup', originalCopy: true }, { source: 'file' }, { source: 'empty', fileName: 'scene.bcsnap' }].map((replaceCanvas, index) => ({
      kind: 'approval', id: `a${index}`, toolCallId: `c${index}`, requestId: `r${index}`, status: 'denied',
      summary: { tool: 'replace_canvas', toolClass: 'destructive', inputIds: [], details: [], replaceCanvas },
    }));
    expect(normalizeTranscriptEntries(entries)).toEqual(entries);
  });

  it('drops malformed entries and clamps sizes', () => {
    const entries = normalizeTranscriptEntries([
      { kind: 'mystery', id: 'x' },
      { kind: 'user', text: 'no id' },
      { kind: 'tool', id: 't', turnId: 'turn', name: 'x', args: '{}', status: 'exploded' },
      { kind: 'user', id: 'u', text: 'a'.repeat(TRANSCRIPT_LIMITS.textChars + 50) },
      { kind: 'tool', id: 'c', turnId: 'turn', name: 'list_items', args: 'b'.repeat(9_000), status: 'done', result: 'c'.repeat(9_000), card: { kind: 'media', mediaIds: Array.from({ length: 40 }, (_, index) => `m${index}`), mediaType: 'image', modelLabel: 'M' } },
      { kind: 'tool', id: 'd', turnId: 'turn', name: 'list_items', args: '{}', status: 'done', card: { kind: 'unknown' } },
    ]) ?? [];
    expect(entries.map(entry => entry.id)).toEqual(['u', 'c', 'd']);
    expect((entries[0] as { text: string }).text).toHaveLength(TRANSCRIPT_LIMITS.textChars);
    const tool = entries[1] as Extract<ChatTranscriptEntry, { kind: 'tool' }>;
    expect(tool.args).toHaveLength(TRANSCRIPT_LIMITS.argsChars);
    expect(tool.result).toHaveLength(TRANSCRIPT_LIMITS.resultChars);
    expect(tool.card?.kind === 'media' && tool.card.mediaIds).toHaveLength(TRANSCRIPT_LIMITS.mediaIds);
    expect('card' in entries[2]).toBe(false);
  });

  it('keeps every canvas edit action on reload and drops unknown ones', () => {
    const entries = CANVAS_EDIT_ACTIONS.map((action, index) => ({ kind: 'tool', id: `t${index}`, turnId: 'turn', name: 'edit_items', args: '{}', status: 'done', card: { kind: 'canvasEdit', action, itemCount: 2, editId: `edit-${index}` } }));
    const restored = normalizeTranscriptEntries([...entries, { ...entries[0], id: 'bad', card: { kind: 'canvasEdit', action: 'explode', itemCount: 1 } }]) ?? [];
    expect(restored.slice(0, entries.length)).toEqual(entries);
    expect('card' in restored[entries.length]).toBe(false);
  });

  it('keeps the previous prompt on prompt cards', () => {
    const card = { kind: 'promptDraft', mode: 'video', text: 'new prompt', previous: 'old prompt' };
    const entries = normalizeTranscriptEntries([{ kind: 'tool', id: 't', turnId: 'turn', name: 'set_prompt', args: '{}', status: 'done', card }]) ?? [];

    expect(entries[0]).toMatchObject({ card });
  });

  it('keeps only the newest entries', () => {
    const many = Array.from({ length: TRANSCRIPT_LIMITS.entries + 10 }, (_, index) => ({ kind: 'user', id: `u${index}`, text: `${index}` }));
    const entries = normalizeTranscriptEntries(many) ?? [];
    expect(entries).toHaveLength(TRANSCRIPT_LIMITS.entries);
    expect(entries[0].id).toBe('u10');
  });

  it('caps entries so the transcript starts with a user turn', () => {
    const entries: ChatTranscriptEntry[] = [
      { kind: 'assistant', id: 'a0', text: 'old' },
      ...Array.from({ length: TRANSCRIPT_LIMITS.entries }, (_, index): ChatTranscriptEntry => index % 2
        ? { kind: 'assistant', id: `a${index}`, text: 'reply' }
        : { kind: 'user', id: `u${index}`, text: 'ask' }),
    ];
    const capped = capTranscriptEntries(entries);
    expect(capped[0].kind).toBe('user');
    expect(capped.length).toBeLessThanOrEqual(TRANSCRIPT_LIMITS.entries);
  });

  it('converts legacy messages into entries and back', () => {
    const legacy = [{ role: 'user' as const, content: 'hi' }, { role: 'assistant' as const, content: 'hello' }];
    const entries = entriesFromLegacyMessages(legacy, sequentialIds());
    expect(entries).toEqual([{ kind: 'user', id: 'id-1', text: 'hi' }, { kind: 'assistant', id: 'id-2', text: 'hello' }]);
    expect(entriesToLegacyMessages(entries)).toEqual(legacy);
  });

  it('writes only user and assistant text for older builds', () => {
    expect(entriesToLegacyMessages(sample)).toEqual([
      { role: 'user', content: 'Make a night version' },
      { role: 'assistant', content: 'Looking at the canvas.' },
      { role: 'assistant', content: 'Done. The night version is beside the original.' },
    ]);
  });

  it('replays tool steps as assistant text so no tool call is left unpaired', () => {
    const turns = entriesToReplayTurns([
      ...sample,
      { kind: 'user', id: 'u2', text: 'Now animate it' },
      { kind: 'tool', id: 'call-3', turnId: 't3', name: 'generate_video', args: '{}', status: 'interrupted' },
    ]);
    expect(turns.map(turn => turn.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(turns[1].content).toContain('[inspect_canvas {}] -> {"items":1}');
    expect(turns[1].content).toContain('[edit_image {"sourceId":"img-1"}]');
    expect(turns[1].content).not.toContain('Stopped.');
    expect(turns[3].content).toBe('[generate_video {}] -> interrupted');
  });
});
