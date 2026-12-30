import type { MessageKey } from '../../../../localization/index.mjs';
import { useNodeThumbnail } from '../../hooks/useNodeThumbnail';
import { useLocale } from '../../localization/LocaleProvider';
import type { NodeDetails } from '../../services/nodeGraph/nodePresentation';
import type { CanvasImage } from '../../types';
import { FavoriteBadge } from './FavoriteBadge';
import { NodeKindIcon } from './NodeKindIcon';

export const NodeFolded = ({ item, kind, text, details }: { item?: CanvasImage; kind: MessageKey; text?: string; details?: NodeDetails }) => {
  const { t } = useLocale();
  const url = useNodeThumbnail(item);
  return (
    <div className="flex min-h-0 flex-1 items-center gap-[9px] px-[13px]">
      {(item || !text) && (
        <span className="relative flex h-[30px] w-[42px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-[#0c0e12] text-gray-500">
          {url ? <img src={url} alt="" draggable={false} className="h-full w-full object-cover" /> : <NodeKindIcon kind={kind} className="size-[14px]" />}
          {item?.isFavorite && <span className="pointer-events-none absolute left-px top-px"><FavoriteBadge size="small" /></span>}
        </span>
      )}
      {details
        ? (
          <span className="min-w-0 text-[11px] leading-[14px] text-gray-300" data-testid="node-details">
            {details.modelName && <span className="block truncate font-semibold text-gray-100">{details.modelName}</span>}
            {details.prompt && <span className="block truncate">{details.prompt}</span>}
          </span>
        )
        : <span className={`line-clamp-2 min-w-0 text-[11px] leading-[14px] ${text ? 'text-gray-300' : 'text-gray-500'}`}>{text || t(kind)}</span>}
    </div>
  );
};
