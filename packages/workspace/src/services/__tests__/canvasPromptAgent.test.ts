import { describe, expect, it } from 'vitest';
import { checkCanvasPromptDraft, parseCanvasPromptProposal, type CanvasPromptSnapshot } from '../canvasPromptAgent';

const still = { id: 'selected-still', mediaType: 'image', prompt: '', roles: ['primary', 'selected'] } as const;
const image = { modelId: 'flux', modelLabel: 'FLUX', provider: 'fal', mode: 'image-edit', capabilities: [], promptHint: '' };
const video = { modelId: 'seedance', modelLabel: 'Seedance', provider: 'fal', mode: 'image-to-video', capabilities: [], promptHint: '' };
const snapshot = (): CanvasPromptSnapshot => ({
  documentVersion: 3,
  originalPrompt: 'An otter at dusk',
  context: {
    mode: 'image', prompt: 'An otter at dusk', targets: { image: { ...image }, video: { ...video } },
    media: [{ ...still, roles: [...still.roles] }], mediaCount: 2,
  },
});
const draft = { mode: 'video', text: 'A slow tracking shot of an otter at dusk' } as const;

describe('canvas prompt drafts', () => {
  it('requires the matching mode and accepts switching to a captured target', () => {
    const captured = snapshot();
    const current = snapshot();
    expect(checkCanvasPromptDraft(captured, current, draft)).toBe('mode');
    current.context.mode = 'video';
    expect(checkCanvasPromptDraft(captured, current, draft)).toBe('ready');
  });

  it.each([
    { changed: 'document', update: (current: CanvasPromptSnapshot) => { current.documentVersion += 1; } },
    { changed: 'prompt', update: (current: CanvasPromptSnapshot) => { current.originalPrompt = 'A new edit'; } },
    { changed: 'model', update: (current: CanvasPromptSnapshot) => { current.context.targets.video = { ...video, modelId: 'veo' }; } },
    { changed: 'model mode', update: (current: CanvasPromptSnapshot) => { current.context.targets.video = { ...video, mode: 'reference-to-video' }; } },
    { changed: 'reference', update: (current: CanvasPromptSnapshot) => { current.context.media[0].roles = ['reference']; } },
  ])('rejects a draft after a $changed change', ({ update }) => {
    const current = snapshot();
    current.context.mode = 'video';
    update(current);
    expect(checkCanvasPromptDraft(snapshot(), current, draft)).toBe('changed');
  });

  it('only accepts distinct nonempty image and video drafts', () => {
    expect(parseCanvasPromptProposal({ kind: 'prompt', drafts: [draft, { mode: 'image', text: '  An otter on the shore  ' }] })).toEqual({
      kind: 'prompt', drafts: [draft, { mode: 'image', text: 'An otter on the shore' }],
    });
    expect(parseCanvasPromptProposal({ kind: 'prompt', drafts: [draft, draft] })).toBeNull();
    expect(parseCanvasPromptProposal({ kind: 'prompt', drafts: [{ mode: 'image', text: ' ' }] })).toBeNull();
  });
});
