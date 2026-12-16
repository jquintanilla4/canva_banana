import { useViewportStore } from '@xyflow/react';
import { useMemo } from 'react';
import { useLocale } from '../../localization/LocaleProvider';
import type { FlowNode } from '../../services/nodeGraph/flowElements';
import { getMapColor } from '../../services/nodeGraph/nodePresentation';
import { getVisibleRect } from '../../utils/mapGeometry';
import type { MapState } from '../../utils/workspaceLayout';
import { MapDrawing, WorkspaceMap, type MapMove } from '../app/WorkspaceMap';

type NodeMapContentProps = { nodes: readonly FlowNode[]; onMove: MapMove };

const NodeMapContent = ({ nodes, onMove }: NodeMapContentProps) => {
  const { t } = useLocale();
  const [x, y, scale] = useViewportStore(state => state.transform);
  const width = useViewportStore(state => state.width);
  const height = useViewportStore(state => state.height);
  const boxes = useMemo(() => nodes.map(node => ({
    id: node.id, ...node.position, width: node.width ?? 0, height: node.height ?? 0, color: getMapColor(node.data.outputType ?? 'text'),
  })), [nodes]);
  if (width === 0 || height === 0) return null;
  return <MapDrawing label={t('view.map.nodes')} boxes={boxes} visible={getVisibleRect({ scale, pan: { x, y }, width, height })} onMove={onMove} />;
};

type NodeMapProps = NodeMapContentProps & { map: MapState };

export const NodeMap = ({ map, ...content }: NodeMapProps) => (
  <WorkspaceMap map={map}><NodeMapContent {...content} /></WorkspaceMap>
);
