import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowNode, FlowNodeData } from '../../services/nodeGraph/flowElements';
import { describeMedia } from '../../services/nodeGraph/nodePresentation';
import { getUpscaleLabel } from '../../services/nodeGraph/toolModels';
import { GenerateNodeBody } from './GenerateNodeBody';
import { NodeShell } from './NodeShell';
import { useNodeMenuItems } from './useNodeMenuItems';

const useFoldedSummary = ({ view, inputs, modelName }: FlowNodeData): string | undefined => {
  const { t } = useLocale();
  if (view.kind !== 'generate' && view.kind !== 'imageTool') return undefined;
  const source = inputs.find(port => port.id === 'prompt')?.wires.find(wire => !wire.isUnused)?.name;
  return [modelName, source && t('nodes.prompt.from', { name: source }), view.node.recipe?.prompt.trim()].filter(Boolean).join(' · ') || undefined;
};

const describeHeader = ({ view, pickedItem }: FlowNodeData): string | undefined => {
  if (view.kind !== 'imageTool' || view.node.kind !== 'imageTool') return describeMedia(pickedItem);
  return view.node.tool === 'upscale' && view.node.recipe ? getUpscaleLabel(view.node.recipe) : undefined;
};

export const GenerateNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const menuItems = useNodeMenuItems(id, data);
  return (
    <NodeShell
      id={id}
      data={data}
      selected={selected}
      menuItems={menuItems}
      meta={describeHeader(data)}
      summary={useFoldedSummary(data)}
    >
      <GenerateNodeBody id={id} data={data} />
    </NodeShell>
  );
});
GenerateNode.displayName = 'GenerateNode';
