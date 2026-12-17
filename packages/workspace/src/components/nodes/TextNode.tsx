import { memo, useEffect } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useCommittedText } from '../../hooks/useCommittedText';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowNode } from '../../services/nodeGraph/flowElements';
import { NODE_TEXT_FRAME_CLASS_NAME, NODE_TEXTAREA_CLASS_NAME, NODE_TEXTAREA_STYLE } from '../PromptBarNodeBody';
import { AiTextNodeIcon } from '../Icons';
import { NODE_BUTTON_CLASS_NAME, NodeFooter } from './NodeFooter';
import { NodeShell } from './NodeShell';
import { useNodeMenuItems } from './useNodeMenuItems';
import { useNodeActions } from './NodeViewContext';

const TextEditor = ({ id, value }: { id: string; value: string }) => {
  const { t } = useLocale();
  const { edits, editors, writeFrom } = useNodeActions();
  const draft = useCommittedText(value, text => edits.setText(id, text));
  const { flush } = draft;
  useEffect(() => editors.register(id, { flush }), [editors, flush, id]);
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col px-[10px] py-[6px]">
        <div className={`flex-1 ${NODE_TEXT_FRAME_CLASS_NAME}`}>
          <textarea
            value={draft.text}
            onChange={event => draft.setText(event.target.value)}
            onBlur={flush}
            placeholder={t('nodes.text.placeholder')}
            aria-label={t('nodes.kind.text')}
            className={`${NODE_TEXTAREA_CLASS_NAME} flex-1`}
            style={NODE_TEXTAREA_STYLE}
          />
        </div>
      </div>
      <NodeFooter note={<span className="tabular-nums">{t('nodes.text.characters', { count: [...draft.text].length })}</span>}>
        <button type="button" title={t('nodes.text.writeHint')} onClick={() => writeFrom(id)} className={`${NODE_BUTTON_CLASS_NAME} whitespace-nowrap`}>
          <AiTextNodeIcon className="size-[12px] text-gray-400" aria-hidden="true" />
          {t('nodes.kind.aiText')}
        </button>
      </NodeFooter>
    </>
  );
};

export const TextNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const { t } = useLocale();
  const menuItems = useNodeMenuItems(id, data);
  const text = data.view.kind === 'text' ? data.view.node.text : '';
  return (
    <NodeShell id={id} data={data} selected={selected} menuItems={menuItems} summary={text || t('nodes.text.placeholder')}>
      <TextEditor id={id} value={text} />
    </NodeShell>
  );
});
TextNode.displayName = 'TextNode';
