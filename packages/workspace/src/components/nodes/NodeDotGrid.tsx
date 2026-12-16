import { useLayoutEffect, useRef } from 'react';
import { useViewportStore } from '@xyflow/react';
import { getDotGridGeometry } from '../canvas/constants';
import { createCanvasRenderCache, drawDotGridLayer } from '../canvas/render/drawCanvas';

export const NodeDotGrid = ({ width, height }: { width: number; height: number }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cache = useRef<ReturnType<typeof createCanvasRenderCache> | null>(null);
  const x = useViewportStore(state => state.transform[0]);
  const y = useViewportStore(state => state.transform[1]);
  const scale = useViewportStore(state => state.transform[2]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    cache.current ??= createCanvasRenderCache();
    const { spacing, dotRadius } = getDotGridGeometry(scale);
    drawDotGridLayer(context, canvas, cache.current, { x, y }, spacing, dotRadius);
  }, [height, scale, width, x, y]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 block h-full w-full" aria-hidden="true" />;
};
