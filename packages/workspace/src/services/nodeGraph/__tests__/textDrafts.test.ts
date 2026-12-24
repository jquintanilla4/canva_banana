import { describe, expect, it } from 'vitest';
import { normalizeNodeGraph } from '../guards';
import { addDraft, applyAiTextChanges, createAiTextNode, getPickedDraft, getPickedDraftInfo, MAX_DRAFT_CHARS, MAX_DRAFTS, trimToLimit } from '../textDrafts';
import type { AiTextNode } from '../types';
import { graphOf } from './fixtures';

const write = (node: AiTextNode, ...texts: string[]) => texts.reduce((current, text) => addDraft(current, text, { signature: `s-${text}` }), node);

describe('drafts', () => {
  it('picks the newest draft and lets an older one be picked', () => {
    const node = write(createAiTextNode('a'), 'one', 'two');
    expect(getPickedDraft(node)).toBe('two');
    const older = applyAiTextChanges(node, { pickedDraft: 0 });
    expect([getPickedDraft(older), getPickedDraftInfo(older).signature]).toEqual(['one', 's-one']);
    expect(applyAiTextChanges(node, { pickedDraft: 7 }).pickedDraft).toBe(1);
  });

  it('keeps the written draft when it is edited, and does not pile up copies while typing', () => {
    const node = write(createAiTextNode('a'), 'one');
    const typing = applyAiTextChanges(node, { draft: 'one m' });
    const typed = applyAiTextChanges(typing, { draft: 'one more' });
    expect(typed.drafts).toEqual(['one', 'one more']);
    expect(getPickedDraftInfo(typed)).toEqual({ signature: 's-one', isEdited: true });
  });

  it('keeps at most ten drafts and never drops the picked one', () => {
    const texts = Array.from({ length: MAX_DRAFTS + 3 }, (_, index) => `draft ${index}`);
    const node = write(createAiTextNode('a'), ...texts);
    expect(node.drafts).toHaveLength(MAX_DRAFTS);
    expect(getPickedDraft(node)).toBe('draft 12');
    expect(node.draftInfo).toHaveLength(MAX_DRAFTS);
  });

  it('cuts text at its limit without splitting a character', () => {
    expect(trimToLimit('ab\u{1F98A}', 3)).toBe('ab');
    expect(trimToLimit('abc', 3)).toBe('abc');
  });

  it('survives a file and repairs a damaged one', () => {
    const node = applyAiTextChanges(write(createAiTextNode('a', { instruction: 'Write' }), 'one', 'two'), { draft: 'two, edited' });
    const graph = graphOf({ nodes: [node] });
    expect(normalizeNodeGraph(JSON.parse(JSON.stringify(graph))).nodes).toEqual([node]);
    const damaged = { ...node, drafts: ['ok', 7, 'x'.repeat(MAX_DRAFT_CHARS + 10)], pickedDraft: 99, draftInfo: 'no' };
    const [repaired] = normalizeNodeGraph({ ...graph, nodes: [damaged] }).nodes;
    expect(repaired.kind === 'aiText' && repaired.drafts.every(text => typeof text === 'string' && text.length <= MAX_DRAFT_CHARS)).toBe(true);
    expect(repaired.kind === 'aiText' && repaired.pickedDraft < repaired.drafts.length).toBe(true);
  });

  it('opens a node saved before drafts had details', () => {
    const old = { id: 'a', kind: 'aiText', instruction: 'Write', llmModelId: 'vendor/model', drafts: ['one'], pickedDraft: 0 };
    expect(normalizeNodeGraph({ ...graphOf(), nodes: [old] }).nodes).toEqual([old]);
  });
});
