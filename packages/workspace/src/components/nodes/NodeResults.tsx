import { useState } from 'react';
import { useHoverPreview } from '../../hooks/useHoverPreview';
import { useNodeThumbnail } from '../../hooks/useNodeThumbnail';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowNodeData } from '../../services/nodeGraph/flowElements';
import { isVideoPlaybackUnavailable } from '../../services/mediaService';
import { getNodeWidth } from '../../services/nodeGraph/nodeMetrics';
import type { CanvasImage } from '../../types';
import { FavoriteBadge } from './FavoriteBadge';
import { HoverVideo } from './HoverVideo';
import { NodeKindIcon } from './NodeKindIcon';
import { NodePopover } from './NodePopover';
import { NodePreview } from './NodePreview';
import { SectionTitle } from './NodeSettings';
import { NodeUnfinishedWork } from './NodeUnfinishedWork';
import { useNodeActions } from './NodeViewContext';

const STRIP_LENGTH = 4;

const ResultButton = ({ item, index, total, isPicked, className, kind, onPick }: {
  item: CanvasImage;
  index: number;
  total: number;
  isPicked: boolean;
  className: string;
  kind: FlowNodeData['kindLabel'];
  onPick: () => void;
}) => {
  const { t } = useLocale();
  const url = useNodeThumbnail(item);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const video = item.element instanceof HTMLVideoElement && !isVideoPlaybackUnavailable(item.element) ? item.element : undefined;
  const hover = useHoverPreview(button, video !== undefined);
  const stemLabel = item.metadata?.audioStem?.label;
  const baseLabel = t(item.isFavorite ? 'nodes.results.showFavorite' : 'nodes.results.show', { index: index + 1, total });
  const label = stemLabel ? `${stemLabel} · ${baseLabel}` : baseLabel;
  return (
    <button
      ref={setButton}
      type="button"
      aria-label={label}
      aria-pressed={isPicked}
      title={label}
      onClick={onPick}
      className={`nodrag relative min-w-0 overflow-hidden rounded-[4px] bg-[#0c0e12] transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70 motion-reduce:transition-none ${className} ${isPicked ? 'ring-2 ring-cyan-300' : 'opacity-65 hover:opacity-100 focus-visible:opacity-100'}`}
    >
      {url
        ? <img src={url} alt="" draggable={false} className="h-full w-full object-cover" />
        : <span className="flex h-full items-center justify-center text-gray-600"><NodeKindIcon kind={kind} className="size-[14px]" /></span>}
      {stemLabel && (
        <span className="pointer-events-none absolute inset-x-[2px] bottom-[2px] truncate rounded-[3px] bg-black/75 px-[4px] py-[1px] text-[10px] font-medium leading-[13px] text-amber-200">
          {stemLabel}
        </span>
      )}
      {video && hover.isActive && <HoverVideo source={video} className="object-cover" onFailed={hover.stop} />}
      {item.isFavorite && <span className="pointer-events-none absolute left-[2px] top-[2px]"><FavoriteBadge size="small" /></span>}
    </button>
  );
};

const ResultStrip = ({ id, data, pickedItem }: { id: string; data: FlowNodeData; pickedItem: CanvasImage }) => {
  const { t } = useLocale();
  const { edits } = useNodeActions();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const { items, kindLabel } = data;
  const hasMore = items.length > STRIP_LENGTH;
  const firstItems = hasMore ? items.slice(0, STRIP_LENGTH - 1) : items;
  const stripItems = firstItems.includes(pickedItem) ? firstItems : [...firstItems.slice(0, -1), pickedItem];
  const renderResults = (shown: readonly CanvasImage[], className: string) => shown.map(item => (
    <ResultButton
      key={item.id}
      item={item}
      index={items.indexOf(item)}
      total={items.length}
      isPicked={item === pickedItem}
      className={className}
      kind={kindLabel}
      onPick={() => edits.pickResult(id, item.id)}
    />
  ));
  return (
    <div className="-mt-[2px] mb-[10px] flex h-[40px] shrink-0 gap-[6px] px-[10px] py-px" role="group" aria-label={t('nodes.results.title')}>
      {renderResults(stripItems, 'max-w-[104px] flex-1')}
      {hasMore && (
        <button
          type="button"
          aria-label={t('nodes.results.all', { total: items.length })}
          aria-expanded={anchor !== null}
          onClick={event => {
            const { currentTarget } = event;
            setAnchor(current => (current ? null : currentTarget));
          }}
          className="nodrag max-w-[104px] flex-1 rounded-[4px] bg-[#252a33] text-[12px] font-semibold tabular-nums text-gray-200 transition-colors hover:bg-[#313845] focus-visible:outline-2 focus-visible:outline-sky-300/70"
        >
          +{items.length - stripItems.length}
        </button>
      )}
      {anchor && (
        <NodePopover
          anchor={anchor}
          label={t('nodes.results.title')}
          className="w-[320px]"
          onClose={restoreFocus => {
            if (restoreFocus) anchor.focus({ preventScroll: true });
            setAnchor(null);
          }}
        >
          <div className="grid grid-cols-4 gap-[8px] p-[8px]">{renderResults(items, 'aspect-square w-full')}</div>
        </NodePopover>
      )}
    </div>
  );
};

export const NodeResults = ({ id, data }: { id: string; data: FlowNodeData }) => {
  const { t } = useLocale();
  const { pickedItem, items, view } = data;
  if (!pickedItem) return <div className="h-[12px] shrink-0" />;
  return (
    <section className="flex shrink-0 flex-col" data-testid="node-result-stack">
      <SectionTitle>{t('nodes.results.title')}</SectionTitle>
      <NodePreview id={id} data={data} item={pickedItem} width={getNodeWidth(view)} />
      <NodeUnfinishedWork item={pickedItem} />
      {items.length > 1 && <ResultStrip id={id} data={data} pickedItem={pickedItem} />}
    </section>
  );
};
