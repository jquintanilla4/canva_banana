import { mediaNodeId } from './nodeIds';
import type { GraphNode, NodeGraphState } from './types';

export const MAX_NODE_NAME_CHARS = 80;

export const cleanNodeName = (name: string): string => (
  [...name.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim()].slice(0, MAX_NODE_NAME_CHARS).join('').trim()
);

const withMediaNames = (graph: NodeGraphState, names: Record<string, string>): NodeGraphState => {
  const { mediaNames: _mediaNames, ...rest } = graph;
  return Object.keys(names).length > 0 ? { ...rest, mediaNames: names } : rest;
};

export const nameMedia = (graph: NodeGraphState, nodeId: string, name: string): NodeGraphState => {
  if ((graph.mediaNames?.[nodeId] ?? '') === name) return graph;
  const { [nodeId]: _name, ...others } = graph.mediaNames ?? {};
  return withMediaNames(graph, name ? { ...others, [nodeId]: name } : others);
};

export const nameStoredNode = (graph: NodeGraphState, nodeId: string, name: string): NodeGraphState => ({
  ...graph,
  nodes: graph.nodes.map((node): GraphNode => {
    if (node.id !== nodeId) return node;
    const { title: _title, ...rest } = node;
    return name ? { ...rest, title: name } : rest;
  }),
});

export const moveMediaName = (graph: NodeGraphState, fromId: string, itemId: string): NodeGraphState => {
  const name = graph.mediaNames?.[fromId];
  return name === undefined ? graph : nameMedia(nameMedia(graph, fromId, ''), mediaNodeId(itemId), name);
};
