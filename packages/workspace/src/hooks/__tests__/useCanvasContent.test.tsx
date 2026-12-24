import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EMPTY_NODE_GRAPH } from '../../services/nodeGraph/types';
import { generateNode, graphOf, wire } from '../../services/nodeGraph/__tests__/fixtures';
import { isCanvasContentEmpty, isSameCanvasContent, useCanvasContent, type CanvasContent } from '../useCanvasContent';

const empty: CanvasContent = { images: [], paths: [], notes: [], nodeGraph: EMPTY_NODE_GRAPH, prompt: '' };

describe('canvas content with a node graph', () => {
  it.each([
    ['an empty graph', EMPTY_NODE_GRAPH, true],
    ['only positions', graphOf({ positions: { 'media:gone': { x: 1, y: 1 } } }), true],
    ['a draft node', graphOf({ nodes: [generateNode('draft')] }), false],
    ['a stored wire', graphOf({ edges: [wire('wire', { nodeId: 'a' }, 'b', 'prompt')] }), false],
  ])('treats a project with %s as empty: %s', (_label, nodeGraph, expected) => {
    expect(isCanvasContentEmpty({ ...empty, nodeGraph })).toBe(expected);
  });

  it('tells a graph change apart and carries the newest graph', () => {
    const edited = { ...empty, nodeGraph: graphOf({ nodes: [generateNode('draft')] }) };
    expect(isSameCanvasContent(empty, { ...empty })).toBe(true);
    expect(isSameCanvasContent(empty, edited)).toBe(false);
    const { result, rerender } = renderHook((content: CanvasContent) => useCanvasContent(content), { initialProps: empty });
    const before = result.current();
    rerender({ ...empty });
    expect(result.current()).toBe(before);
    rerender(edited);
    expect(result.current()).not.toBe(before);
    expect(result.current().nodeGraph).toBe(edited.nodeGraph);
  });
});
