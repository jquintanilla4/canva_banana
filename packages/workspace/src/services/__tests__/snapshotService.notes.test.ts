import { describe, expect, it } from 'vitest';
import { restoreSnapshotFromFile } from '../snapshotService';

const restoreNotes = async (notes: unknown[]) => {
  const json = JSON.stringify({ version: 1, state: { images: [], notes, paths: [], meta: {} } });
  const file = new File([json], 'notes.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => json });
  return (await restoreSnapshotFromFile(file, { brushSize: 10, eraserSize: 10, brushColor: '#000000' })).notes;
};

describe('notes in a saved project', () => {
  it('keep their pin or their node, and drop a damaged place', async () => {
    const pin = { id: 'pin', text: 'On the canvas', label: 1, anchor: { x: 4, y: 5 } };
    const node = { id: 'node', text: 'On a node', label: 2, nodeId: 'story' };
    expect(await restoreNotes([
      pin, node, { ...node, id: 'no-label', label: 0 }, { ...node, id: 'bad-node', nodeId: 7 }, { ...pin, id: 'both', nodeId: 'story' },
    ])).toEqual([
      pin, node, { id: 'no-label', text: 'On a node' }, { id: 'bad-node', text: 'On a node' }, { ...pin, id: 'both' },
    ]);
  });
});
