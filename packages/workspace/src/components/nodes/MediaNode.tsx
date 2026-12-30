import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useClipState } from '../../hooks/useClipState';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowNode } from '../../services/nodeGraph/flowElements';
import { getNodeWidth } from '../../services/nodeGraph/nodeMetrics';
import { describeMedia, getImportedFileName } from '../../services/nodeGraph/nodePresentation';
import { PauseIcon, PlayIcon, UploadIcon } from '../Icons';
import { NODE_BUTTON_CLASS_NAME, NodeFooter } from './NodeFooter';
import { NodePreview } from './NodePreview';
import { NodeShell } from './NodeShell';
import { NodeUnfinishedWork } from './NodeUnfinishedWork';
import { useNodeMenuItems } from './useNodeMenuItems';
import { useNodeActions } from './NodeViewContext';

const EmptySlot = ({ id }: { id: string }) => {
  const { t } = useLocale();
  const { chooseFile } = useNodeActions();
  return (
    <div className="flex min-h-0 flex-1 px-[10px] pb-[12px]" data-slot-id={id}>
      <button
        type="button"
        data-autofocus="true"
        onClick={event => {
          event.stopPropagation();
          chooseFile(id);
        }}
        className="nodrag flex w-full flex-col items-center justify-center rounded-[6px] border border-dashed border-[#46505f] bg-[#0c0e12] text-center transition-colors hover:border-sky-300/70 focus-visible:outline-2 focus-visible:outline-sky-300/70"
      >
        <UploadIcon className="size-[15px] text-gray-400" aria-hidden="true" />
        <span className="mt-[8px] text-[12px] font-semibold leading-[16px] text-gray-100">{t('nodes.slot.choose')}</span>
        <span className="text-[11px] leading-[15px] text-gray-400">{t('nodes.slot.hint')}</span>
      </button>
    </div>
  );
};

const PlaySound = ({ itemId, media }: { itemId: string; media: HTMLMediaElement }) => {
  const { t } = useLocale();
  const { items } = useNodeActions();
  const isPlaying = useClipState(media) === 'playing';
  const Icon = isPlaying ? PauseIcon : PlayIcon;
  return (
    <button type="button" onClick={() => items.setPlaying(itemId, !isPlaying)} className={NODE_BUTTON_CLASS_NAME}>
      <Icon className="size-[9px]" aria-hidden="true" />
      {t(isPlaying ? 'common.pause' : 'common.play')}
    </button>
  );
};

export const MediaNode = memo(({ id, data, selected }: NodeProps<FlowNode>) => {
  const { t } = useLocale();
  const { replaceFile } = useNodeActions();
  const menuItems = useNodeMenuItems(id, data);
  const { pickedItem, modelName, view } = data;
  const name = modelName ?? (pickedItem && getImportedFileName(pickedItem));
  return (
    <NodeShell id={id} data={data} selected={selected} meta={describeMedia(pickedItem)} menuItems={menuItems} summary={name}>
      {pickedItem ? (
        <>
          <NodePreview id={id} data={data} item={pickedItem} width={getNodeWidth(view)} />
          <NodeUnfinishedWork item={pickedItem} />
          <NodeFooter note={<span className="line-clamp-1 break-all" title={name}>{name}</span>}>
            {pickedItem.audioElement && <PlaySound itemId={pickedItem.id} media={pickedItem.audioElement} />}
            <button type="button" onClick={() => replaceFile(id)} className={NODE_BUTTON_CLASS_NAME}>{t('nodes.media.replace')}</button>
          </NodeFooter>
        </>
      ) : <EmptySlot id={id} />}
    </NodeShell>
  );
});
MediaNode.displayName = 'MediaNode';
