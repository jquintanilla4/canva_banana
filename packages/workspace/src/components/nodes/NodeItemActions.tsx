import { useRef, useState, type ReactNode } from 'react';
import { isTranscribableItem } from '../../hooks/useItemTranscription';
import { useLocale } from '../../localization/LocaleProvider';
import { listItemPurposes, type NodeEditPurpose } from '../../services/nodeGraph/editTargets';
import { listItemTools } from '../../services/nodeGraph/newNodes';
import { describeTranscribeCost } from '../../services/nodeGraph/transcribeSettings';
import type { CanvasImage } from '../../types';
import { getCanvasImagePrompt } from '../../utils/canvasImagePrompt';
import {
  CanvasViewIcon, CopyIcon, CropIcon, DeleteIcon, DownloadIcon, DuplicateIcon, FreeSelectionIcon, KebabIcon, LayersIcon, MapPinIcon, MetadataToPromptBarIcon,
  MicrophoneIcon, RemoveBackgroundIcon, ResizeIcon, SnapshotIcon, StarIcon, TransformIcon, VideoNodeIcon,
} from '../Icons';
import { TranscriptText } from '../canvas/TranscriptPopover';
import { Tooltip } from '../Tooltip';
import { ADD_ICONS, getAddIconColor, getAddLabelKey } from './NodeAddMenu';
import { NodeMenu, type NodeMenuItem } from './NodeMenu';
import { NodePopover } from './NodePopover';
import { useNodeActions, useNodeViewData } from './NodeViewContext';

const BUTTON_CLASS_NAME = 'flex size-[28px] items-center justify-center rounded-[7px] text-gray-200 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-300/70 aria-expanded:bg-white/15';

const ItemButton = ({ label, isPressed, onClick, children }: { label: string; isPressed?: boolean; onClick: () => void; children: ReactNode }) => (
  <Tooltip label={label}>
    <button type="button" aria-label={label} aria-pressed={isPressed} onClick={onClick} className={BUTTON_CLASS_NAME}>{children}</button>
  </Tooltip>
);

const useTranscriptItems = (item: CanvasImage, onShow: () => void): NodeMenuItem[] => {
  const { t } = useLocale();
  const { items } = useNodeActions();
  const { itemStates: { soundItemIds, transcribingIds } } = useNodeViewData();
  if (!soundItemIds || !isTranscribableItem(item)) return [];
  if (item.metadata?.transcript) return [{ id: 'transcript', label: t('canvas.showTranscript'), Icon: MicrophoneIcon, onSelect: onShow }];
  const isTranscribing = transcribingIds.has(item.id);
  return [{
    id: 'transcribe', label: t(isTranscribing ? 'canvas.transcribing' : 'canvas.transcribe'), Icon: MicrophoneIcon, disabled: isTranscribing, detail: describeTranscribeCost(item, t), showsDetail: true,
    onSelect: () => items.transcribe(item.id),
  }];
};

const useEditItems = (flowId: string, item: CanvasImage): NodeMenuItem[] => {
  const { t } = useLocale();
  const { items, startEdit } = useNodeActions();
  const { id, mediaType } = item;
  const edit = (purpose: NodeEditPurpose) => () => startEdit({ flowId, purpose, itemId: id });
  const purposes = listItemPurposes(item);
  return [
    ...(purposes.includes('crop') ? [
      { id: 'crop', label: t('canvas.crop'), Icon: CropIcon, onSelect: edit('crop') },
      { id: 'freeSelect', label: t('nodes.edit.freeSelect'), Icon: FreeSelectionIcon, onSelect: edit('freeSelect') },
    ] : []),
    ...(purposes.includes('svg') ? [{ id: 'svg', label: t('svgEditor.open'), Icon: LayersIcon, onSelect: edit('svg') }] : []),
    ...(purposes.includes('timeline') ? [{ id: 'timeline', label: t('nodes.edit.timeline'), Icon: VideoNodeIcon, onSelect: edit('timeline') }] : []),
    ...(mediaType === 'video' ? [{ id: 'capture', label: t('nodes.preview.captureFrame'), Icon: SnapshotIcon, onSelect: () => items.captureFrame(id) }] : []),
    ...(purposes.includes('transform') ? [{ id: 'transform', label: t('nodes.edit.transform'), Icon: TransformIcon, onSelect: edit('transform') }] : []),
  ];
};

const useToolNodeItems = (flowId: string, { id, mediaType }: CanvasImage): NodeMenuItem[] => {
  const { t } = useLocale();
  const { addToolFor } = useNodeActions();
  const section = t('nodes.item.addAsNode');
  return listItemTools(mediaType).map((tool, index) => ({
    id: `node-${tool}`, label: t(getAddLabelKey(tool)), Icon: ADD_ICONS[tool], iconColor: getAddIconColor(tool), section, ...(index === 0 ? { startsGroup: true, heading: section } : {}),
    onSelect: () => addToolFor(flowId, id, tool),
  }));
};

const startGroup = (items: NodeMenuItem[]): NodeMenuItem[] => items.map((item, index) => (index === 0 ? { ...item, startsGroup: true } : item));

export const NodeItemActions = ({ flowId, item, isAtTop }: { flowId: string; item: CanvasImage; isAtTop: boolean }) => {
  const { t } = useLocale();
  const { items } = useNodeActions();
  const { isItemBusy, models } = useNodeViewData();
  const rootRef = useRef<HTMLDivElement>(null);
  const [transcriptAnchor, setTranscriptAnchor] = useState<HTMLElement | null>(null);
  const transcriptItems = useTranscriptItems(item, () => setTranscriptAnchor(rootRef.current));
  const editItems = useEditItems(flowId, item);
  const toolNodeItems = useToolNodeItems(flowId, item);
  const { id, mediaType, metadata } = item;
  const isFavorite = item.isFavorite === true;
  const sendBlockReason = metadata?.generation ? items.getSendBlockReason(id) : null;
  const menuItems: NodeMenuItem[] = [
    ...(getCanvasImagePrompt(item) ? [{ id: 'prompt', label: t('canvas.copyPrompt'), Icon: CopyIcon, onSelect: () => items.copyPrompt(id) }] : []),
    ...(metadata?.generation ? [{
      id: 'send', label: t('nodes.item.sendToPromptBar'), Icon: MetadataToPromptBarIcon, disabled: sendBlockReason !== null,
      detail: sendBlockReason ? models.scrub(sendBlockReason) : undefined, onSelect: () => items.sendToPromptBar(id),
    }] : []),
    ...startGroup([...editItems, ...transcriptItems]),
    ...(mediaType === 'image' ? [
      { id: 'resize', label: t('nodes.item.resize'), Icon: ResizeIcon, disabled: isItemBusy, onSelect: () => items.resize(id) },
      { id: 'background', label: t('canvas.removeBackground'), Icon: RemoveBackgroundIcon, disabled: isItemBusy, onSelect: () => items.removeBackground(id) },
    ] : []),
    ...toolNodeItems,
    { id: 'note', label: t('notes.add'), Icon: MapPinIcon, startsGroup: true, onSelect: () => items.addNote(id) },
    { id: 'canvas', label: t('nodes.menu.showOnCanvas'), Icon: CanvasViewIcon, onSelect: () => items.showOnCanvas(id) },
    { id: 'delete', label: t('nodes.item.delete'), Icon: DeleteIcon, isDanger: true, startsGroup: true, onSelect: () => items.remove(id) },
  ];
  return (
    <div ref={rootRef} className={`pointer-events-none absolute ${isAtTop ? 'top-[8px]' : 'bottom-[8px]'} right-[8px] flex gap-[2px] rounded-[9px] bg-gray-950/75 p-[2px] opacity-0 backdrop-blur-sm transition-opacity duration-150 group-hover/preview:pointer-events-auto group-hover/preview:opacity-100 group-focus-within/preview:pointer-events-auto group-focus-within/preview:opacity-100 group-data-[selected]/node:pointer-events-auto group-data-[selected]/node:opacity-100 has-[[aria-expanded=true]]:pointer-events-auto has-[[aria-expanded=true]]:opacity-100 motion-reduce:transition-none`} data-testid="node-item-actions">
      <ItemButton label={t(isFavorite ? 'canvas.removeFavorite' : 'canvas.addFavorite')} isPressed={isFavorite} onClick={() => items.toggleFavorite(id)}>
        <StarIcon className={`size-[13px] ${isFavorite ? 'text-amber-300' : ''}`} aria-hidden="true" />
      </ItemButton>
      <ItemButton label={t('common.download')} onClick={() => items.download(id)}>
        <DownloadIcon className="size-[12px]" aria-hidden="true" />
      </ItemButton>
      <ItemButton label={t('canvas.duplicate')} onClick={() => items.duplicate(id)}>
        <DuplicateIcon className="size-[13px]" aria-hidden="true" />
      </ItemButton>
      <NodeMenu label={t('nodes.item.menu')} items={menuItems} className={BUTTON_CLASS_NAME}>
        <KebabIcon className="size-[12px]" aria-hidden="true" />
      </NodeMenu>
      {transcriptAnchor && metadata?.transcript && (
        <NodePopover anchor={transcriptAnchor} label={t('canvas.transcriptTitle')} className="w-[320px]" onClose={() => setTranscriptAnchor(null)}>
          <div className="px-[10px] py-[8px] text-[13px] leading-[18px]"><TranscriptText transcript={metadata.transcript} /></div>
        </NodePopover>
      )}
    </div>
  );
};
