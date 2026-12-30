import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useLocale } from '../../localization/LocaleProvider';
import { getInputItem, type FlowNode } from '../../services/nodeGraph/flowElements';
import { getDraftHeight } from '../../services/nodeGraph/nodeMetrics';
import { AUTO_LANGUAGE, describeLanguage, describeTranscribeCost, getLanguageControl } from '../../services/nodeGraph/transcribeSettings';
import type { TranscribeNode as StoredTranscribeNode } from '../../services/nodeGraph/types';
import type { CanvasImage } from '../../types';
import { NODE_TEXT_FRAME_CLASS_NAME, NODE_TEXTAREA_CLASS_NAME, NODE_TEXTAREA_STYLE } from '../PromptBarNodeBody';
import { PromptBarPicker } from '../PromptBarPicker';
import { CopyTextButton } from './CopyTextButton';
import { PlainToolBody } from './GenerateNodeBody';
import { FieldLabel } from './NodeField';
import { MENU_FIELD_CLASS_NAME, SectionTitle } from './NodeSettings';
import { NodeShell } from './NodeShell';
import { useNodeActions } from './NodeViewContext';
import { ToolLine, ToolRow } from './tools/ToolFields';
import { useNodeMenuItems } from './useNodeMenuItems';

const LanguageField = ({ id, node }: { id: string; node: StoredTranscribeNode }) => {
  const { t } = useLocale();
  const { edits } = useNodeActions();
  const { labelKey, options, value } = getLanguageControl(node);
  const label = t(labelKey);
  return (
    <ToolRow>
      <div className="min-w-0 flex-1" data-autofocus-within>
        <PromptBarPicker
          id={`${id}-language`}
          ariaLabel={label}
          options={options.map(option => ({ value: option.value, label: option.labelKey ? t(option.labelKey) : option.value }))}
          value={value}
          onChange={next => { if (next !== value) edits.update(id, { language: next === AUTO_LANGUAGE ? null : next }); }}
          disabled={false}
          leadingLabel={<FieldLabel>{label}</FieldLabel>}
          triggerClassName={MENU_FIELD_CLASS_NAME}
        />
      </div>
    </ToolRow>
  );
};

const TranscriptBox = ({ item }: { item?: CanvasImage }) => {
  const { t } = useLocale();
  const text = item?.metadata?.transcript?.text;
  return (
    <>
      <SectionTitle>{t('canvas.transcriptTitle')}</SectionTitle>
      <div className="shrink-0 px-[10px] py-[6px]">
        <div className={`group/prompt relative ${NODE_TEXT_FRAME_CLASS_NAME}`} style={{ height: getDraftHeight(text) }}>
          <textarea
            value={text ?? ''}
            readOnly
            placeholder={t(text === undefined ? 'nodes.transcribe.empty' : 'canvas.transcriptEmpty')}
            aria-label={t('canvas.transcriptTitle')}
            className={`${NODE_TEXTAREA_CLASS_NAME} flex-1`}
            style={NODE_TEXTAREA_STYLE}
          />
          <CopyTextButton text={text ?? ''} label={t('nodes.transcribe.copy')} />
        </div>
      </div>
    </>
  );
};

export const TranscribeNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const { t } = useLocale();
  const menuItems = useNodeMenuItems(id, data);
  const { view } = data;
  if (view.kind !== 'transcribe') return null;
  const item = getInputItem(data);
  const transcript = item?.metadata?.transcript;
  return (
    <NodeShell
      id={id}
      data={data}
      selected={selected}
      menuItems={menuItems}
      meta={describeLanguage(view.node, t)}
      summary={transcript ? transcript.text || t('canvas.transcriptEmpty') : describeTranscribeCost(item, t)}
    >
      <LanguageField id={id} node={view.node} />
      {!transcript && <ToolLine>{describeTranscribeCost(item, t)}</ToolLine>}
      <TranscriptBox item={item} />
      <PlainToolBody id={id} data={data} runLabel={t('canvas.transcribe')} stopHint={t('nodes.transcribe.stopHint')} />
    </NodeShell>
  );
});
TranscribeNode.displayName = 'TranscribeNode';
