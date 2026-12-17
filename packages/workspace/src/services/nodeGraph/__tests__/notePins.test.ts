import { describe, expect, it } from 'vitest';
import type { CanvasImage, CanvasNote, Point } from '../../../types';
import { deriveGraphView } from '../deriveGraph';
import { buildFlowIds } from '../flowIds';
import { findNoteNodeId, findPinnedItemId, getNotePlace, getPinPlace, groupNodeNotes, groupNotePins, keepPinnedSlotNotes, pinSlotNotes } from '../notePins';
import type { NodeGraphState } from '../types';
import { generateNode, graphOf, item } from './fixtures';

const at = (id: string, x: number, y: number, overrides: Partial<CanvasImage> = {}): CanvasImage => ({ ...item(id), x, y, ...overrides });
const note = (id: string, anchor?: Point, label?: number): CanvasNote => ({ id, text: '', ...(anchor ? { anchor, label } : {}) });

describe('notes pinned to items', () => {
  const images = [at('a', 0, 0), at('b', 200, 0)];

  it('belong to the item under the pin', () => {
    expect(groupNotePins([note('1', { x: 10, y: 10 }, 1), note('2', { x: 250, y: 50 }, 2), note('3', { x: 20, y: 90 }, 3)], images)).toEqual({
      a: [{ id: '1', label: 1 }, { id: '3', label: 3 }], b: [{ id: '2', label: 2 }],
    });
  });

  it('are left out without a pin or beside every item', () => {
    expect(groupNotePins([note('1'), note('2', { x: 150, y: 50 }, 1)], images)).toEqual({});
  });

  it('go to the item on top, as on the canvas', () => {
    expect(findPinnedItemId({ x: 50, y: 50 }, [at('under', 0, 0), at('over', 20, 20)])).toBe('over');
  });

  it('follow an item that moved', () => {
    const notes = [note('1', { x: 210, y: 10 }, 1)];
    expect(Object.keys(groupNotePins(notes, images))).toEqual(['b']);
    expect(Object.keys(groupNotePins(notes, [at('a', 200, 0), at('b', 600, 0)]))).toEqual(['a']);
  });

  it('are placed where they land on the chosen item', () => {
    const covered = [at('a', 0, 0), at('cover', -10, -10, { width: 130, height: 40 })];
    const turned = at('turned', 400, 0, { rotation: 1 });
    expect(findPinnedItemId(getPinPlace(covered[0], covered), covered)).toBe('a');
    expect(findPinnedItemId(getPinPlace(turned, [turned]), [turned])).toBe('turned');
    expect(getPinPlace(images[0], images)).toMatchObject({ x: 50 });
  });
});

describe('notes on nodes', () => {
  const read = (images: CanvasImage[], overrides: Partial<NodeGraphState>) => ({ images, view: deriveGraphView(images, graphOf(overrides)) });
  const onNode = (id: string, nodeId: string, label = 1): CanvasNote => ({ id, text: '', label, nodeId });
  const empty = read([], { nodes: [{ id: 'story', kind: 'text', text: '' }, generateNode('shot')] });

  it('stay on the node itself while it shows no item', () => {
    expect(getNotePlace(empty, 'story')).toEqual({ nodeId: 'story' });
    expect(getNotePlace(empty, 'shot')).toEqual({ nodeId: 'shot' });
    expect(getNotePlace(empty, 'gone')).toBeNull();
  });

  it('are pinned to the item a node shows', () => {
    const images = [at('a', 0, 0)];
    const reading = read(images, {});
    expect(getNotePlace(reading, reading.view.nodes[0].id)).toEqual({ anchor: getPinPlace(images[0], images) });
  });

  it('are grouped by live node, and left out once the node is gone', () => {
    expect(groupNodeNotes([onNode('1', 'story'), onNode('2', 'gone', 2), onNode('3', 'story', 3), note('4')], buildFlowIds(empty.view))).toEqual({
      story: [{ id: '1', label: 1 }, { id: '3', label: 3 }],
    });
  });

  it('can be traced back to their node, pinned or not', () => {
    const reading = read([at('a', 0, 0)], { nodes: [{ id: 'story', kind: 'text', text: '' }] });
    expect(findNoteNodeId(reading, onNode('1', 'story'))).toBe('story');
    expect(findNoteNodeId(reading, note('2', { x: 10, y: 10 }, 2))).toBe(reading.view.nodeIdByItemId.get('a'));
    expect(findNoteNodeId(reading, onNode('3', 'gone'))).toBeNull();
    expect(findNoteNodeId(reading, note('4'))).toBeNull();
  });

  it('become pins when a file fills the empty node, also while the text is being written', () => {
    const photo = at('photo', 0, 0);
    const notes = [onNode('1', 'slot'), onNode('2', 'story', 2), note('3')];
    const pinned = pinSlotNotes(notes, 'slot', photo, [photo]);
    const { anchor } = pinned[0];
    expect(pinned).toEqual([{ id: '1', text: '', label: 1, anchor: getPinPlace(photo, [photo]) }, notes[1], notes[2]]);
    expect(pinSlotNotes(notes, 'other', photo, [photo])).toBe(notes);
    const typed = notes.map(entry => ({ ...entry, text: 'typed' }));
    expect(keepPinnedSlotNotes(typed, pinned)).toEqual([{ id: '1', text: 'typed', label: 1, anchor }, typed[1], typed[2]]);
  });

  it('get a place of their own when an item or its node has several', () => {
    const photo = at('photo', 0, 0);
    const filled = pinSlotNotes([onNode('1', 'slot'), onNode('2', 'slot', 2), onNode('3', 'slot', 3)], 'slot', photo, [photo]);
    expect(new Set(filled.map(({ anchor }) => JSON.stringify(anchor))).size).toBe(3);
    expect(filled.every(({ anchor }) => anchor && findPinnedItemId(anchor, [photo]) === 'photo')).toBe(true);
    const taken = filled.flatMap(({ anchor }) => anchor ?? []);
    expect(taken).not.toContainEqual(getPinPlace(photo, [photo], taken));
  });
});
