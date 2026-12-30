import { useId } from 'react';
import { getPicturePaths, getPictureSize, listDrawings } from '../../services/nodeGraph/drawings';
import type { NodeRecipe } from '../../services/nodeGraph/types';
import { Tool, type CanvasImage, type Path } from '../../types';

const toPoints = ({ points: [first, ...rest] }: Path): string => (
  [first, ...(rest.length > 0 ? rest : [first])].map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`).join(' ')
);

export const MaskOverlay = ({ recipe, item }: { recipe: NodeRecipe | undefined; item: CanvasImage }) => {
  const maskId = useId();
  if (!recipe || !listDrawings(recipe).some(({ kind, itemId }) => kind === 'strokes' && itemId === item.id)) return null;
  const { width, height } = getPictureSize(item);
  const paths = getPicturePaths(recipe, item).filter(({ points }) => points.length > 0);
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" data-testid="mask-overlay">
      <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
        {paths.map((path, index) => (
          <polyline
            key={index} points={toPoints(path)} fill="none" stroke={path.tool === Tool.ERASE ? 'black' : 'white'}
            strokeWidth={Math.max(path.size, width / 16)} strokeLinecap="round" strokeLinejoin="round"
          />
        ))}
      </mask>
      <rect width={width} height={height} fill="#f43f5e" fillOpacity={0.85} mask={`url(#${maskId})`} />
    </svg>
  );
};
