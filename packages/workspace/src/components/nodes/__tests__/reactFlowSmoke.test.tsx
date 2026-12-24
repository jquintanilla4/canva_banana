import { useState } from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { Handle, Position, ReactFlow, type Edge, type Node, type NodeProps, type ReactFlowInstance } from '@xyflow/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installReactFlowDom } from '../../../test/reactFlowDom';

type PictureNode = Node<{ title: string }, 'picture'>;
type ClipNode = Node<{ seconds: number }, 'clip'>;
type SmokeNode = PictureNode | ClipNode;

const PictureNodeBody = ({ data }: NodeProps<PictureNode>) => (
  <div>
    <span>{data.title}</span>
    <Handle type="source" position={Position.Right} />
  </div>
);

const ClipNodeBody = ({ data }: NodeProps<ClipNode>) => (
  <div>
    <Handle type="target" position={Position.Left} />
    <span>{`${data.seconds} seconds`}</span>
  </div>
);

const nodeTypes = { picture: PictureNodeBody, clip: ClipNodeBody };

const initialNodes: SmokeNode[] = [
  { id: 'picture', type: 'picture', position: { x: 0, y: 0 }, data: { title: 'fox.png' }, style: { width: 200, height: 100 } },
  { id: 'clip', type: 'clip', position: { x: 380, y: 0 }, data: { seconds: 5 }, style: { width: 200, height: 100 } },
];
const edges: Edge[] = [{ id: 'picture-clip', source: 'picture', target: 'clip' }];

type SmokeFlowInstance = ReactFlowInstance<SmokeNode, Edge>;

const ControlledFlow = ({ onInit }: { onInit: (instance: SmokeFlowInstance) => void }) => {
  const [nodes, setNodes] = useState(initialNodes);
  return (
    <div style={{ width: 800, height: 600 }}>
      <ReactFlow<SmokeNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={changes => setNodes(current => changes.applyTo(current))}
        onInit={onInit}
        onlyRenderVisibleElements
        nodesDraggable={false}
        panOnDrag={false}
      />
    </div>
  );
};

describe('React Flow in the workspace', () => {
  beforeEach(installReactFlowDom);

  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders controlled custom nodes and their edge without leaving the workspace root', async () => {
    const root = document.createElement('div');
    root.className = 'canva-banana-workspace';
    document.body.append(root);
    const bodyBefore = [...document.body.children];
    const headBefore = [...document.head.children];
    const flow: { instance?: SmokeFlowInstance } = {};

    render(<ControlledFlow onInit={instance => { flow.instance = instance; }} />, { container: root });

    await waitFor(() => {
      expect(root.querySelectorAll('.react-flow__node')).toHaveLength(2);
      expect(root.querySelectorAll('.react-flow__edge')).toHaveLength(1);
    });
    expect(root.textContent).toContain('fox.png');
    expect(root.textContent).toContain('5 seconds');
    await waitFor(() => expect(flow.instance?.getNode('clip')?.measured).toEqual({ width: 200, height: 100 }));

    await act(async () => { flow.instance?.setNodes(nodes => nodes.map(node => (
      node.id === 'clip' ? { ...node, position: { x: 9000, y: 9000 } } : node
    ))); });

    await waitFor(() => expect(root.querySelector('[data-id="clip"]')).toBeNull());
    expect(root.querySelector('[data-id="picture"]')).not.toBeNull();
    expect([...document.body.children]).toEqual(bodyBefore);
    expect([...document.head.children]).toEqual(headBefore);
  });
});
