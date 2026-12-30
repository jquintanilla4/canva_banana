import { useMemo, useSyncExternalStore, type RefObject } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import { getMapColor } from '../../services/nodeGraph/nodePresentation';
import type { CanvasImage, CanvasNote } from '../../types';
import { getVisibleRect } from '../../utils/mapGeometry';
import type { ValueStore } from '../../utils/valueStore';
import type { MapState } from '../../utils/workspaceLayout';
import type { CanvasViewApi, CanvasViewState } from '../Canvas';
import { MapDrawing, WorkspaceMap } from './WorkspaceMap';

type CanvasMapContentProps = {
  images: readonly CanvasImage[];
  notes: readonly CanvasNote[];
  viewStore: ValueStore<CanvasViewState | null>;
  viewApiRef: RefObject<CanvasViewApi | null>;
};

const CanvasMapContent = ({ images, notes, viewStore, viewApiRef }: CanvasMapContentProps) => {
  const { t } = useLocale();
  const view = useSyncExternalStore(viewStore.subscribe, viewStore.get);
  const boxes = useMemo(() => images.map(({ id, x, y, width, height, rotation, mediaType }) => ({
    id, x, y, width, height, rotation, color: getMapColor(mediaType ?? 'image'),
  })), [images]);
  const pins = useMemo(() => notes.flatMap(({ id, anchor }) => (anchor ? [{ id, x: anchor.x, y: anchor.y }] : [])), [notes]);
  if (!view || view.width === 0 || view.height === 0) return null;
  return (
    <MapDrawing
      label={t('view.map.canvas')}
      boxes={boxes}
      pins={pins}
      visible={getVisibleRect(view)}
      onMove={(center, isDragging) => viewApiRef.current?.centerOn(center, isDragging)}
    />
  );
};

type CanvasMapProps = CanvasMapContentProps & { map: MapState; lift?: number };

export const CanvasMap = ({ map, lift, ...content }: CanvasMapProps) => (
  <WorkspaceMap map={map} lift={lift}><CanvasMapContent {...content} /></WorkspaceMap>
);
