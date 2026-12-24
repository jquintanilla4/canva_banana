import { useToolDraft } from '../../../hooks/useToolDraft';
import { useLocale } from '../../../localization/LocaleProvider';
import { getClipDuration, getClipElement } from '../../../services/mediaPosition';
import { formatClipTime } from '../../../services/nodeGraph/toolSettings';
import { useNodeActions } from '../NodeViewContext';
import { TimeBar } from './TimeBar';
import { ToolButton } from './ToolButton';
import { ToolFieldRow, ToolRow, type ToolEditorProps } from './ToolFields';

export const FrameEditor = ({ id, settings, item }: ToolEditorProps<'captureFrame'>) => {
  const { t } = useLocale();
  const { edits, editors, items } = useNodeActions();
  const change = (seconds: number) => edits.updateTool(id, current => (current.tool === 'captureFrame' && current.seconds !== seconds ? { ...current, seconds } : current));
  const draft = useToolDraft({ nodeId: id, editors, value: settings.seconds, onCommit: change });
  const shown = { ...settings, seconds: draft.shown };
  const media = item && getClipElement(item);
  if (settings.at !== 'time') return <ToolFieldRow id={id} settings={settings} item={item} names={['at']} />;
  return (
    <>
      <ToolFieldRow id={id} settings={settings} item={item} names={['at']} />
      <ToolFieldRow id={id} settings={shown} item={item} names={['seconds']}>
        <ToolButton disabled={!media} onClick={() => { if (media) change(Number(media.currentTime.toFixed(2))); }}>{t('nodes.tool.useCurrent')}</ToolButton>
      </ToolFieldRow>
      <ToolRow>
        <TimeBar
          duration={item && getClipDuration(item)}
          thumbs={[{ id: 'seconds', label: t('nodes.tool.seconds'), value: draft.shown, text: formatClipTime(draft.shown) }]}
          fill={{ from: 0, to: draft.shown }}
          onChange={(_thumb, seconds) => {
            draft.set(seconds);
            if (item) items.seek(item.id, seconds);
          }}
          onCommit={draft.commit}
          onCancel={draft.cancel}
        />
      </ToolRow>
    </>
  );
};
