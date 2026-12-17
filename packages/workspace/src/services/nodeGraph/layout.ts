import type { Point } from '../../types';
import { getGroupFrame } from './groups';
import type { NodeSize } from './nodeMetrics';

const COLUMN_STEP = 448;
const ROW_GAP = 32;
const COMPONENT_GAP = 96;
const LANE_COUNT = 6;
const WIRE_LANE_HEIGHT = 12;
const REFINING_SWEEPS = 4;
const MAX_REFINED_MEMBERS = 120;
const MAX_COLUMN_HEIGHT = 2600;
const COLUMN_SLACK = 1.2;
const COLUMN_GAP = 88;

type LayoutNode = { id: string };
type LayoutWire = { from: { nodeId: string }; to: { nodeId: string } };
type LayoutInput = {
  nodes: readonly LayoutNode[];
  edges: readonly LayoutWire[];
  positions: Readonly<Record<string, Point>>;
  sizes: Readonly<Record<string, NodeSize>>;
};
type Links = { parents: number[][]; children: number[][] };

const NEW_NODE_GAP = 24;

const linkNodes = ({ nodes, edges }: LayoutInput): Links => {
  const indexById = new Map(nodes.map((node, index) => [node.id, index]));
  const parentSets = nodes.map(() => new Set<number>());
  edges.forEach(edge => {
    const from = indexById.get(edge.from.nodeId);
    const to = indexById.get(edge.to.nodeId);
    if (from !== undefined && to !== undefined && from !== to) parentSets[to].add(from);
  });
  const parents = parentSets.map(set => [...set].sort((left, right) => left - right));
  const children: number[][] = nodes.map(() => []);
  parents.forEach((list, child) => list.forEach(parent => children[parent].push(child)));
  return { parents, children };
};

const findComponents = ({ parents, children }: Links): number[][] => {
  const seen = new Set<number>();
  return parents.flatMap((_, start) => {
    if (seen.has(start)) return [];
    const members = [start];
    seen.add(start);
    for (let cursor = 0; cursor < members.length; cursor += 1) {
      [...parents[members[cursor]], ...children[members[cursor]]].forEach(next => {
        if (seen.has(next)) return;
        seen.add(next);
        members.push(next);
      });
    }
    return [members.sort((left, right) => left - right)];
  });
};

const findNodeOnCycle = (start: number, parents: number[][], isRanked: (node: number) => boolean): number => {
  const visited = new Set<number>();
  let current = start;
  while (!visited.has(current)) {
    visited.add(current);
    current = parents[current].find(parent => !isRanked(parent)) ?? current;
  }
  return current;
};

const rankComponent = (members: readonly number[], { parents, children }: Links): Map<number, number> => {
  const ranks = new Map<number, number>();
  const pendingParents = new Map(members.map(member => [member, parents[member].length]));
  const ready = members.filter(member => parents[member].length === 0);
  let readyCursor = 0;
  let memberCursor = 0;
  while (ranks.size < members.length) {
    if (readyCursor === ready.length) {
      while (ranks.has(members[memberCursor])) memberCursor += 1;
      ready.push(findNodeOnCycle(members[memberCursor], parents, node => ranks.has(node)));
    }
    const node = ready[readyCursor];
    readyCursor += 1;
    ranks.set(node, Math.max(-1, ...parents[node].flatMap(parent => ranks.get(parent) ?? [])) + 1);
    children[node].forEach(child => {
      const pending = (pendingParents.get(child) ?? 0) - 1;
      pendingParents.set(child, pending);
      if (pending === 0 && !ranks.has(child)) ready.push(child);
    });
  }
  return ranks;
};

type Cell = { key: string; member?: number };
type Columns = Cell[][];
type CellLinks = { parents: ReadonlyMap<string, readonly string[]>; children: ReadonlyMap<string, readonly string[]> };

const nodeCell = (member: number): Cell => ({ key: `node:${member}`, member });
const laneCell = (source: number, rank: number): Cell => ({ key: `lane:${source}:${rank}` });

const buildColumns = (members: readonly number[], ranks: ReadonlyMap<number, number>, { children }: Links): { columns: Columns; links: CellLinks } => {
  const columns: Columns = [];
  const parentKeys = new Map<string, string[]>();
  const childKeys = new Map<string, string[]>();
  const rankOf = (member: number): number => ranks.get(member) ?? 0;
  const link = (parent: Cell, child: Cell) => {
    parentKeys.set(child.key, [...(parentKeys.get(child.key) ?? []), parent.key]);
    childKeys.set(parent.key, [...(childKeys.get(parent.key) ?? []), child.key]);
  };
  members.forEach(member => { (columns[rankOf(member)] ??= []).push(nodeCell(member)); });
  members.forEach(member => {
    const targets = children[member].filter(child => rankOf(child) > rankOf(member));
    const lastRank = Math.max(rankOf(member), ...targets.map(rankOf));
    const lanes = new Map([[rankOf(member), nodeCell(member)]]);
    for (let rank = rankOf(member) + 1; rank < lastRank; rank += 1) {
      const lane = laneCell(member, rank);
      lanes.set(rank, lane);
      columns[rank].push(lane);
      link(lanes.get(rank - 1) ?? nodeCell(member), lane);
    }
    targets.forEach(child => link(lanes.get(rankOf(child) - 1) ?? nodeCell(member), nodeCell(child)));
  });
  return { columns, links: { parents: parentKeys, children: childKeys } };
};

const sortByNeighbours = (column: readonly Cell[], neighbours: CellLinks['parents'], rows: ReadonlyMap<string, number>): Cell[] => {
  const means = new Map(column.map(({ key }, index) => {
    const linkedRows = (neighbours.get(key) ?? []).flatMap(neighbour => rows.get(neighbour) ?? []);
    const total = linkedRows.reduce((sum, row) => sum + row, 0);
    return [key, linkedRows.length > 0 ? total / linkedRows.length : index];
  }));
  return column.map((cell, index) => ({ cell, index })).sort((left, right) => (
    (means.get(left.cell.key) ?? 0) - (means.get(right.cell.key) ?? 0) || left.index - right.index
  )).map(({ cell }) => cell);
};

const rowsOf = (column: readonly Cell[]): Map<string, number> => new Map(column.map(({ key }, row) => [key, row]));

const countCrossings = (columns: Columns, { children }: CellLinks): number => columns.reduce((count, column, rank) => {
  const nextRows = rowsOf(columns[rank + 1] ?? []);
  const ends = column.map(({ key }) => (children.get(key) ?? []).flatMap(child => nextRows.get(child) ?? []));
  return count + ends.reduce((sum, rows, upper) => (
    sum + ends.slice(upper + 1).reduce((inner, others) => inner + others.filter(other => rows.some(row => row > other)).length, 0)
  ), 0);
}, 0);

const sweepForward = (columns: Columns, links: CellLinks, firstRank = 1): Columns => {
  const swept = [...columns];
  for (let rank = firstRank; rank < swept.length; rank += 1) {
    swept[rank] = sortByNeighbours(swept[rank], links.parents, rowsOf(swept[rank - 1]));
  }
  return swept;
};

const sweepBack = (columns: Columns, links: CellLinks): Columns => {
  const swept = [...columns];
  for (let rank = swept.length - 2; rank >= 0; rank -= 1) {
    swept[rank] = sortByNeighbours(swept[rank], links.children, rowsOf(swept[rank + 1]));
  }
  return swept;
};

const orderColumns = (members: readonly number[], ranks: ReadonlyMap<number, number>, links: Links): Columns => {
  const { columns, links: cellLinks } = buildColumns(members, ranks, links);
  let best = sweepForward(columns, cellLinks);
  if (members.length > MAX_REFINED_MEMBERS) return best;
  let fewest = countCrossings(best, cellLinks);
  let current = best;
  for (let sweep = 0; sweep < REFINING_SWEEPS && fewest > 0; sweep += 1) {
    current = sweepForward(sweepBack(current, cellLinks), cellLinks);
    const crossings = countCrossings(current, cellLinks);
    if (crossings < fewest) {
      best = current;
      fewest = crossings;
    }
  }
  return best;
};

const findFreeLane = (laneBottoms: readonly number[], width: number): { lane: number; top: number } => {
  const lastLane = Math.max(0, LANE_COUNT - width);
  let best = { lane: 0, top: Number.POSITIVE_INFINITY };
  for (let lane = 0; lane <= lastLane; lane += 1) {
    const top = Math.max(0, ...laneBottoms.slice(lane, lane + width));
    if (top < best.top) best = { lane, top };
  }
  return best;
};

type Box = { x: number; y: number; width: number; height: number };

const findFreeTop = (box: Box, taken: readonly Box[]): number => {
  const blocker = taken.find(other => (
    box.x < other.x + other.width && other.x < box.x + box.width && box.y < other.y + other.height && other.y < box.y + box.height
  ));
  return blocker ? findFreeTop({ ...box, y: blocker.y + blocker.height + ROW_GAP }, taken) : box.y;
};

const placeColumn = (column: readonly Cell[], x: number, top: number, view: LayoutInput, taken: readonly Box[], positions: Map<string, Point>): number => {
  let y = top;
  let bottom = top;
  column.forEach(({ member }) => {
    if (member === undefined) {
      y += WIRE_LANE_HEIGHT;
      return;
    }
    const node = view.nodes[member];
    const size = view.sizes[node.id];
    const isPlacedByHand = Object.hasOwn(view.positions, node.id);
    if (!isPlacedByHand) y = findFreeTop({ x, y, ...size }, taken);
    positions.set(node.id, { x, y });
    bottom = y + size.height;
    y = bottom + ROW_GAP;
  });
  return bottom;
};

const getColumnHeight = (column: readonly Cell[], view: LayoutInput): number => (
  column.reduce((height, { member }) => height + (member === undefined ? WIRE_LANE_HEIGHT : view.sizes[view.nodes[member].id].height + ROW_GAP), 0)
);

const splitFamilies = (column: readonly Cell[], { parents }: Links): Cell[][] => {
  const getFamily = ({ member, key }: Cell): string => (member === undefined ? key : parents[member].join() || key);
  const families: Cell[][] = [];
  column.forEach((cell, index) => {
    if (index > 0 && getFamily(column[index - 1]) === getFamily(cell)) families[families.length - 1].push(cell);
    else families.push([cell]);
  });
  return families;
};

const wrapColumn = (column: readonly Cell[], view: LayoutInput, links: Links): Cell[][] => {
  const total = getColumnHeight(column, view);
  if (total <= MAX_COLUMN_HEIGHT) return [[...column]];
  const limit = Math.min(MAX_COLUMN_HEIGHT, (total / Math.ceil(total / MAX_COLUMN_HEIGHT)) * COLUMN_SLACK);
  const parts: Cell[][] = [[]];
  const fits = (cells: readonly Cell[]): boolean => {
    const part = parts[parts.length - 1];
    return part.length === 0 || getColumnHeight([...part, ...cells], view) <= limit;
  };
  splitFamilies(column, links).forEach(family => {
    if (!fits(family)) parts.push([]);
    family.forEach(cell => {
      if (!fits([cell])) parts.push([]);
      parts[parts.length - 1].push(cell);
    });
  });
  return parts;
};

const countSteps = (column: readonly Cell[], view: LayoutInput): number => (
  Math.max(1, ...column.flatMap(({ member }) => (member === undefined ? [] : [Math.ceil((view.sizes[view.nodes[member].id].width + COLUMN_GAP) / COLUMN_STEP)])))
);

const layoutNodes = (view: LayoutInput): Record<string, Point> => {
  const links = linkNodes(view);
  const positions = new Map<string, Point>();
  const laneBottoms: number[] = [];
  const taken = view.nodes.flatMap(node => (
    Object.hasOwn(view.positions, node.id) ? [{ ...view.positions[node.id], ...view.sizes[node.id] }] : []
  ));
  findComponents(links).forEach(members => {
    const columns = orderColumns(members, rankComponent(members, links), links).flatMap(column => wrapColumn(column, view, links));
    const steps = columns.map(column => countSteps(column, view));
    const starts = steps.map((_, index) => steps.slice(0, index).reduce((sum, step) => sum + step, 0));
    const width = steps.reduce((sum, step) => sum + step, 0);
    const { lane, top } = findFreeLane(laneBottoms, width);
    const bottoms = columns.map((column, index) => placeColumn(column, (lane + starts[index]) * COLUMN_STEP, top, view, taken, positions));
    const nextTop = Math.max(...bottoms) + COMPONENT_GAP;
    for (let step = 0; step < width; step += 1) laneBottoms[lane + step] = nextTop;
  });
  return Object.fromEntries(view.nodes.map(({ id }) => {
    const stored = Object.hasOwn(view.positions, id) ? view.positions[id] : undefined;
    return [id, stored ?? positions.get(id) ?? { x: 0, y: 0 }];
  }));
};

type LayoutGroup = { id: string; nodeIds: readonly string[] };
type Block = { id: string; size: NodeSize; places: ReadonlyMap<string, Point> };

const buildBlock = ({ nodes, edges, sizes }: LayoutInput, { id, nodeIds }: LayoutGroup): Block | null => {
  const members = new Set(nodeIds);
  const positions = layoutNodes({
    nodes: nodes.filter(node => members.has(node.id)), sizes, positions: {},
    edges: edges.filter(({ from, to }) => members.has(from.nodeId) && members.has(to.nodeId)),
  });
  const frame = getGroupFrame(nodeIds.map(nodeId => ({ ...positions[nodeId], ...sizes[nodeId] })));
  return frame && {
    id: `group:${id}`, size: { width: frame.width, height: frame.height },
    places: new Map(nodeIds.map(nodeId => [nodeId, { x: positions[nodeId].x - frame.x, y: positions[nodeId].y - frame.y }])),
  };
};

export const layoutGraph = ({ groups = [], ...view }: LayoutInput & { groups?: readonly LayoutGroup[] }): Record<string, Point> => {
  const blocks = groups
    .filter(({ nodeIds }) => nodeIds.every(nodeId => !Object.hasOwn(view.positions, nodeId)))
    .flatMap(group => buildBlock(view, group) ?? []);
  if (blocks.length === 0) return layoutNodes(view);
  const blockByNodeId = new Map(blocks.flatMap(block => [...block.places.keys()].map(nodeId => [nodeId, block] as const)));
  const toPlacedId = (nodeId: string): string => blockByNodeId.get(nodeId)?.id ?? nodeId;
  const positions = layoutNodes({
    nodes: [...new Set(view.nodes.map(({ id }) => toPlacedId(id)))].map(id => ({ id })),
    edges: view.edges.map(({ from, to }) => ({ from: { nodeId: toPlacedId(from.nodeId) }, to: { nodeId: toPlacedId(to.nodeId) } })),
    positions: view.positions,
    sizes: { ...view.sizes, ...Object.fromEntries(blocks.map(({ id, size }) => [id, size])) },
  });
  return Object.fromEntries(view.nodes.map(({ id }) => {
    const block = blockByNodeId.get(id);
    const place = block?.places.get(id);
    return [id, block && place ? { x: positions[block.id].x + place.x, y: positions[block.id].y + place.y } : positions[id]];
  }));
};

export const findFreePosition = (view: LayoutInput, size: NodeSize, wanted: Point, side: 'below' | 'beside' = 'below'): Point => {
  const taken = view.nodes.map(node => ({ ...view.positions[node.id], ...view.sizes[node.id] }));
  const findSpot = ({ x, y }: Point): Point => {
    const blocker = taken.find(other => (
      x < other.x + other.width + NEW_NODE_GAP && other.x < x + size.width + NEW_NODE_GAP
      && y < other.y + other.height + NEW_NODE_GAP && other.y < y + size.height + NEW_NODE_GAP
    ));
    if (!blocker) return { x, y };
    return findSpot(side === 'below' ? { x, y: blocker.y + blocker.height + NEW_NODE_GAP } : { x: blocker.x + blocker.width + NEW_NODE_GAP, y });
  };
  return findSpot({ x: Math.round(wanted.x), y: Math.round(wanted.y) });
};

export type NodeGrid = NodeSize & { offsets: Point[] };

const sumBefore = (lengths: readonly number[], index: number): number => (
  lengths.slice(0, index).reduce((total, length) => total + length + NEW_NODE_GAP, 0)
);

export const arrangeGrid = (sizes: readonly NodeSize[], columnCount: number): NodeGrid => {
  const largest = (lengths: readonly number[]): number => Math.max(0, ...lengths);
  const widths = Array.from({ length: Math.min(columnCount, sizes.length) }, (_, column) => (
    largest(sizes.filter((_size, index) => index % columnCount === column).map(({ width }) => width))
  ));
  const heights = Array.from({ length: Math.ceil(sizes.length / columnCount) }, (_, row) => (
    largest(sizes.slice(row * columnCount, (row + 1) * columnCount).map(({ height }) => height))
  ));
  return {
    width: Math.max(0, sumBefore(widths, widths.length) - NEW_NODE_GAP),
    height: Math.max(0, sumBefore(heights, heights.length) - NEW_NODE_GAP),
    offsets: sizes.map((_size, index) => ({ x: sumBefore(widths, index % columnCount), y: sumBefore(heights, Math.floor(index / columnCount)) })),
  };
};

export const spreadNodes = ({ nodes, positions, sizes }: Omit<LayoutInput, 'edges'>, storedIds: ReadonlySet<string>): Record<string, Point> => {
  const boxes = nodes
    .filter(({ id }) => storedIds.has(id))
    .map(({ id }) => ({ id, ...positions[id], ...sizes[id] }))
    .sort((left, right) => left.y - right.y || left.x - right.x);
  const placed: typeof boxes = [];
  boxes.forEach(box => {
    const y = placed
      .filter(above => above.x < box.x + box.width && box.x < above.x + above.width)
      .reduce((lowest, above) => (box.y < above.y + above.height ? Math.max(lowest, above.y + above.height + ROW_GAP) : lowest), box.y);
    placed.push({ ...box, y });
  });
  return Object.fromEntries(placed.map(({ id, x, y }) => [id, { x, y }]));
};
