import { useLocale } from '../../localization/LocaleProvider';
import { findUnfinishedWork } from '../../services/nodeGraph/unfinishedWork';
import type { CanvasImage } from '../../types';
import { SeedanceDraftActions } from '../SeedanceDraftActions';
import { NODE_BUTTON_CLASS_NAME } from './NodeFooter';
import { useNodeActions, useNodeViewData } from './NodeViewContext';

export const NodeUnfinishedWork = ({ item }: { item: CanvasImage }) => {
  const { t } = useLocale();
  const { items } = useNodeActions();
  const { images, models, itemStates: { downloadingLastFrames } } = useNodeViewData();
  const work = findUnfinishedWork(item, () => images);
  if (!work) return null;
  const { draft, lastFrameTaskId } = work;
  const isDownloading = lastFrameTaskId !== undefined && downloadingLastFrames.has(lastFrameTaskId);
  return (
    <div className="nodrag -mt-[2px] mb-[10px] flex h-[32px] shrink-0 items-center gap-[6px] px-[10px]" data-testid="node-unfinished-work">
      {draft && (
        <SeedanceDraftActions
          key={item.id}
          draft={draft}
          modelId={item.metadata?.generation?.modelId}
          images={images}
          scrub={models.isBlind ? models.scrub : undefined}
          onRender={(resolution, recoveryId) => items.renderDraft(item.id, resolution, recoveryId)}
          onClearPending={resolution => items.clearDraftRender(item.id, resolution)}
        />
      )}
      {lastFrameTaskId && (
        <button type="button" disabled={isDownloading} onClick={() => items.retryLastFrame(item.id)} className={`${NODE_BUTTON_CLASS_NAME} min-w-0 shrink! disabled:opacity-50`}>
          <span className="truncate">{t(isDownloading ? 'canvas.downloadingFrameShort' : 'canvas.retryFrame')}</span>
        </button>
      )}
    </div>
  );
};
