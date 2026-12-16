import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useLocale } from '../../localization/LocaleProvider';
import { getInputItem, type FlowNode } from '../../services/nodeGraph/flowElements';
import { describeToolSettings, getToolInput } from '../../services/nodeGraph/toolSettings';
import { PlainToolBody } from './GenerateNodeBody';
import { NodeShell } from './NodeShell';
import { ToolSettings } from './tools/ToolSettings';
import { useNodeMenuItems } from './useNodeMenuItems';

export const MediaToolNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const { t } = useLocale();
  const menuItems = useNodeMenuItems(id, data);
  const { view } = data;
  if (view.kind !== 'mediaTool' || view.node.kind !== 'mediaTool') return null;
  const { settings } = view.node;
  const item = getInputItem(data);
  const summary = describeToolSettings(settings, t, getToolInput(item)).join(' · ') || undefined;
  return (
    <NodeShell id={id} data={data} selected={selected} menuItems={menuItems} meta={summary} summary={summary}>
      <ToolSettings id={id} settings={settings} item={item} />
      <PlainToolBody id={id} data={data} stopHint={t('nodes.tool.stopHint')} />
    </NodeShell>
  );
});
MediaToolNode.displayName = 'MediaToolNode';
