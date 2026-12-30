import { useNodeThumbnail } from '../../../hooks/useNodeThumbnail';
import { useToolDraft } from '../../../hooks/useToolDraft';
import { useLocale } from '../../../localization/LocaleProvider';
import { getClipDuration } from '../../../services/mediaPosition';
import { NODE_PARTS } from '../../../services/nodeGraph/nodeMetrics';
import { formatClipTime, moveTrimEdge, type TrimSpan } from '../../../services/nodeGraph/toolSettings';
import { useNodeActions } from '../NodeViewContext';
import { TimeBar } from './TimeBar';
import { ToolFieldRow, type ToolEditorProps } from './ToolFields';

const BAR_HEIGHT = 30;

export const TrimEditor = ({ id, settings, item }: ToolEditorProps<'trim'>) => {
  const { t } = useLocale();
  const { edits, editors, items } = useNodeActions();
  const waveform = useNodeThumbnail(item?.mediaType === 'audio' ? item : undefined);
  const duration = item && getClipDuration(item);
  const draft = useToolDraft<TrimSpan>({
    nodeId: id, editors, value: settings,
    onCommit: ({ start, end }) => edits.updateTool(id, current => (
      current.tool !== 'trim' || (current.start === start && current.end === end) ? current : { ...current, start, end }
    )),
  });
  const { start, end } = draft.shown;
  const shownEnd = end ?? duration ?? 0;
  return (
    <>
      <ToolFieldRow id={id} settings={{ ...settings, start, end }} item={item} names={['start', 'end']} />
      <div className="flex shrink-0 items-center px-[10px]" style={{ height: NODE_PARTS.trimBar }}>
        <TimeBar
          duration={duration}
          height={BAR_HEIGHT}
          imageUrl={waveform}
          thumbs={[
            { id: 'start', label: t('nodes.tool.start'), value: start, text: formatClipTime(start) },
            { id: 'end', label: t('nodes.tool.end'), value: shownEnd, text: end === null ? t('nodes.tool.toEnd') : formatClipTime(end) },
          ]}
          fill={{ from: start, to: shownEnd }}
          onChange={(edge, seconds) => {
            if (!item || duration === undefined) return;
            const next = moveTrimEdge(draft.shown, edge === 'start' ? 'start' : 'end', seconds, duration);
            draft.set(next);
            items.seek(item.id, edge === 'start' ? next.start : next.end ?? duration);
          }}
          onCommit={draft.commit}
          onCancel={draft.cancel}
        />
      </div>
    </>
  );
};
