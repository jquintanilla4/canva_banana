import { useLocale } from '../../localization/LocaleProvider';
import type { NodeEditSession } from '../../hooks/useNodeEditSession';
import { OVERLAY_LAYER_CLASS_NAMES } from '../../utils/overlayLayers';
import { CANVAS_PANE_WIDTH } from './WorkspaceSplit';

type BackToNodeChipProps = { chip: NonNullable<NodeEditSession['chip']>; isLowered: boolean };

export const BackToNodeChip = ({ chip: { label, isFullCanvas, finish }, isLowered }: BackToNodeChipProps) => {
  const { t } = useLocale();
  return (
    <div
      className={`pointer-events-none absolute left-0 ${OVERLAY_LAYER_CLASS_NAMES.appBar} flex justify-center px-[12px]`}
      style={{ width: isFullCanvas ? '100%' : CANVAS_PANE_WIDTH, top: isLowered ? '8.5rem' : '5.25rem' }}
      role="status"
    >
      <div
        className="pointer-events-auto flex h-[36px] min-w-0 items-center gap-[12px] rounded-full border border-cyan-300/80 bg-gray-950/95 pl-[16px] pr-[4px] text-[13px] text-gray-100 shadow-xl shadow-black/40"
        data-testid="back-to-node-chip"
      >
        <span className="truncate">{label}</span>
        <button
          type="button"
          onClick={finish}
          className="h-[28px] shrink-0 whitespace-nowrap rounded-full bg-cyan-300 px-[14px] font-semibold text-gray-950 transition-colors hover:bg-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300/70"
        >
          {t(isFullCanvas ? 'nodes.edit.back' : 'common.done')}
        </button>
      </div>
    </div>
  );
};
