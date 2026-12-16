import { describe, expect, it } from 'vitest';
import type { CanvasImage, GenerationInputs, Point } from '../../../types';
import { deriveGraphView, type GraphView } from '../deriveGraph';
import { materializeNode, tidy } from '../graphEdits';
import { spreadNodes } from '../layout';
import { EMPTY_NODE_GRAPH } from '../types';
import { generateNode, graphOf, imageRecipe, item, made, nodeOf, sequentialIds, videoRecipe } from './fixtures';

const at = (view: GraphView, itemId: string): Point => view.positions[nodeOf(view, itemId)];
const edit = (prompt: string, inputs: Partial<GenerationInputs>) => imageRecipe({ kind: 'image_edit', prompt, ...inputs });

const findOverlaps = ({ positions, sizes }: GraphView): string[] => {
  const boxes = Object.entries(positions).map(([id, { x, y }]) => ({ id, x, y, ...sizes[id] }));
  return boxes.flatMap((box, index) => boxes.slice(index + 1)
    .filter(other => box.x < other.x + other.width && other.x < box.x + box.width && box.y < other.y + other.height && other.y < box.y + box.height)
    .map(other => `${box.id} / ${other.id}`));
};

const tree = (prefix: string, addedAt?: number): CanvasImage[] => [
  item(`${prefix}-photo`, { addedAt }),
  made(`${prefix}-edit`, edit(`${prefix} edit`, { primaryImageId: `${prefix}-photo` }), { addedAt }),
  made(`${prefix}-clip`, videoRecipe({ primaryImageId: `${prefix}-edit`, referenceImageIds: [`${prefix}-photo`] }), { addedAt, mediaType: 'video' }),
];

describe('node layout', () => {
  it('places each node one column after its furthest input', () => {
    const view = deriveGraphView(tree('a', 1), EMPTY_NODE_GRAPH);
    expect([at(view, 'a-photo').x, at(view, 'a-edit').x, at(view, 'a-clip').x]).toEqual([0, 448, 896]);
  });

  it('orders a column by the rows of its inputs', () => {
    const view = deriveGraphView([
      item('top', { addedAt: 1 }), item('bottom', { addedAt: 2 }),
      made('from-bottom', edit('b', { primaryImageId: 'bottom' }), { addedAt: 3 }),
      made('from-top', edit('a', { primaryImageId: 'top' }), { addedAt: 4 }),
      made('joined', edit('c', { primaryImageId: 'top', referenceImageIds: ['bottom'] }), { addedAt: 5 }),
    ], EMPTY_NODE_GRAPH);
    const rows = ['from-top', 'joined', 'from-bottom'].map(id => at(view, id).y);
    expect(at(view, 'top').y).toBeLessThan(at(view, 'bottom').y);
    expect(rows).toEqual([...rows].sort((left, right) => left - right));
    expect(new Set(rows).size).toBe(3);
  });

  it('never overlaps nodes and separates components', () => {
    const view = deriveGraphView([...tree('a', 1), ...tree('b', 2), item('alone', { addedAt: 3 })], EMPTY_NODE_GRAPH);
    expect(findOverlaps(view)).toEqual([]);
    expect(at(view, 'b-photo').x).toBeGreaterThanOrEqual(at(view, 'a-clip').x + view.sizes[nodeOf(view, 'a-clip')].width);
    const firstRowBottom = Math.max(...['a-photo', 'a-edit', 'a-clip', 'b-photo', 'b-edit', 'b-clip'].map(id => at(view, id).y + view.sizes[nodeOf(view, id)].height));
    expect(at(view, 'alone')).toEqual({ x: 0, y: firstRowBottom + 96 });
  });

  it('keeps loose items within six columns', () => {
    const view = deriveGraphView(Array.from({ length: 13 }, (_, index) => item(`i${index}`, { addedAt: index + 1 })), EMPTY_NODE_GRAPH);
    const points = Object.values(view.positions);
    expect(Math.max(...points.map(({ x }) => x))).toBe(5 * 448);
    expect([...new Set(points.map(({ y }) => y))].sort((left, right) => left - right)).toEqual([0, 1, 2].map(row => row * (view.sizes[nodeOf(view, 'i0')].height + 96)));
    expect(new Set(points.map(({ x, y }) => `${x}:${y}`)).size).toBe(13);
  });

  it('appends a new component without moving anything', () => {
    const images = [...tree('b', 2), ...tree('a', 1), item('legacy')];
    const before = deriveGraphView(images, EMPTY_NODE_GRAPH).positions;
    const after = deriveGraphView([...tree('0', 9), ...images], EMPTY_NODE_GRAPH);
    expect(after.positions).toMatchObject(before);
    const taken = Object.values(before).map(({ x, y }) => `${x}:${y}`);
    ['0-photo', '0-edit', '0-clip'].forEach(id => expect(taken).not.toContain(`${at(after, id).x}:${at(after, id).y}`));
  });

  it('keeps a draft in place when a later item arrives', () => {
    const graph = graphOf({ nodes: [generateNode('draft', { createdAt: 5 })] });
    const before = deriveGraphView([item('photo', { addedAt: 1 })], graph).positions;
    const after = deriveGraphView([item('photo', { addedAt: 1 }), item('later', { addedAt: 9 })], graph).positions;
    expect(after).toMatchObject(before);
  });

  it('keeps the arrangement when a derived node becomes stored, even without placement times', () => {
    const images = [...tree('a'), ...tree('b'), made('c', imageRecipe())];
    const view = deriveGraphView(images, EMPTY_NODE_GRAPH);
    ['a-edit', 'b-clip', 'c'].forEach(itemId => {
      const stored = materializeNode(EMPTY_NODE_GRAPH, view, nodeOf(view, itemId), sequentialIds('zz'));
      const after = deriveGraphView(images, tidy(stored?.graph ?? EMPTY_NODE_GRAPH));
      images.forEach(image => expect(at(after, image.id)).toEqual(at(view, image.id)));
    });
  });

  it('lets a stored position win without moving the others', () => {
    const images = tree('a', 1);
    const free = deriveGraphView(images, EMPTY_NODE_GRAPH);
    const moved = deriveGraphView(images, graphOf({ positions: { 'media:a-photo': { x: -50, y: 900 } } }));
    expect(moved.positions).toEqual({ ...free.positions, 'media:a-photo': { x: -50, y: 900 } });
  });

  it('places nodes fed by a cycle after it and still finishes', () => {
    const view = deriveGraphView([
      made('after', edit('after', { primaryImageId: 'a' }), { addedAt: 1 }),
      made('a', edit('a', { primaryImageId: 'b' }), { addedAt: 2 }),
      made('b', edit('b', { primaryImageId: 'a' }), { addedAt: 3 }),
    ], EMPTY_NODE_GRAPH);
    const [afterX, a, b] = ['after', 'a', 'b'].map(id => at(view, id).x);
    expect([a, b].sort()).toEqual([0, 448]);
    expect(afterX).toBe(a + 448);
  });

  it('handles a chain of two thousand edits', () => {
    const images = Array.from({ length: 2000 }, (_, index) => made(`i${index}`, edit(`${index}`, { primaryImageId: `i${index - 1}` }), { addedAt: index + 1 }));
    expect(at(deriveGraphView(images, EMPTY_NODE_GRAPH), 'i1999').x).toBe(1999 * 448);
  });
});

describe('making room for open nodes', () => {
  const stored = (positions: Record<string, Point>) => {
    const graph = graphOf({ nodes: Object.keys(positions).map(id => generateNode(id)), positions });
    const view = deriveGraphView([], graph);
    const spread = spreadNodes(view, new Set(Object.keys(positions)));
    return { view, spread, graph };
  };

  it('pushes overlapping nodes down and keeps their order', () => {
    const { view, spread } = stored({ top: { x: 0, y: 0 }, middle: { x: 40, y: 60 }, bottom: { x: 0, y: 120 }, beside: { x: 900, y: 10 } });
    expect(findOverlaps({ ...view, positions: spread })).toEqual([]);
    expect(spread.top).toEqual({ x: 0, y: 0 });
    expect(spread.beside).toEqual({ x: 900, y: 10 });
    expect(spread.middle).toEqual({ x: 40, y: view.sizes.top.height + 32 });
    expect(spread.bottom.y).toBeGreaterThan(spread.middle.y);
  });

  it('moves a node that is only reached by one pushed into it', () => {
    const { view, spread } = stored({ a: { x: 0, y: 0 }, b: { x: 200, y: 60 }, c: { x: 400, y: 700 } });
    expect(findOverlaps({ ...view, positions: spread })).toEqual([]);
    expect(spread.c.y).toBeGreaterThanOrEqual(700);
  });

  it('leaves nodes alone that do not overlap', () => {
    const positions = { a: { x: 0, y: 0 }, b: { x: 400, y: 0 }, c: { x: 0, y: 2000 } };
    expect(stored(positions).spread).toEqual(positions);
  });
});

describe('tall columns', () => {
  const makeFan = (count: number): CanvasImage[] => [
    item('left', { addedAt: 1 }), item('right', { addedAt: 2 }),
    made('joined', edit('Both', { primaryImageId: 'left', referenceImageIds: ['right'] }), { addedAt: 3 }),
    ...Array.from({ length: count }, (_, index) => made(`v${index}`, videoRecipe({ prompt: `Shot ${index}`, primaryImageId: index % 2 === 0 ? 'left' : 'right' }), { addedAt: index + 4, mediaType: 'video' })),
  ];

  it('wraps into columns side by side with relatives together', () => {
    const view = deriveGraphView(makeFan(14), EMPTY_NODE_GRAPH);
    const shots = Array.from({ length: 14 }, (_, index) => ({ index, ...at(view, `v${index}`), height: view.sizes[nodeOf(view, `v${index}`)].height }));
    const columns = [...new Set(shots.map(({ x }) => x))];
    expect(columns.length).toBeGreaterThan(1);
    expect(findOverlaps(view)).toEqual([]);
    columns.forEach(x => {
      const column = shots.filter(shot => shot.x === x).sort((above, below) => above.y - below.y);
      const last = column[column.length - 1];
      expect(last.y + last.height - column[0].y).toBeLessThanOrEqual(2600);
      expect(column.filter((shot, row) => row > 0 && shot.index % 2 !== column[row - 1].index % 2).length).toBeLessThanOrEqual(1);
    });
  });

  it('leaves a short column and every hand-set position alone', () => {
    expect(new Set(Object.values(deriveGraphView(makeFan(2), EMPTY_NODE_GRAPH).positions).map(({ x }) => x)).size).toBe(2);
    const images = makeFan(14);
    const free = deriveGraphView(images, EMPTY_NODE_GRAPH);
    const positions = { [nodeOf(free, 'v3')]: { x: -900, y: 77 }, [nodeOf(free, 'v9')]: { x: 5000, y: 12 } };
    expect(deriveGraphView(images, graphOf({ positions })).positions).toMatchObject(positions);
  });
});
