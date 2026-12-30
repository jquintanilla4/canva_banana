import { describe, expect, it } from 'vitest';
import type { AppState } from '../../../hooks/useCanvasHistory';
import type { CanvasImage, CanvasMediaType } from '../../../types';
import { deriveGraphView } from '../deriveGraph';
import { placeToolResult, findReplaceableResult, type ToolPlacement } from '../toolResults';
import type { NodeGraphState } from '../types';
import { generateNode, graphOf, item, media, producing, toolNode, wire } from './fixtures';

const photo = item('photo', { addedAt: 1 });
const other = item('other', { addedAt: 2 });
const made = (id: string, { width = 200, height = 50, mediaType = 'image' }: { width?: number; height?: number; mediaType?: CanvasMediaType } = {}): CanvasImage => ({
  ...item(id, { mediaType, metadata: { source: 'derived', revision: `rev-${id}` } }), width, height, naturalWidth: width, naturalHeight: height,
});
const stateOf = (images: CanvasImage[], overrides: Partial<NodeGraphState> = {}): AppState => ({
  images, paths: [], notes: [], nodeGraph: graphOf({ nodes: [toolNode('crop', 'crop'), generateNode('still')], edges: [wire('w', { nodeId: 'media:photo' }, 'crop', 'source')], ...overrides }),
});
const place = (state: AppState, result: CanvasImage, change: Partial<ToolPlacement> = {}) => {
  const placed = placeToolResult(state, { nodeId: 'crop', sourceId: 'photo', result, runId: `run-${result.id}`, signature: 's', at: 5, ...change });
  if (!placed) throw new Error('Nothing was placed');
  return placed;
};
const centreOf = ({ x, y, width, height }: CanvasImage) => [x + width / 2, y + height / 2];
const boundsTouch = (first: CanvasImage, second: CanvasImage) => (
  first.x < second.x + second.width && second.x < first.x + first.width && first.y < second.y + second.height && second.y < first.y + first.height
);

describe('placing the result of a free tool', () => {
  it('adds the first result beside its source and records it', () => {
    const state = stateOf([photo, other]);
    const { state: next, itemId, outcome } = place(state, made('a'));
    expect([itemId, outcome]).toEqual(['a', 'added']);
    expect(next.images.map(({ id }) => id)).toEqual(['photo', 'other', 'a']);
    const added = next.images[2];
    expect(added.x).toBeGreaterThanOrEqual(photo.x + photo.width);
    expect([photo, other].some(existing => boundsTouch(existing, added))).toBe(false);
    expect(next.nodeGraph.runs.crop).toEqual([{ runId: 'run-a', itemIds: ['a'], signature: 's', at: 5, resultRevision: 'rev-a' }]);
    expect(producing(deriveGraphView(next.images, next.nodeGraph), 'crop').pickedItemId).toBe('a');
    expect(state.images).toHaveLength(2);
  });

  it('puts the result after the last item when the source is gone', () => {
    const { state } = place(stateOf([other]), made('a'));
    expect(state.images[1].x).toBeGreaterThanOrEqual(other.x + other.width);
  });

  it('replaces an unedited result and keeps its id, layer, centre, angle, scale, favourite and age', () => {
    const first = place(stateOf([photo, other]), made('a')).state;
    const moved = { ...first.images[2], x: 900, y: 300, width: 400, height: 25, rotation: 0.5, isFavorite: true, addedAt: 77 };
    const before = { ...first, images: [photo, moved, other] };
    const { state, itemId, outcome } = place(before, made('b', { width: 60, height: 80 }));
    expect([itemId, outcome]).toEqual(['a', 'replaced']);
    expect(state.images.map(({ id }) => id)).toEqual(['photo', 'a', 'other']);
    const replaced = state.images[1];
    expect(replaced).toMatchObject({ width: 120, height: 40, naturalWidth: 60, naturalHeight: 80, rotation: 0.5, isFavorite: true, addedAt: 77, metadata: { source: 'derived', revision: 'rev-b' } });
    expect(centreOf(replaced)).toEqual(centreOf(moved));
    expect(state.nodeGraph.runs.crop).toEqual([{ runId: 'run-b', itemIds: ['a'], signature: 's', at: 5, resultRevision: 'rev-b' }]);
    expect(before.images[1]).toBe(moved);
  });

  it('gives a result of another type a new id in the same layer', () => {
    const before = stateOf([photo, made('cut', { mediaType: 'video' }), other], {
      nodes: [toolNode('crop', 'trim')], runs: { crop: [{ runId: 'r', itemIds: ['cut'], signature: 's', at: 1, resultRevision: 'rev-cut' }] },
    });
    const { state, itemId, outcome } = place(before, made('sound', { mediaType: 'audio' }));
    expect([itemId, outcome]).toEqual(['sound', 'replaced']);
    expect(state.images.map(({ id }) => id)).toEqual(['photo', 'sound', 'other']);
    expect(state.nodeGraph.runs.crop[0].itemIds).toEqual(['sound']);
  });

  it('never replaces a result that was edited by hand: it stays as a plain item and the new one is added', () => {
    const first = place(stateOf([photo]), made('a')).state;
    const edited = { ...first.images[1], metadata: { source: 'derived' as const, revision: 'by-hand' } };
    const before = { ...first, images: [photo, edited] };
    expect(findReplaceableResult(before, 'crop')).toBeUndefined();
    const { state, itemId, outcome } = place(before, made('b'));
    expect([itemId, outcome]).toEqual(['b', 'kept_edited']);
    expect(state.images[1]).toBe(edited);
    expect(boundsTouch(state.images[2], edited)).toBe(false);
    expect(state.nodeGraph.runs.crop).toHaveLength(1);
    const view = deriveGraphView(state.images, state.nodeGraph);
    expect(producing(view, 'crop').results.map(({ itemIds }) => itemIds)).toEqual([['b']]);
    expect(media(view, 'media:a').itemId).toBe('a');
  });

  it('adds a result again after the last one was deleted', () => {
    const first = place(stateOf([photo]), made('a')).state;
    const { state, outcome } = place({ ...first, images: [photo] }, made('b'));
    expect(outcome).toBe('added');
    expect(state.images.map(({ id }) => id)).toEqual(['photo', 'b']);
  });

  it('places nothing for a node that is gone or is no free tool', () => {
    const placement = { sourceId: 'photo', result: made('a'), runId: 'r', signature: 's', at: 1 };
    expect(placeToolResult(stateOf([photo]), { ...placement, nodeId: 'gone' })).toBeNull();
    expect(placeToolResult(stateOf([photo]), { ...placement, nodeId: 'still' })).toBeNull();
  });
});
