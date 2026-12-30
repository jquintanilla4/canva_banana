import type { MessageKey } from '../../../../localization/index.mjs';
import { useNodeThumbnail } from '../../hooks/useNodeThumbnail';
import { isSvgImage } from '../../services/svgMedia';
import type { CanvasImage } from '../../types';
import { NodeKindIcon } from './NodeKindIcon';

const MIN_FILLED_ASPECT = 1.2;
const MAX_FILLED_ASPECT = 2.6;

export const getFitClassName = (item: CanvasImage): string => {
  const { mediaType, naturalWidth, naturalHeight } = item;
  const aspect = naturalHeight > 0 ? naturalWidth / naturalHeight : 0;
  const fillsFrame = mediaType !== 'audio' && !isSvgImage(item) && aspect >= MIN_FILLED_ASPECT && aspect <= MAX_FILLED_ASPECT;
  return fillsFrame ? 'object-cover' : 'object-contain';
};

export const NodeThumbnail = ({ item, kind }: { item?: CanvasImage; kind: MessageKey }) => {
  const url = useNodeThumbnail(item);
  return (
    <div className="relative min-h-0 flex-1 bg-gray-950/50">
      {item && url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          decoding="async"
          className={`absolute inset-0 h-full w-full ${getFitClassName(item)}`}
        />
      ) : (
        <div className="flex h-full items-center justify-center text-gray-600">
          <NodeKindIcon kind={kind} className="size-[28px]" />
        </div>
      )}
    </div>
  );
};
