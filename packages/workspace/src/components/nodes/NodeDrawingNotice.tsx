import { useLocale } from '../../localization/LocaleProvider';
import { clearDrawings, moveDrawingsTo } from '../../services/nodeGraph/drawings';
import { getDrawingPurpose } from '../../services/nodeGraph/editTargets';
import { describeRunFailure } from '../../services/nodeGraph/nodeMessages';
import type { DrawingKind } from '../../services/nodeGraph/types';
import type { CanvasImage } from '../../types';
import { useNodeActions, useNodeViewData } from './NodeViewContext';

const BUTTON_CLASS_NAME = 'nodrag h-[24px] min-w-0 truncate rounded-[6px] bg-amber-200/10 px-[7px] text-[11px] text-amber-50 transition-colors hover:bg-amber-200/25 focus-visible:outline-2 focus-visible:outline-sky-300/70';

type NodeDrawingNoticeProps = { id: string; kinds: readonly DrawingKind[]; source?: CanvasImage };

export const NodeDrawingNotice = ({ id, kinds, source }: NodeDrawingNoticeProps) => {
  const { t } = useLocale();
  const { edits, startEdit } = useNodeActions();
  const { images } = useNodeViewData();
  const message = describeRunFailure(source
    ? { code: 'drawing_mismatch', port: 'source', drawings: [...kinds], sourceId: source.id }
    : { code: 'drawing_without_source', port: 'source', drawings: [...kinds] }, t);
  const clear = () => edits.updateRecipe(id, recipe => clearDrawings(recipe, kinds));
  return (
    <div className="h-[88px] shrink-0 px-[10px] pb-[8px]" role="note" data-testid="node-drawing-notice">
      <div className="flex h-full flex-col justify-between rounded-[6px] border border-amber-300/40 bg-amber-300/10 px-[7px] py-[7px]">
        <p className="line-clamp-2 text-[11.5px] leading-[15px] text-amber-100">{message}</p>
        <div className="flex gap-[4px]">
          {source && (
            <>
              <button type="button" className={BUTTON_CLASS_NAME} onClick={() => edits.updateRecipe(id, recipe => moveDrawingsTo(recipe, kinds, source, images))}>{t('nodes.drawing.useHere')}</button>
              <button
                type="button"
                className={BUTTON_CLASS_NAME}
                onClick={() => startEdit({ flowId: id, purpose: getDrawingPurpose(kinds[0]), clears: kinds })}
              >
                {t('nodes.drawing.again')}
              </button>
            </>
          )}
          <button type="button" className={BUTTON_CLASS_NAME} onClick={clear}>{t('nodes.drawing.clear')}</button>
        </div>
      </div>
    </div>
  );
};
